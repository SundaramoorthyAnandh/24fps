import { useState } from "react"
import { ImageIcon, Sparkles, Volume2 } from "lucide-react"
import { Inspector } from "@/components/Inspector"
import { QuestionsBanner } from "@/components/inspector/Ask"
import { StitchButton } from "@/components/StitchButton"
import { StopStrip } from "@/components/StopStrip"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useMediaUrl } from "@/components/inspector/ShotMedia"
import { WorkflowCanvas } from "@/components/workflow/WorkflowCanvas"
import { cn } from "@/lib/utils"
import { useIsWide } from "@/lib/useIsWide"
import { useRun } from "@/store/run"
import { useStories } from "@/store/stories"
import { RECIPE_LABEL, STATE_LABEL, STEPS, STEP_LABEL, type Shot, type StepState } from "@/types"

/*
 * Screens 4 to 6: the shots of one scene, how far each has got, and the
 * panel where you answer, approve, watch and keep a clip (docs/flow.md,
 * "Screens"). Rows by default; the flow canvas is the second tab.
 */

const DOT: Record<StepState, string> = {
  idle: "bg-line",
  running: "bg-run",
  waiting: "bg-neon",
  done: "bg-text-3",
  skipped: "bg-line",
  failed: "bg-err",
  stopped: "bg-err",
}

function Steps({ shot }: { shot: Shot }) {
  return (
    <span className="flex items-center gap-1.5" aria-label="Progress">
      {STEPS.map((step) => (
        <span
          key={step}
          title={`${STEP_LABEL[step]}: ${shot.steps[step].note ?? STATE_LABEL[shot.steps[step].state]}`}
          className={cn("size-2 rounded-full", DOT[shot.steps[step].state])}
        />
      ))}
    </span>
  )
}

function Thumb({ shot }: { shot: Shot }) {
  const load = useMediaUrl(shot.image)
  return (
    <span className="flex h-11 w-[4.6rem] shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-raised">
      {load?.state === "ready" ? (
        <img src={load.url} alt="" className="size-full object-cover" />
      ) : (
        <ImageIcon className="size-3.5 text-text-3" aria-hidden />
      )}
    </span>
  )
}

/** What this shot is waiting on, in a few words. */
function statusOf(shot: Shot): { text: string; cls: string } {
  for (const step of STEPS) {
    const s = shot.steps[step]
    if (s.state === "waiting") return { text: s.note ?? `${STEP_LABEL[step]}: your call`, cls: "text-neon" }
    if (s.state === "running") return { text: s.note ?? `${STEP_LABEL[step]}…`, cls: "text-run" }
    if (s.state === "failed" || s.state === "stopped") return { text: s.note ?? STATE_LABEL[s.state], cls: "text-err" }
  }
  if (shot.steps.save.state === "done") return { text: "Saved", cls: "text-text-2" }
  if (shot.steps.render.state === "idle" && (shot.steps.render.note ?? "").startsWith("Queued"))
    return { text: shot.steps.render.note!, cls: "text-text-2" }
  return { text: "Not started", cls: "text-text-3" }
}

function ShotRow({ shot, selected, onSelect }: { shot: Shot; selected: boolean; onSelect: () => void }) {
  const status = statusOf(shot)
  // The AI has questions here: marked so they stand out in a long list.
  const hasQuestions = shot.steps.ask.state === "waiting"
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "flex w-full items-center gap-3 border-l-2 border-transparent px-3 py-2 text-left hover:bg-raised focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none",
          selected && "bg-raised",
          hasQuestions && "border-neon",
        )}
      >
        <Thumb shot={shot} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="tabular text-xs font-medium text-text-1">{shot.id}</span>
            <span className="tabular text-xs text-text-3">{shot.seconds.toFixed(1)} s</span>
            <span className="truncate text-xs text-text-3">{RECIPE_LABEL[shot.recipeType]}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-text-2">{shot.whatWeSee}</span>
          {shot.voice && (
            <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-text-3">
              <Volume2 className="size-3 shrink-0" aria-hidden />
              {shot.voice.speaker}: "{shot.voice.line}"
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className={cn("flex items-center gap-1 text-xs", status.cls)}>
            {hasQuestions && <Sparkles className="size-3" aria-hidden />}
            {status.text}
          </span>
          <Steps shot={shot} />
        </span>
      </button>
    </li>
  )
}

export function Shots() {
  const sceneId = useStories((s) => s.sceneId)
  const project = useRun((s) => s.project)
  const selectedShotId = useRun((s) => s.selectedShotId)
  const selectShot = useRun((s) => s.selectShot)
  const [view, setView] = useState<"list" | "flow">("list")
  const wide = useIsWide()

  const shots = sceneId ? project.shots.filter((s) => s.sceneId === sceneId) : project.shots

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StopStrip />
      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-3 border-b border-line px-4 py-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={view}
              onValueChange={(v) => v && setView(v as "list" | "flow")}
            >
              <ToggleGroupItem value="list">List</ToggleGroupItem>
              <ToggleGroupItem value="flow">Flow</ToggleGroupItem>
            </ToggleGroup>
            <span className="tabular text-xs text-text-3">
              {shots.length} shots · {shots.reduce((sum, s) => sum + s.seconds, 0).toFixed(0)} s
            </span>
            <span className="ml-auto flex items-center gap-2">
              {sceneId && <StitchButton sceneId={sceneId} label="Stitch this scene" />}
              <StitchButton label="Stitch all scenes" variant="outline" />
            </span>
          </div>
          <QuestionsBanner shots={shots} />

          {view === "list" ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {shots.length === 0 && (
                <p className="px-4 py-6 text-sm text-text-2">
                  No shots yet. Press "Validate with agent" on the assets screen to read them from the Shot Planner.
                </p>
              )}
              <ul className="divide-y divide-line">
                {shots.map((shot) => (
                  <ShotRow
                    key={shot.id}
                    shot={shot}
                    selected={shot.id === selectedShotId}
                    onSelect={() => selectShot(shot.id)}
                  />
                ))}
              </ul>
            </div>
          ) : (
            <div className="min-h-0 flex-1">
              <WorkflowCanvas sceneId={sceneId} />
            </div>
          )}
        </main>

        {wide && (
          <aside className="w-[clamp(380px,25vw,640px)] shrink-0 overflow-y-auto border-l border-line bg-surface">
            <Inspector />
          </aside>
        )}
      </div>

      {!wide && (
        <Sheet open={!!selectedShotId} onOpenChange={(open) => !open && selectShot(null)}>
          <SheetContent side="right" className="w-[min(380px,100vw)] gap-0 overflow-y-auto bg-surface p-0 sm:max-w-none">
            <SheetTitle className="sr-only">Shot details</SheetTitle>
            <SheetDescription className="sr-only">Frame, voice, recipe and steps for the chosen shot.</SheetDescription>
            <Inspector />
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
