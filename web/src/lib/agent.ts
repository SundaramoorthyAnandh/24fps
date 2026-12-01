import type { CastMember, LipSync, Project, Question, RecipeType, Scene, Seen, Shot, StepId, StepStatus } from "@/types"
import { LIP_SYNC_LABEL, RECIPE_LABEL, STEPS } from "@/types"
import { RECIPE_QUESTIONS } from "@/lib/recipe"

/*
 * The agent (docs/flow.md, "Keeping the agent consistent"). It runs in the
 * browser and talks to OpenAI with the person's own key: the key never
 * reaches a server of ours.
 *
 * One call does the whole of screen 2: it reads the Shot Planner PDF, lists
 * the scenes, shots and characters, and says what is missing or wrong in the
 * folder. Same instructions, same answer format, same model, lowest
 * randomness the model allows, so the same inputs give the same shot list.
 */

const RESPONSES_URL = "https://api.openai.com/v1/responses"

export class AgentError extends Error {}

export interface AgentConfig {
  key: string
  model: string
}

type Part =
  | { type: "input_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string; detail: "high" }
  | { type: "input_image"; image_url: string; detail: "low" | "high" }

interface Schema {
  name: string
  schema: Record<string, unknown>
}

/** One call to OpenAI that must answer in the given shape. */
async function ask<T>(
  cfg: AgentConfig,
  { instructions, parts, schema, maxTokens = 16000 }: { instructions: string; parts: Part[]; schema: Schema; maxTokens?: number },
): Promise<T> {
  if (!cfg.key) throw new AgentError("No OpenAI key yet. Add it in Settings.")
  const body = {
    model: cfg.model,
    input: [
      { role: "developer", content: instructions },
      { role: "user", content: parts },
    ],
    text: { format: { type: "json_schema", name: schema.name, strict: true, schema: schema.schema } },
    reasoning: { effort: "low" },
    max_output_tokens: maxTokens,
  }

  let res: Response
  try {
    res = await fetch(RESPONSES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AgentError("Couldn't reach OpenAI. Check your connection.")
  }
  if (res.status === 401) throw new AgentError("OpenAI refused the key. Check it in Settings.")
  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? detail
    } catch {
      /* keep the status text */
    }
    throw new AgentError(`OpenAI said: ${detail}`)
  }

  const data = (await res.json()) as {
    status?: string
    output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[]
  }
  // A reasoning model can put other items before its message, so find it by type.
  for (const item of data.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.type === "refusal") throw new AgentError(`The model declined: ${part.refusal}`)
      if (part.type === "output_text" && part.text) return JSON.parse(part.text) as T
    }
  }
  if (data.status && data.status !== "completed")
    throw new AgentError(`The model stopped early (${data.status}). Try a shorter script or a bigger limit.`)
  throw new AgentError("The model answered with nothing readable.")
}

// --------------------------------------------------------------- the schema

const str = { type: "string" } as const
const enumOf = (values: readonly string[]) => ({ type: "string", enum: [...values] })

const SHOT_FIELDS = {
  id: { ...str, description: "Shot id in the form S01_SH01" },
  sceneId: { ...str, description: "Scene id in the form S01" },
  seconds: { type: "number", description: "Length from the planner, in seconds" },
  framing: str,
  camera: str,
  whatWeSee: { ...str, description: "Only what is inside this frame" },
  emotion: str,
  sound: str,
  lipSync: enumOf(["on", "on-end", "on-small", "off", "vo", "none"]),
  recipeType: enumOf(["voice-in", "voice-after", "silent", "black", "continues"]),
  speaker: { type: ["string", "null"], description: "Who speaks, if anyone" },
  line: { type: ["string", "null"], description: "The spoken line, if any" },
  voiceFile: { type: ["string", "null"], description: "Path of the voice file in the folder, if one matches" },
  imageFile: { type: ["string", "null"], description: "Path of the first-frame image in the folder, if one matches" },
}

