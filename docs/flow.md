# 24fps: Track 4 flow (draft)

Working notes from ideation, started 2026-11-27, updated 2026-11-28. The flow
is decided (see "Decisions"); only the team split is still a proposal. Nothing
here is built yet.

## What we are building

Track 4 of the Gyan Builds AI Matrix hackathon: turn each approved shot into a
video clip that moves in sync with its voice line. The product is the flow
itself: an AI agent that reads every input and decides each shot's recipe and
prompt, a person who checks it (or lets it run on auto), Modal with LTX-2.5 to
render, and every clip saved straight to the person's computer.

## Inputs and outputs

Inputs per story (our two samples are Sintel and Big Buck Bunny):

| Input | What it is |
|---|---|
| Shot Planner (PDF) | Characters, locations, creator's intent, and one row per shot: seconds, framing and camera, characters, what we see, dialogue, lip sync, emotion, sound |
| Shot images | One first frame per shot, named `S01_SH05.png` |
| Character references | Face and body sheets per character |
| Voice lines | One MP3 per line, named by shot (Sintel adds the speaker: `S01_SH05_SHAMAN.mp3`) |
| Reference video | The real film section. Only for checking our own output, not a real input |

Outputs, saved into the person's chosen folder:

- One clip per shot, with its sound
- The joined film (cheap extra)
- Tokens and cost per shot

## Hackathon rules that shape the flow

1. Every model call is logged: tokens and cost per shot.
2. A person approves before every expensive step (for us: before each render).
3. Automatic retries are capped; failures go to a person.
4. Keys are never shared or committed.

Models: LTX-2.5 on Modal for video, OpenAI for text and vision.
Budget: $15 OpenAI credit, $30 Modal credit.
Submit by Sunday 9 PM: repo with README, demo video (3 minutes or less),
outputs folder with tokens and cost per shot.

## The flow

```mermaid
flowchart TD
  S["Settings: your OpenAI key<br/>Pick the project folder (required)"] --> U
  U["File check<br/>once per project"] --> A
  subgraph shot["For each shot, in script order"]
    A["Agent reads the shot<br/>asks only what the planner misses"] <--> Y["You answer<br/>or accept its suggestion"]
    Y --> P["Recipe, prompt, cost"]
    P --> AP{"Approve the recipe<br/>manual or auto, set per scene or shot"}
    AP --> R["Render on Modal<br/>LTX-2.5"]
    R --> Q["AI review"]
    Q -- "problem, retries left" --> R
    Q --> C{"You approve the clip"}
    C -- "redo with a note" --> R
    C --> W["Saved to your folder"]
  end
  W --> E["Edit and deliver<br/>film, cost report"]
```

1. **Settings and folder (once).** The person enters their OpenAI key, picks
   the question style and where they want to stop (human in the loop), and
   picks the project folder. The folder permission is required: nothing
   starts without it.
2. **File check (once).** Match files to shots by name. Flag missing images,
   missing voices, black shots, split shots, and aspect ratio problems.
3. **Agent reads the shot.** It asks only what the planner leaves unclear,
   each question with a suggested answer. Shots with nothing unclear skip
   straight to the recipe.
4. **Recipe, prompt, cost.** Whether the voice goes into the render, frame
   count and resolution, the prompt, what is left to the edit, and the cost
   estimate.
5. **Approve the recipe.** Stops for the person while the "recipe" step switch
   is on (the default). With it off, or with human in the loop off, every
   recipe goes through on its own.
6. **Render on Modal.**
7. **AI review.** Checks the face against the character sheet, that lips move
   only when the speaker is on screen, and that the action matches the
   recipe. Retries on its own as many times as the person set (0 to 3),
   inside the approved budget.
8. **Approve the clip.** Or redo with a note ("turn his head slower"). The
   hackathon brief says a person approves every clip, so this stays manual,
   but each scene has one "Approve all" button for the clips that passed the
   AI review. A clip the review flagged still needs its own look. If the
   "clip review" step switch or human in the loop is off, clips are approved
   on their own.
9. **Saved to your folder.** Automatically, as soon as the clip is approved.
10. **Edit and deliver (once).** Trim, add sound, fades, black shots, join the
    film, write the cost report.

## Keeping the agent consistent

The input formats and expectations are mostly fixed, so the agent should give
the same recipe for the same shot every time.

- Fixed instructions, versioned in the repo
- A fixed answer format (a JSON schema), so every recipe has the same fields
- One pinned model version, and low randomness where the model allows it
- Worked examples taken from our two samples
- Cache: same inputs and same instructions version give back the saved recipe,
  with no new call. Same answer, zero cost
- A consistency test: run the agent 3 times on every sample shot and compare
  the recipes field by field

## Settings

