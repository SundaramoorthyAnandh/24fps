# 24fps

Track 4 (Video) of the Gyan Builds AI Matrix hackathon: turn each approved shot
into a video clip in sync with its voice line, with an AI agent that asks the
right questions and a person in control at every expensive step.

The full design, decisions and plan are in [docs/flow.md](docs/flow.md).

## What's here

| Folder | What it is | State |
|---|---|---|
| `web/` | The app: React 19, TypeScript, Vite, Tailwind v4, shadcn/ui, React Flow | Stories, asset check, scenes, shots. The agent reads the Shot Planner PDF into scenes and shots and says what the folder is missing. Recipe, real renders on Modal with Pause and Stop, clip review, progress in `run.json`. Stitch (top of Scenes, and on each scene) joins the ticked approved clips of one scene or all of them into a film in the browser, with black shots, trims and fades, saved to `outs/film/`. Per-shot questions are still the sample's |
| `backend/` | Modal app: model download, the render function, and the web service the app calls | Deployed; renders with and without a voice tested (about 90 s and $0.11 each on an H200, at the old 1344×576); stop tested. Size and steps now come from Settings |
| `docs/flow.md` | Design and decisions | Up to date |
| `samples/`, `outputs/` | Sample media and generated clips | Not in git |

## Prerequisites

### Tools and browser

