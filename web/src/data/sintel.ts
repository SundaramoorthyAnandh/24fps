import type { Project, Shot, StepId, StepStatus } from "@/types"

/*
 * Sintel sample, taken from Shot-Planner_Sintel.pdf in the team Drive.
 * Shot facts (length, framing, lip sync, lines) are real. Every shot starts
 * at the beginning: its recipe waits for approval (S01_SH04 has questions
 * first), and nothing is shown as rendered until it really is. Voice lengths
 * are measured when the voice files load (S01_SH10's 3.74 s is pre-filled).
 * The questions are written by hand until the agent is connected.
 */

/** Bump when the sample changes, so an older saved sample run is replaced. */
export const SAMPLE_VERSION = 3

type Steps = Record<StepId, StepStatus>

const idle: StepStatus = { state: "idle" }
const steps = (s: Partial<Steps>): Steps => ({
  ask: idle,
  recipe: idle,
  render: idle,
  review: idle,
  save: idle,
  ...s,
})
const done = (note?: string): StepStatus => ({ state: "done", note })

const plannerShots: Shot[] = [
  {
    id: "S01_SH01",
    sceneId: "S01",
    seconds: 5.5,
    framing: "Wide, high angle",
    camera: "Slow drift down",
    whatWeSee:
      "Fade in from black. Looking down from the roof at the glowing fire pit; dark hanging pots in the foreground. The shaman's arm moves into frame holding a long blade.",
    emotion: "Ominous",
    sound: "Fire crackle, low drone",
    lipSync: "off",
    image: "S01_SH01.png",
    voice: { file: "S01_SH01_SHAMAN.mp3", speaker: "Shaman", line: "This blade has a dark past." },
    recipeType: "voice-after",
    steps: steps({
      ask: done("Answered"),
      recipe: done("Voice after"),
      render: done("1m 48s"),
      review: done("Approved"),
      save: done("scene-01"),
    }),
  },
  {
    id: "S01_SH02",
    sceneId: "S01",
    seconds: 6.5,
    framing: "Low angle to medium",
    camera: "Tilt down, rack focus",
    whatWeSee:
      "Under the domed roof the shaman lifts Sintel's blade to inspect it. The camera tilts down along the hilt, then focus shifts to Sintel behind him, waking on the bed.",
    emotion: "Foreboding",
    sound: "Metal scrape, fire",
    lipSync: "off",
    image: "S01_SH02.png",
    voice: { file: "S01_SH02_SHAMAN.mp3", speaker: "Shaman", line: "It has shed much innocent blood." },
    recipeType: "voice-after",
    steps: steps({
      ask: done("Answered"),
      recipe: done("Voice after"),
      render: done("1m 55s"),
      review: done("Approved"),
      save: done("scene-01"),
    }),
  },
  {
    id: "S01_SH03",
    sceneId: "S01",
    seconds: 2.3,
    framing: "Over-the-shoulder medium",
    camera: "Static",
    whatWeSee:
      "From behind Sintel: she sits by the small fire, back to camera; the shaman crouches across from her, stirring a pot.",
    emotion: "Wary",
    sound: "Fire, bubbling pot",
    lipSync: "none",
    image: "S01_SH03.png",
    recipeType: "silent",
    steps: steps({
      ask: done("No questions"),
      recipe: done("Silent"),
      render: done("1m 31s"),
      review: { state: "waiting", note: "Your call" },
    }),
  },
  {
    id: "S01_SH04",
    sceneId: "S01",
    seconds: 1.9,
    framing: "Close-up",
    camera: "Static",
    whatWeSee: "Sintel watches him warily, her face lit orange by the fire.",
    emotion: "Wary, guilty",
    sound: "Fire",
    lipSync: "off",
    image: "S01_SH04.png",
    voice: {
      file: "S01_SH04_SHAMAN.mp3",
      speaker: "Shaman",
      line: "You're a fool for traveling alone, so completely unprepared.",
    },
    recipeType: "voice-after",
    questions: [
      {
        id: "voice-routing",
        text: "The Shaman speaks off-screen in this shot. Render Sintel with her mouth still and add his voice afterwards?",
        options: ["Yes, add the voice afterwards", "Put the voice into the render"],
        suggested: 0,
      },
      {
        id: "length",
        text: "The planner gives this shot 1.9 s. If the Shaman's line runs longer, should the shot grow to fit it?",
        options: ["Fit the shot to the voice", "Keep 1.9 s and let the line run over the next shot"],
        suggested: 0,
      },
    ],
    steps: steps({ ask: { state: "waiting", note: "2 questions" } }),
  },
  {
    id: "S01_SH05",
    sceneId: "S01",
    seconds: 3.1,
    framing: "Over-the-shoulder on Shaman",
    camera: "Static",
    whatWeSee:
      "Past Sintel's red hair, the shaman pours broth into a bowl, then leans forward into the light, revealing his painted face and beard.",
    emotion: "Gruff care",
    sound: "Ladle, fire",
    lipSync: "on-end",
    image: "S01_SH05.png",
    voice: { file: "S01_SH05_SHAMAN.mp3", speaker: "Shaman", line: "You're lucky your blood's still flowing." },
    recipeType: "voice-in",
    steps: steps({
      ask: done("No questions"),
      recipe: done("Voice in"),
      render: { state: "running", startedAt: Date.now() - 42_000 },
    }),
  },
  {
    id: "S01_SH06",
    sceneId: "S01",
    seconds: 3.2,
    framing: "Medium",
    camera: "Static",
    whatWeSee: "Sintel reaches out and takes the bowl in both hands, looking up at him.",
    emotion: "Cautious gratitude",
    sound: "Fire",
    lipSync: "on",
    image: "S01_SH06.png",
    voice: { file: "S01_SH06_SINTEL.mp3", speaker: "Sintel", line: "Thank you." },
    recipeType: "voice-in",
    steps: steps({}),
  },
  {
    id: "S01_SH07",
    sceneId: "S01",
    seconds: 4.7,
    framing: "Wide, low angle",
    camera: "Static",
    whatWeSee:
      "The whole hut: Sintel sits on the left with the bowl; the shaman crosses behind the fire and settles down opposite her.",
    emotion: "Curiosity",
    sound: "Footsteps, fire",
    lipSync: "on-small",
    image: "S01_SH07.png",
    voice: {
      file: "S01_SH07_SHAMAN.mp3",
      speaker: "Shaman",
      line: "So... What brings you to the land of the gatekeepers?",
    },
    recipeType: "voice-in",
    steps: steps({}),
  },
  {
    id: "S01_SH08",
    sceneId: "S01",
    seconds: 3.0,
    framing: "Close-up",
    camera: "Static",
    whatWeSee: "Sintel lowers her eyes to the bowl, hesitating before she answers.",
    emotion: "Hesitation, sadness",
    sound: "Fire",
    lipSync: "off",
    image: "S01_SH08.png",
    recipeType: "silent",
    steps: steps({}),
  },
  {
    id: "S01_SH09",
    sceneId: "S01",
    seconds: 4.1,
    framing: "Insert, top-down",
    camera: "Slow push-in",
    whatWeSee:
      "Close on Sintel's hands holding the bowl; a faint reflection moves on the pale surface of the broth.",
    emotion: "Longing",
    sound: "Soft music",
    lipSync: "off",
    image: "S01_SH09.png",
    voice: { file: "S01_SH09_SINTEL.mp3", speaker: "Sintel", line: "I'm searching for someone." },
    recipeType: "voice-after",
    steps: steps({}),
  },
  {
    id: "S01_SH10",
    sceneId: "S01",
    seconds: 2.9,
    framing: "Close-up",
    camera: "Static",
    whatWeSee: "The shaman studies her, pipe in his mouth, firelight on his painted face.",
    emotion: "Curiosity",
    sound: "Fire",
    lipSync: "on",
    image: "S01_SH10.png",
    voice: {
      file: "S01_SH10_SHAMAN.mp3",
      speaker: "Shaman",
      line: "Someone very dear? A kindred spirit?",
      seconds: 3.74,
    },
    recipeType: "voice-in",
    steps: steps({}),
  },
  {
    id: "S01_SH11",
    sceneId: "S01",
    seconds: 5.8,
    framing: "Close-up, rising",
    camera: "Camera drifts up, fade out",
    whatWeSee:
      "Sintel looks up and answers; the camera rises away toward the dark roof as the image fades to black.",
    emotion: "Resolve, sorrow",
    sound: "Music swells",
    lipSync: "on",
    image: "S01_SH11.png",
    voice: { file: "S01_SH11_SINTEL.mp3", speaker: "Sintel", line: "A dragon." },
    recipeType: "voice-in",
    steps: steps({}),
  },
  {
    id: "S01_SH12",
    sceneId: "S01",
    seconds: 3.8,
    framing: "Black",
    camera: "Edit slug, no render",
    whatWeSee: "Black screen between the hut and the flashback. Nothing to render: a black clip in the edit.",
    emotion: "Concern",
    sound: "Wind, music",
    lipSync: "none",
    voice: {
      file: "S01_SH12_SHAMAN.mp3",
      speaker: "Shaman",
      line: "A dangerous quest for a lone hunter.",
    },
    recipeType: "black",
    steps: steps({
      ask: done("No questions"),
      recipe: done("Black, 3.8 s"),
      render: { state: "skipped", note: "No render" },
      review: { state: "skipped", note: "Nothing to review" },
      save: { state: "idle", note: "At the edit" },
    }),
  },
  {
    id: "S02_SH01",
    sceneId: "S02",
    seconds: 5.3,
    framing: "Extreme wide",
    camera: "Slow push, pan right",
    whatWeSee:
      "Fade in on a vast, hazy, sunlit city of stone rooftops; a tall spire and a stepped temple rise in the distance.",
    emotion: "Loneliness",
    sound: "City ambience, wind",
    lipSync: "vo",
    image: "S02_SH01.png",
    voice: {
      file: "S02_SH01_SINTEL.mp3",
      speaker: "Sintel",
      line: "I've been alone for as long as I can remember.",
    },
    recipeType: "voice-after",
    steps: steps({}),
  },
]

