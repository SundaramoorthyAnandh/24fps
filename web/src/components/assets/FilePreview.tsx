import { useEffect, useState } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Asset } from "@/lib/assets"
import { useRun } from "@/store/run"

/*
 * The chosen file, shown for real (docs/flow.md, screen 2): the script as
 * pages you can scroll, a picture at its own size, a voice line you can
 * play. The file is pointed at on disk, not copied into memory.
 */

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.round(kb)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

type Load =
  | { state: "loading" }
  | { state: "failed"; why: string }
  | { state: "ready"; url: string; size: number }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 py-0.5 text-xs">
      <span className="text-text-3">{label}</span>
      <span className="tabular break-all text-text-2">{children}</span>
    </div>
  )
}

export function FilePreview({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const projectFile = useRun((s) => s.projectFile)
  const [load, setLoad] = useState<Load>({ state: "loading" })
  /** Picture size or voice length, once the browser has read it. */
  const [measured, setMeasured] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let made: string | undefined
    setLoad({ state: "loading" })
    setMeasured(null)
    projectFile(asset.path)
      .then((file) => {
        if (cancelled) return
        if (!file) return setLoad({ state: "failed", why: "Couldn't open this file. It may have been moved." })
        made = URL.createObjectURL(file)
        setLoad({ state: "ready", url: made, size: file.size })
      })
      .catch(() => !cancelled && setLoad({ state: "failed", why: "Couldn't open this file." }))
    return () => {
      cancelled = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [asset.path, projectFile])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="tabular truncate text-sm font-medium text-text-1">{asset.name}</h2>
          <p className="mt-0.5 truncate text-xs text-text-3">{asset.path}</p>
        </div>
        <Button size="icon-sm" variant="ghost" aria-label="Close the preview" onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {load.state === "loading" && <p className="text-xs text-text-3">Opening…</p>}
        {load.state === "failed" && <p className="text-xs text-err">{load.why}</p>}

        {load.state === "ready" && asset.kind === "script" && (
          <iframe
            src={load.url}
            title={`${asset.name}, the script`}
            className="h-[70vh] w-full rounded-lg border border-line bg-surface"
          />
        )}

        {load.state === "ready" && (asset.kind === "image" || asset.kind === "character") && (
          <img
            src={load.url}
            alt={asset.name}
            className="w-full rounded-lg border border-line bg-surface object-contain"
            onLoad={(e) => setMeasured(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)}
          />
        )}

        {load.state === "ready" && asset.kind === "voice" && (
          <audio
            controls
            preload="metadata"
            src={load.url}
            className="h-9 w-full"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d)) setMeasured(`${d.toFixed(2)} s`)
            }}
          />
        )}

        {load.state === "ready" && asset.kind === "other" && (
          <p className="text-xs text-text-3">
            No preview for a .{asset.ext} file, and LTX-2.5 can't use one either. Untick it so the agent ignores it.
          </p>
        )}

        {load.state === "ready" && (
          <div className="mt-4 border-t border-line pt-3">
            <Row label="Kind">{asset.kind === "other" ? `.${asset.ext}, not usable` : asset.kind}</Row>
            <Row label="Size">{formatSize(load.size)}</Row>
            {measured && <Row label={asset.kind === "voice" ? "Length" : "Pixels"}>{measured}</Row>}
          </div>
        )}
      </div>
    </div>
  )
}
