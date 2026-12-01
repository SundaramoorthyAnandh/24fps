import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { askInFlight, useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import { draftPrompt, framesFor, promptFor, recipeLength, VOICE_ROUTING_LABEL, voiceRouting } from "@/lib/recipe"
import { costEstimate, GPU_PRICE_PER_SECOND } from "@/lib/renderService"
import { isDemoJob } from "@/lib/demoRender"
import { cn } from "@/lib/utils"
import type { Project, Question, Shot } from "@/types"
import { ConfirmDialog } from "../ConfirmDialog"
import { StopRenderDialog } from "../StopDialogs"
import { AskQuestions } from "./Ask"
import { ShotCast } from "./Cast"
import { MissingAnswers, MissingLooks, RedoPanel, Takes, useClipUrl } from "./Redo"

/*
 * "Your call" and live render state for one shot, at the top of the inspector
 * (docs/flow.md, "Inspector details"): question cards, the recipe, the running
 * render (with Stop), and clip review of the real clip from the project folder.
 */

function Card({
  title,
  aside,
  tone = "neon",
  children,
}: {
  title: string
  aside?: string
  tone?: "neon" | "run" | "err" | "plain"
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        "mx-4 mb-3 rounded-lg border bg-raised p-3",
        tone === "neon" && "border-neon",
        tone === "run" && "border-run",
        tone === "err" && "border-err",
        tone === "plain" && "border-line",
      )}
    >
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3
          className={cn(
            "text-xs font-medium",
            tone === "neon" && "text-neon",
            tone === "run" && "text-run",
            tone === "err" && "text-err",
            tone === "plain" && "text-text-1",
          )}
        >
          {title}
        </h3>
        {aside && <span className="tabular text-[0.786rem] text-text-3">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function useElapsed(startedAt: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

// ------------------------------------------------------------------ questions

function QuestionCard({ shot, question, index, total }: { shot: Shot; question: Question; index: number; total: number }) {
  const answerQuestion = useRun((s) => s.answerQuestion)
  const [picked, setPicked] = useState(question.suggested)
  const [own, setOwn] = useState("")
  const name = `${shot.id}-${question.id}`

  return (
    <Card title="Question from the agent" aside={`${index + 1} of ${total}`}>
      <p className="mb-3 text-sm leading-snug text-text-1">{question.text}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          answerQuestion(shot.id, question.id, own.trim() || question.options[picked])
        }}
      >
        <fieldset className="space-y-1.5">
          <legend className="sr-only">Answers</legend>
          {question.options.map((option, i) => (
            <label key={option} className="flex cursor-pointer items-start gap-2 text-xs text-text-1">
              <input
                type="radio"
                name={name}
                checked={!own && picked === i}
                onChange={() => {
                  setPicked(i)
                  setOwn("")
                }}
                className="mt-0.5 accent-[var(--fps-neon)]"
              />
              <span>
                {option}
                {i === question.suggested && <span className="ml-2 text-text-3">Suggested</span>}
              </span>
            </label>
          ))}
        </fieldset>
        <Input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Or type your own answer" className="mt-3 text-xs" />
        <Button type="submit" size="sm" className="mt-3 w-full">
          Answer
        </Button>
      </form>
    </Card>
  )
}

/** A shot waiting on questions that aren't there: say so and give a way out. */
function MissingQuestionsCard({ shot }: { shot: Shot }) {
  const isSample = useRun((s) => s.isSample)
  const resetSample = useRun((s) => s.resetSample)
  const setStep = useRun((s) => s.setStep)

  return (
    <Card title="Questions">
      <p className="text-xs leading-relaxed text-text-1">
        This shot is waiting for answers, but its questions didn't load.
        {isSample && " The saved sample run is from an older version of the app."}
      </p>
      {isSample ? (
        <Button size="sm" className="mt-3 w-full" onClick={resetSample}>
          Start the sample again
        </Button>
      ) : (
        <Button
          size="sm"
          className="mt-3 w-full"
          onClick={() => {
            setStep(shot.id, "ask", { state: "done", note: "No questions" })
            setStep(shot.id, "recipe", { state: "waiting", note: "Your call" })
          }}
        >
          Continue without questions
        </Button>
      )}
    </Card>
  )
}

/** The agent is reading this shot, or was when the page closed and its answer was lost. */
function AskingCard({ shot }: { shot: Shot }) {
  const setStep = useRun((s) => s.setStep)
  const askShots = useRun((s) => s.askShots)
  const seconds = useElapsed(shot.steps.ask.startedAt)

  if (askInFlight(shot.id)) {
    return (
      <Card title="AI is checking this shot" aside={clock(seconds)} tone="run">
        <p className="text-xs text-text-2">It asks only what the planner leaves unclear. The recipe comes next.</p>
      </Card>
    )
  }
  const reopen = (note: string) => {
    setStep(shot.id, "ask", { state: "failed", note })
    setStep(shot.id, "recipe", { state: "waiting", note: "Your call" })
  }
  return (
    <Card title="Questions" tone="plain">
      <p className="text-xs leading-relaxed text-text-1">The page closed while the AI was checking this shot, so its answer was lost.</p>
      <Button
        size="sm"
        className="mt-3 w-full"
        onClick={() => {
          reopen("Interrupted")
          void askShots([shot.id])
        }}
      >
        Ask AI again
      </Button>
      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => reopen("Interrupted: not asked")}>
        Continue without questions
      </Button>
    </Card>
  )
}

