import { useEffect, useState } from "react"
import { Handle, Position, type NodeProps } from "@xyflow/react"
import { cn } from "@/lib/utils"
import { RECIPE_LABEL, STATE_LABEL, STEP_LABEL } from "@/types"
import type { SceneNode, ShotNode, StepNode } from "./layout"

/*
 * Canvas nodes in the dark neon theme. State is a small dot plus plain text,
 * never a decorative pill (anti-slop rules). Lime only for "needs you",
 * cyan only for "running", pink only for "failed"; finished steps recede.
 */

const hidden = "!size-1 !min-w-0 !min-h-0 !border-0 !bg-transparent"

function Handles() {
  return (
    <>
      <Handle id="left" type="target" position={Position.Left} isConnectable={false} className={hidden} />
      <Handle id="right" type="source" position={Position.Right} isConnectable={false} className={hidden} />
      <Handle id="top" type="target" position={Position.Top} isConnectable={false} className={hidden} />
      <Handle id="bottom" type="source" position={Position.Bottom} isConnectable={false} className={hidden} />
    </>
  )
}

export function SceneNodeView({ data }: NodeProps<SceneNode>) {
  return (
    <div className="size-full rounded-xl border border-line bg-surface/60">
      <div className="flex items-baseline gap-3 px-4 pt-3 text-xs">
        <span className="font-medium text-text-1">{data.title}</span>
        <span className="text-text-3">{data.location}</span>
        <span className="tabular ml-auto text-text-3">{data.shots} shots</span>
      </div>
    </div>
  )
}

export function ShotNodeView({ data }: NodeProps<ShotNode>) {
  const { shot, selected } = data
  return (
    <div
      className={cn(
        "flex size-full flex-col justify-center rounded-lg border bg-raised px-3",
        selected ? "border-text-2" : "border-line",
      )}
    >
      <Handles />
      <div className="flex items-baseline justify-between gap-2">
        <span className="tabular text-xs font-medium text-text-1">{shot.id}</span>
        <span className="tabular text-[0.786rem] text-text-3">{shot.seconds.toFixed(1)} s</span>
      </div>
      <div className="truncate text-[0.786rem] text-text-2">{RECIPE_LABEL[shot.recipeType]}</div>
    </div>
  )
}

function useElapsed(startedAt: number | undefined, running: boolean): string | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  if (!running || !startedAt) return null
  const s = Math.max(0, Math.floor((now - startedAt) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

export function StepNodeView({ data }: NodeProps<StepNode>) {
  const { step, status, selected } = data
  const { state } = status
  const elapsed = useElapsed(status.startedAt, state === "running")

  return (
    <div
      className={cn(
        "flex size-full flex-col justify-center rounded-lg border px-3",
        state === "idle" || state === "skipped" ? "border-dashed border-line bg-surface" : "bg-raised",
        state === "done" && "border-line",
        state === "running" && "border-run",
        state === "waiting" && "border-neon",
        state === "failed" && "border-err",
        selected && (state === "done" || state === "idle" || state === "skipped") && "border-text-3",
      )}
    >
      <Handles />
      <div className={cn("text-xs font-medium", state === "idle" || state === "skipped" ? "text-text-3" : "text-text-1")}>
        {STEP_LABEL[step]}
      </div>
      <div
        className={cn(
          "flex items-center gap-1.5 truncate text-[0.786rem]",
          state === "running" && "text-run",
          state === "waiting" && "text-neon",
          state === "failed" && "text-err",
          (state === "done" || state === "idle" || state === "skipped") && "text-text-2",
        )}
      >
        {state !== "idle" && state !== "skipped" && (
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              state === "done" && "bg-text-3",
              state === "running" && "bg-run",
              state === "waiting" && "bg-neon",
              state === "failed" && "bg-err",
            )}
          />
        )}
        <span className={cn(state === "running" && "tabular")}>
          {state === "running" ? `Running ${elapsed ?? ""}` : (status.note ?? STATE_LABEL[state])}
        </span>
      </div>
    </div>
  )
}

export const nodeTypes = {
  scene: SceneNodeView,
  shot: ShotNodeView,
  step: StepNodeView,
}
