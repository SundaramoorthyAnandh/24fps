import { del, get, set } from "idb-keyval"

/*
 * Stories (docs/flow.md, screen 1). A story is a name, an optional
 * description and one folder on this computer holding its script, character
 * pictures, shot images and voice lines. Everything the story makes is saved
 * back into that same folder, under outputs/.
 *
 * The list lives in the browser's database, and so does each folder handle:
 * a folder can't be written to a text file, and Chrome may ask once more for
 * permission after a reload.
 */

export interface Story {
  id: string
  name: string
  description?: string
  /** The folder's own name, for showing in the list. */
  folderName: string
  createdAt: number
  lastOpenedAt?: number
  /** Paths the agent is told to ignore (screen 2's checkboxes). */
  excluded?: string[]
}

const LIST_KEY = "24fps-stories"
const handleKey = (id: string) => `24fps-story-folder:${id}`

type DirectoryPicker = (opts: { id?: string; mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>

export function newStoryId(): string {
  return `story-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export async function loadStories(): Promise<Story[]> {
  return (await get<Story[]>(LIST_KEY)) ?? []
}

export async function saveStories(stories: Story[]): Promise<void> {
  await set(LIST_KEY, stories)
}

/** Ask for a story's folder, with reading and saving allowed. */
export async function pickStoryFolder(): Promise<FileSystemDirectoryHandle> {
  const pick = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
  if (!pick) throw new Error("This browser can't open folders. Use Chrome or Edge.")
  return pick({ id: "24fps-story", mode: "readwrite" })
}

export async function setStoryFolder(id: string, handle: FileSystemDirectoryHandle): Promise<void> {
  await set(handleKey(id), handle)
}

export async function storyFolder(id: string): Promise<FileSystemDirectoryHandle | undefined> {
  return get<FileSystemDirectoryHandle>(handleKey(id))
}

/** Forget a story here. Its folder and files on disk are left alone. */
export async function forgetStory(id: string): Promise<void> {
  await del(handleKey(id))
  await saveStories((await loadStories()).filter((s) => s.id !== id))
}