// ------------------------------------------------------------------ recipe

function RecipeCard({ shot, project }: { shot: Shot; project: Project }) {
  const approveRecipe = useRun((s) => s.approveRecipe)
  const setPrompt = useRun((s) => s.setPrompt)
  const length = recipeLength(shot)
  const [w, h] = useSettings((s) => s.renderSize)
  const demoMode = useSettings((s) => s.demoMode)
  const draft = draftPrompt(shot, project)
  const prompt = promptFor(shot, project)
  const [asking, setAsking] = useState(false)

  return (
    <Card title="Recipe">
      <AskQuestions shot={shot} />
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs">
        <dt className="text-text-3">Voice</dt>
        <dd className="text-text-1">{VOICE_ROUTING_LABEL[voiceRouting(shot)]}</dd>
        <dt className="text-text-3">Length</dt>
        <dd className="text-text-1">
          <span className="tabular">{length.seconds.toFixed(2)} s</span> <span className="text-text-3">({length.why})</span>
        </dd>
        <dt className="text-text-3">Frames</dt>
        <dd className="tabular text-text-1">
          {framesFor(length.seconds, project.fps)} at {project.fps} fps
        </dd>
        <dt className="text-text-3">Size</dt>
        <dd className="tabular text-text-1">
          {w}×{h} <span className="font-sans text-text-3">then crop to {project.aspect}</span>
        </dd>
        <dt className="text-text-3">Estimate</dt>
        <dd className="text-text-1">{costEstimate(w, h)}</dd>
      </dl>
      <ShotCast shot={shot} />
      <label className="mt-3 block text-xs text-text-3" htmlFor={`prompt-${shot.id}`}>
        Prompt <span className="text-text-3">· drafted from the planner and your answers</span>
      </label>
      <Textarea
        id={`prompt-${shot.id}`}
        value={prompt}
        onChange={(e) => setPrompt(shot.id, e.target.value === draft ? undefined : e.target.value)}
        className="mt-1 min-h-28 text-xs leading-relaxed"
      />
      <MissingLooks shot={shot} prompt={prompt} onAdd={(next) => setPrompt(shot.id, next)} />
      <MissingAnswers shot={shot} prompt={prompt} onAdd={(next) => setPrompt(shot.id, next)} />
      <Button size="sm" className="mt-3 w-full" onClick={() => setAsking(true)}>
        Approve and render
      </Button>
      <ConfirmDialog
        open={asking}
        title="Are you sure you want to approve this recipe?"
        onGoBack={() => setAsking(false)}
        onGoAhead={() => {
          setAsking(false)
          approveRecipe(shot.id)
        }}
      >
        {demoMode ? (
          <span className="block">
            Demo mode: <span className="tabular text-text-1">{shot.id}</span> replays a clip already in its folder, or
            holds its first frame with its voice line. Nothing is sent to Modal, and it costs nothing.
          </span>
        ) : (
          <span className="block">
            <span className="tabular text-text-1">{shot.id}</span> will render on Modal with this prompt, at{" "}
            <span className="tabular text-text-1">
              {w}×{h}
            </span>
            : <span className="text-text-1">{costEstimate(w, h)}</span>.
          </span>
        )}
        <span className="block">You can stop it while it runs, but GPU time already used is spent.</span>
      </ConfirmDialog>
    </Card>
  )
}

