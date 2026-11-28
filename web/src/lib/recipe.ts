import type { Project, Shot } from "@/types"

/*
 * The recipe for one shot, worked out from the planner and the person's
 * answers (docs/flow.md, "Recipe"). The prompt here is a draft built from the
 * planner; the agent writes the real one once it is connected.
 */

export type VoiceRouting = "in" | "after" | "none"

/*
 * Every shot that has a voice line sends it into the render, so the clip
 * comes out with its sound in it rather than waiting for an edit step that
 * does not exist yet. Whether a mouth should move is a separate question,
 * answered by speaksOnScreen() and carried by the prompt.
 */
export function voiceRouting(shot: Shot): VoiceRouting {
  const answer = shot.questions?.find((q) => q.id === "voice-routing")?.answer
  if (answer) return answer.startsWith("Put") ? "in" : "after"
  // A black shot renders nothing, so its voice can only go on at the edit.
  if (shot.recipeType === "black") return "after"
  return shot.voice ? "in" : "none"
}

/**
 * Is the speaker in frame with their mouth moving? Only then should the
 * model animate lips. The planner's recipe type is what says so.
 */
export function speaksOnScreen(shot: Shot): boolean {
  if (!shot.voice) return false
  const answer = shot.questions?.find((q) => q.id === "voice-routing")?.answer
  if (answer) return answer.startsWith("Put")
  return shot.recipeType === "voice-in"
}

export const VOICE_ROUTING_LABEL: Record<VoiceRouting, string> = {
  in: "Into the render",
  after: "Added after",
  none: "No voice",
}

/** Fit the shot to the voice when the voice is longer, unless the person chose to keep the planner length. */
export function recipeLength(shot: Shot): { seconds: number; why: string } {
  const voice = shot.voice?.seconds
  const lengthAnswer = shot.questions?.find((q) => q.id === "length")?.answer
  const keep = lengthAnswer !== undefined && lengthAnswer.startsWith("Keep")
  if (voice !== undefined && voice > shot.seconds && !keep) {
    return { seconds: voice, why: `planner ${shot.seconds.toFixed(1)} s, fitted to the voice` }
  }
  return { seconds: shot.seconds, why: "from the planner" }
}

/** The LTX frame count for a length: the smallest 8k + 1 that covers it at the given fps. */
export function framesFor(seconds: number, fps: number): number {
  const needed = Math.ceil(seconds * fps)
  return Math.ceil((needed - 1) / 8) * 8 + 1
}

/** How each character seen in this shot looks, as sentences for the prompt. */
export function looks(shot: Shot): string[] {
  return (shot.seen ?? []).map((s) => s.look.trim()).filter(Boolean)
}

/**
 * A draft prompt from the planner. Rules from our test render: describe only
 * what is in frame, and say plainly whether anyone on screen speaks.
 */
export function draftPrompt(shot: Shot, project: Project): string {
  const parts = [
    `${shot.framing}, ${shot.camera.toLowerCase()} camera.`,
    shot.whatWeSee,
    ...looks(shot),
    `The mood is ${shot.emotion.toLowerCase()}.`,
  ]
  // The voice reaches the model either way, so the prompt has to say plainly
  // whether a mouth belongs to it.
  if (speaksOnScreen(shot) && shot.voice) {
    parts.push(`${shot.voice.speaker} speaks on screen, saying: "${shot.voice.line}"`)
  } else if (shot.voice) {
    parts.push(
      `The voice heard is ${shot.voice.speaker}, off screen. No one in frame speaks; every mouth stays closed.`,
    )
  } else {
    parts.push("No one on screen speaks; every mouth stays closed.")
  }
  parts.push(`Style: ${project.intent}`)
  parts.push("Show only what is described; no extra people enter the frame.")
  return parts.join(" ")
}

export function promptFor(shot: Shot, project: Project): string {
  return shot.prompt ?? draftPrompt(shot, project)
}
