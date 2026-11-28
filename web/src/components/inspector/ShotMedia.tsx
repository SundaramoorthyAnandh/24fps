import { useEffect, useState } from "react"
import { ImageIcon } from "lucide-react"
import { useRun } from "@/store/run"
import type { Shot } from "@/types"

/*
 * The shot's first frame and voice line, read from the project folder by
 * file name (any subfolder). Each missing piece says what to do instead of
 * failing silently.
 */

type Load = { state: "loading" } | { state: "missing" } | { state: "ready"; url: string }

export function useMediaUrl(name: string | undefined): Load | null {
  const mediaFile = useRun((s) => s.mediaFile)
  const media = useRun((s) => s.media)
  const [load, setLoad] = useState<Load | null>(null)

  useEffect(() => {
    if (!name) return setLoad(null)
    if (media === null) return setLoad({ state: "loading" })
    let url: string | undefined
    let cancelled = false
    mediaFile(name).then((file) => {
      if (cancelled) return
      if (!file) return setLoad({ state: "missing" })
      url = URL.createObjectURL(file)
      setLoad({ state: "ready", url })
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [name, media, mediaFile])

  return load
}

function FolderHint({ name }: { name: string }) {
  const folderName = useRun((s) => s.folderName)
  const access = useRun((s) => s.access)
  const media = useRun((s) => s.media)
  if (!folderName) return <>Choose the project folder (top bar) to see {name}.</>
  if (access !== "granted") return <>Allow {folderName} again (top bar) to see {name}.</>
  if (media === null) return <>Looking in {folderName}…</>
  return (
    <>
      {name} isn't in {folderName}. Check the assets screen for what this story is missing.
    </>
  )
}

export function ShotFrame({ shot }: { shot: Shot }) {
  const load = useMediaUrl(shot.image)

  return (
    <div className="mt-3 flex aspect-[2.35/1] items-center justify-center overflow-hidden rounded-lg border border-line bg-surface">
      {!shot.image ? (
        <span className="text-xs text-text-3">No image: this shot is a black clip</span>
      ) : load?.state === "ready" ? (
        <img src={load.url} alt={`First frame of ${shot.id}`} className="size-full object-cover" />
      ) : (
        <span className="flex items-center gap-2 px-6 text-center text-xs text-text-3">
          <ImageIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <FolderHint name={shot.image} />
          </span>
        </span>
      )}
    </div>
  )
}

export function VoicePlayer({ shot, onMeasured }: { shot: Shot; onMeasured: (seconds: number) => void }) {
  const load = useMediaUrl(shot.voice?.file)
  if (!shot.voice) return null
  if (load?.state !== "ready") {
    return (
      <p className="mt-2 text-xs text-text-3">
        <FolderHint name={shot.voice.file} />
      </p>
    )
  }
  return (
    <audio
      controls
      preload="metadata"
      src={load.url}
      className="mt-2 h-8 w-full"
      onLoadedMetadata={(e) => {
        const d = e.currentTarget.duration
        if (Number.isFinite(d)) onMeasured(Math.round(d * 100) / 100)
      }}
    />
  )
}
