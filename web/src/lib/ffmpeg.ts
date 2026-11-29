import type { FFmpeg } from "@ffmpeg/ffmpeg"

/*
 * ffmpeg.wasm for the edit (docs/flow.md, "The edit"). Runs in the browser,
 * not on Modal.
 *
 * - Single-thread core (@ffmpeg/core, pinned): no SharedArrayBuffer and no
 *   special HTTP headers.
 * - Lazy: nothing about ffmpeg is downloaded until load() is called, which
 *   the app only does when the person presses Stitch.
 * - Self-hosted: the core is served by our own app from /ffmpeg/
 *   (scripts/copy-ffmpeg-core.mjs copies it there), never from a CDN.
 */

const CORE_JS = "/ffmpeg/ffmpeg-core.js"
const CORE_WASM = "/ffmpeg/ffmpeg-core.wasm"

/** A problem with a message the person can act on. */
export class EditError extends Error {
  kind: "load" | "memory" | "cancelled" | "failed" | "permission" | "mismatch"
  constructor(kind: EditError["kind"], message: string) {
    super(message)
    this.kind = kind
  }
}

let instance: FFmpeg | null = null
let loading: Promise<FFmpeg> | null = null
/** The instance still loading, so a cancel during the load can stop it too. */
let pending: FFmpeg | null = null

/**
 * The core is fetched into a blob URL first: the worker then imports it
 * without going through Vite's dev server transforms, which refuse to
 * import files from /public as modules.
 */
async function blobUrl(url: string, type: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type }))
}

/** Load ffmpeg once; later calls get the same instance. */
export function loadFFmpeg(): Promise<FFmpeg> {
  if (instance) return Promise.resolve(instance)
  loading ??= (async () => {
    try {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg")
      const ffmpeg = new FFmpeg()
      pending = ffmpeg
      await ffmpeg.load({
        coreURL: await blobUrl(CORE_JS, "text/javascript"),
        wasmURL: await blobUrl(CORE_WASM, "application/wasm"),
      })
      instance = ffmpeg
      return ffmpeg
    } catch (err) {
      throw asEditError(err, "load")
    } finally {
      loading = null
      pending = null
    }
  })()
  return loading
}

/**
 * Cancel whatever ffmpeg is doing now. The worker is killed, which is the
 * only way to stop a running command; the next loadFFmpeg() starts afresh
 * (the core is cached by the browser, so that is quick).
 */
export function cancelFFmpeg(): void {
  instance?.terminate()
  pending?.terminate()
  instance = null
}

export function isMemoryError(err: unknown): boolean {
  const text = String(err instanceof Error ? err.message : err)
  return err instanceof RangeError || /out of memory|memory access out of bounds|Cannot enlarge memory|allocation failed/i.test(text)
}

export function asEditError(err: unknown, during: "load" | "run"): EditError {
  if (err instanceof EditError) return err
  const text = err instanceof Error ? err.message : String(err)
  if (/terminate/i.test(text)) return new EditError("cancelled", "Cancelled.")
  if (isMemoryError(err))
    return new EditError(
      "memory",
      "The browser ran out of memory for this film. Close other tabs and try again, or stitch fewer clips at once.",
    )
  if (during === "load")
    return new EditError(
      "load",
      `ffmpeg couldn't load (${text}). Check that npm run dev copied the core into public/ffmpeg/, then reload the page.`,
    )
  return new EditError("failed", text)
}

/**
 * Run one ffmpeg command. Every log line is passed to onLog; a non-zero exit
 * throws with the last lines of the log, which say what went wrong.
 */
export async function runFFmpeg(ffmpeg: FFmpeg, args: string[], onLog?: (line: string) => void): Promise<void> {
  const lines: string[] = []
  const listener = ({ message }: { message: string }) => {
    lines.push(message)
    if (lines.length > 40) lines.shift()
    onLog?.(message)
  }
  ffmpeg.on("log", listener)
  try {
    const code = await ffmpeg.exec(args)
    if (code !== 0) throw new EditError("failed", `ffmpeg stopped with code ${code}: ${lines.slice(-6).join(" | ")}`)
  } catch (err) {
    throw asEditError(err, "run")
  } finally {
    ffmpeg.off("log", listener)
  }
}

/** Seconds from an ffmpeg progress line ("time=00:00:03.45"), if it has one. */
export function logTime(line: string): number | undefined {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined
}