const STORY_SCHEMA: Schema = {
  name: "story_read",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["title", "intent", "characters", "scenes", "shots", "findings", "ready"],
    properties: {
      title: str,
      intent: { ...str, description: "One sentence on the look and mood of the whole story" },
      characters: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "inScript", "pictureFile"],
          properties: {
            name: str,
            inScript: { type: "boolean", description: "True if the script names this character" },
            pictureFile: { type: ["string", "null"], description: "Path of their picture in the folder, if there is one" },
          },
        },
      },
      scenes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "title", "location"],
          properties: { id: str, title: str, location: str },
        },
      },
      shots: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: Object.keys(SHOT_FIELDS),
          properties: SHOT_FIELDS,
        },
      },
      findings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["level", "title", "detail"],
          properties: {
            level: enumOf(["ok", "warn", "problem"]),
            title: { ...str, description: "Six words at most" },
            detail: { ...str, description: "One or two plain sentences, saying what to do about it" },
          },
        },
      },
      ready: { type: "boolean", description: "True only if every shot has what it needs to render" },
    },
  },
}

const INSTRUCTIONS = `You prepare a film's shots for an AI video model (LTX-2.5). You are given a Shot Planner PDF and the list of files in the story's folder.

Read the planner and list every scene and every shot exactly as the planner has them. Never invent a shot, a scene or a line.

Match each shot to its files from the list you are given. Two layouts are in use and both are correct: the shot id in the file name (S01_SH01.png), or a folder per scene and shot (images/scene-01/shot-01/). Only ever answer with a path that appears in the list, character for character. Use null when nothing matches.

Set the recipe for each shot:
- voice-in: the speaker is on screen and their mouth moves. The voice goes into the render.
- voice-after: the voice is a voice-over, or the speaker is off screen. The voice is added in the edit.
- silent: no voice line.
- black: nothing to render, a black frame in the edit.
- continues: the second half of a split shot, carrying on from the one before. It has no voice of its own: leave speaker, line and voiceFile null unless the planner gives this half its own line.

A voice file belongs to one shot and one shot only. Never give the same file to two shots, and never attach a voice file to a shot the planner gives no line: a line that goes into two renders is spoken twice in the film.

whatWeSee must describe only what is inside that frame. If a person is mentioned in the planner but is not in this frame, leave them out: naming them makes the model draw them.

In findings, report what would stop a render: a shot with no image, a voice line with no file, a character named in the script with no picture, files that belong to no shot, formats the model cannot read. Add one "ok" finding for each kind of asset that is complete. Be brief and concrete, and name the shot or file. Set ready to true only if every shot that needs an image has one.`

// --------------------------------------------------------------- the result

export interface Finding {
  level: "ok" | "warn" | "problem"
  title: string
  detail: string
}

export interface CharacterRead {
  name: string
  inScript: boolean
  pictureFile: string | null
}

interface ShotRead {
  id: string
  sceneId: string
  seconds: number
  framing: string
  camera: string
  whatWeSee: string
  emotion: string
  sound: string
  lipSync: LipSync
  recipeType: RecipeType
  speaker: string | null
  line: string | null
  voiceFile: string | null
  imageFile: string | null
}

interface StoryRead {
  title: string
  intent: string
  characters: CharacterRead[]
  scenes: Scene[]
  shots: ShotRead[]
  findings: Finding[]
  ready: boolean
}

export interface StoryPlan {
  project: Project
  characters: CharacterRead[]
  findings: Finding[]
  ready: boolean
}

function freshSteps(shot: ShotRead): Record<StepId, StepStatus> {
  const steps = {} as Record<StepId, StepStatus>
  for (const step of STEPS) steps[step] = { state: "idle" }
  // Questions are asked on demand from the recipe card (askQuestions), so the
  // recipe is the first stop until then.
  steps.ask = { state: "idle", note: "Not asked yet" }
  steps.recipe = { state: "waiting", note: "Your call" }
  // Nothing to render for a black shot; it is cut in at the edit.
  if (shot.recipeType === "black") {
    steps.recipe = { state: "done", note: `Black, ${shot.seconds.toFixed(1)} s` }
    steps.render = { state: "skipped", note: "No render" }
    steps.review = { state: "skipped", note: "Nothing to review" }
    steps.save = { state: "skipped", note: "At the edit" }
  }
  return steps
}

/*
 * One voice file belongs to one shot. On the agent's first run against a real
 * planner it gave the second half of a split shot (recipeType "continues") the
 * voice file of the half before it, with an empty line. voiceRouting() sends
 * any shot's voice into its render, so that line would have been spoken twice
 * in the film (docs/flow.md, decision 61). The half that carries the line
 * keeps the file; the other loses it, and the person is told in findings.
 */
