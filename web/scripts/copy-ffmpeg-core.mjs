// Copies the single-thread ffmpeg.wasm core (@ffmpeg/core, pinned in
// package.json) into public/ffmpeg/, so the app serves it itself instead of
// loading it from a CDN. The .wasm is about 31 MB, so the copy is git-ignored
// and made again before every `npm run dev` and `npm run build`.
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")
const from = path.join(root, "node_modules", "@ffmpeg", "core", "dist", "esm")
const to = path.join(root, "public", "ffmpeg")

mkdirSync(to, { recursive: true })
for (const name of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) {
  const src = path.join(from, name)
  const dest = path.join(to, name)
  if (!existsSync(src)) throw new Error(`${src} is missing. Run npm install first.`)
  // Skip an identical copy so a dev restart stays quick.
  if (existsSync(dest) && statSync(dest).size === statSync(src).size && statSync(dest).mtimeMs >= statSync(src).mtimeMs) continue
  copyFileSync(src, dest)
}
