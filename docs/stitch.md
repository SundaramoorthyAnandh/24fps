# Stitch: the edit step (Junior 1)

Everything built on branch `feature/stitch`: what it does, how it works, how
to check every part of it in the browser, what was measured, and what is not
done. The short design summary lives in [flow.md, "The edit"](flow.md#the-edit-built-2026-11-29).

Status on 2026-11-29: all eight requirements built, committed locally on
`feature/stitch`, **not pushed**.

## Contents

1. [What it does](#what-it-does)
2. [Requirements and where each one stands](#requirements-and-where-each-one-stands)
3. [How it works](#how-it-works)
4. [What we found in the code](#what-we-found-in-the-code)
5. [Files](#files)
6. [How to check it](#how-to-check-it)
7. [Measured results](#measured-results)
8. [Not done, and known limits](#not-done-and-known-limits)
9. [Git: what was done, and pushing later](#git-what-was-done-and-pushing-later)
10. [Rules we kept](#rules-we-kept)

## What it does

There was no finished film, only one clip per shot. The Scenes screen now has
a **Film** row with a **Stitch** button. Stitch:

1. Lists every shot in script order: in the film, a black clip, or left out
   and why. Nothing runs until the person confirms.
2. Loads ffmpeg.wasm (first time only), in the browser.
3. Checks every clip has the same size, fps, codec and sound, or refuses and
   names the odd ones.
4. Makes a black clip for each black shot, with its voice line.
5. Cuts clips that are longer than planned, and fades the shots the planner
   fades.
6. Joins everything without re-encoding (`-c copy`).
7. Saves `outputs/film/<story>_film_<date>_<time>.mp4` and plays it.

## Requirements and where each one stands

| # | Requirement | State | Checked how |
|---|---|---|---|
| 1 | Stitch button, disabled until 2+ clips approved, with a tooltip | Done | Browser: "Approve at least 2 clips to stitch a film (1 approved so far)." |
| 2 | Show which shots go in, in order, and which are skipped, before stitching | Done | Browser: list with "In the film", "Left out: Not approved / Not rendered / Clip missing" |
| 3 | Same width, height, fps, or refuse naming the odd clips | Done (also codec, pixel format, sound) | Browser: a 320×240 clip among 640×272 ones was refused and named |
| 4 | concat + `-c copy`, progress, cancel, save to `outputs/film/`, play in app | Done | Browser: film saved, played to the end; cancel during load; second stitch kept the first film |
| 5 | Clear errors: ffmpeg won't load, out of memory, folder permission lost | Done | Permission message checked in the browser; load and memory messages are in code, not forced in a test |
| 6 | Black shots with the voice line, encoded exactly like the rendered clips | Done | Real Sintel clips: 0 decode errors, exact frame count, Chrome plays through, the black part measures pure black |
| 7 | Trim each clip to its planned length | Done, by re-encoding only those clips | `-c copy` trim measured as not exact (see below); re-encoded trim gives exact frames |
| 8 | Fades (stretch): SH01 in, SH11 out, only those clips re-encoded | Done | Real clips: brightness ramps from 0 at the fade-ins and to ~0 at SH11's end; 540 of 540 frames, 0 decode errors |

## How it works

### Where it lives

- **Button:** the Film row on the Scenes screen ([Scenes.tsx](../web/src/screens/Scenes.tsx)).
  The Scenes screen covers the whole story; the Shots screen shows one scene,
  and the film spans scenes.
- **Dialog:** [StitchDialog.tsx](../web/src/components/StitchDialog.tsx): the
  list, the fade switches, progress, Cancel, errors, the player.
- **Logic:** [stitch.ts](../web/src/lib/stitch.ts): which shots go in, the
  checks, black clips, trims, fades, the join, saving.
- **ffmpeg:** [ffmpeg.ts](../web/src/lib/ffmpeg.ts): lazy load, run, cancel,
  error messages.

### Which shots go in

| The shot is… | In the film? | How the app knows |
|---|---|---|
| Approved, clip file there | Yes | `steps.review.state === "done"` and `shot.clip` set, and the file opens |
| Rendered, not approved | No: "Not approved" | `steps.review.state` is not `"done"` |
| Not rendered | No: "Not rendered" | No `shot.clip` |
| Approved but the file is gone | No: "Clip missing: <path>" | The file doesn't open |
| Black | Yes, as a black clip | `shot.recipeType === "black"` |

There is no separate "approved" field: approving a clip sets the review step
to done (`approveClip` in [store/run.ts](../web/src/store/run.ts)).

**Planned length** is `recipeLength(shot)` ([recipe.ts](../web/src/lib/recipe.ts)):
the planner's seconds, or the voice line's if it is longer. The render used
the same number, so a shot stretched to fit its voice keeps the whole line.

### ffmpeg.wasm setup

- `@ffmpeg/ffmpeg` **0.12.15** and `@ffmpeg/core` **0.12.10**, exact versions
  in `web/package.json`. The single-thread core: no SharedArrayBuffer, no
  COOP/COEP headers.
- **Self-hosted:** [copy-ffmpeg-core.mjs](../web/scripts/copy-ffmpeg-core.mjs)
  copies `ffmpeg-core.js` and `ffmpeg-core.wasm` (31 MB) into
  `web/public/ffmpeg/` before every `npm run dev` and `npm run build`
  (`predev` / `prebuild`). That folder is git-ignored.
- **Lazy:** nothing about ffmpeg downloads until Stitch is pressed (checked in
  the network log).
- **Vite gotcha:** `optimizeDeps.exclude: ['@ffmpeg/ffmpeg']` in
  [vite.config.ts](../web/vite.config.ts). Without it Vite pre-bundles the
  package and its worker is not found in dev.
- The core is fetched into a blob URL before loading, so the worker imports it
  without Vite's dev transforms getting in the way.

### The steps of one stitch

1. **Read** the approved clips into ffmpeg's memory.
2. **Check** each with ffprobe. All must share width, height, fps, codec,
   pixel format and sound (codec, rate, channels), or the stitch stops and
   names the odd clips.
3. **Black clips**: black frames of the planned length (whole frames), the
   voice line from the start and silence after it. Encoded like the first
   rendered clip: size, fps, pixel format, H.264 profile and level, colour
   tags, track timescale, AAC rate and channels. Re-read and compared before
   use.
4. **Trims and fades**: a clip longer than planned by more than half a frame
   is cut to the planned length; a faded shot gets a 1 s fade (a third of the
   shot if shorter). Only these clips are re-encoded, at CRF 16 with the same
   settings, and compared like the black clips. Sound is copied, or
   re-encoded only when it is cut. Fades are picture only.
5. **Join** with the concat demuxer and `-c copy`. Each entry ends at its own
   video length (`outpoint`).
6. **Save** to `outputs/film/<story>_film_<date>_<time>.mp4`. If that name
   exists, `-2`, `-3` … is added. Nothing is ever written over.

### Fades

The planner has no fade field. Fades are found in the shot's camera and "what
we see" text: "fade in", "fade out", "fades to black". For Sintel that gives
**S01_SH01 in, S01_SH11 out, and S02_SH01 in** ("Fade in on a vast, hazy…").
The lead's list had only the first two; the planner text has all three. Each
shows as a lit "Fade in" / "Fade out" switch in the dialog and can be switched
off or on per shot before stitching.

## What we found in the code

Things where the requirements and the code didn't line up, and what we did:

1. **flow.md said the edit runs on Modal.** It runs in the browser now; flow.md
   is updated (System table, team split, decisions 51–55).
2. **No "approved" field.** Approved = review step done + a clip. The sample
   data marks S01_SH01 approved with no clip, so the stitch also checks the
   file exists ("Clip missing").
3. **A run.json can be replaced by the sample.** With no `run.json`, or one
   without `"kind": "real"`, the app writes the built-in Sintel sample over
   it. The test story's `run.json` has `"kind": "real"`.
4. **Fades are only free text** in the planner (see above).
5. **The planned length isn't always `shot.seconds`** (S01_SH10: planner 2.9 s,
   voice 3.74 s). We use `recipeLength`.
6. **The clip format isn't set by our code**: the LTX pipeline writes the mp4.
   So nothing is hardcoded; the black clip copies what ffprobe reads from the
   real clips. The test clips are 1920×818 but our renders are 1920×832, so
   never mix test clips with real renders in one story.
7. **Black shots' save step differs** ("skipped" from the agent, "idle" in the
   sample); we only use `recipeType`.
8. **`writeFile` overwrites**; the film name is checked first.
9. **The reference clips carry a data stream about 749 s long** (probably
   chapters from the whole film). Without an `outpoint` per clip, the join
   would put a 12-minute gap after each one. Found while testing, fixed before
   any film was made with real clips.
10. **`-preset ultrafast` gives Constrained Baseline**, not High, whatever
    `-profile:v` says. The encoders use `veryfast`, which stays High.

## Files

| File | New or changed | What |
|---|---|---|
| `web/src/lib/stitch.ts` | New | Plan, checks, black clips, trims, fades, join, save |
| `web/src/lib/ffmpeg.ts` | New | Lazy load, run, cancel, errors |
| `web/src/components/StitchDialog.tsx` | New | The Stitch dialog |
| `web/src/screens/Scenes.tsx` | Changed | Film row and Stitch button |
| `web/src/lib/folder.ts` | Changed | `fileExists` (one small function) |
| `web/scripts/copy-ffmpeg-core.mjs` | New | Copies the core into `public/ffmpeg/` |
| `web/scripts/make-stitch-test-story.mjs` | New | Builds a test copy of a story folder |
| `web/ffmpeg-test.html`, `web/src/dev/ffmpegTest.ts` | New | Standalone join test page (dev only) |
| `web/package.json`, `package-lock.json` | Changed | Two pinned packages, `predev` / `prebuild` |
| `web/vite.config.ts` | Changed | `optimizeDeps.exclude` |
| `web/.gitignore` | Changed | `public/ffmpeg/` |
| `docs/flow.md`, `README.md` | Changed | "The edit" section, decisions 51–55 |
| `docs/stitch.md` | New | This file |

Not touched: `backend/`, any `.env*` file, any real story folder.

## How to check it

### Before you start

1. In a terminal, in `D:\24fps\24fps\web`, run `npm install` (only needed once
   after pulling this branch: it installs the two ffmpeg packages).
2. Run `npm run dev`. The first line should say it ran
   `scripts/copy-ffmpeg-core.mjs`. If the dev server was already running,
   stop it (Ctrl+C) and start it again.
3. Use Chrome. Open http://localhost:5173.

### A safe test story (no renders, no real folders touched)

The script copies your Sintel inputs and your ready-made clips into a new
folder and writes a hand-made `run.json` that marks them approved:

```powershell
cd D:\24fps\24fps\web
node scripts/make-stitch-test-story.mjs --replace --plan S01_SH03=1.0
```

It makes `D:\24fps\test-stories\sintel-stitch-test`. It only **reads**
`D:\24fps\Entire short films\Sintel`. In the copy:

- S01_SH07 waits for review (left out: "Not approved")
- S01_SH09's clip is missing on purpose (left out: "Clip missing")
- S01_SH12 is the black shot
- `--plan S01_SH03=1.0` plans S01_SH03 (no voice line) shorter than its clip,
  so it gets trimmed to exactly 1.0 s. (A shot whose voice line the app has
  measured as longer than its plan is cut to the voice's length instead.)

Other options: `--all` approves every clip; `--odd <clip>` puts a clip of
another size in as S01_SH05. `--replace` deletes and rebuilds the test folder,
**including films made in it**, and refuses to delete any folder the script
didn't make (it looks for its `.24fps-test-story` marker file).

Then in the app: **New story** → name it "Stitch test" → pick
`D:\24fps\test-stories\sintel-stitch-test` → allow reading and saving → go to
**Scenes**.

### Check 1: the button and its tooltip

- The Film row says "11 of 13 clips approved · saved to outputs/film/".
- To see it disabled: open a story with fewer than 2 approved clips (or a new
  story before any render). Hover the greyed Stitch button: "Approve at least
  2 clips to stitch a film (N approved so far)."

### Check 2: the list before stitching

Click **Stitch**. Expect, in order, S01_SH01 … S02_SH01 with:

- S01_SH07 "Left out: Not approved"
- S01_SH09 "Left out: Clip missing: outputs/scene-01/S01_SH09.mp4"
- S01_SH12 "Black, with S01_SH12_SHAMAN.mp3"
- "Fade in" lit on S01_SH01 and S02_SH01, "Fade out" lit on S01_SH11
- The button says **Stitch 11 shots**

"Go back" closes it with nothing done.

### Check 3: join, progress, save, play

Click **Stitch 11 shots**. The progress line goes: loading ffmpeg → reading
the clips (n of 10) → checking → making the black clips → trimming and fading
(n of 4) → joining → saving. The re-encoding step takes the longest (about a
minute and a half here).

When it's done:

- "Saved outputs/film/stitch-test_film_<date>_<time>.mp4"
- Notes: S01_SH12 black clip; S01_SH01 fade in; S01_SH03 trimmed; S01_SH11
  fade out; S02_SH01 fade in
- The film plays in the dialog. Look for: a fade up from black at the start;
  S01_SH03 ending after 1 s; S01_SH11 fading to black; about 3.8 s of black with
  the Shaman's line "A dangerous quest for a lone hunter"; the city fading in
- In File Explorer the film is in
  `D:\24fps\test-stories\sintel-stitch-test\outputs\film\`

### Check 4: nothing is overwritten

Close the dialog, click Stitch again and stitch again. There are now two films
in `outputs\film\`, with different times in their names. Clips in
`outputs\scene-01\` are unchanged (check their "Date modified").

### Check 5: cancel

Stitch again and press **Cancel** during "trimming and fading". The dialog goes
back to the list, nothing is saved, and stitching again works.

### Check 6: the size check

```powershell
node scripts/make-stitch-test-story.mjs --replace --odd "D:\24fps\Entire short films\Big Buck Bunny\reference\S01_SH01.mp4"
```

Reload the app (Chrome may ask to allow the folder: see check 7), Scenes →
Stitch → Stitch. It stops after "checking" with a message naming S01_SH05 and
its size against the others, and saves nothing.

### Check 7: folder permission lost

Reload the page (F5) and open the story again. If Chrome shows the folder
permission bar, ignore it and click Stitch: the dialog says "The story folder
needs to be allowed again…" with an **Allow the folder again** button. Click
it, allow, and the list appears.

### Check 8: the standalone ffmpeg test page

http://localhost:5173/ffmpeg-test.html (dev only, not in the built app):

- **Self-test** makes two 2 s clips with ffmpeg and joins them: red then blue.
- **Choose files**: pick two or more clips from
  `D:\24fps\Entire short films\Sintel\reference\per-shot\` (they join in name
  order), then **Join**. The log shows each clip's format.
- Open Chrome's DevTools (F12) → Network before the first click: nothing from
  `ffmpeg` loads until you click, and `ffmpeg-core.wasm` comes from
  `localhost:5173/ffmpeg/`, not a CDN.

### Checks for every phase

```powershell
cd D:\24fps\24fps\web
npx tsc -b
npm run build
```

Both pass on every commit of this branch. `npm run lint` shows only warnings
that were there before, none in the new files.

## Measured results

All in Chrome, single-thread ffmpeg.wasm, on the Sintel reference clips
(1920×818, 24 fps, H.264 High level 4.0, yuv420p bt709, timescale 1/12288,
AAC LC 48 kHz stereo).

| What | Result |
|---|---|
| Join of SH01, SH10, SH11 (trimmed to 5.0 s), black SH12, S02_SH01, with three fades | 540 of 540 expected frames, 0 decode errors, High 4.0 throughout, Chrome plays to the end with 0 corrupted frames |
| Black clip | 91 frames (3.79 s for a planned 3.8 s), voice over it, measures pure black |
| Fade-ins | Brightness 0 at the first frame, rising over 1 s |
| Fade-out | Brightness falls to about 2 (of 255) at SH11's last frame |
| `-c copy` trim with an outpoint | Not exact: 410 frames instead of 408, timestamps collide with the next clip |
| Re-encode speed | About 4.6 frames a second at 1920×818: about 26 s for a 5 s clip. The test above took 98 s, almost all of it re-encoding three clips |
| Join only (`-c copy`) | Under a second for a few clips |

The trade-off chosen for trims: exact length and clean timestamps, for one
high-quality re-encode (CRF 16) of only the clips that are too long or faded.
Clips that need nothing are copied untouched. For real renders the extra
length is at most 8 frames (0.33 s) per shot.

## Not done, and known limits

- **Not run end to end on real LTX renders.** Every test used the reference
  clips, so the rendered clips' own format (1920×832) hasn't been through a
  stitch. The code reads the format from the clips, so nothing is hardcoded.
- **The film isn't recorded in `run.json`**, and there is no cost report.
- **Out of memory and "ffmpeg won't load"** messages exist but weren't forced
  in a test.
- **Cancel** was tested during the ffmpeg load. During other steps it uses the
  same mechanism (the worker is stopped), but wasn't separately timed.
- **Fades come from the planner's words**, so a planner that words it
  differently ("dissolve to black") won't be caught; the switches cover that.
- **Sound isn't faded**, on purpose, so a voice line is never cut into.
- **Different sizes are refused, not scaled** (the lead said to start with
  refusing).
- **Speed.** Re-encoding is slow in a browser. A whole film where every shot
  needs a trim could take several minutes.
- **Memory.** Every clip is held in the browser's memory while stitching. Fine
  for a short film (Sintel's clips are 28 MB); a long one could run out, and
  the error says so.

## Git: what was done, and pushing later

All of this is on a **local** branch. Nothing is on GitHub.

| Command | What it did |
|---|---|
| `git pull` (on `main`) | Downloaded the latest `main` from GitHub (it was already up to date) |
| `git checkout -b feature/stitch` | Made the branch and switched to it |
| `git add <files>` | Chose exactly which files go into the next commit |
| `git commit` | Saved them as one step in the branch's history |

The commits, oldest first:

```
66a4cb5 Add ffmpeg.wasm (single-thread, self-hosted, lazy) and a join test page
6b68870 Add Stitch: join approved clips into one film in the browser
b19715b Stitch: black shots as matching clips, ffprobe checks, report long clips
7391aab Stitch: exact trims and planner fades, re-encoding only those clips
62c1845 Docs: the edit step (Stitch) in flow.md and README
```

plus the commit that adds this file.

### When you're ready to push

1. See what's on the branch: `git log --oneline main..feature/stitch`
2. Make sure nothing is left uncommitted: `git status` should say "nothing to
   commit, working tree clean".
3. Push the branch to GitHub. This sends it, and only it, to GitHub; `main` is
   untouched:

   ```powershell
   git push -u origin feature/stitch
   ```

   `-u` remembers the link, so later pushes are just `git push`.
4. Open a pull request: `gh pr create --base main --head feature/stitch`, or
   on GitHub use the "Compare & pull request" button that appears after the
   push. The description below is ready to paste.

### Pull request description (draft)

```markdown
## Stitch: the edit step

Joins the approved clips, in shot order, into one film, in the browser with
ffmpeg.wasm (single-thread core, pinned, self-hosted, loaded on first use).

- Film row on the Scenes screen; Stitch is disabled until 2 clips are approved
- The dialog lists every shot (in, black, or left out and why) before anything runs
- Refuses clips of a different size/fps/codec/sound, naming them
- Black shots become black clips with their voice line, encoded like the renders
- Clips longer than planned are cut exactly; planner fades are applied
  (switchable per shot). Only those clips are re-encoded; the join is `-c copy`
- Saves outputs/film/<story>_film_<date>_<time>.mp4, never overwriting; plays it
- Progress, Cancel, clear errors (ffmpeg load, memory, folder permission)

### How to test
See docs/stitch.md, "How to check it". In short:
`node web/scripts/make-stitch-test-story.mjs --replace --plan S01_SH03=1.0`,
open that folder as a new story, Scenes → Stitch.

### Not done
- Not yet run on real LTX renders (tested on the Sintel reference clips)
- The film isn't recorded in run.json; no cost report
- Different sizes are refused, not scaled

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

## Rules we kept

- No `.env*` file was read, printed or edited; no key or token is in code,
  commits or output.
- No renders, no calls to the Modal service, no `modal` commands; `backend/`
  is unchanged.
- Input files are only read. The app writes only inside `outputs/`, and never
  over an existing film. Testing used a copy of the story folder, never a real
  one.
- A person sees the list and confirms before anything is stitched.
- Packages were installed only after the plan was agreed, at exact versions.