function oneVoicePerShot(shots: ShotRead[]): { shots: ShotRead[]; findings: Finding[] } {
  const keeps = new Map<string, ShotRead>()
  for (const shot of shots) {
    if (!shot.voiceFile) continue
    const held = keeps.get(shot.voiceFile)
    // The shot with the line wins; with no line on either, the first one does.
    if (!held || (!held.line?.trim() && shot.line?.trim())) keeps.set(shot.voiceFile, shot)
  }
  const findings: Finding[] = []
  const out = shots.map((shot) => {
    if (!shot.voiceFile || keeps.get(shot.voiceFile) === shot) return shot
    findings.push({
      level: "warn",
      title: `${shot.id} left silent`,
      detail: `${shot.voiceFile} is ${keeps.get(shot.voiceFile)?.id}'s line, so ${shot.id} was left with no voice. Sharing it would have the line spoken twice. Check the planner if ${shot.id} has a line of its own.`,
    })
    return { ...shot, voiceFile: null, speaker: null, line: null }
  })
  return { shots: out, findings }
}

function toShot(read: ShotRead): Shot {
  return {
    id: read.id,
    sceneId: read.sceneId,
    seconds: read.seconds,
    framing: read.framing,
    camera: read.camera,
    whatWeSee: read.whatWeSee,
    emotion: read.emotion,
    sound: read.sound,
    lipSync: read.lipSync,
    recipeType: read.recipeType,
    image: read.imageFile ?? undefined,
    voice:
      read.voiceFile && read.speaker
        ? { file: read.voiceFile, speaker: read.speaker, line: read.line ?? "" }
        : undefined,
    steps: freshSteps(read),
  }
}

function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new AgentError(`Couldn't read ${file.name}.`))
    reader.readAsDataURL(file)
  })
}

/**
 * Screen 2 in one call: read the planner, list the scenes and shots, match
 * every file, and say what is missing.
 */
export async function readStory(
  cfg: AgentConfig,
  input: { script: File; paths: string[]; storyName: string; description?: string; renderSize: [number, number]; fps: number },
): Promise<StoryPlan> {
  const script = await dataUrl(input.script)
  const about = [
    `Story name: ${input.storyName}`,
    input.description ? `What the person says about it: ${input.description}` : "",
    "",
    `Files in the folder (${input.paths.length}):`,
    ...input.paths.map((p) => `- ${p}`),
  ]
    .filter(Boolean)
    .join("\n")

  const read = await ask<StoryRead>(cfg, {
    instructions: INSTRUCTIONS,
    schema: STORY_SCHEMA,
    parts: [
      { type: "input_file", filename: input.script.name, file_data: script, detail: "high" },
      { type: "input_text", text: about },
    ],
  })

  const voiced = oneVoicePerShot(read.shots)
  const shots = voiced.shots.map(toShot)
  const scenes = read.scenes.length > 0 ? read.scenes : scenesFromShots(shots)
  return {
    project: {
      title: read.title || input.storyName,
      aspect: "2.35:1",
      fps: input.fps,
      renderSize: input.renderSize,
      intent: read.intent,
      scenes,
      shots,
    },
    characters: read.characters,
    findings: [...voiced.findings, ...read.findings],
    ready: read.ready,
  }
}

/** A scene row for every scene the shots mention, if the model gave none. */
function scenesFromShots(shots: Shot[]): Scene[] {
  const ids = [...new Set(shots.map((s) => s.sceneId))].sort()
  return ids.map((id) => ({ id, title: `Scene ${id.replace(/^S/, "")}`, location: "" }))
}

// ------------------------------------------------------- redo: a follow-up

const REVISE_INSTRUCTIONS = `You revise one prompt for an image-to-video model (LTX-2.5). The person has watched the clip the prompt produced and says what should change.

The video model remembers nothing between renders: it sees only the first frame, the voice (if any) and this prompt. So turn the person's instruction into a complete new prompt.

Change only what the instruction asks for and keep every other sentence as it is. Keep any spoken line word for word. Describe what should be seen rather than what should not, where you can. Never name a person or thing that is not in this frame unless the instruction asks for it to enter.

In changed, say in one plain sentence what you changed. In caution, say in one plain sentence why a new prompt may not be enough (for example the first frame is fixed, or the length comes from the voice); otherwise use null.`

