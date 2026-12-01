import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { StopId } from "@/types"
import { DEFAULT_AGENT_MODEL } from "@/lib/openai"

/*
 * Settings, saved in the browser (docs/flow.md, "Settings" and decision 19).
 * The OpenAI key is stored here too, in this browser only; it is sent to
 * OpenAI and nowhere else.
 */

export type QuestionStyle = "cards" | "chat"
export type SaveTo = "computer" | "drive"
export type Retries = 0 | 1 | 2 | 3

/* Body text in px. The app's small text is Tailwind's text-xs (0.75rem), so
 * the root size is textSize / 0.75 and every other size follows from it. */
export const MIN_TEXT_SIZE = 10
export const MAX_TEXT_SIZE = 32
export const ROOT_FOR_TEXT = (px: number) => px / 0.75

/* Left alone, the text follows the screen: a 4K panel is usually further
 * away, or the same text would be half the size. The slider overrides it. */
const AUTO_STEPS: [minWidth: number, px: number][] = [
  [3840, 16],
  [2560, 14],
  [1920, 13],
  [0, 12],
]

export function autoTextSize(screenWidth: number): number {
  return AUTO_STEPS.find(([min]) => screenWidth >= min)![1]
}

/*
 * What the renders look like (docs/flow.md, "Render quality"). Width and
 * height must divide by 64, which is why none of these is exactly 2.35:1.
 * The default matches the shot images we are given (1920 x 818), so nothing
 * is thrown away before the model starts.
 */
export const RENDER_SIZES: { label: string; size: [number, number]; note: string }[] = [
  { label: "1344 × 576", size: [1344, 576], note: "Cheapest. Below 720p; measured at about $0.11 a shot" },
  { label: "1920 × 832", size: [1920, 832], note: "Matches your shot images. Not measured yet" },
  { label: "2560 × 1088", size: [2560, 1088], note: "Sharper than 1080p. Not measured yet" },
  { label: "3840 × 1664", size: [3840, 1664], note: "4K wide. Slow and dear; may hit the 20-minute limit" },
]

/* Dollars per run, for a new browser. Thirteen Sintel shots at the measured
 * $0.14 come to about $1.85, so this leaves room for redos without letting a
 * runaway queue eat the credit. */
export const DEFAULT_SPENDING_CAP = 5

export const MIN_STEPS = 10
export const MAX_STEPS = 50
/** The LTX CLI's own default. More steps means better and slower. */
export const DEFAULT_STEPS = 30

/** Same cost per clip however many run; more only means less waiting. */
export const RENDERS_AT_ONCE = [1, 2, 3] as const
export type RendersAtOnce = (typeof RENDERS_AT_ONCE)[number]

export interface SettingsState {
  openaiKey: string
  /** Body text in px; null means follow the screen (the rest of the type scales with it). */
  textSize: number | null
  /** The OpenAI model the agent uses; pinned so runs stay the same. */
  agentModel: string
  /** Width and height every shot is rendered at; both divide by 64. */
  renderSize: [number, number]
  /** Denoising steps in the first stage: higher is better and slower. */
  renderSteps: number
  /** How many renders may run at the same time, each on its own GPU. */
  rendersAtOnce: RendersAtOnce
  questionStyle: QuestionStyle
  /** The global human-in-the-loop switch. It wins over the step switches. */
  humanInTheLoop: boolean
  /** One switch per step that can stop for a person. Kept while global is off. */
  stops: Record<StopId, boolean>
  retries: Retries
  /**
   * Dollars per run; null means no cap. The queue checks it before each
   * render. It only sees renders this app starts: spending from a terminal
   * or another session is caught by Modal's own spend limit, not this.
   */
  spendingCap: number | null
  startingCredit: number
  saveTo: SaveTo
  /** The render service on Modal; starts from VITE_RENDER_URL / VITE_RENDER_TOKEN in web/.env.local. */
  renderUrl: string
  renderToken: string
  /** Demo mode: renders stay in this browser and cost nothing (lib/demoRender.ts). */
  demoMode: boolean

