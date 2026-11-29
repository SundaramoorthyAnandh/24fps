import type { FFmpeg } from "@ffmpeg/ffmpeg"
import type { Project, Shot } from "@/types"
import { EditError, isMemoryError, loadFFmpeg, logTime, runFFmpeg } from "@/lib/ffmpeg"
import { fileExists, writeFile } from "@/lib/folder"

/*
 * Stitch: the approved clips, in shot order, joined into one film
 * (docs/flow.md, "The edit").
 *
 * - Every clip comes from the same render pipeline, so same-size clips are
 *   joined with the concat demuxer and -c copy: no re-encoding, no loss.
 * - Clips that differ in size, fps or stream layout can't be stream-copied;
 *   the stitch refuses and names them.
 * - Inputs are only read. The film goes to outputs/film/ under a new name
 *   every time, so nothing is ever written over.
 */

export const FILM_FOLDER = "outputs/film"

/** A clip counts as approved once its review step is done and it has a clip. */
export const isApproved = (shot: Shot) => shot.steps.review.state === "done" && shot.clip !== undefined

export const approvedCount = (project: Project) => project.shots.filter(isApproved).length

export interface PlanItem {
  shot: Shot
  /** The clip to use; set when the shot is in the film. */
  file?: File
  /** Why the shot is left out, in a few words. */
  skip?: string
}

/** Every shot in order, each either with its clip or with the reason it is left out. */
export async function planFilm(
  project: Project,
  projectFile: (path: string) => Promise<File | undefined>,
): Promise<PlanItem[]> {
  const items: PlanItem[] = []
  for (const shot of project.shots) {
    if (shot.recipeType === "black") {
      items.push({ shot, skip: "Black shot: not stitched yet" })
    } else if (!shot.clip) {
      items.push({ shot, skip: "Not rendered" })
    } else if (shot.steps.review.state !== "done") {
      items.push({ shot, skip: "Not approved" })
    } else {
      const file = await projectFile(shot.clip)
      items.push(file ? { shot, file } : { shot, skip: `Clip missing: ${shot.clip}` })
    }
  }
  return items
}

/** What a clip is, as far as joining with -c copy cares. */
export interface ClipInfo {
  duration: number
  video: string // e.g. "h264 yuv420p"
  profile?: string // e.g. "High"
  width: number
  height: number
  fps: string
  audio: string | null // e.g. "aac 48000 Hz stereo", or null if the clip has no sound
}

/** Read the stream lines ffmpeg prints for an input (ffmpeg -i file). */
export function parseInfo(log: string): ClipInfo | undefined {
  const video = /Stream #\d+:\d+.*?: Video: (.*)/.exec(log)?.[1]
  if (!video) return undefined
  const audio = /Stream #\d+:\d+.*?: Audio: (\w+).*?, (\d+) Hz, ([^,]+)/.exec(log)
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log)
  const size = /, (\d{2,5})x(\d{2,5})/.exec(video)
  return {
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    video: `${/^(\w+)/.exec(video)?.[1]} ${/^[^,]+, (\w+)/.exec(video)?.[1] ?? "?"}`,
    profile: /^\w+ \(([^)]+)\)/.exec(video)?.[1],
    width: size ? Number(size[1]) : 0,
    height: size ? Number(size[2]) : 0,
    fps: /([\d.]+) fps/.exec(video)?.[1] ?? "?",
    audio: audio ? `${audio[1]} ${audio[2]} Hz ${audio[3].trim()}` : null,
  }
}

const describe = (i: ClipInfo) => `${i.width}×${i.height}, ${i.fps} fps, ${i.video}, ${i.audio ?? "no sound"}`

/**
 * Null if every clip can be joined with -c copy; otherwise a message naming
 * the clips that differ from the rest (the most common format wins).
 */
export function mismatchMessage(clips: { id: string; info: ClipInfo }[]): string | null {
  const groups = new Map<string, string[]>()
  for (const c of clips) {
    const key = describe(c.info)
    groups.set(key, [...(groups.get(key) ?? []), c.id])
  }
  if (groups.size <= 1) return null
  const [main] = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0]
  const odd = [...groups.entries()].filter(([key]) => key !== main)
  return [
    `These clips can't be joined without re-encoding, because they differ from the others (${main}):`,
    ...odd.map(([key, ids]) => `${ids.join(", ")}: ${key}`),
    "Take their approval back to leave them out, or render them again at the same size.",
  ].join("\n")
}

export type StitchStage =
  | { stage: "loading" }
  | { stage: "reading"; done: number; total: number }
  | { stage: "checking" }
  | { stage: "joining"; fraction: number }
  | { stage: "saving" }

