// Builds a COPY of the Sintel story folder for testing the Stitch step,
// without rendering anything (renders cost real money). Your real story
// folders are only read, never changed.
//
//   node scripts/make-stitch-test-story.mjs [options]
//
//   --source <dir>   the Sintel story folder (default D:\24fps\Entire short films\Sintel)
//   --clips <dir>    ready-made clips named S01_SH01.mp4 … (default <source>\reference\per-shot)
//   --dest <dir>     where the test story goes (default D:\24fps\test-stories\sintel-stitch-test)
//   --replace        replace an earlier test story at --dest (only one this script made)
//   --all            approve every clip (default: S01_SH07 waits for review and
//                    S01_SH09's clip is missing, so the list shows both kinds of "left out")
//   --odd <clip>     put a clip of another size in as S01_SH05 (to test the size check)
//   --plan <id=s>    plan a shot shorter than its clip, e.g. --plan S01_SH03=1.0, so
//                    Stitch has to trim it (may be given more than once)
//
// Then in the app: New story, pick the --dest folder, allow reading and saving,
// and go to Scenes.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { sintelProject } from "../src/data/sintel.ts"

const MARKER = ".24fps-test-story"
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : fallback
}
const source = path.resolve(opt("--source", "D:\\24fps\\Entire short films\\Sintel"))
const clips = path.resolve(opt("--clips", path.join(source, "reference", "per-shot")))
const dest = path.resolve(opt("--dest", "D:\\24fps\\test-stories\\sintel-stitch-test"))
const odd = opt("--odd")
const all = args.includes("--all")
const planned = Object.fromEntries(
  args.flatMap((a, i) => (a === "--plan" ? [args[i + 1].split("=")] : [])).map(([id, s]) => [id, Number(s)]),
)

if (dest === source || dest.startsWith(source + path.sep)) throw new Error("--dest must be outside the real story folder.")
if (existsSync(dest)) {
  if (!args.includes("--replace")) throw new Error(`${dest} already exists. Pass --replace to make it again.`)
  // Only ever delete a folder this script made.
  if (!existsSync(path.join(dest, MARKER))) throw new Error(`${dest} wasn't made by this script, so it is left alone.`)
  rmSync(dest, { recursive: true })
}
mkdirSync(dest, { recursive: true })
writeFileSync(path.join(dest, MARKER), "Test copy made by web/scripts/make-stitch-test-story.mjs. Safe to delete.\n")

// The inputs, copied as they are.
for (const name of ["Shot-Planner_Sintel.pdf", "shot-images", "voice-lines", "character-references"]) {
  const from = path.join(source, name)
  if (existsSync(from)) cpSync(from, path.join(dest, name), { recursive: true })
}

const unapproved = all ? [] : ["S01_SH07"]
const missing = all ? [] : ["S01_SH09"]
const at = new Date().toISOString()
const done = (note) => ({ state: "done", note })

const shots = sintelProject.shots.map((shot) => {
  if (shot.recipeType === "black") return shot // no clip: made at the edit
  const scene = `scene-${shot.sceneId.replace(/^S/, "")}`
  const clip = `outputs/${scene}/${shot.id}.mp4`
  const from = odd && shot.id === "S01_SH05" ? path.resolve(odd) : path.join(clips, `${shot.id}.mp4`)
  if (!missing.includes(shot.id)) {
    mkdirSync(path.join(dest, "outputs", scene), { recursive: true })
    copyFileSync(from, path.join(dest, clip))
  }
  const waiting = unapproved.includes(shot.id)
  return {
    ...shot,
    ...(planned[shot.id] ? { seconds: planned[shot.id] } : {}),
    clip,
    take: 1,
    takes: [{ n: 1, path: clip, seed: 42, at }],
    steps: {
      ask: done("Answered"),
      recipe: done("Approved"),
      render: done("test clip"),
      review: waiting ? { state: "waiting", note: "Your call" } : done("Approved"),
      save: waiting ? { state: "idle" } : done(scene),
    },
  }
})

// kind "real": the app keeps it (a run.json without it is replaced by the built-in sample).
const run = {
  version: 1,
  savedAt: at,
  project: { ...sintelProject, title: "Sintel stitch test", shots },
  costs: [],
  renderJobs: {},
  kind: "real",
}
mkdirSync(path.join(dest, "outputs", ".24fps"), { recursive: true })
writeFileSync(path.join(dest, "outputs", ".24fps", "run.json"), JSON.stringify(run, null, 2))

console.log(`Test story ready: ${dest}`)
console.log(`Approved: ${shots.filter((s) => s.steps.review.state === "done" && s.clip).map((s) => s.id).join(", ")}`)
if (unapproved.length) console.log(`Waiting for review: ${unapproved.join(", ")}`)
if (missing.length) console.log(`Clip missing on purpose: ${missing.join(", ")}`)
for (const [id, s] of Object.entries(planned)) console.log(`${id} planned at ${s} s (Stitch should trim it)`)
if (odd) console.log(`S01_SH05 is ${odd} (a different size, so Stitch should refuse it)`)
