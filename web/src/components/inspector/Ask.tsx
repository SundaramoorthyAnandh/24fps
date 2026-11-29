import { Button } from "@/components/ui/button"
import { askable, useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import type { Shot } from "@/types"

/*
 * Per-shot questions (docs/flow.md, "Agent reads the shot"). The agent reads
 * one shot at a time and asks only what the planner leaves unclear, each with
 * a suggested answer. It runs when the person asks for it, here in the recipe
 * card, so nothing is spent on OpenAI behind their back.
 */

export function AskQuestions({ shot }: { shot: Shot }) {
  const project = useRun((s) => s.project)
  const askShots = useRun((s) => s.askShots)
  const openaiKey = useSettings((s) => s.openaiKey)

  // Asked already: the answers show under "Your answers", and a shot with none skips this.
  if (!askable(shot)) return null
  const failed = shot.steps.ask.state === "failed"
  const rest = project.shots.filter(askable)

  return (
    <div className="mt-3 border-t border-line pt-3">
      <h4 className="text-xs text-text-2">Questions</h4>
      {failed ? (
        <p className="mt-1 mb-2 text-xs break-words text-err">{shot.steps.ask.note}</p>
      ) : (
        <p className="mt-1 mb-2 text-xs text-text-3">
          The agent hasn't checked what the planner leaves unclear in this shot. Usually it finds nothing to ask.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!openaiKey} onClick={() => void askShots([shot.id])}>
          {failed ? "Ask again" : "Ask about this shot"}
        </Button>
        {rest.length > 1 && (
          <Button size="sm" variant="outline" disabled={!openaiKey} onClick={() => void askShots(rest.map((x) => x.id))}>
            Ask about every shot ({rest.length})
          </Button>
        )}
      </div>
      {!openaiKey && <p className="mt-1 text-xs text-neon">Needs your OpenAI key in Settings.</p>}
    </div>
  )
}
