import { useEffect, useMemo, useState } from "react"
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Node,
} from "@xyflow/react"
import { useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import { edgeTypes } from "./GateEdge"
import { BASE_FONT_PX, buildFlow, type FlowNode } from "./layout"
import { nodeTypes } from "./nodes"

/**
 * Fit the whole workflow on screen once the nodes are measured, and again
 * whenever the window size changes (720p to 4K).
 */
function FitOnResize() {
  const { fitView } = useReactFlow()
  const initialized = useNodesInitialized()
  useEffect(() => {
    if (!initialized) return
    // A short timer rather than an animation frame: hidden tabs pause animation frames.
    const t = setTimeout(() => fitView({ padding: "24px" }), 50)
    return () => clearTimeout(t)
  }, [initialized, fitView])
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const onResize = () => {
      clearTimeout(t)
      t = setTimeout(() => fitView({ padding: "24px", duration: 200 }), 150)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [fitView])
  return null
}

function minimapColor(node: Node): string {
  const n = node as FlowNode
  if (n.type !== "step") return "#1e2229"
  switch (n.data.status.state) {
    case "running":
      return "#3de0ff"
    case "waiting":
      return "#c8ff3d"
    case "failed":
      return "#ff4d8d"
    case "done":
      return "#5f6670"
    default:
      return "#262a31"
  }
}

/** Root font size ÷ 14 (it steps up from 1280 to 3840 wide), kept current on resize. */
function useTextScale(): number {
  const read = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / BASE_FONT_PX || 1
  const [scale, setScale] = useState(read)
  useEffect(() => {
    const onResize = () => setScale(read())
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])
  return scale
}

function Canvas({ sceneId }: { sceneId?: string | null }) {
  const scale = useTextScale()
  const whole = useRun((s) => s.project)
  const selectedShotId = useRun((s) => s.selectedShotId)
  const selectShot = useRun((s) => s.selectShot)
  const humanInTheLoop = useSettings((s) => s.humanInTheLoop)
  const stops = useSettings((s) => s.stops)

  // One scene at a time when the shots screen asks for it.
  const project = useMemo(
    () =>
      sceneId
        ? {
            ...whole,
            scenes: whole.scenes.filter((s) => s.id === sceneId),
            shots: whole.shots.filter((s) => s.sceneId === sceneId),
          }
        : whole,
    [whole, sceneId],
  )

  const { nodes, edges } = useMemo(
    () => buildFlow(project, { humanInTheLoop, stops }, selectedShotId, scale),
    [project, humanInTheLoop, stops, selectedShotId, scale],
  )

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodeClick={(_, node) => {
        const n = node as FlowNode
        if (n.type === "shot") selectShot(n.data.shot.id)
        else if (n.type === "step") selectShot(n.data.shotId)
      }}
      onPaneClick={() => selectShot(null)}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      panOnScroll
      zoomOnScroll={false}
      zoomOnPinch
      minZoom={0.25}
      maxZoom={1.6}
      fitView
      fitViewOptions={{ padding: "24px" }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
      <Controls position="bottom-left" showInteractive={false} />
      <MiniMap position="bottom-right" pannable zoomable nodeColor={minimapColor} nodeStrokeWidth={0} />
      <FitOnResize />
    </ReactFlow>
  )
}

export function WorkflowCanvas({ sceneId }: { sceneId?: string | null }) {
  return (
    <ReactFlowProvider>
      <Canvas sceneId={sceneId} />
    </ReactFlowProvider>
  )
}
