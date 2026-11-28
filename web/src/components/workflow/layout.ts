import type { Edge, Node } from "@xyflow/react"
import type { SettingsState } from "@/store/settings"
import { stopsFor } from "@/store/settings"
import type { Project, RecipeType, Shot, StepId, StepStatus } from "@/types"
import { STEP_STOP, STEPS } from "@/types"

/*
 * Fixed row-and-column placement (docs/flow.md, decision 22): one row per
 * shot, one column per step, one box per scene. Nothing is dragged, so the
 * canvas always looks the same. Sizes are set on every node so the canvas
 * can fit itself without measuring (works even in a background tab).
 */

/** Sizes at the base text size (14 px). Everything scales with the text (720p to 4K). */
const BASE = {
  LABEL_W: 150,
  STEP_W: 150,
  NODE_H: 48,
  GAP_X: 36,
  ROW_PITCH: 62,
  PAD: 16,
  SCENE_HEAD: 40,
  SCENE_GAP: 28,
}
export const BASE_FONT_PX = 16

function sizes(scale: number) {
  const k = (n: number) => Math.round(n * scale)
  const z = {
    LABEL_W: k(BASE.LABEL_W),
    STEP_W: k(BASE.STEP_W),
    NODE_H: k(BASE.NODE_H),
    GAP_X: k(BASE.GAP_X),
    ROW_PITCH: k(BASE.ROW_PITCH),
    PAD: k(BASE.PAD),
    SCENE_HEAD: k(BASE.SCENE_HEAD),
    SCENE_GAP: k(BASE.SCENE_GAP),
  }
  const stepX = (i: number) => z.PAD + z.LABEL_W + z.GAP_X + i * (z.STEP_W + z.GAP_X)
  const SCENE_W = stepX(STEPS.length - 1) + z.STEP_W + z.PAD
  return { ...z, stepX, SCENE_W }
}

export type SceneNodeData = { title: string; location: string; shots: number }
export type ShotNodeData = { shot: Shot; selected: boolean }
export type StepNodeData = { shotId: string; step: StepId; status: StepStatus; selected: boolean }
export type GateEdgeData = { gate: boolean; running: boolean }

export type SceneNode = Node<SceneNodeData, "scene">
export type ShotNode = Node<ShotNodeData, "shot">
export type StepNode = Node<StepNodeData, "step">
export type FlowNode = SceneNode | ShotNode | StepNode
export type GateEdge = Edge<GateEdgeData, "gate">

const stepNodeId = (shotId: string, step: StepId) => `${shotId}:${step}`

export function buildFlow(
  project: Project,
  stops: Pick<SettingsState, "humanInTheLoop" | "stops">,
  selectedShotId: string | null,
  /** Root font size ÷ 14, so the canvas grows with the text. */
  scale = 1,
): { nodes: FlowNode[]; edges: GateEdge[] } {
  const { LABEL_W, STEP_W, NODE_H, ROW_PITCH, PAD, SCENE_HEAD, SCENE_GAP, stepX, SCENE_W } = sizes(scale)
  const nodes: FlowNode[] = []
  const edges: GateEdge[] = []
  let y = 0

  for (const scene of project.scenes) {
    const shots = project.shots.filter((s) => s.sceneId === scene.id)
    const height = SCENE_HEAD + shots.length * ROW_PITCH + PAD - (ROW_PITCH - NODE_H)

    nodes.push({
      id: `scene:${scene.id}`,
      type: "scene",
      position: { x: 0, y },
      data: { title: `${scene.id} · ${scene.title}`, location: scene.location, shots: shots.length },
      width: SCENE_W,
      height,
      style: { width: SCENE_W, height },
      draggable: false,
      selectable: false,
      zIndex: -1,
    })

    shots.forEach((shot, row) => {
      const rowY = y + SCENE_HEAD + row * ROW_PITCH
      const selected = shot.id === selectedShotId

      nodes.push({
        id: `shot:${shot.id}`,
        type: "shot",
        position: { x: PAD, y: rowY },
        data: { shot, selected },
        width: LABEL_W,
        height: NODE_H,
        style: { width: LABEL_W, height: NODE_H },
        draggable: false,
      })

      STEPS.forEach((step, i) => {
        nodes.push({
          id: stepNodeId(shot.id, step),
          type: "step",
          position: { x: stepX(i), y: rowY },
          data: { shotId: shot.id, step, status: shot.steps[step], selected },
          width: STEP_W,
          height: NODE_H,
          style: { width: STEP_W, height: NODE_H },
          draggable: false,
        })

        const source = i === 0 ? `shot:${shot.id}` : stepNodeId(shot.id, STEPS[i - 1])
        const stop = STEP_STOP[step]
        edges.push({
          id: `${source}->${step}`,
          source,
          target: stepNodeId(shot.id, step),
          sourceHandle: "right",
          targetHandle: "left",
          type: "gate",
          animated: shot.steps[step].state === "running",
          data: { gate: stop ? stopsFor(stops, stop) : false, running: shot.steps[step].state === "running" },
        })
      })

      // A split shot's second half waits for the first half's render.
      if (shot.continues) {
        edges.push({
          id: `${shot.continues}->${shot.id}:continues`,
          source: stepNodeId(shot.continues, "render"),
          target: stepNodeId(shot.id, "render"),
          sourceHandle: "bottom",
          targetHandle: "top",
          type: "gate",
          data: { gate: false, running: false },
        })
      }
    })

    y += height + SCENE_GAP
  }

  return { nodes, edges }
}

export const RECIPE_HINT: Record<RecipeType, string> = {
  "voice-in": "Voice in the render",
  "voice-after": "Voice added after",
  silent: "No voice",
  black: "Black clip",
  continues: "Continues a shot",
}
