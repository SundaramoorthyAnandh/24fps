import type { FFmpeg } from "@ffmpeg/ffmpeg"
import type { Project, Shot } from "@/types"
import { EditError, isMemoryError, loadFFmpeg, logTime, runFFmpeg } from "@/lib/ffmpeg"
import { fileExists, writeFile } from "@/lib/folder"
import { recipeLength } from "@/lib/recipe"

/*
 * Stitch: the approved clips, in shot order, joined into one film
 * (docs/flow.md, "The edit").
 *
 * - Every clip comes from the same render pipeline, so same-size clips are
 *   joined with the concat demuxer and -c copy: no re-encoding, no loss.
 * - Clips that differ in size, fps or stream layout can't be stream-copied;
 *   the stitch refuses and names them.
 * - A black shot has no clip: a black clip of its planned length is made
 *   with its voice line, encoded to match the rendered clips exactly, so the
 *   whole film still joins with -c copy.
 * - Clips longer than planned (LTX rounds frame counts up to 8k + 1) are cut
 *   to the planned length, and shots the planner fades in or out get their
 *   fade. Both need re-encoding, so only those clips are re-encoded, with the
 *   same settings as the rest; then everything joins with -c copy.
 * - Inputs are only read. The film goes to film/ inside the film folder
 *   picked in Settings (meant to be the project's outs/), under a new name
 *   every time, so nothing is ever written over (decision 57).
 */

/** The subfolder of the chosen film folder (outs/) that films are saved in. */
export const FILM_FOLDER = "film"

/** A clip counts as approved once its review step is done and it has a clip. */
export const isApproved = (shot: Shot) => shot.steps.review.state === "done" && shot.clip !== undefined

export const approvedCount = (project: Project) => project.shots.filter(isApproved).length

/** The shot's length in the film: the planner's, or the voice's when the shot was fitted to it. */
export const plannedSeconds = (shot: Shot) => recipeLength(shot).seconds

export interface PlanItem {
  shot: Shot
  /** "clip": a rendered clip; "black": made here, with the voice line over it. */
  kind?: "clip" | "black"
  /** The rendered clip, for kind "clip". */
  file?: File
  /** The voice line over a black shot; undefined if it has none or it wasn't found. */
  voice?: File
  /** Set when the shot is in the film but something is worth knowing, e.g. "no voice line found". */
  note?: string
  /** Why the shot is left out, in a few words. Unset means it is in the film. */
  skip?: string
  /** Unticked by the person in the Stitch list: left out of this film only. */
  picked?: boolean
  /** Fade in from black / out to black; suggested from the planner, the person can switch them. */
  fadeIn?: boolean
  fadeOut?: boolean
}

/** Can be in the film at all (rendered and approved, or a black shot). */
export const canBeInFilm = (item: PlanItem) => item.skip === undefined

export const inFilm = (item: PlanItem) => item.skip === undefined && item.picked !== false

/** How long a fade lasts, at most; a short shot gets a third of its length. */
export const FADE_SECONDS = 1

/**
 * The planner has no fade field: fades are written in the shot's words
 * ("Fade in from black", "Camera drifts up, fade out", "fades to black").
 */
export function plannedFades(shot: Shot): { fadeIn: boolean; fadeOut: boolean } {
  const text = `${shot.camera} ${shot.whatWeSee}`
  return {
    fadeIn: /\bfades? in\b/i.test(text),
    fadeOut: /\bfades? out\b|\bfades? to black\b/i.test(text),
  }
}

/** Every shot in order, each either in the film or with the reason it is left out. */
export async function planFilm(
  project: Project,
  projectFile: (path: string) => Promise<File | undefined>,
  mediaFile: (name: string) => Promise<File | undefined>,
): Promise<PlanItem[]> {
  const items: PlanItem[] = []
  for (const shot of project.shots) {
    if (shot.recipeType === "black") {
      const voice = shot.voice ? await mediaFile(shot.voice.file) : undefined
      const note = !shot.voice ? "Black, silent" : voice ? `Black, with ${shot.voice.file}` : `Black, silent: ${shot.voice.file} not found`
      items.push({ shot, kind: "black", voice, note })
    } else if (!shot.clip) {
      items.push({ shot, skip: "Not rendered" })
    } else if (shot.steps.review.state !== "done") {
      items.push({ shot, skip: "Not approved" })
    } else {
      const file = await projectFile(shot.clip)
      items.push(file ? { shot, kind: "clip", file, ...plannedFades(shot) } : { shot, skip: `Clip missing: ${shot.clip}` })
    }
  }
  return items
}

