import { loadFFmpeg, runFFmpeg } from "@/lib/ffmpeg"
import type { JobStatus, RenderRequest } from "@/lib/renderService"

/*
 * Demo mode: a stand-in for the render service that never leaves the browser
 * and never costs anything (Settings, "Demo mode"). It answers the same calls
 * as lib/renderService.ts, so the whole flow (queue, review, redo, takes,
 * Stitch) runs unchanged for a recording or a walkthrough.
 *
 * The clip is honest about where it came from:
 * - "replay": a clip already in the story's folder for this shot (an earlier
 *   real render), copied into memory so saving over it is safe.
 * - "still": no earlier clip, so the shot's first frame is held for the
 *   planned length, with its voice line, made with ffmpeg.wasm.
 *
 * Jobs live in memory only. After a reload a demo job is reported as failed,
 * and the shot can be rendered again.
 */

export const DEMO_PREFIX = "demo-"
/** How long a demo render takes, so the queue and the Stop button can be shown. */
const DEMO_SECONDS = 12

interface DemoJob {
  startedAt: number
  state: "running" | "done" | "stopped" | "failed"
  clip?: Blob
  source: "replay" | "still"
  error?: string
  stoppedAfter?: number
}

const jobs = new Map<string, DemoJob>()
/** ffmpeg runs one command at a time; demo stills wait their turn. */
let ffmpegQueue: Promise<unknown> = Promise.resolve()

export const isDemoJob = (jobId: string | undefined) => !!jobId?.startsWith(DEMO_PREFIX)

export function startDemoRender(req: RenderRequest & { fps: number; existing?: Blob }): JobStatus {
  const jobId = `${DEMO_PREFIX}${req.shotId}-${Date.now()}`
  const job: DemoJob = { startedAt: Date.now(), state: "running", source: req.existing ? "replay" : "still" }
  jobs.set(jobId, job)
  if (req.existing) {
    job.clip = req.existing
  } else {
    const run = ffmpegQueue.then(() => stillClip(jobId, req))
    ffmpegQueue = run.catch(() => {})
    run
      .then((clip) => {
        job.clip = clip
      })
      .catch((err) => {
        job.state = "failed"
        job.error = `Demo clip couldn't be made: ${err instanceof Error ? err.message : String(err)}`
      })
  }
  return { job_id: jobId, state: "running", seconds: 0, cost_usd: 0, gpu: "demo" }
}

export function demoStatus(jobId: string): JobStatus {
  const job = jobs.get(jobId)
  if (!job) return { job_id: jobId, state: "failed", error: "Demo render lost when the page reloaded. Render it again." }
  const seconds = (job.stoppedAfter ?? Date.now() - job.startedAt) / 1000
  if (job.state === "running" && seconds >= DEMO_SECONDS && job.clip) job.state = "done"
  return { job_id: jobId, state: job.state, seconds, cost_usd: 0, gpu: "demo", error: job.error }
}

export function demoVideo(jobId: string): Blob {
  const clip = jobs.get(jobId)?.clip
  if (!clip) throw new Error("Demo clip isn't ready.")
  return clip
}

/** Where the finished clip came from, for the step's note. */
export function demoSource(jobId: string): "replay" | "still" | undefined {
  return jobs.get(jobId)?.source
}

export function cancelDemo(jobId: string): JobStatus {
  const job = jobs.get(jobId)
  if (job && job.state === "running") {
    job.state = "stopped"
    job.stoppedAfter = Date.now() - job.startedAt
  }
  return demoStatus(jobId)
}

/** The first frame held for the planned length, with the voice line (or silence). */
async function stillClip(jobId: string, req: RenderRequest & { fps: number }): Promise<Blob> {
  const ffmpeg = await loadFFmpeg()
  const seconds = Math.max(1, req.numFrames / req.fps)
  const ext = (name: string, fallback: string) => name.split(".").pop()?.toLowerCase() || fallback
  const image = `${jobId}.${ext(req.image.name, "png")}`
  const audio = req.audio ? `${jobId}-voice.${ext(req.audio.name, "wav")}` : null
  const out = `${jobId}.mp4`
  await ffmpeg.writeFile(image, new Uint8Array(await req.image.arrayBuffer()))
  if (audio && req.audio) await ffmpeg.writeFile(audio, new Uint8Array(await req.audio.arrayBuffer()))
  const sound = audio ? ["-i", audio] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
  try {
    await runFFmpeg(ffmpeg, [
      "-loop", "1", "-framerate", String(req.fps), "-i", image,
      ...sound,
      "-filter_complex",
      `[0:v]scale=${req.width}:${req.height}:force_original_aspect_ratio=increase,crop=${req.width}:${req.height},setsar=1,format=yuv420p[v];` +
        `[1:a]aresample=48000,apad[a]`,
      "-map", "[v]", "-map", "[a]",
      "-t", seconds.toFixed(3),
      "-r", String(req.fps),
      "-c:v", "libx264", "-preset", "ultrafast", "-tune", "stillimage",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      out,
    ])
    const data = (await ffmpeg.readFile(out)) as Uint8Array
    return new Blob([data.slice()], { type: "video/mp4" })
  } finally {
    for (const name of [image, audio, out]) if (name) await ffmpeg.deleteFile(name).catch(() => {})
  }
}
