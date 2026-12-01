import { useState } from "react"
import { Bell, ChevronDown, FolderOpen, Pause, Play, Settings } from "lucide-react"
import CountUp from "@/components/CountUp"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { GPU_PRICE_PER_SECOND } from "@/lib/renderService"
import { isDemoJob } from "@/lib/demoRender"
import { runCost, runningCount, useRun, waitingItems } from "@/store/run"
import { useStories } from "@/store/stories"
import { StopAllDialog } from "./StopDialogs"
import { Crumbs } from "./Crumbs"
import { useSettings } from "@/store/settings"
import { HumanInTheLoopSwitch } from "./HumanInTheLoopSwitch"

function FolderButton() {
  const folderName = useRun((s) => s.folderName)
  const access = useRun((s) => s.access)
  const lastSavedAt = useRun((s) => s.lastSavedAt)
  const saveError = useRun((s) => s.saveError)
  const chooseFolder = useRun((s) => s.chooseFolder)
  const allowFolderAgain = useRun((s) => s.allowFolderAgain)

  if (!folderName) {
    return (
      <Button size="sm" variant="outline" onClick={() => chooseFolder().catch(() => {})}>
        <FolderOpen data-icon="inline-start" />
        Choose project folder
      </Button>
    )
  }
  if (access !== "granted") {
    return (
      <Button size="sm" onClick={() => allowFolderAgain().catch(() => {})}>
        <FolderOpen data-icon="inline-start" />
        Allow {folderName} again
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="sm" variant="ghost" onClick={() => chooseFolder().catch(() => {})}>
          <FolderOpen data-icon="inline-start" />
          <span className="tabular text-xs">{folderName}</span>
          <span className={saveError ? "text-xs text-err" : "text-xs text-text-3"}>
            {saveError ? "not saved" : lastSavedAt ? "saved" : ""}
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {saveError ? `Couldn't save run.json: ${saveError}` : "Progress is saved to outputs/.24fps/run.json"}
      </TooltipContent>
    </Tooltip>
  )
}

/** Pause or resume the run; "Stop all now" sits in its menu, behind a warning. */
function PauseControl() {
  const project = useRun((s) => s.project)
  const paused = useRun((s) => s.paused)
  const pause = useRun((s) => s.pause)
  const resume = useRun((s) => s.resume)
  const stopAll = useRun((s) => s.stopAll)
  const [asking, setAsking] = useState(false)

  const renderJobs = useRun((s) => s.renderJobs)
  const running = project.shots.filter((x) => x.steps.render.state === "running")
  // Demo renders cost nothing, so they add nothing to the cost so far.
  const runningCost = running.reduce(
    (sum, x) =>
      sum +
      (x.steps.render.startedAt && !isDemoJob(renderJobs[x.id])
        ? ((Date.now() - x.steps.render.startedAt) / 1000) * GPU_PRICE_PER_SECOND
        : 0),
    0,
  )

  return (
    <div className="flex items-center">
      <Button size="sm" variant="outline" className="rounded-r-none" onClick={paused ? resume : pause}>
        {paused ? <Play data-icon="inline-start" /> : <Pause data-icon="inline-start" />}
        {paused ? "Resume" : "Pause"}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="rounded-l-none border-l-0 px-1.5" aria-label="More run controls">
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="text-err focus:text-err"
            disabled={running.length === 0}
            onSelect={() => setAsking(true)}
          >
            Stop all now{running.length === 0 ? " (nothing running)" : ""}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <StopAllDialog
        open={asking}
        running={running.length}
        cost={runningCost}
        onClose={() => setAsking(false)}
        onPause={() => {
          pause()
          setAsking(false)
        }}
        onStopAll={() => {
          setAsking(false)
          void stopAll()
        }}
      />
    </div>
  )
}

export function TopBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const project = useRun((s) => s.project)
  const costs = useRun((s) => s.costs)
  const selectShot = useRun((s) => s.selectShot)
  const startingCredit = useSettings((s) => s.startingCredit)
  const demoMode = useSettings((s) => s.demoMode)
  const serviceError = useRun((s) => s.serviceError)
  const screen = useStories((s) => s.screen)
  const go = useStories((s) => s.go)

  const waiting = waitingItems(project)
  const cost = runCost(costs)
  const onStories = screen === "stories"
  // The run controls only mean something once there are shots on screen.
  const inRun = screen === "shots" || screen === "scenes" || screen === "classic"

  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-surface px-4">
      <span className="tabular shrink-0 text-sm font-medium tracking-tight text-neon">24fps</span>
      <Crumbs />
      {serviceError && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="max-w-[24rem] truncate text-xs text-err">{serviceError}</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-sm">{serviceError}</TooltipContent>
        </Tooltip>
      )}

      <div className="ml-auto flex items-center gap-4">
        {!onStories && <HumanInTheLoopSwitch />}
        {inRun && (
          <>
            <PauseControl />
            <Button
              size="sm"
              variant="ghost"
              className={waiting.length ? "text-neon" : "text-text-2"}
              onClick={() => {
                if (!waiting[0]) return
                selectShot(waiting[0].shotId)
                const shot = project.shots.find((x) => x.id === waiting[0].shotId)
                go("shots", shot?.sceneId ?? null)
              }}
            >
              <Bell data-icon="inline-start" />
              Needs you <span className="tabular">{waiting.length}</span>
            </Button>
            {demoMode && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="text-xs text-text-3">Demo mode</span>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  Renders stay in this browser and cost nothing. Turn it off in Settings.
                </TooltipContent>
              </Tooltip>
            )}
            {runningCount(project) > 0 && (
              <span className="tabular text-xs text-run">Rendering {runningCount(project)}</span>
            )}
          </>
        )}

        {!onStories && (
          <div className="hidden items-baseline gap-3 text-xs text-text-2 min-[1100px]:flex">
            <span>
              Run{" "}
              <span className="tabular text-text-1">
                <CountUp to={cost} decimals={2} prefix="$" duration={0.6} trigger="load" />
              </span>
            </span>
            <span>
              Credit left <span className="tabular text-text-1">${(startingCredit - cost).toFixed(2)}</span>
            </span>
          </div>
        )}

        {!onStories && <FolderButton />}

        <Button size="icon-sm" variant="ghost" aria-label="Settings" onClick={onOpenSettings}>
          <Settings />
        </Button>
      </div>
    </header>
  )
}