/** What a clip is, as far as joining with -c copy cares (read with ffprobe). */
export interface ClipInfo {
  /** Length of the video stream (not the file: a file can carry longer data streams). */
  duration: number
  codec: string
  profile?: string
  level?: number
  pixFmt: string
  width: number
  height: number
  /** e.g. "24/1" */
  fps: string
  sar?: string
  /** Video track timescale, e.g. 12288 from "1/12288". */
  timescale?: number
  colorRange?: string
  colorSpace?: string
  colorPrimaries?: string
  colorTransfer?: string
  audio: { codec: string; rate: number; channels: number; layout?: string } | null
}

interface ProbeStream {
  codec_type?: string
  codec_name?: string
  profile?: string
  level?: number
  pix_fmt?: string
  width?: number
  height?: number
  r_frame_rate?: string
  sample_aspect_ratio?: string
  time_base?: string
  duration?: string
  nb_frames?: string
  color_range?: string
  color_space?: string
  color_primaries?: string
  color_transfer?: string
  sample_rate?: string
  channels?: number
  channel_layout?: string
}

export function infoFromProbe(streams: ProbeStream[]): ClipInfo | undefined {
  const v = streams.find((s) => s.codec_type === "video")
  if (!v?.width || !v.height) return undefined
  const a = streams.find((s) => s.codec_type === "audio")
  const [num, den] = (v.r_frame_rate ?? "0/1").split("/").map(Number)
  const frames = Number(v.nb_frames)
  const duration = Number(v.duration) || (frames && num ? (frames * den) / num : 0)
  const known = (x?: string) => (x && x !== "unknown" ? x : undefined)
  return {
    duration,
    codec: v.codec_name ?? "?",
    profile: v.profile,
    level: v.level,
    pixFmt: v.pix_fmt ?? "?",
    width: v.width,
    height: v.height,
    fps: v.r_frame_rate ?? "?",
    sar: known(v.sample_aspect_ratio),
    timescale: v.time_base?.startsWith("1/") ? Number(v.time_base.slice(2)) : undefined,
    colorRange: known(v.color_range),
    colorSpace: known(v.color_space),
    colorPrimaries: known(v.color_primaries),
    colorTransfer: known(v.color_transfer),
    audio: a
      ? { codec: a.codec_name ?? "?", rate: Number(a.sample_rate), channels: a.channels ?? 0, layout: a.channel_layout }
      : null,
  }
}

const fpsText = (fps: string) => {
  const [n, d] = fps.split("/").map(Number)
  return d ? String(Math.round((n / d) * 1000) / 1000) : fps
}

const describe = (i: ClipInfo) =>
  `${i.width}×${i.height}, ${fpsText(i.fps)} fps, ${i.codec} ${i.pixFmt}, ${
    i.audio ? `${i.audio.codec} ${i.audio.rate} Hz ${i.audio.channels === 2 ? "stereo" : `${i.audio.channels} ch`}` : "no sound"
  }`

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
  | { stage: "black"; done: number; total: number }
  | { stage: "fixing"; done: number; total: number }
  | { stage: "joining"; fraction: number }
  | { stage: "saving" }

async function probe(ffmpeg: FFmpeg, name: string): Promise<ClipInfo | undefined> {
  const out = "probe.json"
  await ffmpeg.ffprobe(["-v", "error", "-show_streams", "-of", "json", name, "-o", out])
  try {
    const json = JSON.parse(new TextDecoder().decode((await ffmpeg.readFile(out)) as Uint8Array)) as {
      streams?: ProbeStream[]
    }
    return infoFromProbe(json.streams ?? [])
  } catch {
    return undefined
  } finally {
    await ffmpeg.deleteFile(out).catch(() => {})
  }
}

