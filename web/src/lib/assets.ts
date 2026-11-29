/*
 * Sorting a story folder's files into script, characters, shot images and
 * voice lines (docs/flow.md, screen 2).
 *
 * Two layouts are accepted, because our own samples use the first: the shot
 * id in the file name (`shot-images/S01_SH01.png`), or a folder per scene and
 * shot (`images/scene-01/shot-01/frame.png`). Anything LTX-2.5 can open
 * counts; ffmpeg converts the rest on the way in.
 */

export const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff", "avif"]
export const AUDIO_EXT = ["mp3", "wav", "m4a", "aac", "flac", "ogg", "opus"]

export type AssetKind = "script" | "character" | "image" | "voice" | "other"

export interface Asset {
  path: string
  name: string
  kind: AssetKind
  ext: string
}

export interface AssetIndex {
  all: Asset[]
  scripts: Asset[]
  characters: Asset[]
  images: Asset[]
  voices: Asset[]
  other: Asset[]
}

const extOf = (path: string) => (path.split(".").pop() ?? "").toLowerCase()
const flatten = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "")

function kindOf(path: string): AssetKind {
  const ext = extOf(path)
  const folders = flatten(path.split("/").slice(0, -1).join("/"))
  if (ext === "pdf") return "script"
  if (IMAGE_EXT.includes(ext)) return folders.includes("character") ? "character" : "image"
  if (AUDIO_EXT.includes(ext)) return "voice"
  return "other"
}

export function indexAssets(paths: string[]): AssetIndex {
  const all = paths.map((path) => ({ path, name: path.split("/").pop() ?? path, kind: kindOf(path), ext: extOf(path) }))
  return {
    all,
    scripts: all.filter((a) => a.kind === "script"),
    characters: all.filter((a) => a.kind === "character"),
    images: all.filter((a) => a.kind === "image"),
    voices: all.filter((a) => a.kind === "voice"),
    other: all.filter((a) => a.kind === "other"),
  }
}

/** The scene and shot numbers in an id like "S01_SH10", or null. */
export function shotNumbers(shotId: string): { scene: number; shot: number } | null {
  const m = /s(\d+)[^0-9]*sh(\d+)/i.exec(shotId)
  return m ? { scene: Number(m[1]), shot: Number(m[2]) } : null
}

/** Does this file belong to this shot, under either layout? */
export function matchesShot(path: string, shotId: string): boolean {
  const n = shotNumbers(shotId)
  if (!n) return false
  const flat = flatten(path)
  const pairs = [`s${n.scene}sh${n.shot}`, `s${pad(n.scene)}sh${pad(n.shot)}`]
  if (pairs.some((p) => flat.includes(p))) return true
  const scene = [`scene${n.scene}`, `scene${pad(n.scene)}`].some((s) => flat.includes(s))
  const shot = [`shot${n.shot}`, `shot${pad(n.shot)}`].some((s) => flat.includes(s))
  return scene && shot
}

const pad = (n: number) => String(n).padStart(2, "0")

/** Every asset of one kind belonging to a shot. */
export function assetsForShot(index: AssetIndex, shotId: string, kind: "image" | "voice"): Asset[] {
  const pool = kind === "image" ? index.images : index.voices
  return pool.filter((a) => matchesShot(a.path, shotId))
}

/** Names of the characters, taken from their picture file names. */
export function characterNames(index: AssetIndex): string[] {
  const names = index.characters.map((a) => a.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim())
  return [...new Set(names)].sort()
}

/**
 * Files nobody means as input: dot files (.DS_Store, .gitkeep), anything in a
 * hidden folder, and formats the model can't use. They are not listed by
 * default and never named to the agent (docs/flow.md, decision 56).
 */
export function isClutter(asset: Asset): boolean {
  return asset.kind === "other" || asset.path.split("/").some((part) => part.startsWith("."))
}

/** The scene a file belongs to, from its name or folders ("S01"), or null. */
export function sceneOf(path: string): string | null {
  const flat = path.toLowerCase().replace(/[^a-z0-9]/g, "")
  const n = shotNumbers(path)
  if (n) return `S${String(n.scene).padStart(2, "0")}`
  const m = /scene0*(\d+)/.exec(flat)
  return m ? `S${m[1].padStart(2, "0")}` : null
}
