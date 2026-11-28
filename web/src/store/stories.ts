import { create } from "zustand"
import {
  forgetStory,
  loadStories,
  newStoryId,
  saveStories,
  setStoryFolder,
  storyFolder,
  type Story,
} from "@/lib/stories"
import { useRun } from "@/store/run"

/*
 * The story list and where we are in the flow (docs/flow.md, "Screens"):
 * stories → assets → scenes → shots. "Classic" is the single-canvas screen
 * the app had before; it is kept so a demo can always fall back to it.
 */

export type Screen = "stories" | "assets" | "scenes" | "shots" | "classic"

export const SCREEN_LABEL: Record<Screen, string> = {
  stories: "Stories",
  assets: "Assets",
  scenes: "Scenes",
  shots: "Shots",
  classic: "Classic view",
}

interface StoriesState {
  stories: Story[]
  loaded: boolean
  currentId: string | null
  sceneId: string | null
  screen: Screen
  /** Set when a story's folder can't be opened again. */
  openError: string | null

  load: () => Promise<void>
  create: (input: { name: string; description?: string; handle: FileSystemDirectoryHandle }) => Promise<Story>
  open: (id: string, screen?: Screen) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Which of the story's files the agent should ignore. */
  setExcluded: (id: string, excluded: string[]) => Promise<void>
  go: (screen: Screen, sceneId?: string | null) => void
  current: () => Story | undefined
}

export const useStories = create<StoriesState>()((set, get) => ({
  stories: [],
  loaded: false,
  currentId: null,
  sceneId: null,
  screen: "stories",
  openError: null,

  load: async () => {
    set({ stories: await loadStories(), loaded: true })
  },

  create: async ({ name, description, handle }) => {
    const story: Story = {
      id: newStoryId(),
      name: name.trim(),
      description: description?.trim() || undefined,
      folderName: handle.name,
      createdAt: Date.now(),
    }
    await setStoryFolder(story.id, handle)
    const stories = [story, ...get().stories]
    await saveStories(stories)
    set({ stories })
    return story
  },

  open: async (id, screen = "assets") => {
    const handle = await storyFolder(id)
    if (!handle) {
      set({ openError: "That story's folder isn't remembered any more. Make the story again." })
      return
    }
    set({ currentId: id, openError: null })
    try {
      await useRun.getState().openStoryFolder(handle)
    } catch (err) {
      set({ openError: err instanceof Error ? err.message : String(err) })
      return
    }
    const stories = get().stories.map((s) => (s.id === id ? { ...s, lastOpenedAt: Date.now() } : s))
    await saveStories(stories)
    set({ stories, screen, sceneId: null })
  },

  setExcluded: async (id, excluded) => {
    const stories = get().stories.map((s) => (s.id === id ? { ...s, excluded } : s))
    set({ stories })
    await saveStories(stories)
  },

  remove: async (id) => {
    await forgetStory(id)
    const stories = get().stories.filter((s) => s.id !== id)
    set({
      stories,
      currentId: get().currentId === id ? null : get().currentId,
      screen: get().currentId === id ? "stories" : get().screen,
    })
  },

  go: (screen, sceneId) => set((s) => ({ screen, sceneId: sceneId === undefined ? s.sceneId : sceneId })),

  current: () => get().stories.find((s) => s.id === get().currentId),
}))