/** Whole frames in `seconds` at the clip's fps, and that length in seconds. */
function wholeFrames(like: ClipInfo, seconds: number): { frames: number; length: number } {
  const [num, den] = like.fps.split("/").map(Number)
  const frames = Math.max(1, Math.round((seconds * num) / (den || 1)))
  return { frames, length: (frames * (den || 1)) / num }
}

/**
 * Video encoder settings that reproduce `like`: H.264 profile and level,
 * pixel format, colour tags and track timescale. A clip made with them joins
 * the rendered clips with -c copy.
 */
function videoLike(like: ClipInfo, crf: number): string[] {
  const color = [
    like.colorRange && ["-color_range", like.colorRange],
    like.colorSpace && ["-colorspace", like.colorSpace],
    like.colorPrimaries && ["-color_primaries", like.colorPrimaries],
    like.colorTransfer && ["-color_trc", like.colorTransfer],
  ].filter((x): x is string[] => Array.isArray(x))
  return [
    "-c:v", "libx264",
    // "veryfast" keeps CABAC and 8x8 transforms, so the stream really is High
    // profile; "ultrafast" drops to Constrained Baseline whatever -profile says.
    "-preset", "veryfast",
    "-crf", String(crf),
    ...(like.profile ? ["-profile:v", like.profile.toLowerCase().replace(/ /g, "")] : []),
    ...(like.level ? ["-level:v", (like.level / 10).toFixed(1)] : []),
    "-pix_fmt", like.pixFmt,
    ...color.flat(),
    ...(like.timescale ? ["-video_track_timescale", String(like.timescale)] : []),
  ]
}

const audioLike = (like: ClipInfo) =>
  like.audio ? ["-c:a", "aac", "-ar", String(like.audio.rate), "-ac", String(like.audio.channels), "-b:a", "192k"] : []

/**
 * Arguments that make a black clip with the same encoding as `like`, so it
 * joins with -c copy: size, fps, pixel format, H.264 profile and level,
 * colour tags, track timescale, and AAC at the same rate and layout.
 */
export function blackClipArgs(like: ClipInfo, seconds: number, voice: string | undefined, out: string): string[] {
  const { frames, length } = wholeFrames(like, seconds) // whole frames, so audio and video end together
  const audio = like.audio
  const filters = [
    `color=c=black:s=${like.width}x${like.height}:r=${like.fps},format=${like.pixFmt},setsar=${(like.sar ?? "1:1").replace(":", "/")}[v]`,
  ]
  if (audio) {
    const layout = audio.layout ?? (audio.channels === 1 ? "mono" : "stereo")
    // The voice starts with the shot; silence fills the rest. No voice: silence throughout.
    filters.push(
      voice
        ? `[0:a]aresample=${audio.rate},aformat=sample_fmts=fltp:channel_layouts=${layout},apad,atrim=0:${length}[a]`
        : `anullsrc=r=${audio.rate}:cl=${layout},atrim=0:${length}[a]`,
    )
  }
  return [
    "-hide_banner",
    ...(voice && audio ? ["-i", voice] : []),
    "-filter_complex", filters.join(";"),
    "-map", "[v]",
    ...(audio ? ["-map", "[a]"] : []),
    "-frames:v", String(frames),
    ...videoLike(like, 18),
    ...audioLike(like),
    "-t", length.toFixed(6),
    out,
  ]
}

/**
 * Arguments that re-encode one rendered clip: cut to `seconds` (whole
 * frames, exact, unlike a -c copy outpoint) and/or faded in from black and
 * out to black. Encoded like the other clips, at CRF 16, which is hard to
 * tell from the original. Sound is only re-encoded when it has to be cut.
 */