| Setting | Choices | Default |
|---|---|---|
| Text size | Auto (follows the screen), or fixed 10 to 32 px | Auto |
| OpenAI key | The person's own key | Empty; required before a run |
| Question style | Question cards, or free chat | Question cards |
| Human in the loop (global) | On, or off. Off means no step stops for a person. A warning shows before it turns off | On |
| Stop at: shot list | On: the person confirms the shot list the agent read from the planner. Off: it goes straight on | On |
| Stop at: questions | On: the agent asks the person. Off: it takes its suggested answer and logs it | On |
| Stop at: recipe | On: the person approves each recipe and prompt before its render. Off: renders start on their own | On |
| Stop at: clip review | On: the person approves each clip ("Approve all" per scene). Off: clips are approved on their own | On |
| Save to | This computer (Chromium browsers), or Google Drive (any browser; after the core) | This computer |
| Automatic retries | 0 to 3 per shot, after the AI review finds a problem | 2 |
| Spending cap | A dollar amount per run, counted by our own cost meter. The queue pauses before the render that would pass it | $5 (Modal's own spend limit still applies) |
| Starting Modal credit | A dollar amount, used to show an estimate of credit left | $30 |
| Project folder | The folder holding the inputs; outputs go into `outputs/` | Required before a run |
| Notifications | Browser alerts when a step needs the person while the tab is in the background | Required while human in the loop is on |

How the switches combine: the global switch wins. While it is on, each step's
own switch decides. While it is off, no step stops, and the step switches keep
their values for when it comes back on.

Every setting is saved in the browser and comes back on the next visit. The
folder permission is saved too, but Chrome may ask for one click to allow it
again.

Overlap (several shots at once) is chosen on the run screen, per run.

### Warning shown before human in the loop turns off

A dialog, with "Keep approval on" as the main button:

> **Turn off human approval?**
>
> Every shot will be rendered and saved without stopping for your review. If
> the results aren't what you wanted, the credits and time spent on them
> can't be recovered.
>
> The AI review still checks each clip, but it can miss problems you would
> catch.
>
> [Keep approval on] [Turn off anyway]

The switch only turns off after "Turn off anyway". Closing the dialog keeps
approval on.

## Storage (local now, cloud later)

For now inputs are read from, and outputs saved to, a folder on the person's
computer (the project folder). Cloud storage is designed but comes after the
core:

- One storage layer in the app that can list, read and save files. The local
  folder is the first source; each cloud provider plugs in behind the same
  layer, so the canvas, recipe and render code don't change
- Settings will get a "Storage" section: connections (Google Drive, Dropbox,
  OneDrive, Box) with Connect / Disconnect and the signed-in account, then
  "Read inputs from" and "Save outputs to"
- Sign-in happens in each provider's own pop-up. Each provider needs a one-time
  app registration by the team (Google Cloud, Dropbox App Console, Microsoft
  Entra, Box developer console)
- Google Drive: inputs are chosen by picking files in Google's picker, with the
  narrow `drive.file` permission (no Google review). Picking a whole folder
  would need `drive.readonly`, a restricted permission that needs Google's
  review, because `drive.file` does not reveal a picked folder's contents.
  Outputs go into a folder the app creates, which `drive.file` allows

## Pause and stop

- **Pause** (top bar): renders already running finish, and nothing new
  starts until "Resume". No warning, because nothing is thrown away. While
  paused, a line under the top bar says so, with "Resume"
- **Stop** (inspector, on a running render): cancels that one render on Modal
  now. A warning comes first
- **Stop all now** (in the Pause button's menu): cancels every running render
  and starts nothing new. A warning comes first, offering Pause instead
- A stopped render's step shows "Stopped" and can be rendered again from the
  start. The GPU time it used stays in the cost report
- The render service cancels a job by its ID; Modal stops billing for it once
  it is cancelled

### Warning before stopping one render

A dialog, with "Keep rendering" as the main button:

> **Stop this render?**
>
> S01_SH05 has been rendering for 4:39. The GPU time it has used (about
> $0.08 so far) is already spent, and there's no clip to keep from it.
>
> You can render this shot again later; it starts from the beginning.
>
> [Keep rendering] [Stop render]

### Warning before stopping all renders

A dialog, with "Pause instead" as the main button:

> **Stop every running render?**
>
> 3 renders are running. The GPU time they've used (about $0.21 so far) is
> already spent, and none of them will produce a clip.
>
> To let them finish and start nothing new, pause instead.
>
> [Pause instead] [Stop all now]

The shot name, running time, cost and count are filled in live; the numbers
above are examples. Closing either dialog keeps everything running.

## Render service (built 2026-11-28)

`backend/ltx_render.py` is deployed on Modal as app `24fps-ltx`. Its web
service is at `https://sundaramoorthy1224--24fps-render.us-east.modal.run`.

| Call | What it does |
|---|---|
| `POST /renders` | First frame, optional voice, prompt, size, frame count. Starts the render and returns its job ID at once |
| `GET /renders/{id}` | State (running, done, failed, stopped), GPU seconds and cost so far |
| `GET /renders/{id}/video` | The finished clip (kept in the `24fps-renders` volume) |
| `POST /renders/{id}/cancel` | Stops the render and its GPU machine at once |

- Every call needs `Authorization: Bearer <token>`. The token lives in the
  Modal secret `24fps-render-token` and in the app's `web/.env.local`
  (git-ignored). Without it the service answers 401
- With a voice: LTX's audio-to-video pipeline. Without: image-to-video, and
  the edit adds any voice afterwards. The first frame is scaled and cropped
  to the render size on Modal
- The app runs one render at a time, saves each clip to
  `outputs/scene-01/<shot>.mp4`, and records its cost in `run.json`
- Measured on 2026-11-28 (H200): voice in, 97 frames, 90.2 s, about $0.11;
  no voice, 73 frames, 89.2 s, about $0.11; a render stopped after 18 s cost
  about $0.02. With the frame count set from the shot and no off-screen
  mention in the prompt, the clip was the right length and only the Shaman
  was in frame
- Known gap: the draft prompt is built from the planner's "what we see", which
  can mention someone off screen (S01_SH10: "studies her"). Edit it before
  approving until the agent writes prompts

## Cost meter

Neither service hands us a live balance we can use, so the app keeps its own
meter.

- **OpenAI.** Every reply includes its token count. Tokens times the price per
  token gives a close-to-exact cost per call.
- **Modal.** Each render reports how many GPU seconds it used. GPU seconds
  times the GPU's price per second gives the cost. This is an estimate that
  can run a little low, because container start-up and idle time are not
  counted.
- **Why not read Modal's balance.** Modal's billing tools
  (`Workspace.billing` in Python, `modal billing` on the command line) are
  only offered on the Team and Enterprise plans. Hackathon teams use the free
  plan with $30 credit.
- **Hard backstop.** Modal lets the workspace owner set a spend limit on its
  Usage & Billing page. When it is reached, Modal itself stops anything that
  would cost real money. Set it once, by hand, before the first render. The
  README should include this step.

The shot board shows the running cost of the run and the estimated credit
left (starting credit minus what the meter has counted).

## Cases the samples already contain

| Case | Example | How we handle it |
|---|---|---|
| Black shot | Sintel `S01_SH12`: voice, no image | No render; a black clip in the edit with the voice over it |
| Split shot | Bunny `S01_SH07A` / `S01_SH07B` (19.5 s) | 7B starts from 7A's last frame, so 7B waits for 7A |
| Speaker off-screen | Sintel `S01_SH04` (Shaman speaks over Sintel's close-up) | Render without the voice so no one mouths the line; add the voice in the edit |
| Voice-over | Sintel `S02_SH01` | Same as off-screen |
| No voice | Sintel `S01_SH03`, `S01_SH08` | Render without sound |
| No dialogue at all | Big Buck Bunny | Audio files are probably the film's sound per shot; added in the edit |
| Fades | Sintel `S01_SH01` in, `S01_SH11` out | Done in the edit, not by the model |
| Line timing | Sintel `S01_SH05` lip sync "ON (end)" | Voice placed at the end of the shot |

## System

| Part | Where | What it does |
|---|---|---|
| Web app (React + Vite, TypeScript) | Person's browser: Chrome, Edge or another Chromium browser | Everything the person sees and does |
| Settings | Browser | Holds the person's OpenAI key and choices. The key is never committed and never sent anywhere except OpenAI |
| AI agent | Browser | Reads inputs, asks questions, writes recipe and prompt |
| Shot board | Browser | Each shot's state, manual or auto approval, clip review |
| Project folder | Browser, with the person's permission | Reads the inputs, saves clips and reports |
| Cost ledger | Browser, saved to the folder | Tokens, dollars and GPU seconds per call, per shot |
| OpenAI API | Outside service | Text and vision, called with the person's key |
| Modal | Outside service, our deployment | LTX-2.5 render (GPU) |
| The edit (ffmpeg.wasm) | Browser | Joins the approved clips into the film, makes black shots, trims and fades (see "The edit") |

## Saving files

The person picks the project folder and allows reading and saving. The app
reads the inputs from it and saves every approved clip and report into
`outputs/` inside it, one folder per scene:

```
outputs/
  scene-01/
    S01_SH01.mp4
    S01_SH02.mp4
    ...
  scene-02/
    S02_SH01.mp4
  film/
    <story>_film_<date>_<time>.mp4   (all clips joined; a new file every time)
  cost-report.csv   (tokens and cost per shot)
```

Each clip is named by its shot, so a split shot gives two files
(`S01_SH07A.mp4`, `S01_SH07B.mp4`) and the film joins them.

The run's progress is saved in the project folder too, in
`outputs/.24fps/run.json`: every question and answer, recipe, attempt, redo
note, cost line and approval, plus the ID of any render still running on
Modal. Reopening the folder picks up exactly where the run stopped, on any
computer. A render that was running when the tab closed is collected by its
ID when the app opens again, so the render service must keep finished clips
for a while and return them by ID. Chrome can remember the choice ("Allow on every visit").
If the permission is missing or taken back, the app stops and asks again
before doing anything.

This only works in Chromium browsers (Chrome, Edge and others). The app checks
for folder access when it opens. A browser without it, including Firefox,
Safari, or a Chromium browser that switches it off (Brave, as far as I know),
sees a "please use Chrome or Edge" screen instead of the app.

## The edit (built 2026-11-29)

The approved clips, in shot order, become one film. It runs in the browser
with ffmpeg.wasm, not on Modal: no GPU money, and the clips never leave the
person's computer.

**Where.** The Scenes screen has a "Film" row with a Stitch button. It stays
disabled, with a tooltip saying why, until at least 2 clips are approved.

**The person sees the list first.** Stitch opens a dialog listing every shot
in order: in the film, a black clip (with which voice line), or left out and
why (not rendered, not approved, clip missing). Shots the planner fades show
"Fade in" / "Fade out" switched on; each can be switched before stitching.
Nothing runs until "Stitch N shots".

**How it joins.**

1. ffmpeg.wasm loads on the first Stitch press only. It is the single-thread
   core (`@ffmpeg/core` 0.12.10, with `@ffmpeg/ffmpeg` 0.12.15, both pinned),
   so no SharedArrayBuffer and no special HTTP headers. The app serves it
   itself from `/ffmpeg/` (copied from `node_modules` before `dev` and
   `build`, git-ignored); no CDN.
2. Every clip's format is read with ffprobe. Width, height, fps, codec,
   pixel format and sound (codec, rate, channels) must be the same in all of
   them; otherwise the stitch refuses and names the odd clips.
3. Black shots (`recipeType: "black"`): a black clip of the planned length,
   with the shot's voice line from the start and silence after it, encoded
   like the rendered clips (size, fps, pixel format, H.264 profile and
   level, colour tags, track timescale, AAC rate and channels). It is
   checked against them before the join.
4. Trims and fades: a clip longer than planned (LTX rounds frame counts up
   to 8k + 1) is cut to the planned length, and a faded shot gets a 1 s
   fade (a third of the shot if it is shorter than 3 s). Only these clips
   are re-encoded, at CRF 16 with the same settings; sound is re-encoded
   only when it is cut. The fade is picture only, so a voice line is never
   faded.
5. Everything joins with the concat demuxer and `-c copy`. Each entry ends
   at its own video length (`outpoint`).
6. The film is saved to `<film folder>/film/<story>_film_<date>_<time>.mp4`
   (the film folder is picked once in Settings: the project's `outs/`), never
   over an earlier one, and plays in the dialog.

Progress is shown per step, Cancel stops ffmpeg at once (the next Stitch
loads it again), and errors say what to do: ffmpeg not loading, the browser
running out of memory, the folder needing to be allowed again.

**The planned length** is the recipe's (`recipeLength`): the planner's
seconds, or the voice line's when it is longer, so a fitted shot doesn't lose
the end of its line.

**Measured, 2026-11-29**, on the Sintel reference clips (1920×818, H.264 High
4.0, AAC 48 kHz stereo):

- A black clip made this way joined between real clips with 0 decode errors,
  exactly the expected frame count, and played through in Chrome with 0
  corrupted frames
- Trimming with `-c copy` and an `outpoint` is not exact: with B-frames it
  kept 2 frames too many (410 instead of 408), and their timestamps collided
  with the next clip. So trims re-encode
- Re-encoding in the browser runs at about 4.6 frames a second at
  1920×818: about 26 s for a 5 s clip
- The reference clips carry a data stream about 749 s long; without the
  `outpoint` per clip, the join would leave a 12-minute gap after each one

**Not done.** The film isn't recorded in `run.json`, and there is no cost
report yet. Fades are found in the planner's words ("fade in", "fade out",
"fades to black"), as the planner has no fade field.

## Decisions

| # | Decision | Status | Why |
|---|---|---|---|
| 1 | Custom web app (React + Vite); Modal is the back end | Decided | We are building a flow with an AI agent and a person in the loop, not a one-shot generator |
| 2 | The agent asks its questions per shot, as it goes | Decided | |
| 3 | Overlap shots or do one at a time: the person picks per run. Overlap is off until they turn it on | Decided | Built as overlap with a setting; one at a time is the setting at 1 |
| 4 | The agent uses OpenAI with the person's own key, entered in Settings | Decided | Keys stay private and never reach the repo |
| 5 | The agent sees all input files and must give the same recipe on every run | Decided | Input formats and expectations are mostly fixed |
| 6 | Human in the loop works per step: each step that can stop for a person (shot list, questions, recipe, clip review) has its own switch, under one global switch | Decided | The person chooses exactly where they want control |
| 7 | Clips save automatically to the person's device; the storage permission is required | Decided | |
| 8 | Approving a recipe also allows automatic retries; the person sets how many, 0 to 3 | Decided | Keeps "approve before expensive steps" and "capped retries" both true |
| 9 | Only shots with the speaker on screen get the voice as render input; the others get it added in the edit | Replaced by 50 | Stops the visible character mouthing someone else's line |
| 10 | Fades, black shots and trims happen in the edit | Decided | Exact, fast, and no GPU cost |
| 11 | One folder for both: the person picks the project folder, we read inputs from it and save outputs into `outputs/scene-01/S01_SH01.mp4` and so on | Decided | One permission, no upload step |
| 12 | A spending cap per run, counted by our own cost meter, plus Modal's own spend limit set once by hand as the hard backstop | Decided | Modal's balance cannot be read on the free plan. Our meter gives the live number; Modal's limit guarantees the stop |
| 13 | Clip approval stays manual even on auto scenes, with one "Approve all" per scene for clips that passed the AI review | Decided | The brief says a person approves every clip; one click per scene keeps that without the babysitting |
| 14 | The agent runs in the browser, in TypeScript | Decided | Safest: the key only travels from the browser to OpenAI, never through a server of ours |
| 15 | Question style is a setting: question cards (default) or free chat | Decided | |
| 16 | Auto approval is the "recipe" step switch turned off; there is no separate setting | Decided | One idea, one control |
| 17 | The core supports Chromium browsers only (Chrome, Edge and others). After the core, saving to Google Drive opens the app to any browser. A desktop app is out for now | Decided | Only Chromium lets a web page save into a folder the person picks; Drive works everywhere |
| 18 | "Human in the loop" is a main switch in Settings, on by default. Turning it off shows a warning first | Decided | The person stays in control by default, and turning it off is a deliberate choice |
| 19 | Every setting is saved in the browser and comes back on the next visit | Decided | |
| 20 | Google Drive saving (`drive.file` permission only), built after the core | Decided | Opens the app to Firefox and Safari, and gives a ready outputs link |
| 21 | Stack: React 19, TypeScript, Tailwind CSS. React Bits only where motion carries meaning | Decided | Team choice; see "UI" for the picks |
| 22 | The workflow view is a React Flow canvas with fixed row-and-column placement | Decided | The workflow-builder feel; fixed placement keeps it readable |
| 23 | Dark theme only | Decided | Frames and clips look truer on dark, as in editing tools; one theme polished well beats two done halfway |
| 24 | When a voice is longer than its shot, the suggested answer is to fit the shot to the voice | Decided | Cutting dialogue is worse than a slightly longer shot |
| 25 | The person changes a recipe through its fields, the prompt text, or by asking the agent | Decided | Small changes cost nothing; the agent is there for described changes |
| 26 | Responsive from 1280×720 to 3840×2160 | Decided | The team's requirement |
| 27 | Dark neon palette: flat neon colours on near-black, no glow. Geist Sans for text, Geist Mono for numbers and shot names | Decided | The neon feel without the glowing AI look |
| 28 | Browser notifications are required while human in the loop is on | Decided | The person must hear about a waiting step even when the tab is in the background |
| 29 | Keyboard shortcuts are not a must have | Decided | |
| 30 | A run's progress is saved in the project folder (`outputs/.24fps/run.json`), with the IDs of renders still running | Decided | Survives a closed tab, cleared browser data and another computer; the cost history sits next to the outputs |
| 31 | Pause in the top bar; Stop on each running render; "Stop all now" in the Pause menu. Both stops warn first | Decided | Pause wastes nothing; stopping throws away GPU time already spent, so it is deliberate |
| 32 | Local folder storage for now. Cloud storage (Google Drive by picking files, then Dropbox, OneDrive, Box) comes after the core, behind one storage layer | Decided | The core path first; the layer keeps the cloud sources a plug-in |
| 33 | The app is one screen per step: stories, assets, scenes, shots, then render and review | Decided | One canvas holding every scene and every step at once was too much to read |
| 34 | A story is a name, a description and one folder; the list of stories lives in this browser | Decided | Several stories at once (Sintel, Bunny) without copying files anywhere |
| 35 | Shots are rows; the flow canvas is the second tab, one scene at a time | Decided | Rows are quicker to work through; the canvas is what shows the pipeline |
| 36 | The agent reads the planner PDF itself, as a file, in the same call that checks the folder | Decided | The planner has no text layer, and OpenAI sends page images to the model; one call means one answer to cache |
| 37 | The agent's model is chosen from what the key can actually reach, newest family first; `gpt-6.2-sol` by default | Decided | Model names change every release; the key's own list is the only reliable source |
| 38 | Text size follows the screen on its own (12 px up to 1920, then 13, 14, 16 px), and the slider in Settings fixes it anywhere from 10 to 32 px | Decided | The old steps were too small on a 1080p screen and could not be changed; everything is in rem, so one number moves the whole app, canvas included |
| 39 | Every file in the story folder is listed with a checkbox, and only the ticked ones are named to the agent | Decided | A folder holds working files, notes and other tracks' leftovers; excluding them cuts noise, tokens and false "stray file" findings |
| 40 | Approving a recipe or a clip asks first ("Go back" / "Go ahead"). A clip's approval can be taken back, and any clip can be redone, approved or not, by editing the prompt or by a follow-up instruction the agent turns into a new prompt | Decided | An approval was final by accident. The video model remembers nothing between renders, so a follow-up has to become a prompt, and the person sees it before paying |
| 41 | Every finished render is kept as a take (`outputs/scene-XX/takes/<shot>_takeN.mp4`); `outputs/scene-XX/<shot>.mp4` holds the one in use | Decided | A redo used to write over the clip before it. An unchanged prompt gets a new seed, because the same prompt and seed give the same clip, paid for twice |
| 42 | Renders are 1920×832 by default, matching the shot images, instead of 1344×576 | Decided | The old size was below 720p and threw away a third of the input resolution; it was a test value that stuck |
| 43 | Render size and denoising steps are settings, not fixed | Decided | Quality against cost is a judgement call per run, and the credit is limited |
| 44 | The reference frame is passed losslessly (`--image … CRF 0`) | Decided | Free: no extra GPU time, and the frame anchors the whole shot the model builds |
| 45 | Characters go into the render: a sheet of the characters whose faces are seen in the shot (placed as a guide just before frame 0) together with their look in the prompt. The agent matches characters to every shot once; each shot's list can be changed before it renders | Decided | The model only saw the first frame and invented anyone not in it. Tested on Sintel: words alone gave the wrong face, the sheet alone did nothing, both together gave the real Shaman. One character per sheet holds better than two. Not solved: `S01_SH01`, where only an arm enters. The Ingredients add-on isn't needed, and its 2.3 card says it was trained without a first frame |
| 46 | A render is stopped at 20 minutes instead of 45, and then shows as failed | Decided | One test render hung at 0% GPU. At 20 minutes a hang costs about $1.50 instead of $3.40. Measured: 113 s for 3.4 s of video at 1920×832; longer shots and larger sizes are not measured, so raise it if they need more |
| 47 | The spending cap stops the queue before a render starts, and defaults to $5 a run | Decided | The cap was saved but never read, so it stopped nothing. It only sees renders this app starts; Modal's own spend limit is what catches a terminal or another session |
| 48 | Up to 3 renders run at once; Settings offers 1, 2 or 3 (3 by default). The rest wait in the queue | Decided | Each render has its own GPU and costs the same, so this only saves waiting. The spending cap (decision 47) also sets aside the cost of renders still running. A shot leaves the queue before anything else happens, so two quick approvals can't start it twice. Replaces "overlap is off until they turn it on" in decision 3 |
| 49 | At the spending cap there are two ways on: raise it and press Resume, or "Carry on anyway", which asks first and lets through only the shots waiting at that moment | Decided | The button used to resume and stop again at once. One click never switches the cap off: later approvals meet it again, and so does a reload. Changing the cap doesn't resume by itself, because clearing the box to type a new number briefly means "no cap" |
| 50 | Every shot that has a voice line sends it into the render, not just the shots with the speaker on screen. Whether a mouth moves is carried by the prompt instead: an off-screen line says so and asks for closed mouths. A black shot still renders nothing, so its voice waits for the edit | Decided | Replaces 9. Under 9 only 5 of Sintel's 13 shots came out with sound, and the edit step that would add the rest does not exist, so most clips were silent. Measured: a voice-in clip carries its line at -22.9 dBFS, a voice-after one came out at -41 dBFS, which is inaudible. The risk 9 guarded against (mouths moving when nobody should speak) now rests on the prompt and has not been tested |
| 51 | The edit runs in the browser with ffmpeg.wasm (single-thread core, pinned, served by the app, loaded on the first Stitch press), not on Modal | Decided | No GPU cost, clips never leave the computer, and the single-thread core needs no SharedArrayBuffer or special headers. Replaces "the ffmpeg edit" on Modal |
| 52 | Clips are joined with the concat demuxer and `-c copy`; clips that differ in size, fps or streams are refused and named, not scaled | Decided | No re-encoding and no quality loss for clips that need nothing; refusing is clearer than a silent rescale |
| 53 | Black shots, trims and fades are made as clips encoded exactly like the rendered ones, so the film still joins with `-c copy`. Only clips that need a trim or a fade are re-encoded (CRF 16) | Decided | A `-c copy` trim keeps extra B-frames whose timestamps collide with the next clip (measured); re-encoding only what changes keeps the rest lossless |
| 54 | Fades are suggested from the planner's words and switched per shot in the Stitch dialog; picture only, never the voice | Decided | The planner has no fade field; the person decides |
| 55 | Every stitch writes a new film, `outs/film/<story>_film_<date>_<time>.mp4` (decision 57); nothing is ever written over | Decided | Earlier films stay to compare against |
| 56 | The assets screen has two views, chosen with a toggle and remembered: Tab view (default; Summary, Script, Characters, Shot images, Voice lines, Agent findings, files folded by scene, with a filter) and Folder view (the folder tree). Dot files, files in hidden folders and unusable formats are left out of both and never named to the agent; "Show" lists them read-only | Decided | One long list didn't scale to a real story folder. Clutter like `.DS_Store` only produced noise and false "stray file" findings |
| 57 | Films are saved to `film/` inside a separate film folder picked once in Settings (the project's `outs/`), not inside the story folder. Stitch lists shots with tick boxes (approved clips start ticked; unapproved ones can't be ticked) and can stitch one scene or all of them: "Stitch all scenes" at the top of the scene list, and "Stitch this scene" plus "Stitch all scenes" on each scene | Decided | Films stay out of the inputs, and `outs/` is git-ignored. Ticking lets a draft leave out a weak clip without taking its approval back |
| 58 | The dev server is pinned to port 5173 (`strictPort`), so it refuses to start when the port is taken instead of moving to 5174 | Decided | The render service only answers browsers on 5173 (its CORS list). On 5174 every render fails with "Couldn't reach the render service", which points at the network rather than the port. Measured: `vite` on a busy 5173 now stops with "Port 5173 is already in use" |
| 59 | The app is hosted by the render service itself, at the service's own address. `npm run build:hosted` in web/ builds it, `uv run modal deploy ltx_render.py` ships it, and FastAPI serves it at `/` with the `/renders` routes above it. The hosted build carries no render token and no service URL: the page reads the service's address from its own address, and each person pastes the token once in Settings | Decided | Same address means no CORS rule to keep in step and no per-file size cap — Cloudflare Pages refuses anything over 25 MiB and `ffmpeg-core.wasm` is 31 MB, which rules out the obvious static hosts. Measured: a plain `npm run build` puts the token from `.env.local` into the public JavaScript, so the hosted build blanks it and stamps the folder, and the deploy refuses an unstamped one. Checked on the live page: no token in the bundle, `/renders` answers 401 without the token and 404 for an unknown job with it. The page is public, but it does nothing without a token, an OpenAI key and a folder of inputs on the viewer's own computer |
| 60 | A new story starts empty: no scenes or shots until "Validate with agent" reads the planner. The built-in Sintel sample loads only when someone presses "Start the sample again", and a sample older versions saved into a story folder on their own is dropped on open (money already spent stays on the bill) | Decided | This is a working product, not a demo: a new story showing Sintel's shots, with a "Sample run" label, was misleading |
| 61 | One voice file belongs to one shot. The agent is told a `continues` shot has no voice of its own, and `readStory()` takes the file off any other shot that claims it, keeping it on the shot that carries the line and saying so in findings | Decided | The agent's first run on the real planner gave `S01_SH08` (a split shot's second half) `S01_SH07`'s voice file with an empty line. `voiceRouting()` sends any shot's voice into its render, so the Shaman's line would have been spoken twice in the film. Measured both ways round: the half with the line keeps the file whichever order the model lists them in |

## Render quality (set 2026-11-29)

Everything below comes from the LTX-2 CLI's own `--help`, read inside our
Modal image, and from the pixel size of the clips we have already rendered.

The first renders were 1344×576 because that was cheap to test, and it stuck
as the default by accident. It is below 720p, under half the model's own
default of 1536×1024, and smaller than the shot images we are given
(1920×818), so resolution was being thrown away before the model started.

- **Size is now 1920×832**, the closest thing to the shot images that divides
  by 64 (818 does not). `--width` and `--height` are the *final* size: the
  second stage upsamples the first by 2×, so the first stage runs at half.
- **Steps are a setting**, 10 to 50, 30 by default, which is the CLI's own
  default: "Higher values improve quality but increase generation time."
- **The reference frame is no longer compressed.** `--image` takes a CRF
  value for the still, and 0 is lossless. It costs no GPU time, and the one
  frame the whole shot is built on is no longer squashed first.

Left alone, with their defaults: `--video-cfg-guidance-scale` 3.0,
`--video-stg-guidance-scale` 1.0, `--video-rescale-scale` 0.7,
`--a2v-guidance-scale` 3.0 (higher "may increase lipsync quality", worth
trying on the voice-in shots), `--negative-prompt`, `--distilled-lora`
strength 1.0. `--enhance-prompt` stays off: it would rewrite prompts and
break decision 5.

Modal puts no ceiling on this. H200 has 141 GB, B200 and B300 exist, and a
container can hold up to 8 GPUs. The limits that bind are ours: the
20-minute function timeout (decision 46) and the Modal credit.

**Cost barely moved, measured.** `S01_SH05` at 1920×832, 81 frames, 30
steps, voice-in: 113.1 seconds and $0.1426 on an H200 (job
`fc-01M8HTR7XY6W81C6DT1QT42D3H`, checked against the service, and the clip's
own track header says 1920×832). Against 1344×576 at 90.2 seconds and
$0.114, that is **twice the pixels for a quarter more time**: loading the
model dominates, which is also why 73 frames cost the same as 97. Thirteen
shots go from about $1.48 to about $1.85.

The app knows both figures and shows the measured one. For a size nobody has
rendered it says "over $0.14" with the pixel ratio, never a scaled guess,
because cost does not follow the pixel count.

## Risks

- **Auto approval and rule 2.** Rule 2 says a person approves before every
  expensive step. Auto skips that per shot, so it is a setting the person
  switches on themselves, and the app logs every auto approval as "approved
  under your setting". Worth confirming with the organisers.
- **Human in the loop off breaks the brief.** The Track 4 brief says a person
  approves every clip. The switch is on by default, and the demo and the
  submitted outputs should be made with it on.
- **Chromium only.** Anyone on Firefox or Safari, including a judge, sees the
  "please use Chrome or Edge" screen. The README and demo should say so up
  front.
- **The key lives in the browser.** Any script running on our page could read
  it, so the page should load no third-party scripts.

## Screens (built 2026-11-28)

The flow is one screen per step now, instead of one canvas holding
everything. Each screen hands over to the next, and the breadcrumb in the top
bar walks back.

1. **Stories** (the landing screen). A story is a name, an optional
   description and one folder on this computer holding its script,
   characters, shot images and voice lines. "New story" asks for those, then
   opens it. The list is kept in this browser, and so is the folder itself;
   Chrome asks once per visit before reading it again. Removing a story
   forgets it here only: the folder and its files are untouched.
2. **Assets.** The folder is counted into script, characters, shot images and
   voice lines, and each shot says whether its image and its voice were
   found. Every file is listed under those counts, grouped by the folder it
   sits in, each with a checkbox, its size and, for a picture, a thumbnail;
   a folder's own checkbox ticks or unticks all of it, shows a dash when
   only some are in, and carries the folder's file count and total size.
   Clicking a file opens it in a panel on the right: the script as pages you
   can scroll, a picture at its own size with its pixel size, a voice line
   with a player and its length. The panel doesn't block the list, so you
   can walk down the files one after another. An unticked file is
   never named to the agent, so it can neither be matched to a shot nor
   reported as a stray, and the choice is remembered per story. A file whose
   format the model can't read is marked "not usable" in the warning colour. "Validate with agent" is one OpenAI call that reads the Shot
   Planner PDF, lists the scenes, shots and characters, matches every file to
   its shot, and reports what would stop a render. The PDF goes to the model
   as a file, so a planner with no text layer still reads.
3. **Scenes.** One row per scene: how many shots, how long, and what is
   waiting for you.
4. **Shots.** Rows by default: thumbnail, length, recipe, what we see, the
   voice line, and five dots for the five steps. The canvas is the "Flow"
   tab, now showing one scene at a time.
5. **and 6. Recipe, render, review, save** — unchanged, in the panel beside
   the shots: question cards, the recipe with its editable prompt and cost
   estimate, "Approve and render", the running render with its timer, cost
   and Stop, then the clip in a player. Both approvals ask first ("Go back",
   "Go ahead"). "Take the approval back" returns an approved clip to review;
   "Redo this clip" takes a follow-up instruction or a direct prompt edit and
   renders again. Earlier takes can be watched and used again. A queued,
   stopped or failed render can step back to the clip or to the recipe.

Two layouts of assets are accepted, because our own samples use the first:
the shot id in the file name (`S01_SH01.png`), or a folder per scene and shot
(`images/scene-01/shot-01/`).

The single-canvas screen the app had before is kept as "Classic view",
reachable from the scenes screen, so a demo always has a way back.

## UI (proposed, 2026-11-27)

### Look

- A workflow tool, not an AI landing page: each shot is a row of steps that
  light up as work moves through them.
- Dark theme only, like editing tools, so frames and clips look true.
- Dark neon palette, flat: neon colour without glow, halos or gradients.
- Anti-slop rules: no gradient buttons or gradient text, no glass or blur
  panels, no glowing borders, no animated backgrounds behind the app, no
  cartoon empty states, no decorative pills around plain text. Depth comes
  from 1px borders, not shadows. One accent colour, kept for "needs you" and
  the main action.
- Motion only where it carries meaning: a number changing, an item arriving in
  the queue, a step starting.

### Palette and type

| Role | Colour | Use |
|---|---|---|
| Canvas | `#0A0B0D` | Page background |
| Surface | `#111317` | Panels |
| Raised | `#171A1F` | Step nodes, cards |
| Border | `#262A31` | Every 1px line |
| Text | `#E8EAED`, `#9AA1AC`, `#5F6670` | Primary, secondary, muted |
| Accent, neon lime | `#C8FF3D` | The main action, focus ring, "needs you". Text on it is `#0A0B0D` |
| Running, neon cyan | `#3DE0FF` | A step that is working right now |
| Error, neon pink | `#FF4D8D` | A failed step |
| Done | `#9AA1AC` | Finished steps recede instead of turning green |

Fonts: Geist Sans for all text, Geist Mono for numbers, timers, costs and shot
names (so digits line up). Both are free (SIL Open Font License).

### Stack

| Part | Pick | Why |
|---|---|---|
| App | React 19, TypeScript, Vite | Team choice; Vite is the usual React 19 dev server |
| Styling | Tailwind CSS v4 | Team choice |
| Base controls | shadcn/ui: switches, dialogs, tooltips, toasts, forms | Accessible, source we own, same install command as React Bits |
| Motion | React Bits (TypeScript + Tailwind versions): Count Up for cost and credit, Animated List for the "Needs you" queue, Stepper for setup, Fade Content for panel changes | Each one has a job |
| Saved settings | Zustand with its persist option | Small; one line to save to the browser |
| Folder permission | idb-keyval | The folder handle must live in the browser's database, not plain storage |
| Agent | openai (JavaScript SDK) + Zod | Answers checked against a fixed format |
| Planner reading | pdfjs-dist | The sample planners have real text; cheaper and steadier than sending the PDF |
| Workflow view | React Flow (`@xyflow/react`): custom step nodes, scene groups, mini-map, zoom | Decided: the node-canvas feel the team wants, worth about half a day more than a plain grid |

React Bits pieces we skip: all backgrounds (Aurora, Beams, Particles and the
rest), Gradient Text, Shiny Text, Glass Surface, Fluid Glass, Electric Border,
Star Border, Border Glow, Spotlight Card, Click Spark and the cursor effects.
They are the look we want to avoid.

### Screens

1. **Browser check.** On load, the app checks for folder access. Without it:
   "Use Chrome or Edge" (core), and later "Save to Google Drive instead".
2. **Setup** (Stepper, three steps, shown until it has been done once)
   1. OpenAI key: paste it, "Test key" (one cheap call), saved in the browser.
      "Forget key" lives in Settings
   2. Project folder: pick it and allow reading and saving (required). Shows
      what was found: planners, images, voices, character sheets
   3. Where to stop: the global switch and the four step switches, all on,
      each with a one-line explanation. Then "Allow notifications" (required
      while human in the loop is on). Only one main button at a time: "Allow
      notifications" is lime until it is done, then "Finish setup" is
3. **Read the planner** (the generated workflow). The last stop before any
   GPU money is spent.
   - Progress line at the top: planner read, files matched, recipes drafted.
     Each part ticks when done; a failure shows there with what to do
   - Summary: shots, renders, voice lines and a rough cost estimate from our
     measured renders (about $0.14 each)
   - "Things to check": every problem with a suggested fix and an "Accept"
     button, plus "Accept all fixes". Examples from Sintel: `S01_SH10` voice
     3.7 s vs shot 2.9 s (fit the shot to the voice), `S01_SH12` voice with no
     image (black clip, voice over it), `S01_SH03` and `S01_SH08` with no
     voice (render without sound)
   - Shot table, one row per shot, grouped by scene: shot name, thumbnail,
     length from the planner, voice (speaker, on or off screen, length), lip
     sync, and the recipe type as a dropdown the person can change (voice in,
     voice after, silent, black, continues another shot). Problem cells are
     marked in the accent colour
   - Side panel: characters with how many sheets were found for each, the
     format (aspect, fps, render size), and the creator's intent from the
     planner
   - "Build workflow" moves to the workflow screen. With problems still open
     it scrolls to them instead of moving on
   - With the "shot list" stop off, this screen is skipped; it stays
     reachable from the top bar
4. **Workflow** (the main screen)
   - Top bar: project name, Run and Pause, the global human-in-the-loop
     switch, Needs you (count; opens the queue), run cost and credit left,
     Settings
   - Workflow view (React Flow canvas): one row of step nodes per shot (Ask,
     Recipe, Render, Review, Save), shots grouped in a box per scene. Each node
     shows its state: done, running with a timer, waiting for you, not
     started, or skipped. A line runs between steps and moves while that step
     runs; where a step stops for a person, the line carries a small person
     mark. The step switches sit in a header strip above the canvas. A split
     shot's two rows are joined by a line from 7A's Render to 7B's Render.
     Zoom, fit-to-screen and a mini-map in a corner. Nodes are placed by row
     and column, not dragged, so the layout is always the same
   - Inspector (opens on the right for the chosen shot): first frame, voice
     player, the planner row, the agent's question cards, the recipe (editable
     prompt, frame count, voice in or after, cost estimate) with "Approve and
     render", then the clip with "Approve" or "Redo with a note", and every
     earlier attempt with its cost
   - Inspector details: recipe fields (voice in or after, length, frames,
     size, seed), editable prompt, an "ask the agent to change something"
     box, a prompt check that flags known mistakes before the render (first
     rule: someone mentioned who is not in frame), and the estimate. In
     review: the player with a scrubber, compare buttons (first frame,
     previous attempt, voice only), every attempt with its redo note and cost
   - Needs you queue: every waiting question or approval, oldest first;
     "Next" jumps to it
5. **Deliver:** four totals (renders, GPU time, OpenAI tokens, total cost),
   the edit as a checklist (trim, voices added after, black clips, fades,
   joining the film), the outputs folder as it is written, and a cost table
   per shot with the number of renders, GPU time, cost and the redo note.
   "Open folder" is the main button
6. **Settings:** a section list on the left (OpenAI, Project, Human in the
   loop, Agent, Rendering, Budget, Saving) and the settings on the right. The
   key shows only its first characters, with "Test" and "Forget". Choices with
   a few options are segmented buttons (question style, retries 0 to 3, save
   to). Everything is saved in the browser

Every screen has an empty state that names the next action (no
illustrations), a loading state on the step itself (no full-screen spinner),
and inline errors that say what to do.

### Responsive: 1280×720 to 3840×2160

Body text still steps up with the screen width, but bigger than before and
no longer fixed: 12 px up to 1920, then 13 px, 14 px at 2560 and 16 px at
3840. "Text size" in Settings overrides it anywhere from 10 to 32 px, and
"Auto" hands it back to the screen. The canvas scales from the same number.


- Wide screens (1440 px and up): the inspector is docked on the right, about
  a quarter of the width, never narrower than 380 px or wider than 640 px.
  The canvas takes the rest
- Narrower screens (1280 px, the 720p case): the inspector slides over the
  canvas and closes back
- Text scales in steps with the screen: 14 px at 1280, 15 px at 1920, 16 px
  at 2560, 18 px at 3840 wide. Node sizes follow the text size, so the canvas
  keeps its proportions
- The canvas fits itself to the screen when the window size changes
- Tested at 1280×720, 1920×1080, 2560×1440 and 3840×2160 before the demo

### Notifications

- Required while human in the loop is on: setup asks the browser for
  permission in step 3, and "Run" will not start until it is allowed or human
  in the loop is turned off
- What triggers one: a question waiting, a recipe waiting for approval, a
  clip ready to review, a render that failed. One alert per item, never
  repeated
- Clicking an alert brings the tab forward and opens that shot in the
  inspector
- The tab title also shows the count, for example "(2) 24fps"
- Risk: if the person clicks "Block", Chrome never asks again. The app then
  shows the exact steps to allow it from the padlock next to the address

## Scope for the deadline

The senior is not available on Sunday, so everything below, including the
submission, is planned for Saturday 28 November. Sunday is only a buffer for
the juniors, if they are free.

**Must have for the demo** (the core path, the judging criteria and the
submission):

1. Settings, saved in the browser: OpenAI key, human in the loop (global and
   per step, all on by default), project folder with its
   required permission, and the "please use Chrome or Edge" screen
2. Read the inputs: the agent turns the Shot Planner into a shot list; the
   file check catches black shots, split shots and missing files
3. Agent per shot: question cards with suggested answers, then the recipe,
   prompt and cost estimate, with fixed instructions, a fixed answer format
   and the cache
4. Recipe approval (manual)
5. Render on Modal with LTX-2.5, with the voice going in only when the
   speaker is on screen
6. Clip approval, redo with a note, and "Approve all" per scene
7. Automatic save to `outputs/scene-01/S01_SH01.mp4` and so on
8. Edit basics: trim, add the voice afterwards for off-screen and voice-over
   shots, black shots, fades
9. Cost meter, run progress saved in `outputs/.24fps/run.json`, and
   `cost-report.csv` (tokens and cost per shot)
10. Modal spend limit set by hand
11. The Sintel sample run end to end
12. Responsive layout from 1280×720 to 3840×2160, dark neon theme
13. Notifications, required while human in the loop is on
14. Pause, Stop and Stop all now, with their warnings
15. Submission: README with setup and run steps, demo video of 3 minutes or
    less, outputs folder

**Only if time is left** (in this order):

1. AI review with automatic retries (the 0 to 3 setting). Moved here for the
   one-day plan: Track 4 is judged on characters, lip sync and easy re-runs,
   and the person still reviews every clip
2. The Big Buck Bunny sample run
3. Google Drive storage: pick input files, save outputs (`drive.file` only; also opens the app to Firefox and Safari)
4. Dropbox, OneDrive and Box storage
5. Joined film (`film.mp4`)
6. Overlap shots (one at a time is the default and is what must work first)
7. "Credit left" estimate on the shot board
8. Spending cap that pauses the run
9. Consistency test (3 runs per shot, compared)
10. Free chat question style
11. Per-scene or per-shot overrides of the step switches
12. Side-by-side comparison with the reference video
13. Cheap preview render before the full render
14. Keyboard shortcuts (A approve, R redo, N next waiting item)

## Saturday plan

Times are rough guesses.

| Order | Who | What | Roughly |
|---|---|---|---|
| 1 | Senior | Accounts: Modal login, Modal spend limit, Hugging Face access to LTX-2.5, token saved in Modal | 15 min |
| 2 | Senior + Claude | Test render: model files onto Modal storage, one Sintel shot with the speaker on screen, with its voice. Measure time and cost | 1–2 h |
| 3 | Senior + Claude | Render and edit service on Modal | 2 h |
| 4 | Senior + Claude | Agent in the browser: planner to shot list, file check, question cards, recipe and prompt | 2–3 h |
| 5 | Junior 2 (from the start) | Workflow canvas (React Flow) with fake data first, then Settings and the folder permission | Same day; the canvas goes first because it is the longest piece |
| 6 | Junior 1 (from the start) | Edit step: trim, add voice, black shot, fades (ffmpeg) | Same day |
| 7 | Everyone | Wire it together, then run Sintel end to end | 2–3 h |
| 8 | Everyone | README, demo video, outputs folder with the cost report, submit | 1–2 h |

If step 2 shows the model cannot take the voice as an input, every shot is
rendered without it and the edit adds the voice afterwards. Lip sync is weaker,
but the flow does not change.

## Team split (proposed)

- Senior: agent, orchestration, Modal render
- Junior 1: edit step with ffmpeg in the browser (ffmpeg.wasm; see "The edit")
- Junior 2: shot board and settings screens, built against fake data first

## Open

- LTX-2.5 voice input works. LTX-2's audio-to-video pipeline
  (`ltx_pipelines.a2vid_two_stage`: first frame + voice + prompt) runs in two
  stages, using the full model plus the distilled add-on, and needs width and
  height divisible by 64. Sintel renders at 1920×832 and the edit crops it to
  2.35:1
- First test render (2026-11-28, Sintel `S01_SH10`, H200): 108.8 s, about
  $0.14 by our meter. The face holds through the clip and the mouth moves with
  the speech. Lessons for the recipe and prompt:
  - The voice must be stereo; the render step converts it
  - Always pass the frame count from the shot length (frames = 8k + 1).
    Without it the pipeline makes 121 frames (5.04 s) whatever the voice length
  - Describe only what is in frame. "Studies the young woman in front of him"
    made the model draw Sintel's head into the shot
  - Not yet compared with the Modal dashboard, so the meter's accuracy is not
    checked
- Voice line lengths against shot lengths: at least one voice is longer than
  its shot (`S01_SH10_SHAMAN.mp3` is 3.74 s, the planner says 2.9 s). The file
  check should compare every voice against its shot and ask what to do
- Not checked: what the Big Buck Bunny audio files contain
- Whether a cheap preview render before the full render is worth it (decide
  after timing one real render)
