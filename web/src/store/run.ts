import { create } from "zustand"
import { SAMPLE_VERSION, sintelProject } from "@/data/sintel"
import type { CastMember, Project, Question, Shot, StepId, StepStatus, Seen } from "@/types"
import { STEPS } from "@/types"
import { askQuestions } from "@/lib/agent"
import { loadRun, newRunFile, saveRun, type CostLine, type RunFile } from "@/lib/runFile"
import {
  folderAccess,
  listFiles,
  pickProjectFolder,
  readFile,
  requestFolderAccess,
  savedProjectFolder,
  writeFile,
  type Access,
} from "@/lib/folder"
import { buildSheet, sheetPictures, smallDataUrl } from "@/lib/cast"
import { framesFor, lengthQuestion, promptFor, recipeLength, speaksOnScreen, voiceRouting } from "@/lib/recipe"
import {
  cancelRender,
  estimatedDollars,
  renderStatus,
  renderVideo,
  startRender as startRenderJob,
  type JobStatus,
  type ServiceConfig,
} from "@/lib/renderService"
import { cancelDemo, demoSource, demoStatus, demoVideo, isDemoJob, startDemoRender } from "@/lib/demoRender"
import { stopsFor, useSettings } from "@/store/settings"

/*
 * The current run and its orchestrator (docs/flow.md, "The flow").
 *
 * - Approving a recipe queues the shot's render. Up to 3 run at once (Settings)
 *   (overlap comes later); the next queued shot starts when it finishes.
 * - Running renders are checked every few seconds. A finished clip is saved to
 *   outputs/scene-XX/<shot>.mp4 in the project folder and its cost recorded.
 * - Pause: running renders finish, nothing new starts. Stop: cancels one
 *   render on Modal. Stop all now: cancels every running render and pauses.
 * - A step whose stop switch is off goes ahead on its own.
 *
 * Saved to outputs/.24fps/run.json in the project folder, including the IDs of
 * renders still running, so a reload picks them up again.
 */

/** Shot ids from one or more asks, by what the agent came back with. */
export interface AskResult {
  withQuestions: string[]
  none: string[]
  failed: string[]
}

interface RunState {
  project: Project
  /** True while the run is the built-in sample. */
  isSample: boolean
  costs: CostLine[]
  /** Shot id → render job id on Modal, for renders still running. */
  renderJobs: Record<string, string>
  selectedShotId: string | null
  /** Pause: running renders finish, nothing new starts. */
  paused: boolean
  /** The last problem talking to the render service, shown in the top bar. */
  serviceError: string | null
  /** Set when the spending cap stopped the queue; cleared on resume. */
  capReached: string | null
  /** Queued shots the person let past the spending cap. Not saved: a reload asks again. */
  pastCap: string[]

  folder: FileSystemDirectoryHandle | null
  folderName: string | null
  access: Access | "none"
  lastSavedAt: string | null
  saveError: string | null
  /** File name → every path with that name in the project folder. Null until scanned. */
  media: Record<string, string[]> | null
  /** Every file in the folder, as relative paths. Null until scanned. */
  paths: string[] | null

  selectShot: (id: string | null) => void
  setStep: (shotId: string, step: StepId, status: StepStatus) => void
  /**
   * Ask the agent what each of these shots leaves unclear. Shots that can't be
   * asked now are skipped; with `retry`, shots it found nothing in are asked again.
   */
  askShots: (shotIds: string[], opts?: { retry?: boolean }) => Promise<void>
  /** What the last ask found, for the "no questions" notice. Null once the person has seen it. */
  askResult: AskResult | null
  dismissAskResult: () => void
  answerQuestion: (shotId: string, questionId: string, answer: string) => void
  setPrompt: (shotId: string, prompt: string | undefined) => void
  approveRecipe: (shotId: string) => void
  approveClip: (shotId: string) => void
  /** Take a clip's approval back; the clip stays and waits for review again. */
  unapproveClip: (shotId: string) => void
  /** Render the shot again with this prompt. The current clip is kept as a take. */
  redoClip: (shotId: string, redo: { prompt: string; instruction?: string; newSeed: boolean }) => Promise<void>
  /** Make an earlier take the shot's clip again; it waits for review. */
  switchTake: (shotId: string, n: number) => Promise<void>
  /** Leave a queued, stopped or failed render: back to the clip if there is one, else to the recipe. */
  stepBack: (shotId: string) => void
  renderAgain: (shotId: string) => void
  stopRender: (shotId: string) => Promise<void>
  stopAll: () => Promise<void>
  /** Start whatever is queued and allowed to start now. */
  startQueued: () => void
  /** Let the shots waiting now render past the spending cap; later ones meet it again. */
  carryOnPastCap: () => void
  pause: () => void
  resume: () => void
  setVoiceSeconds: (shotId: string, seconds: number) => void
  /** Save the story's characters and who is seen in each shot. Progress is kept. */
  setCast: (cast: CastMember[], seen: Record<string, Seen[]>) => void
  setSeen: (shotId: string, seen: Seen[]) => void
  /** Replace the run with the shot list the agent read from the script. */
  loadProject: (project: Project) => void
  resetSample: () => void
  /** Re-check the step switches and let any step whose switch is off go ahead. */
  applySwitches: () => void

