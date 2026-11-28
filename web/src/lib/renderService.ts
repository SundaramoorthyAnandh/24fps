/*
 * Client for the render service on Modal (backend/ltx_render.py, `api`).
 * Every call sends the private render token. The service URL and token come
 * from Settings, which start from VITE_RENDER_URL and VITE_RENDER_TOKEN in
 * web/.env.local (never committed).
 */

export type JobState = "running" | "done" | "failed" | "stopped"

export interface JobStatus {
  job_id: string
  state: JobState
  /** GPU seconds so far (running) or in total (finished). */
  seconds?: number
  cost_usd?: number
  gpu?: string
  error?: string
}

export interface RenderRequest {
  shotId: string
  image: File
  audio?: File
  /** A sheet of the characters whose faces are seen in this shot. */
  reference?: File
  prompt: string
  width: number
  height: number
  numFrames: number
  seed?: number
  steps?: number
}

export class RenderServiceError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export interface ServiceConfig {
  url: string
  token: string
}

async function call(cfg: ServiceConfig, path: string, init: RequestInit = {}): Promise<Response> {
  if (!cfg.url || !cfg.token) throw new RenderServiceError("The render service isn't set up. Add its URL and token in Settings.", 0)
  let res: Response
  try {
    res = await fetch(cfg.url.replace(/\/$/, "") + path, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${cfg.token}` },
    })
  } catch {
    throw new RenderServiceError("Couldn't reach the render service. Check the URL and your connection.", 0)
  }
  if (res.status === 401) throw new RenderServiceError("The render token was refused. Check it in Settings.", 401)
  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = (await res.json()).detail ?? detail
    } catch {
      /* not JSON */
    }
    throw new RenderServiceError(`Render service: ${detail}`, res.status)
  }
  return res
}

export async function startRender(cfg: ServiceConfig, req: RenderRequest): Promise<JobStatus> {
  const form = new FormData()
  form.append("image", req.image, req.image.name)
  if (req.audio) form.append("audio", req.audio, req.audio.name)
  if (req.reference) form.append("reference", req.reference, req.reference.name)
  form.append("prompt", req.prompt)
  form.append("width", String(req.width))
  form.append("height", String(req.height))
  form.append("num_frames", String(req.numFrames))
  form.append("shot_id", req.shotId)
  form.append("seed", String(req.seed ?? 42))
  if (req.steps) form.append("steps", String(req.steps))
  return (await call(cfg, "/renders", { method: "POST", body: form })).json()
}

export async function renderStatus(cfg: ServiceConfig, jobId: string): Promise<JobStatus> {
  return (await call(cfg, `/renders/${encodeURIComponent(jobId)}`)).json()
}

export async function renderVideo(cfg: ServiceConfig, jobId: string): Promise<Blob> {
  return (await call(cfg, `/renders/${encodeURIComponent(jobId)}/video`)).blob()
}

export async function cancelRender(cfg: ServiceConfig, jobId: string): Promise<JobStatus> {
  return (await call(cfg, `/renders/${encodeURIComponent(jobId)}/cancel`, { method: "POST" })).json()
}

/** Check the URL and token: an unknown job gives 404 when the token is right, 401 when it isn't. */
export async function testService(cfg: ServiceConfig): Promise<"ok" | string> {
  try {
    await call(cfg, "/renders/connection-test")
    return "ok"
  } catch (err) {
    if (err instanceof RenderServiceError && err.status === 404) return "ok"
    return err instanceof Error ? err.message : String(err)
  }
}

/** H200 price per second (modal.com/pricing, 2026-11-28), for the cost-so-far estimate while running. */
/*
 * The renders we have actually timed on an H200. 1344x576 took about 90 s
 * for $0.11; 1920x832, twice the pixels, took 113 s for $0.14. Loading the
 * model dominates, so cost rises far more slowly than resolution. Only
 * these two sizes are measured; the others are a comparison, not a figure.
 */
export const MEASURED_RENDERS = [
  { width: 1344, height: 576, dollars: 0.11, seconds: 90 },
  { width: 1920, height: 832, dollars: 0.14, seconds: 113 },
]

/**
 * An honest estimate: the measured figure where we have one, a comparison
 * where we don't. Twice the pixels cost only a quarter more time, because
 * loading the model dominates, so we never scale cost by pixel count.
 */
/** What one render is likely to cost, for the spending cap to check against. */
export function estimatedDollars(width: number, height: number): number {
  const measured = MEASURED_RENDERS.find((m) => m.width === width && m.height === height)
  if (measured) return measured.dollars
  // Never scale by pixel count: cost rises far more slowly than resolution.
  // Take the dearest measured render as the floor.
  return MEASURED_RENDERS[MEASURED_RENDERS.length - 1].dollars
}

export function costEstimate(width: number, height: number): string {
  const measured = MEASURED_RENDERS.find((m) => m.width === width && m.height === height)
  if (measured) return `about $${measured.dollars.toFixed(2)}`
  const biggest = MEASURED_RENDERS[MEASURED_RENDERS.length - 1]
  const times = (width * height) / (biggest.width * biggest.height)
  return `over $${biggest.dollars.toFixed(2)} · ${times.toFixed(1)}× the pixels we measured`
}

export const GPU_PRICE_PER_SECOND = 0.001261
