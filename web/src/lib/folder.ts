import { del, get, set } from "idb-keyval"

/*
 * Project folder access (docs/flow.md, "Saving files").
 * Chromium browsers only: the person picks a folder and allows reading and
 * saving. The folder handle is kept in the browser's database (idb-keyval)
 * so the choice survives a reload; Chrome may ask for one click to allow it
 * again.
 *
 * The File System Access calls are typed locally so this works whether or
 * not the TypeScript DOM library already declares them.
 */

type PermissionMode = { mode: "read" | "readwrite" }
type PermissionHandle = FileSystemHandle & {
  queryPermission(opts: PermissionMode): Promise<PermissionState>
  requestPermission(opts: PermissionMode): Promise<PermissionState>
}
type IterableDirectory = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>
}
type DirectoryPicker = (opts: { id?: string; mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>

const HANDLE_KEY = "24fps-project-folder"
const READ_WRITE: PermissionMode = { mode: "readwrite" }

function picker(): DirectoryPicker | undefined {
  return (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
}

/** True in Chrome, Edge and other Chromium browsers that allow folder access. */
export function supportsFolderAccess(): boolean {
  return typeof picker() === "function"
}

/** Ask the person to pick the project folder, with reading and saving allowed. */
export async function pickProjectFolder(): Promise<FileSystemDirectoryHandle> {
  const pick = picker()
  if (!pick) throw new Error("This browser can't open folders. Use Chrome or Edge.")
  const handle = await pick({ id: "24fps-project", mode: "readwrite" })
  await set(HANDLE_KEY, handle)
  return handle
}

/** The folder picked on an earlier visit, if any. Permission may need renewing. */
export async function savedProjectFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  return get<FileSystemDirectoryHandle>(HANDLE_KEY)
}

export async function forgetProjectFolder(): Promise<void> {
  await del(HANDLE_KEY)
}

export type Access = "granted" | "prompt" | "denied"

/** Current permission, without asking. */
export async function folderAccess(handle: FileSystemDirectoryHandle): Promise<Access> {
  return (handle as unknown as PermissionHandle).queryPermission(READ_WRITE)
}

/** Ask again for reading and saving. Must be called from a click. */
export async function requestFolderAccess(handle: FileSystemDirectoryHandle): Promise<Access> {
  return (handle as unknown as PermissionHandle).requestPermission(READ_WRITE)
}

/** Every file in the folder, as relative paths (skips our own outputs folder). */
export async function listFiles(dir: FileSystemDirectoryHandle, prefix = ""): Promise<string[]> {
  const out: string[] = []
  for await (const entry of (dir as IterableDirectory).values()) {
    const path = prefix + entry.name
    if (entry.kind === "directory") {
      if (prefix === "" && entry.name === "outputs") continue
      out.push(...(await listFiles(entry as FileSystemDirectoryHandle, path + "/")))
    } else {
      out.push(path)
    }
  }
  return out
}

/** Get (and create) a nested folder, e.g. ["outputs", "scene-01"]. */
export async function subfolder(root: FileSystemDirectoryHandle, parts: string[]): Promise<FileSystemDirectoryHandle> {
  let dir = root
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true })
  return dir
}

/** Write a file into the project folder, replacing it if it exists. */
export async function writeFile(
  root: FileSystemDirectoryHandle,
  path: string,
  data: Blob | string,
): Promise<void> {
  const parts = path.split("/")
  const name = parts.pop()!
  const dir = await subfolder(root, parts)
  const file = await dir.getFileHandle(name, { create: true })
  const writable = await file.createWritable()
  await writable.write(data)
  await writable.close()
}

/** True if a file is at this path in the project folder. Creates nothing. */
export async function fileExists(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  const parts = path.split("/")
  const name = parts.pop()!
  try {
    let dir = root
    for (const part of parts) dir = await dir.getDirectoryHandle(part)
    await dir.getFileHandle(name)
    return true
  } catch {
    return false
  }
}

/** Read a text file from the project folder; undefined if it doesn't exist. */
export async function readText(root: FileSystemDirectoryHandle, path: string): Promise<string | undefined> {
  const parts = path.split("/")
  const name = parts.pop()!
  try {
    let dir = root
    for (const part of parts) dir = await dir.getDirectoryHandle(part)
    const file = await (await dir.getFileHandle(name)).getFile()
    return await file.text()
  } catch {
    return undefined
  }
}

/** Open a file in the project folder by its relative path. */
export async function readFile(root: FileSystemDirectoryHandle, path: string): Promise<File> {
  const parts = path.split("/")
  const name = parts.pop()!
  let dir = root
  for (const part of parts) dir = await dir.getDirectoryHandle(part)
  return (await dir.getFileHandle(name)).getFile()
}