export interface RevisedPrompt {
  prompt: string
  changed: string
  caution: string | null
}

/** Turn "what should change" into a new prompt, for the person to check before it renders. */
export async function revisePrompt(
  cfg: AgentConfig,
  input: { prompt: string; instruction: string; whatWeSee: string },
): Promise<RevisedPrompt> {
  return ask<RevisedPrompt>(cfg, {
    instructions: REVISE_INSTRUCTIONS,
    maxTokens: 4000,
    schema: {
      name: "revised_prompt",
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["prompt", "changed", "caution"],
        properties: { prompt: str, changed: str, caution: { type: ["string", "null"] } },
      },
    },
    parts: [
      {
        type: "input_text",
        text: `What the planner says is in this frame: ${input.whatWeSee}\n\nThe prompt that made the clip:\n${input.prompt}\n\nWhat the person wants changed:\n${input.instruction}`,
      },
    ],
  })
}

// ------------------------------------------------------- questions, per shot

/** More than this and the person is filling in a form, not answering what is unclear. */
export const QUESTIONS_PER_SHOT = 3

const QUESTION_INSTRUCTIONS = `You prepare one shot of a film for an image-to-video model (LTX-2.5). You get the shot's row from the Shot Planner, the story's mood, who is seen in it, and its first frame.

Ask the director only what the planner leaves genuinely unclear AND what would change the picture the model draws. Zero questions is the usual, correct answer: ask nothing when the planner already says enough. Never ask more than ${QUESTIONS_PER_SHOT}.

Good things to ask about, only when the row and the frame leave them open: which way someone turns or moves, what an action looks like and when in the shot it happens, how big a movement is, an expression, what enters or leaves the frame, what a vague camera move does.

Never ask about:
- anything the row or the first frame already settles
- sound, music, the voice, whether the voice goes into the render, or the shot's length (the app decides these itself)
- the edit: fades, cuts, trims, black frames
- anyone or anything not in this frame
- render size, cost, or style choices the story's mood already sets

Each question: one short plain sentence, under 25 words, naming what is unclear.
Each option: a complete sentence in the present tense that can be pasted into a video prompt as it stands, describing only what is in frame (for example "She turns her head to the left first."). Two or three options that exclude each other. Never use negatives such as "no helmet".
suggested is the index of the option most faithful to the planner and the story's mood.
id: a short kebab-case name for what is asked, such as turn-direction. Never "voice-routing" or "length".`

const QUESTION_SCHEMA: Schema = {
  name: "shot_questions",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["questions"],
    properties: {
      questions: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "text", "options", "suggested"],
          properties: {
            id: str,
            text: str,
            options: { type: "array", items: str },
            suggested: { type: "integer", description: "Index into options" },
          },
        },
      },
    },
  },
}

function shotForQuestions(shot: Shot, intent: string): string {
  const voice = shot.voice
    ? `${shot.voice.speaker}: "${shot.voice.line}"${shot.voice.seconds !== undefined ? ` (${shot.voice.seconds.toFixed(1)} s)` : ""}`
    : "none"
  const seen = shot.seen === undefined ? "not matched yet" : shot.seen.map((s) => s.look || s.name).join(" ") || "nobody"
  return [
    `Story mood: ${intent || "not given"}`,
    `Shot ${shot.id}, ${shot.seconds.toFixed(1)} s`,
    `Framing: ${shot.framing}`,
    `Camera: ${shot.camera}`,
    `What we see: ${shot.whatWeSee}`,
    `Emotion: ${shot.emotion}`,
    `Sound: ${shot.sound}`,
    `Lip sync: ${LIP_SYNC_LABEL[shot.lipSync]}`,
    `Recipe: ${RECIPE_LABEL[shot.recipeType]}`,
    `Voice: ${voice}`,
    `Who is seen: ${seen}`,
  ].join("\n")
}

