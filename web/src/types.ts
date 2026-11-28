/** The five steps every shot goes through (docs/flow.md, "The flow"). */
export const STEPS = ["ask", "recipe", "render", "review", "save"] as const
export type StepId = (typeof STEPS)[number]

export const STEP_LABEL: Record<StepId, string> = {
  ask: "Ask",
  recipe: "Recipe",
  render: "Render",
  review: "Review",
  save: "Save",
}

/** Steps that can stop for a person. Render and save never do. */
export type StopId = "shotList" | "questions" | "recipe" | "clipReview"

/** Which stop switch governs a step on the canvas. */
export const STEP_STOP: Partial<Record<StepId, StopId>> = {
  ask: "questions",
  recipe: "recipe",
  review: "clipReview",
}

export type StepState =
  | "idle" // not started
  | "running" // working right now
  | "waiting" // waiting for the person
  | "done"
  | "skipped" // not needed for this shot, e.g. no render for a black shot
  | "failed"
  | "stopped" // the person stopped it; can be run again

export const STATE_LABEL: Record<StepState, string> = {
  idle: "Not started",
  running: "Running",
  waiting: "Your call",
  done: "Done",
  skipped: "Skipped",
  failed: "Failed",
  stopped: "Stopped",
}

export interface StepStatus {
  state: StepState
  /** Short text under the step name, e.g. "2 questions", "1m 48s". */
  note?: string
  /** When a running step started (ms since epoch), for the live timer. */
  startedAt?: number
}

/** How a shot is made (the "recipe type" on the Read the planner screen). */
export type RecipeType =
  | "voice-in" // speaker on screen: the voice goes into the render
  | "voice-after" // speaker off screen or voice-over: voice added in the edit
  | "silent" // no voice line
  | "black" // nothing to render: a black clip in the edit
  | "continues" // second half of a split shot, starts from the first half's last frame

export const RECIPE_LABEL: Record<RecipeType, string> = {
  "voice-in": "Voice in",
  "voice-after": "Voice after",
  silent: "Silent",
  black: "Black",
  continues: "Continues",
}

/** The planner's LIP SYNC column. */
export type LipSync = "on" | "on-end" | "on-small" | "off" | "vo" | "none"

export const LIP_SYNC_LABEL: Record<LipSync, string> = {
  on: "On",
  "on-end": "On (end)",
  "on-small": "On (small)",
  off: "Off",
  vo: "Voice-over",
  none: "—",
}

export interface VoiceLine {
  file: string
  speaker: string
  line: string
  /** Measured length in seconds; undefined until the file check reads it. */
  seconds?: number
}

/** A question the agent asks about one shot (question cards). */
export interface Question {
  id: string
  text: string
  options: string[]
  /** Index of the suggested option, picked by default. */
  suggested: number
  /** The person's answer once given: one of the options, or their own words. */
  answer?: string
}

/** A character in the story and their reference pictures. */
export interface CastMember {
  name: string
  /** Paths in the story folder, e.g. "character-references/Shaman_face.png". */
  pictures: string[]
}

/** A character as seen in one shot. */
export interface Seen {
  name: string
  /** What of them is visible in this shot, in words; goes into the prompt. */
  look: string
  /** Their face is seen, so their pictures go to the video model too. */
  picture: boolean
}

/** One finished render of a shot. Every take is kept, so a redo never loses the clip before it. */
export interface Take {
  n: number
  /** Where this take is kept, e.g. "outputs/scene-01/takes/S01_SH10_take2.mp4". */
  path: string
  /** The prompt it was rendered with; missing for a clip made before takes were kept. */
  prompt?: string
  seed: number
  /** The follow-up instruction that led to it, if any. */
  instruction?: string
  dollars?: number
  at: string // ISO time
}

export interface Shot {
  id: string // e.g. "S01_SH10"
  sceneId: string // e.g. "S01"
  /** Length from the Shot Planner, in seconds. */
  seconds: number
  framing: string
  camera: string
  whatWeSee: string
  emotion: string
  sound: string
  lipSync: LipSync
  image?: string
  voice?: VoiceLine
  recipeType: RecipeType
  /** For a split shot's second half: the shot it continues from. */
  continues?: string
  /** The agent's questions for this shot, if it has any. */
  questions?: Question[]
  /** The prompt as approved or edited; undefined means the draft from the planner. */
  prompt?: string
  /** The rendered clip, as a path inside the project folder. */
  clip?: string
  /** Who is seen in this shot; undefined until characters are matched to shots. */
  seen?: Seen[]
  /** Every finished render, oldest first. */
  takes?: Take[]
  /** Which take `clip` currently holds. */
  take?: number
  /** The seed for the next render; the same prompt and seed give the same clip. */
  seed?: number
  /** The follow-up instruction behind the render now queued or running. */
  instruction?: string
  /** The person took an approval back: a switched-off stop must not approve it again for them. */
  held?: boolean
  steps: Record<StepId, StepStatus>
}

export interface Scene {
  id: string // "S01"
  title: string
  location: string
}

export interface Project {
  title: string
  aspect: string
  fps: number
  /** Width × height we render at (divisible by 64 for the two-stage pipeline). */
  renderSize: [number, number]
  intent: string
  scenes: Scene[]
  shots: Shot[]
  /** The story's characters; undefined until they are matched to shots. */
  cast?: CastMember[]
}