- **Git**: [git-scm.com/downloads](https://git-scm.com/downloads)
- **Node.js 22+** (includes `npm`, for `web/`): [nodejs.org/en/download](https://nodejs.org/en/download)
- **Python 3.13+** (for `backend/`): [python.org/downloads](https://www.python.org/downloads/)
- **uv** (Python package and project manager): [docs.astral.sh/uv/getting-started/installation](https://docs.astral.sh/uv/getting-started/installation/)
- **Google Chrome** or **Microsoft Edge** (required for local folder read/write via the File System Access API):
  - Chrome: [google.com/chrome](https://www.google.com/chrome/)
  - Edge: [microsoft.com/edge](https://www.microsoft.com/edge)

### Accounts and keys

- **OpenAI API key** (for the shot planner & asset-check agent): [platform.openai.com/api-keys](https://platform.openai.com/api-keys)
- **Modal account** (for GPU video rendering): [modal.com](https://modal.com/)
- **Hugging Face account & read token** (with access accepted on [Lightricks/LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5)): [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens)

### Install on macOS

**Option A — Official installers**

1. Download and install **Node.js 22** from [nodejs.org/en/download](https://nodejs.org/en/download).
2. Download and install **Python 3.13** from [python.org/downloads/macos](https://www.python.org/downloads/macos/).
3. Install **Git** (or run `xcode-select --install` in Terminal) from [git-scm.com/download/mac](https://git-scm.com/download/mac).
4. Install **uv** in Terminal:
   ```bash
   curl -LsSf https://astral.sh/uv/install.sh | sh
   ```
5. Install **Chrome** ([google.com/chrome](https://www.google.com/chrome/)) or **Edge** ([microsoft.com/edge](https://www.microsoft.com/edge)).

**Option B — Homebrew**

If you use [Homebrew](https://brew.sh/):

```bash
brew install git node@22 python@3.13 uv
brew link --overwrite node@22
```

Verify in a new Terminal window:

```bash
git --version && node -v && python3 --version && uv --version
```

### Install on Windows

**Option A — Official installers**

1. Download and install **Git for Windows** from [git-scm.com/download/win](https://git-scm.com/download/win).
2. Download and install **Node.js 22** from [nodejs.org/en/download](https://nodejs.org/en/download).
3. Download and install **Python 3.13** from [python.org/downloads/windows](https://www.python.org/downloads/windows/) (check **"Add python.exe to PATH"** during setup).
4. Install **uv** in PowerShell:
   ```powershell
   powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
   ```
5. Install **Chrome** ([google.com/chrome](https://www.google.com/chrome/)) or **Edge** ([microsoft.com/edge](https://www.microsoft.com/edge) — preinstalled on Windows 11).

**Option B — winget (PowerShell)**

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Python.Python.3.13 -e
winget install --id astral-sh.uv -e
```

Restart PowerShell and verify:

```powershell
git --version; node -v; python --version; uv --version
```

> **Tip:** Once `uv` is installed on either OS, you can also let it install Python 3.13 directly with `uv python install 3.13`.

## Run the app

Needs Node 22 and Chrome or Edge (other browsers can't save into a folder).

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173. The port is fixed: the render service only
answers browsers on 5173, so `npm run dev` stops with "Port 5173 is already
in use" rather than moving to 5174 and leaving every render blocked. If that
happens, close whatever is on 5173 (`lsof -nP -iTCP:5173 -sTCP:LISTEN`) and
start again.

Then:

1. Open Settings (gear, top right), paste your OpenAI key and press "Test".
   It lists the models your key can use and picks the best one. The key is
   saved in this browser only and sent to OpenAI only.
2. "New story": a name, and the folder holding the Shot Planner PDF, the
   character pictures, the shot images and the voice lines. Allow reading
   and saving.
3. "Validate with agent" reads the planner into scenes and shots and says
   what is missing. Then Scenes, a scene, a shot, and "Approve and render".

Clips and progress are saved inside that same folder, under `outputs/`.

## Run the backend

Needs Python 3.13 and [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run modal setup
```

`modal setup` opens a browser to sign in to Modal and saves a key on this
computer, outside the repo.

The LTX-2.5 model files are gated on Hugging Face:

1. Sign in at huggingface.co and click "Agree and Access" on
   [Lightricks/LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5).
2. Create a read token at huggingface.co/settings/tokens.
3. In the Modal dashboard, create a secret from the Hugging Face template,
   paste the token into `HF_TOKEN`, and name it `huggingface`.

Then, once:

```bash
uv run modal run ltx_render.py::download_models
```

This copies about 80 GB of model files into Modal storage (about 9 minutes).
One test render:

```bash
uv run modal run ltx_render.py::render_test --image ../samples/sintel/S01_SH10.png --audio ../samples/sintel/S01_SH10_SHAMAN.mp3 --seconds 3.74 --prompt "..."
```

Before the first render, set a spend limit in Modal (Settings, Usage and
Billing) so nothing is charged beyond the free credit.

### The render service the app calls

```bash
uv run modal deploy ltx_render.py
```

It needs a private token so nobody else can spend your credit through it:

1. Make a long random token, for example with `openssl rand -hex 24`.
2. Store it in a Modal secret named `24fps-render-token` under the key
   `RENDER_TOKEN` (Modal dashboard, Secrets, Custom).
3. Put the same token and the deployed URL in `web/.env.local` (git-ignored):

```
VITE_RENDER_URL=https://<your-workspace>--24fps-render.us-east.modal.run
VITE_RENDER_TOKEN=<the token>
```

Restart `npm run dev` after changing `.env.local`. Settings, Render service,
"Test" should then say "Connected".

### Using it without installing anything

The app is also hosted by the render service itself, so the whole thing is one
address: the page and the service share it, which is why there is no CORS list
to keep in step.

```bash
cd web && npm run build:hosted     # a build with no token in it
cd ../backend && uv run modal deploy ltx_render.py
```

Open the service URL in Chrome or Edge. The page already knows where the
service is, because it is the same address. Each person then needs, once:

1. **The render token**, in Settings, Render service. Press "Test"; it should
   say "Connected". It is saved in that browser only, never in the page.
2. **Their own OpenAI key**, in Settings.
3. **The story folder on their own computer** — the planner PDF, the character
   pictures, the shot images and the voice lines. The page cannot work without
   it, which is why the link alone is not a demo for anyone else.

Two things worth knowing before sharing the link:

- Everyone with the token spends the **same** Modal credit, and the app's
  spending cap lives in each browser, so three people have three separate
  caps. The only limit that sees the total is Modal's own spend limit.
- `npm run build` (without `:hosted`) bakes the token from `.env.local` into
  the public JavaScript. The deploy refuses such a build, so this cannot
  happen by accident — but do not upload `web/dist` anywhere by hand.

## Keys

No key is ever committed. The OpenAI key lives in the browser, the Modal key
in your home folder, and the Hugging Face token in a Modal secret.

## Flow

End-to-end pipeline from [docs/flow.md](docs/flow.md):

```mermaid
flowchart TD
  Start["Browser check<br/>Chrome or Edge required for folder access"] --> Settings["Settings<br/>OpenAI key, Human-in-the-loop switches,<br/>spending cap, render size & steps"]
  Settings --> Story["Stories<br/>Create or open story & allow project folder access"]
  Story --> Assets["Assets<br/>Tick files to include & preview inputs"]
  Assets --> Check["Validate with agent<br/>Read Shot Planner PDF, match files & cast,<br/>flag missing assets, black shots & split shots"]
  Check --> ShotList{"Stop: Shot list?<br/>Human confirms scenes & shots"}
  ShotList --> Scenes["Scenes & Shots<br/>Select a scene and shot"]

  subgraph ShotLoop["Per-shot pipeline: Ask, Recipe, Render, Review, Save"]
    Ask["1. Ask<br/>Agent asks only what planner misses<br/>(stops if Questions switch is on)"] --> Recipe["2. Recipe<br/>Prompt, frame count, voice mode,<br/>character sheets & cost estimate"]
    Recipe --> ApproveRecipe{"Stop: Recipe?<br/>Approve & render<br/>(checks spending cap)"}
    ApproveRecipe -->|"Black shot"| Save["5. Save to project folder<br/>outputs/scene-XX/shot.mp4,<br/>takes & outputs/.24fps/run.json"]
    ApproveRecipe -->|"Approved"| Render["3. Render on Modal with LTX-2.5<br/>Queue: 1–3 concurrent, Pause / Stop,<br/>live GPU timer & cost meter"]
    Render --> AIReview["AI review<br/>Check face, lip sync & action"]
    AIReview -->|"Problem & retries left"| Render
    AIReview --> ClipReview{"Stop: Clip review?<br/>4. Approve, Approve all, or Redo"}
    ClipReview -->|"Redo with note or prompt edit"| Recipe
    ClipReview -->|"Approved"| Save
  end

  Scenes --> Ask
  Save --> MoreShots{"More shots<br/>in story?"}
  MoreShots -->|"Yes"| Scenes
  MoreShots -->|"No"| Deliver["Edit & deliver<br/>Trim, off-screen/black audio, fades,<br/>joined film.mp4 & cost-report.csv"]
```

- **Human in the loop:** On by default with four independent stop switches (`Shot list`, `Questions`, `Recipe`, `Clip review`). Turning off a switch or the global toggle lets steps run automatically.
- **Safety & controls:** Every finished clip is kept as a take in `outputs/scene-XX/takes/`, state and costs persist in `outputs/.24fps/run.json`, **Pause** finishes active renders without starting new ones, **Stop** cancels a running Modal job, and the **spending cap** pauses the queue before a render exceeds the run budget.
