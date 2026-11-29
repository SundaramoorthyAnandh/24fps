import type { Project } from "@/types"
import { readText, writeFile } from "@/lib/folder"

/*
 * The run's progress, saved in the project folder (docs/flow.md, decision 30):
 * outputs/.24fps/run.json. Reopening the folder picks up where the run
 * stopped, on any computer.
 */

export const RUN_FILE = "outputs/.24fps/run.json"

export interface CostLine {
  at: string // ISO time
  shotId: string
  kind: "openai" | "modal"
  what: string // e.g. "recipe", "render"
  tokens?: number
  gpuSeconds?: number
  dollars: number
}

export interface RunFile {
  version: 1
  savedAt: string
  project: Project
  costs: CostLine[]
  /** Renders still running on Modal when the file was saved: shot id → Modal call id. */
  renderJobs: Record<string, string>
  /**
   * "sample" for the built-in sample run, "real" for a run of the person's own
   * files. Files saved before this field existed were always the sample.
   */
  kind?: "sample" | "real"
  /** Set while the run is the built-in sample, so an older sample can be replaced. */
  sampleVersion?: number
  /**
   * The person asked for the sample ("Start the sample again"). A sample saved
   * without this was put there automatically by older versions and is dropped
   * on open: a story starts empty (docs/flow.md, decision 60).
   */
  sampleChosen?: boolean
}

export function newRunFile(project: Project): RunFile {
  return { version: 1, savedAt: new Date().toISOString(), project, costs: [], renderJobs: {} }
}

export async function loadRun(root: FileSystemDirectoryHandle): Promise<RunFile | undefined> {
  const text = await readText(root, RUN_FILE)
  if (!text) return undefined
  try {
    const run = JSON.parse(text) as RunFile
    return run.version === 1 ? run : undefined
  } catch {
    return undefined
  }
}

export async function saveRun(root: FileSystemDirectoryHandle, run: RunFile): Promise<void> {
  const body = JSON.stringify({ ...run, savedAt: new Date().toISOString() }, null, 2)
  await writeFile(root, RUN_FILE, body)
}