async function probe(ffmpeg: FFmpeg, name: string): Promise<ClipInfo | undefined> {
  const lines: string[] = []
  const capture = ({ message }: { message: string }) => lines.push(message)
  ffmpeg.on("log", capture)
  try {
    // No output file, so ffmpeg exits non-zero after printing the info; that's expected.
    await ffmpeg.exec(["-hide_banner", "-i", name])
  } finally {
    ffmpeg.off("log", capture)
  }
  return parseInfo(lines.join("\n"))
}

/** Join the clips, in order, into one MP4. Cancel with cancelFFmpeg(). */
export async function joinClips(items: PlanItem[], onStage: (s: StitchStage) => void): Promise<Blob> {
  const clips = items.filter((x): x is PlanItem & { file: File } => x.file !== undefined)
  if (clips.length < 2) throw new EditError("failed", "At least 2 approved clips are needed for a film.")

  onStage({ stage: "loading" })
  const ffmpeg = await loadFFmpeg()
  const names = clips.map((_, i) => `clip${String(i).padStart(3, "0")}.mp4`)
  const written: string[] = []
  try {
    for (const [i, c] of clips.entries()) {
      onStage({ stage: "reading", done: i, total: clips.length })
      await ffmpeg.writeFile(names[i], new Uint8Array(await c.file.arrayBuffer()))
      written.push(names[i])
    }

    onStage({ stage: "checking" })
    const infos: { id: string; info: ClipInfo }[] = []
    for (const [i, c] of clips.entries()) {
      const info = await probe(ffmpeg, names[i])
      if (!info) throw new EditError("mismatch", `${c.shot.id}: this file has no video stream ffmpeg can read.`)
      infos.push({ id: c.shot.id, info })
    }
    const problem = mismatchMessage(infos)
    if (problem) throw new EditError("mismatch", problem)

    const total = infos.reduce((sum, x) => sum + x.info.duration, 0)
    await ffmpeg.writeFile("list.txt", names.map((n) => `file '${n}'`).join("\n"))
    written.push("list.txt")
    onStage({ stage: "joining", fraction: 0 })
    await runFFmpeg(
      ffmpeg,
      ["-hide_banner", "-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "-movflags", "+faststart", "film.mp4"],
      (line) => {
        const t = logTime(line)
        if (t !== undefined && total > 0) onStage({ stage: "joining", fraction: Math.min(1, t / total) })
      },
    )
    written.push("film.mp4")
    const data = await ffmpeg.readFile("film.mp4")
    return new Blob([data as Uint8Array<ArrayBuffer>], { type: "video/mp4" })
  } catch (err) {
    if (err instanceof EditError) throw err
    if (isMemoryError(err)) throw new EditError("memory", "The browser ran out of memory for this film. Close other tabs and try again.")
    throw new EditError(/terminate/i.test(String(err)) ? "cancelled" : "failed", err instanceof Error ? err.message : String(err))
  } finally {
    // Free the browser's memory; after a cancel the worker is gone and there is nothing to free.
    for (const name of written) await ffmpeg.deleteFile(name).catch(() => {})
  }
}

const pad = (n: number) => String(n).padStart(2, "0")

/** e.g. "sintel-the-shamans-hut_film_2026-11-29_15-42-10.mp4" */
export function filmName(story: string, at = new Date()): string {
  const slug =
    story
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "story"
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}_${pad(at.getHours())}-${pad(
    at.getMinutes(),
  )}-${pad(at.getSeconds())}`
  return `${slug}_film_${stamp}.mp4`
}

/**
 * Save the film under a name no file has yet, and return its path. Never
 * writes over an earlier film.
 */
export async function saveFilm(folder: FileSystemDirectoryHandle, story: string, film: Blob): Promise<string> {
  const base = filmName(story).replace(/\.mp4$/, "")
  let path = `${FILM_FOLDER}/${base}.mp4`
  for (let n = 2; await fileExists(folder, path); n++) path = `${FILM_FOLDER}/${base}-${n}.mp4`
  try {
    await writeFile(folder, path, film)
  } catch (err) {
    const name = err instanceof DOMException ? err.name : ""
    if (name === "NotAllowedError" || name === "SecurityError")
      throw new EditError("permission", "The story folder needs to be allowed again before the film can be saved.")
    if (name === "QuotaExceededError") throw new EditError("failed", "The disk is full, so the film couldn't be saved.")
    throw new EditError("failed", `Couldn't save the film: ${err instanceof Error ? err.message : String(err)}`)
  }
  return path
}