export function fixClipArgs(
  like: ClipInfo,
  input: string,
  fix: { seconds?: number; fadeIn?: boolean; fadeOut?: boolean },
  clip: ClipInfo,
  out: string,
): string[] {
  const { frames, length } = wholeFrames(like, fix.seconds ?? clip.duration)
  const fade = Math.min(FADE_SECONDS, length / 3)
  const filters = [
    fix.fadeIn && `fade=t=in:st=0:d=${fade}`,
    fix.fadeOut && `fade=t=out:st=${(length - fade).toFixed(6)}:d=${fade}`,
  ].filter(Boolean)
  const cut = fix.seconds !== undefined
  return [
    "-hide_banner",
    "-i", input,
    "-map", "0:v:0",
    ...(clip.audio ? ["-map", "0:a:0"] : []),
    ...(filters.length ? ["-vf", filters.join(",")] : []),
    "-frames:v", String(frames),
    ...videoLike(like, 16),
    ...(clip.audio ? (cut ? audioLike(like) : ["-c:a", "copy"]) : []),
    ...(cut ? ["-t", length.toFixed(6)] : []),
    out,
  ]
}

/** Null if a clip we encoded matches the rendered clips closely enough for -c copy; else why not. */
function differs(id: string, info: ClipInfo | undefined, like: ClipInfo): string | null {
  if (!info) return `${id}: ffmpeg made no readable clip.`
  const header = (i: ClipInfo) => `${i.profile} level ${i.level}, timescale ${i.timescale}`
  return (
    mismatchMessage([{ id: "rendered clips", info: like }, { id, info }]) ??
    (header(info) !== header(like) ? `${id}: ${header(info)}; rendered clips: ${header(like)}` : null)
  )
}

export interface Film {
  blob: Blob
  /** Seconds of film, from the concat list. */
  seconds: number
  /** What was done to each shot beyond a straight join, e.g. "S01_SH05: trimmed 5.71 → 5.50 s". */
  notes: string[]
}

