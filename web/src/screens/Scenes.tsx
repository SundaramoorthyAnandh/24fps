import { useState } from "react"
import { Clapperboard } from "lucide-react"
import { StitchDialog } from "@/components/StitchDialog"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { approvedCount, FILM_FOLDER } from "@/lib/stitch"
import { useRun } from "@/store/run"
import { useStories } from "@/store/stories"
import type { Shot } from "@/types"

/*
 * Screen 3: the scenes in this story (docs/flow.md, "Screens"). Each row says
 * how much of the scene is done and what is waiting for you.
 */

function counts(shots: Shot[]) {
  return {
    total: shots.length,
    done: shots.filter((s) => s.steps.save.state === "done" || s.steps.review.state === "done").length,
    waiting: shots.filter((s) => Object.values(s.steps).some((x) => x.state === "waiting")).length,
    running: shots.filter((s) => s.steps.render.state === "running").length,
    seconds: shots.reduce((sum, s) => sum + s.seconds, 0),
  }
}

/** The whole story as one film: the Stitch button, live once 2 clips are approved. */
function FilmRow() {
  const project = useRun((s) => s.project)
  const [open, setOpen] = useState(false)
  const approved = approvedCount(project)
  const ready = approved >= 2

  return (
    <div className="mt-4 flex items-center gap-4 rounded-lg border border-line bg-surface px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-text-1">Film</span>
        <span className="tabular block text-xs text-text-2">
          {approved} of {project.shots.length} clips approved · saved to {FILM_FOLDER}/
        </span>
      </span>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A disabled button gets no pointer events, so the span carries the tooltip. */}
          <span tabIndex={ready ? undefined : 0}>
            <Button size="sm" disabled={!ready} onClick={() => setOpen(true)}>
              <Clapperboard data-icon="inline-start" />
              Stitch
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {ready
            ? "Join the approved clips, in shot order, into one film. You see the list first."
            : `Approve at least 2 clips to stitch a film (${approved} approved so far).`}
        </TooltipContent>
      </Tooltip>
      {open && <StitchDialog open onOpenChange={setOpen} />}
    </div>
  )
}

export function Scenes() {
  const project = useRun((s) => s.project)
  const go = useStories((s) => s.go)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-6 py-8">
        <h1 className="text-lg font-medium text-text-1">{project.title}</h1>
        <p className="mt-1 text-sm text-text-2">{project.intent}</p>

        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {project.scenes.map((scene) => {
            const c = counts(project.shots.filter((s) => s.sceneId === scene.id))
            return (
              <li key={scene.id}>
                <button
                  type="button"
                  onClick={() => go("shots", scene.id)}
                  className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-raised focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
                >
                  <span className="tabular w-10 shrink-0 text-xs text-text-2">{scene.id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-text-1">{scene.title}</span>
                    <span className="block truncate text-xs text-text-2">{scene.location}</span>
                  </span>
                  <span className="tabular hidden w-24 shrink-0 text-xs text-text-2 sm:block">
                    {c.total} shots · {c.seconds.toFixed(0)}s
                  </span>
                  <span className="tabular w-28 shrink-0 text-right text-xs">
                    {c.waiting > 0 && <span className="text-neon">{c.waiting} need you</span>}
                    {c.waiting === 0 && c.running > 0 && <span className="text-run">{c.running} rendering</span>}
                    {c.waiting === 0 && c.running === 0 && (
                      <span className="text-text-3">
                        {c.done} of {c.total} done
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <FilmRow />

        <div className="mt-4 flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => go("assets")}>
            Back to assets
          </Button>
          <Button size="sm" variant="ghost" className="text-text-3" onClick={() => go("classic")}>
            Classic view
          </Button>
        </div>
      </div>
    </div>
  )
}