// ------------------------------------------------------------------ render states

function RunningCard({ shot }: { shot: Shot }) {
  const stopRender = useRun((s) => s.stopRender)
  const seconds = useElapsed(shot.steps.render.startedAt)
  const jobId = useRun((s) => s.renderJobs[shot.id])
  const demoMode = useSettings((s) => s.demoMode)
  // Before the job has an id, the switch says which service it went to.
  const demo = jobId ? isDemoJob(jobId) : demoMode
  const cost = demo ? 0 : seconds * GPU_PRICE_PER_SECOND
  const [asking, setAsking] = useState(false)

  return (
    <Card title={demo ? "Rendering (demo)" : "Rendering on Modal"} aside={clock(seconds)} tone="run">
      {demo ? (
        <p className="text-xs text-text-2">Demo mode: nothing is sent to Modal, and it costs nothing.</p>
      ) : (
        <p className="text-xs text-text-2">
          About <span className="tabular text-text-1">${cost.toFixed(2)}</span> of GPU time so far. Most renders take
          about 2 minutes.
        </p>
      )}
      <Button size="sm" variant="outline" className="mt-3 w-full border-err/60 text-err hover:text-err" onClick={() => setAsking(true)}>
        Stop render
      </Button>
      <StopRenderDialog
        open={asking}
        shotId={shot.id}
        elapsed={clock(seconds)}
        cost={cost}
        onKeep={() => setAsking(false)}
        onStop={() => {
          setAsking(false)
          void stopRender(shot.id)
        }}
      />
    </Card>
  )
}

function QueuedCard({ shot }: { shot: Shot }) {
  const paused = useRun((s) => s.paused)
  const resume = useRun((s) => s.resume)
  const stepBack = useRun((s) => s.stepBack)
  return (
    <Card title="Queued" tone="plain">
      <p className="text-xs text-text-2">
        {paused ? "The run is paused, so this render won't start until you resume." : "Starts as soon as a running render finishes."}
      </p>
      {paused && (
        <Button size="sm" className="mt-3 w-full" onClick={resume}>
          Resume
        </Button>
      )}
      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => stepBack(shot.id)}>
        {shot.clip ? "Cancel the redo" : "Take the approval back"}
      </Button>
      <p className="mt-1 text-xs text-text-3">Nothing has been spent on it yet.</p>
    </Card>
  )
}

function StoppedOrFailedCard({ shot }: { shot: Shot }) {
  const renderAgain = useRun((s) => s.renderAgain)
  const stepBack = useRun((s) => s.stepBack)
  const failed = shot.steps.render.state === "failed"
  return (
    <Card title={failed ? "Render failed" : "Render stopped"} tone={failed ? "err" : "plain"}>
      <p className="text-xs break-words text-text-2">{shot.steps.render.note}</p>
      <Button size="sm" className="mt-3 w-full" onClick={() => renderAgain(shot.id)}>
        Render again
      </Button>
      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => stepBack(shot.id)}>
        {shot.clip ? "Back to the clip I have" : "Change the recipe first"}
      </Button>
    </Card>
  )
}

// ------------------------------------------------------------------ review

