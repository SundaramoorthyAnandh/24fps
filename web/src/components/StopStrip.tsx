import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { estimatedDollars } from "@/lib/renderService"
import { queuedCount, useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import type { StopId } from "@/types"
import { ConfirmDialog } from "./ConfirmDialog"

/*
 * The four step switches, in a strip above the canvas (docs/flow.md,
 * decision 6). They keep their values while the global switch is off.
 */

const STOPS: { id: StopId; label: string; hint: string }[] = [
  { id: "shotList", label: "Shot list", hint: "Confirm what the agent read" },
  { id: "questions", label: "Questions", hint: "Answer the agent" },
  { id: "recipe", label: "Recipe", hint: "Approve before each render" },
  { id: "clipReview", label: "Clip review", hint: "Approve each clip" },
]

export function StopStrip() {
  const humanInTheLoop = useSettings((s) => s.humanInTheLoop)
  const stops = useSettings((s) => s.stops)
  const setStop = useSettings((s) => s.setStop)
  const paused = useRun((s) => s.paused)
  const capReached = useRun((s) => s.capReached)
  const resume = useRun((s) => s.resume)
  const carryOnPastCap = useRun((s) => s.carryOnPastCap)
  const waiting = useRun((s) => queuedCount(s.project))
  const renderSize = useSettings((s) => s.renderSize)
  const [asking, setAsking] = useState(false)

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-surface px-4 py-2">
      <span className="text-xs text-text-3">Stops for you</span>
      {STOPS.map((s) => (
        <label
          key={s.id}
          htmlFor={`stop-${s.id}`}
          title={s.hint}
          className="flex cursor-pointer items-center gap-2 text-xs text-text-2"
        >
          <Switch id={`stop-${s.id}`} size="sm" checked={stops[s.id]} onCheckedChange={(on) => setStop(s.id, on)} />
          {s.label}
        </label>
      ))}
      {paused && (
        <span className="ml-auto flex items-center gap-2 text-xs text-neon">
          {capReached ?? "Paused: renders already running will finish; nothing new starts."}
          <Button size="xs" onClick={resume}>
            Resume
          </Button>
          {capReached && (
            <Button size="xs" variant="outline" onClick={() => setAsking(true)}>
              Carry on anyway
            </Button>
          )}
        </span>
      )}
      <ConfirmDialog
        open={asking}
        title="Render past the spending cap?"
        onGoBack={() => setAsking(false)}
        onGoAhead={() => {
          setAsking(false)
          carryOnPastCap()
        }}
      >
        <span className="block">
          <span className="tabular text-text-1">{waiting}</span> {waiting === 1 ? "shot is" : "shots are"} waiting: about{" "}
          <span className="tabular text-text-1">
            ${(waiting * estimatedDollars(renderSize[0], renderSize[1])).toFixed(2)}
          </span>{" "}
          more than you've spent so far.
        </span>
        <span className="block">Only these go past the cap. Anything you approve later stops at it again.</span>
      </ConfirmDialog>
      {!humanInTheLoop && (
        <span className="text-xs text-neon">Human in the loop is off: no step stops. These come back when it's on.</span>
      )}
    </div>
  )
}