/** Join the shots, in order, into one MP4. Cancel with cancelFFmpeg(). */
export async function joinClips(items: PlanItem[], onStage: (s: StitchStage) => void): Promise<Film> {
  const parts = items.filter(inFilm)
  const clips = parts.filter((x): x is PlanItem & { file: File } => x.kind === "clip" && x.file !== undefined)
  if (clips.length < 2) throw new EditError("failed", "At least 2 approved clips are needed for a film.")

  onStage({ stage: "loading" })
  const ffmpeg = await loadFFmpeg()
  const written: string[] = []
  const put = async (name: string, file: File) => {
    await ffmpeg.writeFile(name, new Uint8Array(await file.arrayBuffer()))
    written.push(name)
  }
  try {
    // 1. The rendered clips into ffmpeg's memory.
    const names = new Map<PlanItem, string>()
    for (const [i, c] of clips.entries()) {
      onStage({ stage: "reading", done: i, total: clips.length })
      const name = `clip${String(i).padStart(3, "0")}.mp4`
      await put(name, c.file)
      names.set(c, name)
    }

    // 2. Same size, fps, codec and sound in every clip, or no film.
    onStage({ stage: "checking" })
    const infos = new Map<PlanItem, ClipInfo>()
    for (const c of clips) {
      const info = await probe(ffmpeg, names.get(c)!)
      if (!info) throw new EditError("mismatch", `${c.shot.id}: this file has no video stream ffmpeg can read.`)
      infos.set(c, info)
    }
    const problem = mismatchMessage(clips.map((c) => ({ id: c.shot.id, info: infos.get(c)! })))
    if (problem) throw new EditError("mismatch", problem)

    // 3. Black shots, encoded like the rendered clips.
    const like = infos.get(clips[0])!
    const notes: string[] = []
    const blacks = parts.filter((x) => x.kind === "black")
    for (const [i, b] of blacks.entries()) {
      onStage({ stage: "black", done: i, total: blacks.length })
      const name = `black${String(i).padStart(3, "0")}.mp4`
      let voice: string | undefined
      if (b.voice) {
        voice = `voice${i}${/\.\w+$/.exec(b.voice.name)?.[0] ?? ".mp3"}`
        await put(voice, b.voice)
      }
      await runFFmpeg(ffmpeg, blackClipArgs(like, plannedSeconds(b.shot), voice, name))
      written.push(name)
      const info = await probe(ffmpeg, name)
      // Belt and braces: if the black clip doesn't match, -c copy would make a broken film.
      const odd = differs(b.shot.id, info, like)
      if (odd) throw new EditError("failed", `The black clip for ${b.shot.id} didn't come out like the rendered clips.\n${odd}`)
      names.set(b, name)
      infos.set(b, info!)
      notes.push(`${b.shot.id}: black clip, ${info!.duration.toFixed(2)} s${b.voice ? `, with ${b.voice.name}` : ", silent"}`)
    }

    // 4. Trims and fades: only the clips that need one are re-encoded. A
    //    -c copy trim isn't exact: with B-frames it keeps 2 frames too many,
    //    whose timestamps collide with the next clip (measured 2026-11-29).
    const fixes = clips
      .map((c) => {
        const info = infos.get(c)!
        const frame = wholeFrames(info, 0).length // one frame, in seconds
        const planned = plannedSeconds(c.shot)
        const seconds = info.duration > planned + frame / 2 ? planned : undefined
        return { c, info, seconds, fadeIn: c.fadeIn, fadeOut: c.fadeOut }
      })
      .filter((f) => f.seconds !== undefined || f.fadeIn || f.fadeOut)
    for (const [i, f] of fixes.entries()) {
      onStage({ stage: "fixing", done: i, total: fixes.length })
      const name = `fixed${String(i).padStart(3, "0")}.mp4`
      await runFFmpeg(ffmpeg, fixClipArgs(like, names.get(f.c)!, f, f.info, name))
      written.push(name)
      const info = await probe(ffmpeg, name)
      const odd = differs(f.c.shot.id, info, like)
      if (odd) throw new EditError("failed", `The trimmed or faded ${f.c.shot.id} didn't come out like the rendered clips.\n${odd}`)
      // The original is no longer needed in memory.
      await ffmpeg.deleteFile(names.get(f.c)!).catch(() => {})
      names.set(f.c, name)
      infos.set(f.c, info!)
      const what = [
        f.seconds !== undefined && `trimmed ${f.info.duration.toFixed(2)} → ${info!.duration.toFixed(2)} s`,
        f.fadeIn && "fade in",
        f.fadeOut && "fade out",
      ].filter(Boolean)
      notes.push(`${f.c.shot.id}: ${what.join(", ")} (re-encoded)`)
    }

    // 5. The concat list. Every entry ends at its own video length: a data
    //    stream that runs longer than the video (the reference clips carry
    //    one of about 749 s) would otherwise leave a long gap after it.
    const lines: string[] = []
    let total = 0
    for (const p of parts) {
      const info = infos.get(p)!
      lines.push(`file '${names.get(p)}'`, `outpoint ${info.duration.toFixed(6)}`)
      total += info.duration
    }
    await ffmpeg.writeFile("list.txt", lines.join("\n"))
    written.push("list.txt")

    // 6. Join: one video and one audio stream, copied as they are.
    onStage({ stage: "joining", fraction: 0 })
    await runFFmpeg(
      ffmpeg,
      [
        "-hide_banner", "-f", "concat", "-safe", "0", "-i", "list.txt",
        "-map", "0:v:0", ...(like.audio ? ["-map", "0:a:0"] : []),
        "-c", "copy", "-movflags", "+faststart", "film.mp4",
      ],
      (line) => {
        const t = logTime(line)
        if (t !== undefined && total > 0) onStage({ stage: "joining", fraction: Math.min(1, t / total) })
      },
    )
    written.push("film.mp4")
    const data = await ffmpeg.readFile("film.mp4")
    return { blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: "video/mp4" }), seconds: total, notes }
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
      throw new EditError("permission", "The film folder needs to be allowed again before the film can be saved.")
    if (name === "QuotaExceededError") throw new EditError("failed", "The disk is full, so the film couldn't be saved.")
    throw new EditError("failed", `Couldn't save the film: ${err instanceof Error ? err.message : String(err)}`)
  }
  return path
}
