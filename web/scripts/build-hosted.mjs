/*
 * The build for the hosted copy of the app (docs/flow.md, decision 59).
 *
 * Vite bakes every VITE_* value into the JavaScript it ships, so a plain
 * `npm run build` would publish the render token from .env.local to everyone
 * who opens the page. This build blanks those two values first: a shell
 * variable that already exists beats any .env file, so .env.local cannot put
 * the token back.
 *
 * The hosted app is served by the render service itself, so it reads the
 * service's address from the page's own address (web/src/store/settings.ts).
 * Each person pastes the token once in Settings -> Render service, where it
 * stays in their browser only.
 */
import { spawnSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "..")

const result = spawnSync("npx", ["vite", "build"], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, VITE_RENDER_TOKEN: "", VITE_RENDER_URL: "" },
})

if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)

// The stamp the deploy looks for. Without it `modal deploy` refuses to ship
// the folder, so a plain `npm run build` can never be published by mistake.
writeFileSync(
  path.join(root, "dist", "hosted-build.json"),
  `${JSON.stringify({ builtAt: new Date().toISOString(), tokenBakedIn: false }, null, 2)}\n`,
)
