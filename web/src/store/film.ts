import { get, set as save } from "idb-keyval"
import { create } from "zustand"
import { folderAccess, requestFolderAccess, type Access } from "@/lib/folder"

/*
 * Where stitched films go (docs/flow.md, decision 57): a folder picked once,
 * meant to be the project's outs/ folder, with films saved in its film/
 * subfolder. It is separate from the story folder, so films never land among
 * the inputs. The handle is kept in the browser's database, like the story
 * folders; Chrome may ask once per visit to allow it again.
 */

const KEY = "24fps-film-folder"

type DirectoryPicker = (opts: { id?: string; mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>

interface FilmFolderState {
  handle: FileSystemDirectoryHandle | null
  access: Access | "none"
  load: () => Promise<void>
  /** Pick the folder (outs/). Must be called from a click. */
  choose: () => Promise<void>
  /** Ask Chrome again after a reload. Must be called from a click. */
  allow: () => Promise<void>
}

export const useFilmFolder = create<FilmFolderState>()((set, getState) => ({
  handle: null,
  access: "none",

  load: async () => {
    const handle = await get<FileSystemDirectoryHandle>(KEY)
    if (handle) set({ handle, access: await folderAccess(handle) })
  },

  choose: async () => {
    const pick = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
    if (!pick) return
    const handle = await pick({ id: "24fps-film", mode: "readwrite" })
    await save(KEY, handle)
    set({ handle, access: await folderAccess(handle) })
  },

  allow: async () => {
    const { handle } = getState()
    if (handle) set({ access: await requestFolderAccess(handle) })
  },
}))