/** Whatever the model answers, keep only questions the cards and the recipe can use. */
function usableQuestions(read: Question[]): Question[] {
  const ids = new Set<string>()
  const out: Question[] = []
  for (const q of read) {
    const id = q.id.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    const options = [...new Set(q.options.map((o) => o.trim()).filter(Boolean))]
    if (!id || ids.has(id) || RECIPE_QUESTIONS.has(id) || !q.text.trim() || options.length < 2) continue
    ids.add(id)
    const picked = q.options[q.suggested]?.trim()
    out.push({ id, text: q.text.trim(), options, suggested: Math.max(0, picked ? options.indexOf(picked) : 0) })
    if (out.length === QUESTIONS_PER_SHOT) break
  }
  return out
}

/** One call per shot: what the planner leaves unclear, each with a suggested answer. Often nothing. */
export async function askQuestions(
  cfg: AgentConfig,
  input: { shot: Shot; intent: string; frame?: string },
): Promise<Question[]> {
  const parts: Part[] = [{ type: "input_text", text: shotForQuestions(input.shot, input.intent) }]
  if (input.frame) {
    parts.push({ type: "input_text", text: "First frame:" }, { type: "input_image", image_url: input.frame, detail: "low" })
  } else {
    parts.push({ type: "input_text", text: "(no first frame)" })
  }
  const read = await ask<{ questions: Question[] }>(cfg, {
    instructions: QUESTION_INSTRUCTIONS,
    schema: QUESTION_SCHEMA,
    maxTokens: 4000,
    parts,
  })
  return usableQuestions(read.questions)
}

// ------------------------------------------------- characters, shot by shot

const CAST_INSTRUCTIONS = `You prepare character references for an image-to-video model (LTX-2.5). You get the story's character pictures, each after its path, then every shot with its first frame and what the planner says happens.

First list the characters: one entry each, with the paths of their pictures exactly as given. Leave out pictures of characters who are not in this story.

Then, for every shot, list only the characters who are seen at any moment of it, including someone who enters later. Nobody who is only heard, or only mentioned.

For each one write look: one sentence, starting with their name, describing ONLY the parts of them this shot shows, as they appear in their pictures: hair, beard, face paint, piercings, headwear, clothing, colours, tattoos. If only an arm or a back is seen, describe only that. Never describe a face that is not seen: the model would show it. Never use negatives such as "no helmet".

Set face to true only if their face is seen clearly at some moment of the shot. Their pictures are then sent to the video model, and every extra character on that sheet makes the others less faithful.`

const CAST_SCHEMA: Schema = {
  name: "story_cast",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["cast", "shots"],
    properties: {
      cast: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "pictures"],
          properties: { name: str, pictures: { type: "array", items: str } },
        },
      },
      shots: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "seen"],
          properties: {
            id: str,
            seen: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["name", "look", "face"],
                properties: { name: str, look: str, face: { type: "boolean" } },
              },
            },
          },
        },
      },
    },
  },
}

/** One call for the whole story: who the characters are and what of them each shot shows. */
export async function readCast(
  cfg: AgentConfig,
  input: { pictures: { path: string; url: string }[]; shots: { id: string; whatWeSee: string; url?: string }[] },
): Promise<{ cast: CastMember[]; seen: Record<string, Seen[]> }> {
  const parts: Part[] = []
  for (const p of input.pictures) {
    parts.push({ type: "input_text", text: `Character picture: ${p.path}` }, { type: "input_image", image_url: p.url, detail: "high" })
  }
  for (const s of input.shots) {
    parts.push({ type: "input_text", text: `Shot ${s.id}: ${s.whatWeSee}${s.url ? " First frame:" : " (no first frame)"}` })
    if (s.url) parts.push({ type: "input_image", image_url: s.url, detail: "low" })
  }
  const read = await ask<{
    cast: CastMember[]
    shots: { id: string; seen: { name: string; look: string; face: boolean }[] }[]
  }>(cfg, { instructions: CAST_INSTRUCTIONS, schema: CAST_SCHEMA, parts })

  // Only paths that were really sent, whatever the model answers.
  const real = new Set(input.pictures.map((p) => p.path))
  const cast = read.cast.map((c) => ({ ...c, pictures: c.pictures.filter((p) => real.has(p)) }))
  const names = new Set(cast.map((c) => c.name))
  const seen: Record<string, Seen[]> = {}
  for (const shot of read.shots) {
    seen[shot.id] = shot.seen.filter((x) => names.has(x.name)).map((x) => ({ name: x.name, look: x.look, picture: x.face }))
  }
  return { cast, seen }
}
