import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type EdgeProps } from "@xyflow/react"
import { UserRound } from "lucide-react"
import type { GateEdge as GateEdgeType } from "./layout"

/*
 * The line between two steps. It moves (dashes) while the next step runs.
 * Where the next step stops for a person, it carries a small person mark,
 * so the human checks are visible at a glance (docs/flow.md, "Workflow").
 */
export function GateEdge(props: EdgeProps<GateEdgeType>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd } = props
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 8,
  })

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={{ stroke: data?.running ? "var(--fps-run)" : undefined }}
      />
      {data?.gate && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan pointer-events-none absolute flex size-4 items-center justify-center rounded-full border border-line bg-canvas text-text-2"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            aria-label="Stops for you"
          >
            <UserRound className="size-2.5" strokeWidth={2.25} />
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const edgeTypes = { gate: GateEdge }
