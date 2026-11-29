import { cancelFFmpeg, EditError, loadFFmpeg, logTime, runFFmpeg } from "@/lib/ffmpeg"

/*
 * Phase 1 check (dev only, /ffmpeg-test.html): prove ffmpeg.wasm can load
 * lazily from our own server and join clips with the concat demuxer and
 * -c copy, before any of it is wired into the app.
 */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const files = $<HTMLInputElement>("files")
const joinBtn = $<HTMLButtonElement>("join")
const selfBtn = $<HTMLButtonElement>("selftest")
const cancelBtn = $<HTMLButtonElement>("cancel")
const status = $("status")
const progress = $<HTMLProgressElement>("progress")
const log = $("log")
const result = $("result")

const write = (line: string) => {
  log.textContent += line + "\n"
  log.scrollTop = log.scrollHeight
}

files.addEventListener("change", () => {
  joinBtn.disabled = (files.files?.length ?? 0) < 2
})

function busy(on: boolean) {
  joinBtn.disabled = on || (files.files?.length ?? 0) < 2
  selfBtn.disabled = on
  cancelBtn.disabled = !on
}

/** Stream lines ffmpeg prints for an input, e.g. "Stream #0:0: Video: h264 (High) ... 1920x818 ... 24 fps". */
function streamLines(lines: string[]): string[] {
  return lines.filter((l) => /Stream #|Duration:/.test(l)).map((l) => l.trim())
}

async function join(inputs: { name: string; data: Uint8Array }[]) {
  busy(true)
  log.textContent = ""
  result.textContent = ""
  progress.value = 0
  const started = performance.now()
  try {
    status.textContent = "Loading ffmpeg…"
    const ffmpeg = await loadFFmpeg()
    write(`ffmpeg loaded in ${((performance.now() - started) / 1000).toFixed(1)} s`)

    for (const input of inputs) await ffmpeg.writeFile(input.name, input.data)

    // What each clip is: concat with -c copy needs the same codec, size,
    // fps and audio layout in all of them.
    let total = 0
    for (const input of inputs) {
      const lines: string[] = []
      const capture = ({ message }: { message: string }) => lines.push(message)
      ffmpeg.on("log", capture)
      // No output file, so ffmpeg exits non-zero after printing the info; that's expected.
      await ffmpeg.exec(["-hide_banner", "-i", input.name])
      ffmpeg.off("log", capture)
      write(`${input.name}:\n  ${streamLines(lines).join("\n  ")}`)
      const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(lines.join("\n"))
      if (d) total += Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])
    }

    const list = inputs.map((i) => `file '${i.name}'`).join("\n")
    await ffmpeg.writeFile("list.txt", list)
    status.textContent = "Joining…"
    await runFFmpeg(
      ffmpeg,
      ["-hide_banner", "-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "-movflags", "+faststart", "joined.mp4"],
      (line) => {
        const t = logTime(line)
        if (t !== undefined && total > 0) progress.value = Math.min(1, t / total)
        if (/error|invalid|non-monoton/i.test(line)) write(line)
      },
    )
    const out = await ffmpeg.readFile("joined.mp4")
    progress.value = 1
    for (const input of inputs) await ffmpeg.deleteFile(input.name)
    await ffmpeg.deleteFile("list.txt")
    await ffmpeg.deleteFile("joined.mp4")

    const blob = new Blob([out as Uint8Array<ArrayBuffer>], { type: "video/mp4" })
    const url = URL.createObjectURL(blob)
    const secs = ((performance.now() - started) / 1000).toFixed(1)
    status.textContent = `Done in ${secs} s: ${(blob.size / 1e6).toFixed(1)} MB, inputs add up to ${total.toFixed(2)} s`
    write(status.textContent)
    result.innerHTML = `<a href="${url}" download="joined.mp4">Download joined.mp4</a><video src="${url}" controls></video>`
  } catch (err) {
    const message = err instanceof EditError ? `${err.kind}: ${err.message}` : String(err)
    status.textContent = message
    write(message)
  } finally {
    busy(false)
  }
}

joinBtn.addEventListener("click", async () => {
  const picked = Array.from(files.files ?? [])
  const inputs = await Promise.all(
    picked.map(async (f, i) => ({ name: `in${i}.mp4`, data: new Uint8Array(await f.arrayBuffer()) })),
  )
  write(`Order: ${picked.map((f) => f.name).join(", ")}`)
  await join(inputs)
})

/**
 * Makes two 2-second H.264 High / AAC stereo 48 kHz clips with ffmpeg itself,
 * then joins them: checks the whole path without needing any files.
 */
selfBtn.addEventListener("click", async () => {
  busy(true)
  log.textContent = ""
  try {
    status.textContent = "Loading ffmpeg…"
    const ffmpeg = await loadFFmpeg()
    const inputs: { name: string; data: Uint8Array }[] = []
    for (const [i, colour] of ["red", "blue"].entries()) {
      status.textContent = `Making test clip ${i + 1}…`
      const name = `test${i}.mp4`
      await runFFmpeg(ffmpeg, [
        "-hide_banner",
        "-filter_complex",
        `color=c=${colour}:s=640x272:r=24:d=2,format=yuv420p[v];sine=f=${440 * (i + 1)}:d=2:r=48000,aformat=channel_layouts=stereo[a]`,
        "-map", "[v]", "-map", "[a]",
        "-c:v", "libx264", "-profile:v", "high", "-preset", "ultrafast",
        "-c:a", "aac", "-ar", "48000", "-ac", "2",
        name,
      ])
      inputs.push({ name, data: (await ffmpeg.readFile(name)) as Uint8Array })
      await ffmpeg.deleteFile(name)
    }
    await join(inputs)
  } catch (err) {
    status.textContent = String(err instanceof Error ? err.message : err)
    busy(false)
  }
})

cancelBtn.addEventListener("click", () => {
  cancelFFmpeg()
  status.textContent = "Cancelled. ffmpeg will load again on the next click."
  write("Cancelled by you.")
  busy(false)
})