  /** A file from the project folder by name, e.g. "S01_SH01.png"; undefined if it isn't there. */
  mediaFile: (name: string) => Promise<File | undefined>
  /** A file from the project folder by its path, e.g. "outputs/scene-01/S01_SH10.mp4". */
  projectFile: (path: string) => Promise<File | undefined>

  restoreFolder: () => Promise<void>
  chooseFolder: () => Promise<void>
  allowFolderAgain: () => Promise<void>
  /** Open a story's folder (screen 1 picks it; the run then reads and saves there). */
  openStoryFolder: (handle: FileSystemDirectoryHandle) => Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined
let polling = false
const POLL_MS = 5000

const fmtTime = (s: number) => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`
const isQueued = (shot: Shot) => shot.steps.render.state === "idle" && (shot.steps.render.note ?? "").startsWith("Queued")
const sceneFolder = (shot: Shot) => `scene-${shot.sceneId.replace(/^S/, "")}`
const takePath = (shot: Shot, n: number) => `outputs/${sceneFolder(shot)}/takes/${shot.id}_take${n}.mp4`
const DEFAULT_SEED = 42
/** OpenAI calls at once when asking about every shot: fast, and well inside a key's rate limit. */
const ASKS_AT_ONCE = 3

/** Shots whose questions are being asked in this tab. A "running" ask step not listed here was cut off by a reload. */
const asking = new Set<string>()

export const askInFlight = (shotId: string) => asking.has(shotId)

/** Before its recipe is approved, with a picture to render, and not being asked right now. */
const openToAsk = (shot: Shot) =>
  shot.recipeType !== "black" && shot.steps.recipe.state === "waiting" && !asking.has(shot.id)

/** Not asked yet, or the last ask failed. */
export const askable = (shot: Shot) => shot.questions === undefined && openToAsk(shot)

/** Asked, and the agent found nothing unclear: the person may ask once more. */
export const retryable = (shot: Shot) => shot.questions?.length === 0 && openToAsk(shot)

/** Run `work` over every item, at most `limit` at a time. `work` must not throw. */
async function eachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0
  const worker = async () => {
    while (next < items.length) await work(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/** A voice file's length in seconds, or undefined if the browser can't read it. */
function audioSeconds(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    const done = (seconds?: number) => {
      URL.revokeObjectURL(url)
      resolve(seconds)
    }
    audio.preload = "metadata"
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : undefined)
    audio.onerror = () => done(undefined)
    audio.src = url
  })
}

/**
 * A story before the agent has read its planner: no scenes, no shots. A new
 * story starts like this, not with the built-in sample (decision 60).
 */
function emptyProject(title: string): Project {
  return { title, aspect: "2.35:1", fps: 24, renderSize: [1920, 832], intent: "", scenes: [], shots: [] }
}

function serviceConfig(): ServiceConfig {
  const s = useSettings.getState()
  return { url: s.renderUrl, token: s.renderToken }
}

/*
 * A job is answered by whoever started it: a demo job by lib/demoRender.ts,
 * anything else by the render service on Modal. So switching Demo mode off
 * while a demo render runs never sends its id to Modal, and the other way round.
 */
const jobStatus = async (jobId: string) => (isDemoJob(jobId) ? demoStatus(jobId) : renderStatus(serviceConfig(), jobId))
const jobVideo = async (jobId: string) => (isDemoJob(jobId) ? demoVideo(jobId) : renderVideo(serviceConfig(), jobId))
const jobCancel = async (jobId: string) => (isDemoJob(jobId) ? cancelDemo(jobId) : cancelRender(serviceConfig(), jobId))

/** Every clip already in the folder for this shot: its saved clip and its takes. */
function clipsFor(shot: Shot, paths: string[] | null): string[] {
  const own = new RegExp(`(^|/)${shot.id}(_take\\d+)?\\.mp4$`, "i")
  const found = (paths ?? []).filter((p) => own.test(p) && !p.includes("/.24fps/"))
  return [...new Set([...(shot.clip ? [shot.clip] : []), ...(shot.takes ?? []).map((t) => t.path), ...found])]
}

export const useRun = create<RunState>()((set, get) => {
  // ------------------------------------------------------------------ saving

  function toRunFile(): RunFile {
    const { project, costs, renderJobs, isSample } = get()
    return {
      ...newRunFile(project),
      costs,
      renderJobs,
      kind: isSample ? "sample" : "real",
      sampleVersion: isSample ? SAMPLE_VERSION : undefined,
      sampleChosen: isSample ? true : undefined,
    }
  }

  function scheduleSave() {
    const { folder, access } = get()
    if (!folder || access !== "granted") return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      try {
        await saveRun(folder, toRunFile())
        set({ lastSavedAt: new Date().toISOString(), saveError: null })
      } catch (err) {
        set({ saveError: err instanceof Error ? err.message : String(err) })
      }
    }, 1000)
  }

  function updateShot(shotId: string, change: (shot: Shot) => Shot) {
    set((s) => ({
      project: { ...s.project, shots: s.project.shots.map((x) => (x.id === shotId ? change(x) : x)) },
    }))
    scheduleSave()
  }

  function setSteps(shotId: string, steps: Partial<Record<StepId, StepStatus>>, extra: Partial<Shot> = {}) {
    updateShot(shotId, (shot) => ({ ...shot, ...extra, steps: { ...shot.steps, ...steps } }))
  }

  function addCost(shotId: string, status: JobStatus, what: string) {
    if (status.cost_usd === undefined) return
    const line: CostLine = {
      at: new Date().toISOString(),
      shotId,
      kind: "modal",
      what,
      gpuSeconds: status.seconds,
      dollars: status.cost_usd,
    }
    set((s) => ({ costs: [...s.costs, line] }))
    scheduleSave()
  }

  function dropJob(shotId: string) {
    set((s) => {
      const renderJobs = { ...s.renderJobs }
      delete renderJobs[shotId]
      return { renderJobs }
    })
    scheduleSave()
  }

  const shotById = (id: string) => get().project.shots.find((x) => x.id === id)

  /**
   * A clip rendered before takes were kept has no copy of its own, and the next
   * render would write over it. Copy it to takes/ first. Throws if it can't.
   */
  async function keepCurrentClip(shotId: string, promptKnown: boolean) {
    const shot = shotById(shotId)
    const { folder } = get()
    if (!shot?.clip || (shot.takes?.length ?? 0) > 0) return
    const file = await get().projectFile(shot.clip)
    if (!file || !folder) return // deleted or moved by hand: nothing left to keep
    const path = takePath(shot, 1)
    await writeFile(folder, path, file)
    const dollars = get().costs.filter((c) => c.shotId === shotId && c.what === "render").pop()?.dollars
    const take = {
      n: 1,
      path,
      prompt: promptKnown ? promptFor(shot, get().project) : undefined,
      seed: shot.seed ?? DEFAULT_SEED,
      dollars,
      at: new Date(file.lastModified).toISOString(),
    }
    updateShot(shotId, (x) => ({ ...x, takes: [take], take: 1 }))
  }

  // ------------------------------------------------------------------ rendering

  /** Start queued renders until as many are running as Settings allows. */
  function pump() {
    for (; ;) {
      const { paused, project } = get()
      if (paused) return
      const running = runningCount(project)
      if (running >= useSettings.getState().rendersAtOnce) return
      if (!project.shots.some(isQueued)) return
      const { pastCap } = get()
      const stop = overCap(running)
      // Over the cap, only shots the person let past it may start.
      const next = project.shots.find((x) => isQueued(x) && (!stop || pastCap.includes(x.id)))
      if (!next) {
        // Renders still going may come in cheaper than we set aside for them,
        // so look again when one finishes.
        if (running > 0) return
        // Nothing starts until the person raises the cap or clears it.
        set({ paused: true, capReached: stop })
        for (const shot of get().project.shots) {
          if (isQueued(shot)) setSteps(shot.id, { render: { state: "idle", note: "Queued (paused)" } })
        }
        return
      }
      // Taken out of the queue before anything is awaited, so a second approval
      // in the same moment can't start this shot twice.
      setSteps(next.id, { render: { state: "running", startedAt: Date.now(), note: "Starting" } })
      set({ pastCap: pastCap.filter((id) => id !== next.id) })
      void startRender(next.id)
    }
  }

  /** The reason the next render must not start, or null if it may. */
  function overCap(running: number): string | null {
    const { spendingCap, renderSize, demoMode } = useSettings.getState()
    if (spendingCap === null || demoMode) return null
    const spent = runCost(get().costs)
    const next = estimatedDollars(renderSize[0], renderSize[1])
    // Renders still going haven't been billed yet: set their cost aside.
    if (spent + running * next + next <= spendingCap) return null
    return `Spending cap reached: $${spent.toFixed(2)} spent of $${spendingCap.toFixed(
      2,
    )}, and the next render is about $${next.toFixed(2)}. Raise the cap in Settings and resume, or carry on anyway.`
  }

  async function startRender(shotId: string) {
    const shot = shotById(shotId)
    if (!shot) return
    const { project } = get()
    const fail = (note: string) => {
      setSteps(shotId, { render: { state: "failed", note } })
      pump()
    }

    const image = shot.image ? await get().mediaFile(shot.image) : undefined
    if (!image) return fail("First frame not found in the project folder")
    const routing = voiceRouting(shot)
    const audio = routing === "in" && shot.voice ? await get().mediaFile(shot.voice.file) : undefined
    // Lip-sync needs the voice; an off-screen voice is sound we would like
    // but can live without, so a missing file only stops the first case.
    if (routing === "in" && !audio && speaksOnScreen(shot))
      return fail("Voice line not found in the project folder")

    const pictures: File[] = []
    for (const path of sheetPictures(shot, project)) {
      const file = await get().mediaFile(path)
      if (!file) return fail(`Character picture not found: ${path}`)
      pictures.push(file)
    }

    // Size and steps are a Settings choice, so changing them applies to the
    // next render without rebuilding the shot list.
    const { renderSize, renderSteps } = useSettings.getState()
    const [width, height] = renderSize
    const length = recipeLength(shot)
    try {
      const request = {
        shotId,
        image,
        audio,
        reference: pictures.length ? await buildSheet(pictures, width, height) : undefined,
        prompt: promptFor(shot, project),
        width,
        height,
        numFrames: framesFor(length.seconds, project.fps),
        seed: shot.seed ?? DEFAULT_SEED,
        steps: renderSteps,
      }
      let job: JobStatus
      if (useSettings.getState().demoMode) {
        // Demo mode: nothing is sent to Modal. Replay a clip already in the
        // folder (a different one each time, when there are several), copied
        // into memory so writing the new take over it is safe.
        const clips = clipsFor(shot, get().paths)
        const pick = clips.length ? clips[(shot.takes?.length ?? 0) % clips.length] : undefined
        const file = pick ? await get().projectFile(pick) : undefined
        const existing = file ? new Blob([await file.arrayBuffer()], { type: "video/mp4" }) : undefined
        job = startDemoRender({ ...request, fps: project.fps, existing })
      } else {
        job = await startRenderJob(serviceConfig(), request)
      }
      set((s) => ({ renderJobs: { ...s.renderJobs, [shotId]: job.job_id }, serviceError: null }))
      setSteps(shotId, { render: { state: "running", startedAt: Date.now() } })
      ensurePolling()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      set({ serviceError: message })
      fail(message)
    }
  }

  async function finishRender(shotId: string, status: JobStatus) {
    const { folder } = get()
    if (!shotById(shotId)) return
    if (!folder || get().access !== "granted") {
      set({ serviceError: "The clip is ready, but the project folder needs to be allowed again to save it." })
      return // keep the job so it is collected once the folder is allowed
    }
    const blob = await jobVideo(status.job_id)
    const demo = demoSource(status.job_id)
    await keepCurrentClip(shotId, false)
    const shot = shotById(shotId)
    if (!shot) return
    const path = `outputs/${sceneFolder(shot)}/${shot.id}.mp4`
    const n = Math.max(0, ...(shot.takes ?? []).map((t) => t.n)) + 1
    const take = {
      n,
      path: takePath(shot, n),
      prompt: promptFor(shot, get().project),
      seed: shot.seed ?? DEFAULT_SEED,
      instruction: shot.instruction,
      dollars: status.cost_usd,
      at: new Date().toISOString(),
    }
    await writeFile(folder, take.path, blob)
    await writeFile(folder, path, blob)
    addCost(shotId, status, demo ? "render (demo)" : "render")
    dropJob(shotId)
    const review = stopsFor(useSettings.getState(), "clipReview")
    setSteps(
      shotId,
      {
        render: { state: "done", note: fmtTime(status.seconds ?? 0) + (demo ? ` · demo ${demo}` : "") },
        review: review ? { state: "waiting", note: "Your call" } : { state: "done", note: "Approved (switch off)" },
        save: review ? { state: "idle" } : { state: "done", note: sceneFolder(shot) },
      },
      { clip: path, takes: [...(shot.takes ?? []), take], take: n, instruction: undefined, held: undefined },
    )
    pump()
  }

  async function tick() {
    if (polling) return
    polling = true
    try {
      const jobs = Object.entries(get().renderJobs)
      if (jobs.length === 0) {
        clearInterval(pollTimer)
        pollTimer = undefined
        return
      }
      for (const [shotId, jobId] of jobs) {
        try {
          const status = await jobStatus(jobId)
          set({ serviceError: null })
          if (status.state === "running") continue
          if (status.state === "done") await finishRender(shotId, status)
          else {
            addCost(shotId, status, status.state === "stopped" ? "render (stopped)" : "render (failed)")
            dropJob(shotId)
            setSteps(shotId, {
              render:
                status.state === "stopped"
                  ? { state: "stopped", note: `Stopped after ${fmtTime(status.seconds ?? 0)}` }
                  : { state: "failed", note: (status.error || "Render failed").split("\n").filter(Boolean).pop()?.slice(0, 80) },
            })
            pump()
          }
        } catch (err) {
          set({ serviceError: err instanceof Error ? err.message : String(err) })
        }
      }
    } finally {
      polling = false
    }
  }

  function ensurePolling() {
    if (pollTimer) return
    pollTimer = setInterval(() => void tick(), POLL_MS)
    void tick()
  }

  // ------------------------------------------------------------------ folder

  async function scanMedia(handle: FileSystemDirectoryHandle) {
    try {
      const paths = await listFiles(handle)
      const media: Record<string, string[]> = {}
      for (const path of paths) {
        const name = path.split("/").pop()!
          ; (media[name] ??= []).push(path)
      }
      set({ media, paths })
    } catch {
      set({ media: {}, paths: [] })
    }
  }

  async function openFolder(handle: FileSystemDirectoryHandle, access: Access) {
    set({ folder: handle, folderName: handle.name, access, media: null, paths: null })
    if (access !== "granted") return
    await scanMedia(handle)
    const saved = await loadRun(handle)
    // A story's own run, or the sample when the person asked for it, carries on.
    // Anything else (no run yet, or a sample older versions put there on their
    // own) starts empty. Money already spent stays on the bill.
    const keep =
      saved !== undefined &&
      (saved.kind === "real" ||
        (saved.kind === "sample" && saved.sampleChosen === true && saved.sampleVersion === SAMPLE_VERSION))
    if (saved && keep) {
      set({
        project: saved.project,
        isSample: saved.kind === "sample",
        costs: saved.costs,
        renderJobs: saved.renderJobs,
        lastSavedAt: saved.savedAt,
        askResult: null,
      })
    } else {
      set({ project: emptyProject(handle.name), isSample: false, costs: saved?.costs ?? [], renderJobs: {}, selectedShotId: null })
      if (saved) scheduleSave()
    }
    // Closed between "Starting" and getting a job ID: nothing to follow, and it
    // would hold one of the render places forever.
    for (const shot of get().project.shots) {
      if (shot.steps.render.state === "running" && !get().renderJobs[shot.id]) {
        setSteps(shot.id, { render: { state: "stopped", note: "Interrupted while starting" } })
      }
    }
    // Pick up renders that were running when the app was closed.
    if (Object.keys(get().renderJobs).length > 0) ensurePolling()
    get().applySwitches()
    pump()
  }

  // ------------------------------------------------------------------ actions

  return {
    project: emptyProject(""),
    isSample: false,
    costs: [],
    renderJobs: {},
    selectedShotId: null,
    paused: false,
    serviceError: null,
    capReached: null,
    pastCap: [],

    folder: null,
    folderName: null,
    access: "none",
    lastSavedAt: null,
    saveError: null,
    media: null,
    paths: null,

    selectShot: (selectedShotId) => set({ selectedShotId }),

    setStep: (shotId, step, status) => setSteps(shotId, { [step]: status }),

    askResult: null,

    dismissAskResult: () => set({ askResult: null }),

    askShots: async (shotIds, opts = {}) => {
      const { openaiKey, agentModel } = useSettings.getState()
      const shots = shotIds
        .map(shotById)
        .filter((x): x is Shot => !!x && (askable(x) || (!!opts.retry && retryable(x))))
      if (shots.length === 0) return
      // Taken before anything is awaited, so a second click can't ask twice.
      // The recipe waits too: it must not be approved before its questions arrive.
      for (const shot of shots) {
        asking.add(shot.id)
        setSteps(shot.id, {
          ask: { state: "running", note: "Asking", startedAt: Date.now() },
          recipe: { state: "idle", note: "After the questions" },
        })
      }

      const settle = (shotId: string, questions: Question[]) =>
        setSteps(
          shotId,
          questions.length > 0
            ? {
              ask: { state: "waiting", note: `${questions.length} question${questions.length > 1 ? "s" : ""}` },
              recipe: { state: "idle" },
            }
            : { ask: { state: "done", note: "No questions" }, recipe: { state: "waiting", note: "Your call" } },
          { questions },
        )

      await eachLimited(shots, ASKS_AT_ONCE, async ({ id }) => {
        try {
          let shot = shotById(id)
          if (!shot) return
          // The length question needs the voice's length, which is otherwise
          // only measured when its player is opened.
          if (shot.voice && shot.voice.seconds === undefined) {
            const voice = await get().mediaFile(shot.voice.file)
            const seconds = voice ? await audioSeconds(voice) : undefined
            if (seconds !== undefined) get().setVoiceSeconds(id, seconds)
            shot = shotById(id) ?? shot
          }
          const image = shot.image ? await get().mediaFile(shot.image) : undefined
          const asked = await askQuestions(
            { key: openaiKey, model: agentModel },
            { shot, intent: get().project.intent, frame: image ? await smallDataUrl(image, 768) : undefined },
          )
          // The run may have been replaced while the agent was thinking.
          if (shotById(id)?.steps.ask.state !== "running") return
          const length = lengthQuestion(shot)
          settle(id, length ? [length, ...asked] : asked)
        } catch (err) {
          if (shotById(id)?.steps.ask.state !== "running") return
          const message = err instanceof Error ? err.message : String(err)
          setSteps(id, {
            ask: { state: "failed", note: `Couldn't ask: ${message}` },
            recipe: { state: "waiting", note: "Your call" },
          })
        } finally {
          asking.delete(id)
        }
      })

      // Shots with questions are flagged in the shot list; the person is told
      // outright when the agent found nothing, so a quiet "No questions" isn't
      // mistaken for nothing having happened. A single shot that failed already
      // says so in its own card.
      const result: AskResult = { withQuestions: [], none: [], failed: [] }
      for (const { id } of shots) {
        const ask = shotById(id)?.steps.ask
        if (ask?.state === "waiting") result.withQuestions.push(id)
        else if (ask?.state === "failed") result.failed.push(id)
        else if (ask?.state === "done" && shotById(id)?.questions?.length === 0) result.none.push(id)
      }
      if (result.none.length > 0 || (shots.length > 1 && result.failed.length > 0)) {
        // An ask that finishes while an earlier notice is still open adds to it.
        set((s) => {
          const prev = s.askResult
          if (!prev) return { askResult: result }
          const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])]
          const ids = new Set(shots.map((x) => x.id))
          const keep = (list: string[]) => list.filter((x) => !ids.has(x))
          return {
            askResult: {
              withQuestions: merge(keep(prev.withQuestions), result.withQuestions),
              none: merge(keep(prev.none), result.none),
              failed: merge(keep(prev.failed), result.failed),
            },
          }
        })
      }
      // With the "questions" stop off, the suggested answers are taken at once.
      get().applySwitches()
    },

    answerQuestion: (shotId, questionId, answer) => {
      updateShot(shotId, (shot) => {
        const questions = (shot.questions ?? []).map((q) => (q.id === questionId ? { ...q, answer } : q))
        const left = questions.filter((q) => q.answer === undefined).length
        const steps = { ...shot.steps }
        if (left > 0) {
          steps.ask = { state: "waiting", note: `${left} question${left > 1 ? "s" : ""}` }
        } else {
          steps.ask = { state: "done", note: "Answered" }
          steps.recipe = { state: "waiting", note: "Your call" }
        }
        return { ...shot, questions, steps }
      })
      get().applySwitches()
    },

    setPrompt: (shotId, prompt) => updateShot(shotId, (shot) => ({ ...shot, prompt })),

    approveRecipe: (shotId) => {
      setSteps(
        shotId,
        {
          recipe: { state: "done", note: "Approved" },
          render: { state: "idle", note: get().paused ? "Queued (paused)" : "Queued" },
        },
        { held: undefined },
      )
      pump()
    },

    approveClip: (shotId) => {
      const shot = shotById(shotId)
      if (!shot) return
      setSteps(
        shotId,
        {
          review: { state: "done", note: "Approved" },
          save: { state: "done", note: sceneFolder(shot) },
        },
        { held: undefined },
      )
    },

    unapproveClip: (shotId) =>
      setSteps(
        shotId,
        { review: { state: "waiting", note: "Approval taken back" }, save: { state: "idle" } },
        { held: true },
      ),

    redoClip: async (shotId, { prompt, instruction, newSeed }) => {
      try {
        await keepCurrentClip(shotId, true)
      } catch {
        set({ serviceError: "Couldn't keep a copy of the current clip, so the redo didn't start. Allow the folder again." })
        return
      }
      const shot = shotById(shotId)
      if (!shot) return
      const seeds = (shot.takes ?? []).map((t) => t.seed)
      const seed = newSeed ? Math.max(DEFAULT_SEED, shot.seed ?? DEFAULT_SEED, ...seeds) + 1 : shot.seed
      setSteps(
        shotId,
        { render: { state: "idle", note: "Queued: redo" }, review: { state: "idle" }, save: { state: "idle" } },
        { prompt, seed, instruction, held: undefined },
      )
      pump()
    },

    switchTake: async (shotId, n) => {
      const shot = shotById(shotId)
      const { folder } = get()
      const take = shot?.takes?.find((t) => t.n === n)
      if (!shot?.clip || !take || !folder) return
      const file = await get().projectFile(take.path)
      if (!file) return set({ serviceError: `${take.path} isn't in the folder any more.` })
      try {
        await writeFile(folder, shot.clip, file)
      } catch {
        return set({ serviceError: "Couldn't write the clip. Allow the folder again." })
      }
      setSteps(
        shotId,
        { review: { state: "waiting", note: `Take ${n}` }, save: { state: "idle" } },
        { take: n, prompt: take.prompt ?? shot.prompt, seed: take.seed, held: true },
      )
    },

    stepBack: (shotId) => {
      const shot = shotById(shotId)
      if (!shot || shot.steps.render.state === "running") return
      set({ pastCap: get().pastCap.filter((id) => id !== shotId) })
      if (shot.clip) {
        // The redo didn't happen: show the clip again, with the prompt that made it.
        const take = shot.takes?.find((t) => t.n === shot.take)
        setSteps(
          shotId,
          { render: { state: "done", note: "Redo not rendered" }, review: { state: "waiting", note: "Your call" } },
          { prompt: take?.prompt ?? shot.prompt, seed: take?.seed ?? shot.seed, instruction: undefined, held: true },
        )
      } else {
        setSteps(
          shotId,
          { recipe: { state: "waiting", note: "Your call" }, render: { state: "idle" } },
          { held: true },
        )
      }
    },

    renderAgain: (shotId) => {
      setSteps(shotId, { render: { state: "idle", note: "Queued" }, review: { state: "idle" }, save: { state: "idle" } })
      pump()
    },

    stopRender: async (shotId) => {
      const jobId = get().renderJobs[shotId]
      if (!jobId) {
        setSteps(shotId, { render: { state: "stopped", note: "Stopped" } })
        return
      }
      try {
        const status = await jobCancel(jobId)
        addCost(shotId, status, "render (stopped)")
        dropJob(shotId)
        setSteps(shotId, { render: { state: "stopped", note: `Stopped after ${fmtTime(status.seconds ?? 0)}` } })
        set({ serviceError: null })
      } catch (err) {
        set({ serviceError: err instanceof Error ? err.message : String(err) })
      }
      pump()
    },

    stopAll: async () => {
      set({ paused: true })
      const running = Object.keys(get().renderJobs)
      for (const shotId of running) await get().stopRender(shotId)
    },

    startQueued: () => pump(),

    carryOnPastCap: () => {
      set({ pastCap: get().project.shots.filter(isQueued).map((x) => x.id) })
      get().resume()
    },

    pause: () => set({ paused: true }),

    resume: () => {
      set({ paused: false, capReached: null })
      for (const shot of get().project.shots) {
        if (shot.steps.render.note === "Queued (paused)") setSteps(shot.id, { render: { state: "idle", note: "Queued" } })
      }
      pump()
    },

    setVoiceSeconds: (shotId, seconds) => {
      const shot = shotById(shotId)
      if (!shot?.voice || shot.voice.seconds === seconds) return
      updateShot(shotId, (x) => (x.voice ? { ...x, voice: { ...x.voice, seconds } } : x))
    },

    setCast: (cast, seen) => {
      set((s) => ({
        project: { ...s.project, cast, shots: s.project.shots.map((x) => ({ ...x, seen: seen[x.id] ?? [] })) },
      }))
      scheduleSave()
    },

    setSeen: (shotId, seen) => updateShot(shotId, (shot) => ({ ...shot, seen })),

    loadProject: (project) => {
      // Costs already spent stay on the bill; renders are tied to shot ids
      // that may have changed, so their tracking starts again.
      set({ project, isSample: false, selectedShotId: null, renderJobs: {}, askResult: null })
      scheduleSave()
      get().applySwitches()
    },

    resetSample: () => {
      set({ project: sintelProject, isSample: true, costs: [], renderJobs: {}, selectedShotId: null, paused: false, askResult: null })
      scheduleSave()
    },

    applySwitches: () => {
      const settings = useSettings.getState()
      for (const shot of get().project.shots) {
        if (shot.steps.ask.state === "waiting" && !stopsFor(settings, "questions")) {
          for (const q of shot.questions ?? []) {
            if (q.answer === undefined) get().answerQuestion(shot.id, q.id, q.options[q.suggested])
          }
        }
      }
      for (const shot of get().project.shots) {
        if (shot.held) continue // the person took this one back; only they approve it again
        if (shot.steps.recipe.state === "waiting" && !stopsFor(settings, "recipe")) get().approveRecipe(shot.id)
        if (shot.steps.review.state === "waiting" && !stopsFor(settings, "clipReview")) get().approveClip(shot.id)
      }
    },

    mediaFile: async (name) => {
      const { folder, media, access, project } = get()
      if (!folder || access !== "granted") return undefined
      // The agent answers with a full path inside the folder; the sample data
      // and the planner use bare file names.
      if (name.includes("/")) {
        try {
          return await readFile(folder, name)
        } catch {
          return undefined
        }
      }
      const paths = media?.[name]
      if (!paths?.length) return undefined
      // The Drive samples reuse names across stories (S01_SH01.png exists for
      // Sintel and for Bunny), so prefer a path that mentions this project.
      const hint = project.title.split(/[\s:]/)[0].toLowerCase()
      const path = paths.find((p) => p.toLowerCase().includes(hint)) ?? paths[0]
      try {
        return await readFile(folder, path)
      } catch {
        return undefined
      }
    },

    projectFile: async (path) => {
      const { folder, access } = get()
      if (!folder || access !== "granted") return undefined
      try {
        return await readFile(folder, path)
      } catch {
        return undefined
      }
    },

    restoreFolder: async () => {
      const handle = await savedProjectFolder()
      if (!handle) return
      await openFolder(handle, await folderAccess(handle))
    },

    chooseFolder: async () => {
      const handle = await pickProjectFolder()
      await openFolder(handle, await folderAccess(handle))
    },

    allowFolderAgain: async () => {
      const { folder } = get()
      if (!folder) return
      await openFolder(folder, await requestFolderAccess(folder))
    },

    openStoryFolder: async (handle) => {
      let access = await folderAccess(handle)
      if (access === "prompt") access = await requestFolderAccess(handle)
      await openFolder(handle, access)
    },
  }
})

// A switch turned off lets waiting steps go ahead straight away.
useSettings.subscribe((s, prev) => {
  if (s.humanInTheLoop !== prev.humanInTheLoop || s.stops !== prev.stops) useRun.getState().applySwitches()
  if (s.rendersAtOnce > prev.rendersAtOnce) useRun.getState().startQueued()
})

/** Every step waiting for the person, oldest shot first. */
export function waitingItems(project: Project): { shotId: string; step: StepId; note?: string }[] {
  const items: { shotId: string; step: StepId; note?: string }[] = []
  for (const shot of project.shots) {
    for (const step of STEPS) {
      if (shot.steps[step].state === "waiting") items.push({ shotId: shot.id, step, note: shot.steps[step].note })
    }
  }
  return items
}

export function runCost(costs: CostLine[]): number {
  return costs.reduce((sum, c) => sum + c.dollars, 0)
}

export const queuedCount = (project: Project) => project.shots.filter(isQueued).length

export const runningCount = (project: Project) => project.shots.filter((x) => x.steps.render.state === "running").length