/** Where each shot starts in the sample run. */
function startState(shot: Shot): Shot {
  if (shot.recipeType === "black") {
    return {
      ...shot,
      steps: steps({
        ask: done("No questions"),
        recipe: done(`Black, ${shot.seconds.toFixed(1)} s`),
        render: { state: "skipped", note: "No render" },
        review: { state: "skipped", note: "Nothing to review" },
        save: { state: "idle", note: "At the edit" },
      }),
    }
  }
  const questions = shot.questions?.length ?? 0
  if (questions > 0) {
    return { ...shot, steps: steps({ ask: { state: "waiting", note: `${questions} questions` } }) }
  }
  return { ...shot, steps: steps({ ask: done("No questions"), recipe: { state: "waiting", note: "Your call" } }) }
}

const shots = plannerShots.map(startState)

export const sintelProject: Project = {
  title: "Sintel: The shaman's hut",
  aspect: "2.35:1",
  fps: 24,
  renderSize: [1920, 832],
  intent:
    "A dim, firelit interior with warm orange light against deep shadow, framed in wide 2.35:1. The meeting starts tense and suspicious and softens into quiet sympathy.",
  scenes: [
    { id: "S01", title: "The shaman's hut", location: "Shaman's hut · night" },
    { id: "S02", title: "Flashback", location: "The city · day" },
  ],
  shots,
}
