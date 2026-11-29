import { useEffect, useMemo, useRef, useState } from "react"
import { FileText, Image as ImageIcon, Volume2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Asset, AssetIndex } from "@/lib/assets"
import { cn } from "@/lib/utils"
import { useRun } from "@/store/run"
import { formatSize } from "./FilePreview"

/*
 * Every file in the story folder, grouped by the folder it sits in, each
 * with a checkbox, its size and (for pictures) a thumbnail (docs/flow.md,
 * screen 2). Unticked files are not named to the agent at all: it never
 * sees them, so it can neither match them to a shot nor call them strays.
 */

export const KIND_LABEL: Record<Asset["kind"], string> = {
  script: "script",
  character: "character",
  image: "image",
  voice: "voice",
  other: "not usable",
}

const KIND_ICON: Record<Asset["kind"], typeof FileText> = {
  script: FileText,
  character: ImageIcon,
  image: ImageIcon,
  voice: Volume2,
  other: FileText,
}

/** Pictures past this many are listed without a thumbnail, to keep it quick. */
const THUMB_LIMIT = 120

export interface FileInfo {
  size: number
  url?: string
}

/**
 * Size for every file, and a thumbnail for every picture. Reading a file
 * handle gives its size without reading the bytes, and an object URL points
 * at the file on disk rather than copying it into memory.
 */
export function useFileInfo(assets: Asset[]): Record<string, FileInfo> {
  const projectFile = useRun((s) => s.projectFile)
  const [info, setInfo] = useState<Record<string, FileInfo>>({})

  useEffect(() => {
    let stopped = false
    const urls: string[] = []
    const found: Record<string, FileInfo> = {}

    void (async () => {
      let thumbs = 0
      for (const asset of assets) {
        if (stopped) break
        const file = await projectFile(asset.path)
        if (!file) continue
        const wantsThumb = (asset.kind === "image" || asset.kind === "character") && thumbs < THUMB_LIMIT
        let url: string | undefined
        if (wantsThumb) {
          url = URL.createObjectURL(file)
          urls.push(url)
          thumbs++
        }
        found[asset.path] = { size: file.size, url }
      }
      if (!stopped) setInfo({ ...found })
    })()

    return () => {
      stopped = true
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [assets, projectFile])

  return info
}

/** A checkbox that can also show "some of these" for a folder. */
export function TriCheckbox({
  checked,
  someChecked,
  onChange,
  label,
}: {
  checked: boolean
  someChecked: boolean
  onChange: (on: boolean) => void
  label: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = someChecked && !checked
  }, [someChecked, checked])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
      className="size-3.5 shrink-0 cursor-pointer"
    />
  )
}

export function Thumb({ asset, info }: { asset: Asset; info?: FileInfo }) {
  const Icon = KIND_ICON[asset.kind]
  return (
    <span className="flex h-6 w-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-raised">
      {info?.url ? (
        <img src={info.url} alt="" className="size-full object-cover" />
      ) : (
        <Icon className="size-3 text-text-3" aria-hidden />
      )}
    </span>
  )
}

export function FileList({
  index,
  excluded,
  onChange,
  selected,
  onSelect,
}: {
  index: AssetIndex
  excluded: Set<string>
  onChange: (excluded: string[]) => void
  /** The file being previewed, if any. */
  selected: string | null
  onSelect: (path: string) => void
}) {
  const info = useFileInfo(index.all)

  const groups = useMemo(() => {
    const byFolder = new Map<string, Asset[]>()
    for (const asset of index.all) {
      const cut = asset.path.lastIndexOf("/")
      const folder = cut === -1 ? "" : asset.path.slice(0, cut)
      const list = byFolder.get(folder)
      if (list) list.push(asset)
      else byFolder.set(folder, [asset])
    }
    return [...byFolder.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [index.all])

  const setExcluded = (paths: string[], exclude: boolean) => {
    const next = new Set(excluded)
    for (const path of paths) {
      if (exclude) next.add(path)
      else next.delete(path)
    }
    onChange([...next])
  }

  const included = index.all.length - excluded.size
  const totalSize = index.all.reduce((sum, a) => sum + (info[a.path]?.size ?? 0), 0)

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-text-1">Files in this folder</h2>
        <div className="flex items-center gap-2">
          <span className="tabular text-xs text-text-2">
            {included} of {index.all.length} go to the agent
            {totalSize > 0 && <span className="text-text-3"> · {formatSize(totalSize)} in all</span>}
          </span>
          <Button size="xs" variant="ghost" className="text-text-2" onClick={() => onChange([])}>
            Tick all
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className="text-text-2"
            onClick={() => onChange(index.all.map((a) => a.path))}
          >
            Untick all
          </Button>
        </div>
      </div>

      <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
        {groups.map(([folder, assets], i) => {
          const paths = assets.map((a) => a.path)
          const out = paths.filter((p) => excluded.has(p)).length
          const folderSize = assets.reduce((sum, a) => sum + (info[a.path]?.size ?? 0), 0)
          return (
            <div key={folder || "/"} className={cn(i > 0 && "border-t border-line")}>
              <label className="flex cursor-pointer items-center gap-2 bg-raised px-3 py-1.5">
                <TriCheckbox
                  checked={out === 0}
                  someChecked={out < paths.length}
                  onChange={(on) => setExcluded(paths, !on)}
                  label={`Every file in ${folder || "the folder itself"}`}
                />
                <span className="tabular min-w-0 flex-1 truncate text-xs text-text-1">
                  {folder || "(the folder itself)"}
                </span>
                <span className="tabular shrink-0 text-xs text-text-3">
                  {assets.length}
                  {folderSize > 0 && ` · ${formatSize(folderSize)}`}
                </span>
              </label>
              <ul>
                {assets.map((asset) => {
                  const off = excluded.has(asset.path)
                  return (
                    <li
                      key={asset.path}
                      className={cn(
                        "flex items-center gap-2 border-l-2 py-1 pr-3 pl-5 hover:bg-raised",
                        selected === asset.path ? "border-neon bg-raised" : "border-transparent",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="size-3.5 shrink-0 cursor-pointer"
                        checked={!off}
                        onChange={(e) => setExcluded([asset.path], !e.target.checked)}
                        aria-label={`Send ${asset.path} to the agent`}
                      />
                      <button
                        type="button"
                        onClick={() => onSelect(asset.path)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
                      >
                        <span className={cn(off && "opacity-40")}>
                          <Thumb asset={asset} info={info[asset.path]} />
                        </span>
                        <span
                          className={cn(
                            "tabular min-w-0 flex-1 truncate text-xs",
                            off ? "text-text-3 line-through" : "text-text-2",
                          )}
                        >
                          {asset.name}
                        </span>
                        <span className="tabular w-16 shrink-0 text-right text-xs text-text-3">
                          {info[asset.path] ? formatSize(info[asset.path].size) : ""}
                        </span>
                        <span
                          className={cn(
                            "w-20 shrink-0 text-right text-xs",
                            asset.kind === "other" ? "text-err" : "text-text-3",
                          )}
                        >
                          {KIND_LABEL[asset.kind]}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
        {index.all.length === 0 && (
          <p className="px-3 py-3 text-xs text-text-3">
            This folder has no files in it. Pick a different folder for this story in Settings.
          </p>
        )}
      </div>
    </section>
  )
}