  setOpenaiKey: (key: string) => void
  setTextSize: (px: number) => void
  /** Go back to following the screen. */
  setAutoTextSize: () => void
  setAgentModel: (model: string) => void
  setRenderSize: (size: [number, number]) => void
  setRenderSteps: (steps: number) => void
  setRendersAtOnce: (n: RendersAtOnce) => void
  setQuestionStyle: (style: QuestionStyle) => void
  setHumanInTheLoop: (on: boolean) => void
  setStop: (stop: StopId, on: boolean) => void
  setRetries: (n: Retries) => void
  setSpendingCap: (dollars: number | null) => void
  setStartingCredit: (dollars: number) => void
  setSaveTo: (where: SaveTo) => void
  setRenderService: (url: string, token: string) => void
  setDemoMode: (on: boolean) => void
}

/*
 * Where the render service is. The env file wins, which is how local dev works.
 * With nothing set, this copy of the app was served by the render service
 * itself, so the page's own address is the service's address and no CORS rule
 * is needed. On localhost that is not true, because the dev server is not the
 * service, so there we stay empty and wait for Settings (docs/flow.md,
 * decision 59).
 */
function defaultRenderUrl(): string {
  const fromEnv = (import.meta.env.VITE_RENDER_URL as string | undefined)?.trim()
  if (fromEnv) return fromEnv
  if (typeof window === "undefined") return ""
  const host = window.location.hostname
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]"
  return local ? "" : window.location.origin
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      openaiKey: "",
      textSize: null,
      agentModel: DEFAULT_AGENT_MODEL,
      renderSize: [1920, 832],
      renderSteps: DEFAULT_STEPS,
      rendersAtOnce: 3,
      questionStyle: "cards",
      humanInTheLoop: true,
      stops: { shotList: true, questions: true, recipe: true, clipReview: true },
      retries: 2,
      spendingCap: DEFAULT_SPENDING_CAP,
      startingCredit: 30,
      saveTo: "computer",
      renderUrl: defaultRenderUrl(),
      renderToken: (import.meta.env.VITE_RENDER_TOKEN as string | undefined) ?? "",
      demoMode: false,

      setOpenaiKey: (openaiKey) => set({ openaiKey: openaiKey.trim() }),
      setTextSize: (px) => set({ textSize: Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(px))) }),
      setAutoTextSize: () => set({ textSize: null }),
      setAgentModel: (agentModel) => set({ agentModel: agentModel.trim() || DEFAULT_AGENT_MODEL }),
      setRenderSize: (renderSize) => set({ renderSize }),
      setRenderSteps: (steps) => set({ renderSteps: Math.min(MAX_STEPS, Math.max(MIN_STEPS, Math.round(steps))) }),
      setRendersAtOnce: (rendersAtOnce) => set({ rendersAtOnce }),
      setQuestionStyle: (questionStyle) => set({ questionStyle }),
      setHumanInTheLoop: (humanInTheLoop) => set({ humanInTheLoop }),
      setStop: (stop, on) => set((s) => ({ stops: { ...s.stops, [stop]: on } })),
      setRetries: (retries) => set({ retries }),
      setSpendingCap: (spendingCap) => set({ spendingCap }),
      setStartingCredit: (startingCredit) => set({ startingCredit }),
      setSaveTo: (saveTo) => set({ saveTo }),
      setRenderService: (renderUrl, renderToken) => set({ renderUrl: renderUrl.trim(), renderToken: renderToken.trim() }),
      setDemoMode: (demoMode) => set({ demoMode }),
    }),
    {
      name: "24fps-settings",
      version: 1,
      // Settings saved before the render service existed: fill it in from the env file.
      merge: (saved, current) => {
        const s = { ...current, ...(saved as Partial<SettingsState>) }
        if (!s.renderUrl) s.renderUrl = current.renderUrl
        if (!s.renderToken) s.renderToken = current.renderToken
        if (typeof s.demoMode !== "boolean") s.demoMode = false
        if (!s.agentModel) s.agentModel = current.agentModel
        if (s.textSize === undefined) s.textSize = current.textSize
        if (!s.renderSize) s.renderSize = current.renderSize
        if (!s.renderSteps) s.renderSteps = current.renderSteps
        if (!RENDERS_AT_ONCE.includes(s.rendersAtOnce)) s.rendersAtOnce = current.rendersAtOnce
        return s
      },
    },
  ),
)

/** Does this step stop for the person right now? Global switch first, then the step's own. */
export function stopsFor(state: Pick<SettingsState, "humanInTheLoop" | "stops">, stop: StopId): boolean {
  return state.humanInTheLoop && state.stops[stop]
}