function ReviewCard({ shot }: { shot: Shot }) {
  const approveClip = useRun((s) => s.approveClip)
  const [asking, setAsking] = useState(false)
  const url = useClipUrl(shot.clip, shot.take)

  return (
    <Card title="Clip review" aside={shot.steps.render.note}>
      {url ? (
        <video src={url} controls className="mb-3 aspect-[2.35/1] w-full rounded-md border border-line bg-surface object-cover" />
      ) : (
        <div className="mb-3 flex aspect-[2.35/1] items-center justify-center rounded-md border border-line bg-surface px-6 text-center text-xs text-text-3">
          {shot.clip ? `Loading ${shot.clip}…` : "No clip saved for this shot yet."}
        </div>
      )}
      <Button size="sm" className="w-full" onClick={() => setAsking(true)}>
        Approve clip
      </Button>
      <ConfirmDialog
        open={asking}
        title="Are you sure you want to approve this clip?"
        onGoBack={() => setAsking(false)}
        onGoAhead={() => {
          setAsking(false)
          approveClip(shot.id)
        }}
      >
        <span className="block">
          <span className="tabular text-text-1">{shot.id}</span> will count as finished and go into the edit.
        </span>
        <span className="block">You can take the approval back or redo the clip later.</span>
      </ConfirmDialog>
      <RedoPanel shot={shot} />
      <Takes shot={shot} />
    </Card>
  )
}

/** The finished clip, shown after approval. The approval can be taken back and the clip redone. */
export function ApprovedClip({ shot }: { shot: Shot }) {
  const unapproveClip = useRun((s) => s.unapproveClip)
  const url = useClipUrl(shot.clip, shot.take)
  if (!shot.clip || shot.steps.review.state !== "done") return null
  return (
    <Card title={shot.steps.review.note ?? "Approved"} tone="plain">
      {url ? (
        <video src={url} controls className="aspect-[2.35/1] w-full rounded-md border border-line bg-surface object-cover" />
      ) : null}
      <p className="tabular mt-1 text-[0.786rem] text-text-3">{shot.clip}</p>
      <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => unapproveClip(shot.id)}>
        Take the approval back
      </Button>
      <RedoPanel key={`${shot.id}-${shot.take ?? 0}`} shot={shot} />
      <Takes shot={shot} />
    </Card>
  )
}

// ------------------------------------------------------------------ dispatcher

export function YourCall({ shot, project }: { shot: Shot; project: Project }) {
  const { ask, recipe, render, review } = shot.steps
  if (ask.state === "running") return <AskingCard shot={shot} />
  if (ask.state === "waiting") {
    const open = (shot.questions ?? []).filter((q) => q.answer === undefined)
    const total = shot.questions?.length ?? 0
    const next = open[0]
    if (next) return <QuestionCard key={next.id} shot={shot} question={next} index={total - open.length} total={total} />
    return <MissingQuestionsCard shot={shot} />
  }
  if (recipe.state === "waiting") return <RecipeCard key={shot.id} shot={shot} project={project} />
  if (render.state === "running") return <RunningCard shot={shot} />
  if (render.state === "idle" && (render.note ?? "").startsWith("Queued")) return <QueuedCard shot={shot} />
  if (render.state === "failed" || render.state === "stopped") return <StoppedOrFailedCard shot={shot} />
  if (review.state === "waiting") return <ReviewCard key={`${shot.id}-${shot.take ?? 0}`} shot={shot} />
  return null
}

/** Answers already given, shown under the planner details. */
export function AnsweredQuestions({ shot }: { shot: Shot }) {
  const answered = (shot.questions ?? []).filter((q) => q.answer !== undefined)
  if (answered.length === 0) return null
  return (
    <ul className="space-y-2">
      {answered.map((q) => (
        <li key={q.id} className="text-xs">
          <p className="text-text-2">{q.text}</p>
          <p className="mt-0.5 text-text-1">{q.answer}</p>
        </li>
      ))}
    </ul>
  )
}
