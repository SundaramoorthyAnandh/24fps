import { Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { askable, retryable, useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import type { Shot } from "@/types"

/*
 * Per-shot questions (docs/flow.md, "Agent reads the shot"). The agent reads
 * one shot at a time and asks only what the planner leaves unclear, each with
 * a suggested answer. It runs when the person asks for it, so nothing is spent
 * on OpenAI behind their back. Shots it has questions on are flagged in the
 * shot list; when it finds nothing, the person is told and can ask again.
 */

const list = (ids: string[]) => ids.join(", ")
const shotsWord = (n: number) => `${n} shot${n === 1 ? "" : "s"}`

/** At the top of the recipe card: the way into the questions, until the shot has been asked. */
export function AskQuestions({ shot }: { shot: Shot }) {
  const project = useRun((s) => s.project)
  const askShots = useRun((s) => s.askShots)
  const openaiKey = useSettings((s) => s.openaiKey)

  // Asked already: the answers show under "Your answers".
  if (!askable(shot)) return null
  const failed = shot.steps.ask.state === "failed"
  const rest = project.shots.filter(askable)

  return (
    <div className="mb-3 border-b border-line pb-3">
      <h4 className="flex items-center gap-1.5 text-xs text-text-2">
        <Sparkles className="size-3.5 text-neon" aria-hidden />
        Questions
      </h4>
      {failed ? (
        <p className="mt-1 mb-2 text-xs break-words text-err">{shot.steps.ask.note}</p>
      ) : (
        <p className="mt-1 mb-2 text-xs text-text-3">
          Let the AI check what the planner leaves unclear before you approve. Often it finds nothing to ask.
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Button size="sm" variant="outline" className="w-full" disabled={!openaiKey} onClick={() => void askShots([shot.id])}>
          <Sparkles aria-hidden />
          {failed ? "Ask AI again" : "Ask AI to question"}
        </Button>
        {rest.length > 1 && (
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            disabled={!openaiKey}
            title={`${shotsWord(rest.length)} not asked yet`}
            onClick={() => void askShots(rest.map((x) => x.id))}
          >
            <Sparkles aria-hidden />
            Ask AI to question on every shot
          </Button>
        )}
      </div>
      {!openaiKey && <p className="mt-1 text-xs text-neon">Needs your OpenAI key in Settings.</p>}
    </div>
  )
}

/** Over the shot list: the shots in view the AI has questions on, until they are answered. */
export function QuestionsBanner({ shots }: { shots: Shot[] }) {
  const selectShot = useRun((s) => s.selectShot)
  const waiting = shots.filter((s) => s.steps.ask.state === "waiting" && (s.questions ?? []).some((q) => q.answer === undefined))
  if (waiting.length === 0) return null

  return (
    <div role="status" className="flex items-start gap-3 border-b border-neon/40 bg-neon/10 px-4 py-2.5">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-neon" aria-hidden />
      <div className="min-w-0 flex-1 text-xs">
        <p className="font-medium text-text-1">AI has questions on {shotsWord(waiting.length)}</p>
        <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
          {waiting.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => selectShot(s.id)}
              className="tabular text-neon underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
            >
              {s.id}
            </button>
          ))}
        </p>
      </div>
      <Button size="sm" className="shrink-0" onClick={() => selectShot(waiting[0].id)}>
        Answer them
      </Button>
    </div>
  )
}

/**
 * After an ask: say plainly when the AI found nothing, with OK (back to the
 * panel) and Retry (ask those shots once more).
 */
export function AskResultDialog() {
  const result = useRun((s) => s.askResult)
  const dismiss = useRun((s) => s.dismissAskResult)
  const askShots = useRun((s) => s.askShots)
  const project = useRun((s) => s.project)
  const openaiKey = useSettings((s) => s.openaiKey)
  if (!result) return null

  // Only shots still open to another ask; one approved meanwhile is left alone.
  const byId = (id: string) => project.shots.find((s) => s.id === id)
  const again = [...result.none, ...result.failed].filter((id) => {
    const shot = byId(id)
    return !!shot && (askable(shot) || retryable(shot))
  })
  const total = result.withQuestions.length + result.none.length + result.failed.length
  const single = total === 1 && result.none.length === 1

  return (
    <Dialog open onOpenChange={(open) => !open && dismiss()}>
      <DialogContent showCloseButton={false} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-neon" aria-hidden />
            {single ? "No questions" : `AI finished checking ${shotsWord(total)}`}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-text-2">
              {single ? (
                <p>
                  The AI checked <span className="tabular text-text-1">{result.none[0]}</span> and found nothing unclear in
                  the planner. You can go ahead with the recipe.
                </p>
              ) : (
                <>
                  {result.withQuestions.length > 0 && (
                    <p>
                      <span className="text-neon">{shotsWord(result.withQuestions.length)} with questions:</span>{" "}
                      <span className="tabular text-text-1">{list(result.withQuestions)}</span>. They are flagged in the
                      shot list.
                    </p>
                  )}
                  {result.none.length > 0 && (
                    <p>
                      {shotsWord(result.none.length)} with no questions:{" "}
                      <span className="tabular text-text-1">{list(result.none)}</span>.
                    </p>
                  )}
                  {result.failed.length > 0 && (
                    <p>
                      <span className="text-err">{shotsWord(result.failed.length)} couldn't be checked:</span>{" "}
                      <span className="tabular text-text-1">{list(result.failed)}</span>.
                    </p>
                  )}
                </>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={again.length === 0 || !openaiKey}
            title={again.length > 0 ? `Ask the AI again about ${list(again)}` : undefined}
            onClick={() => {
              dismiss()
              void askShots(again, { retry: true })
            }}
          >
            Retry
          </Button>
          <Button onClick={dismiss} autoFocus>
            OK
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
