import { useEffect, useRef, useState } from "react"
import { ApprovalBadge } from "@/components/ApprovalBadge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cancelFFmpeg, EditError } from "@/lib/ffmpeg"
import {
  canBeInFilm,
  FILM_FOLDER,
  inFilm,
  plannedFades,
  joinClips,
  plannedSeconds,
  planFilm,
  saveFilm,
  type PlanItem,
  type StitchStage,
} from "@/lib/stitch"
import { cn } from "@/lib/utils"
import { useFilmFolder } from "@/store/film"
import { useRun } from "@/store/run"
import { useStories } from "@/store/stories"

/*
 * Stitch the approved clips into one film (docs/flow.md, "The edit").
 * The person sees what goes in and what is left out before anything runs,
 * can untick any shot, can cancel while it runs, and can watch the film when
 * it is saved. With a scene, only that scene's shots are listed.
 */

type Phase =
  | { at: "planning" }
  | { at: "confirm"; items: PlanItem[] }
  | { at: "working"; items: PlanItem[]; stage: StitchStage }
  | { at: "done"; path: string; url: string; seconds: number; notes: string[] }
  | { at: "error"; items?: PlanItem[]; error: EditError }

const STAGE_TEXT: Record<StitchStage["stage"], string> = {
  loading: "Loading ffmpeg (first time only takes a few seconds)…",
  reading: "Reading the clips…",
  checking: "Checking every clip has the same size, fps and sound…",
  black: "Making the black clips…",
  fixing: "Trimming and fading clips (re-encoding, about 5 s per second of clip)…",
  joining: "Joining the clips…",
  saving: "Saving the film into the film folder…",
}

function fraction(stage: StitchStage): number | undefined {
  if (stage.stage === "reading" || stage.stage === "black" || stage.stage === "fixing") return stage.done / stage.total
  if (stage.stage === "joining") return stage.fraction
  return undefined
}

export function StitchDialog({
  open,
  onOpenChange,
  sceneId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Stitch just this scene; undefined stitches every scene. */
  sceneId?: string
}) {
  const projectTitle = useRun((s) => s.project.title)
  const scene = useRun((s) => s.project.scenes.find((x) => x.id === sceneId))
  const film = useFilmFolder()
  const folder = useRun((s) => s.folder)
  const access = useRun((s) => s.access)
  const allowFolderAgain = useRun((s) => s.allowFolderAgain)
  const storyName = useStories((s) => s.current()?.name) ?? projectTitle
  const [phase, setPhase] = useState<Phase>({ at: "planning" })
  const cancelled = useRef(false)

  // The dialog is mounted each time it opens, so the list matches the run now.
  // It is read again when the folder is allowed again, but not on every run
  // change, so it doesn't reshuffle under the person mid-stitch.
  useEffect(() => {
    let stale = false
    const { project, projectFile, mediaFile } = useRun.getState()
    const scope = sceneId ? { ...project, shots: project.shots.filter((x) => x.sceneId === sceneId) } : project
    planFilm(scope, projectFile, mediaFile).then((items) => !stale && setPhase({ at: "confirm", items }))
    return () => {
      stale = true
    }
  }, [access, sceneId])

  useEffect(() => {
    void film.load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Free the player's memory once the dialog closes.
  const doneUrl = phase.at === "done" ? phase.url : undefined
  useEffect(() => () => void (doneUrl && URL.revokeObjectURL(doneUrl)), [doneUrl])

  const working = phase.at === "working"
  const items = phase.at === "confirm" || phase.at === "working" || phase.at === "error" ? phase.items : undefined
  const included = items?.filter(inFilm) ?? []
  const skipped = items?.filter((x) => !inFilm(x)) ?? []
  const clipCount = included.filter((x) => x.kind === "clip").length
  const seconds = included.reduce((sum, x) => sum + plannedSeconds(x.shot), 0)
  const needsAccess = !folder || access !== "granted"
  const filmReady = film.handle !== null && film.access === "granted"
  const filmPlace = `${film.handle?.name ?? "outs"}/${FILM_FOLDER}/`

  const filmFolder = film.handle
  const filmAccess = film.access

  async function stitch(items: PlanItem[]) {
    if (!folder || access !== "granted" || !filmReady) return
    cancelled.current = false
    const started = performance.now()
    setPhase({ at: "working", items, stage: { stage: "loading" } })
    try {
      const made = await joinClips(items, (stage) => {
        if (!cancelled.current) setPhase({ at: "working", items, stage })
      })
      if (cancelled.current) return
      setPhase({ at: "working", items, stage: { stage: "saving" } })
      if (!filmFolder || filmAccess !== "granted") return
      const path = await saveFilm(filmFolder, sceneId ? `${storyName} ${sceneId}` : storyName, made.blob)
      setPhase({
        at: "done",
        path,
        url: URL.createObjectURL(made.blob),
        seconds: (performance.now() - started) / 1000,
        notes: made.notes,
      })
    } catch (err) {
      if (cancelled.current) return
      const error = err instanceof EditError ? err : new EditError("failed", String(err))
      setPhase({ at: "error", items, error })
    }
  }

  function togglePicked(shotId: string) {
    if (phase.at !== "confirm") return
    setPhase({ at: "confirm", items: phase.items.map((x) => (x.shot.id === shotId ? { ...x, picked: x.picked === false } : x)) })
  }

  function toggleFade(shotId: string, key: "fadeIn" | "fadeOut") {
    if (phase.at !== "confirm") return
    setPhase({ at: "confirm", items: phase.items.map((x) => (x.shot.id === shotId ? { ...x, [key]: !x[key] } : x)) })
  }

  function cancel() {
    cancelled.current = true
    cancelFFmpeg()
    if (phase.at === "working") setPhase({ at: "confirm", items: phase.items })
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !working && onOpenChange(o)}>
      <DialogContent showCloseButton={!working} className="max-w-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{scene ? `Stitch ${scene.id} · ${scene.title}` : "Stitch all scenes"}</DialogTitle>
          <DialogDescription className="text-text-2">
            The ticked clips, in shot order, joined into one film. Only approved clips can be ticked. Saved as a new
            file in <span className="tabular">{filmPlace}</span>; earlier films are kept.
          </DialogDescription>
        </DialogHeader>

        {phase.at === "planning" && <p className="text-sm text-text-2">Looking at the clips…</p>}

        {items && !needsAccess && (
          <div className="max-h-[45vh] overflow-y-auto rounded-lg border border-line bg-surface">
            <ol className="divide-y divide-line text-sm">
              {items.map((item, i) => (
                <li key={item.shot.id} className="flex items-center gap-3 px-3 py-1.5">
                  <input
                    type="checkbox"
                    className="size-3.5 shrink-0"
                    checked={inFilm(item)}
                    disabled={!canBeInFilm(item) || phase.at !== "confirm"}
                    onChange={() => togglePicked(item.shot.id)}
                    aria-label={`Put ${item.shot.id} in the film`}
                    title={canBeInFilm(item) ? undefined : `Can't be ticked: ${item.skip}`}
                  />
                  <span className="tabular w-6 shrink-0 text-xs text-text-3">{i + 1}</span>
                  <span className={cn("tabular w-24 shrink-0", inFilm(item) ? "text-text-1" : "text-text-3")}>
                    {item.shot.id}
                  </span>
                  <span className="tabular w-12 shrink-0 text-xs text-text-2">
                    {plannedSeconds(item.shot).toFixed(1)}s
                  </span>
                  <ApprovalBadge shot={item.shot} />
                  <span className={cn("min-w-0 flex-1 truncate text-xs", inFilm(item) ? "text-text-2" : "text-neon")}>
                    {inFilm(item)
                      ? (item.note ?? "In the film")
                      : canBeInFilm(item)
                        ? "Unticked: left out of this film"
                        : `Left out: ${item.skip}`}
                  </span>
                  {item.kind === "clip" &&
                    inFilm(item) &&
                    (["fadeIn", "fadeOut"] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={phase.at !== "confirm"}
                        aria-pressed={!!item[key]}
                        title={`${key === "fadeIn" ? "Fade in from black" : "Fade out to black"} (${
                          plannedFades(item.shot)[key] ? "the planner asks for it" : "not in the planner"
                        }). Click to switch.`}
                        onClick={() => toggleFade(item.shot.id, key)}
                        className={cn(
                          "shrink-0 rounded border px-1.5 py-0.5 text-[0.7rem] focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none",
                          item[key] ? "border-neon text-neon" : "border-line text-text-3 hover:text-text-2",
                        )}
                      >
                        {key === "fadeIn" ? "Fade in" : "Fade out"}
                      </button>
                    ))}
                </li>
              ))}
            </ol>
          </div>
        )}

        {items && !needsAccess && (
          <p className="tabular text-xs text-text-2">
            {included.length} shots in, {seconds.toFixed(1)} s as planned · {skipped.length} left out. Clips longer
            than planned are cut to length; those and the faded ones are re-encoded to match (about 5 s of work per
            second of clip), the rest are copied as they are.
          </p>
        )}

        {phase.at === "working" && (
          <div className="space-y-2">
            <p className="text-sm text-run">
              {STAGE_TEXT[phase.stage.stage]}
              {(phase.stage.stage === "reading" || phase.stage.stage === "black" || phase.stage.stage === "fixing") &&
                ` ${phase.stage.done + 1} of ${phase.stage.total}`}
            </p>
            <progress className="h-1.5 w-full accent-[var(--color-run)]" max={1} value={fraction(phase.stage)} />
          </div>
        )}

        {phase.at === "error" && (
          <p className="text-sm whitespace-pre-line text-err" role="alert">
            {phase.error.message}
          </p>
        )}

        {phase.at === "done" && (
          <div className="space-y-2">
            <p className="text-sm text-text-1">
              Saved <span className="tabular">{film.handle?.name ?? "outs"}/{phase.path}</span> in {phase.seconds.toFixed(1)} s.
            </p>
            {phase.notes.length > 0 && (
              <ul className="tabular space-y-0.5 text-xs text-text-2">
                {phase.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <video src={phase.url} controls autoPlay className="w-full rounded-lg border border-line bg-black" />
          </div>
        )}

        {!needsAccess && !filmReady && phase.at !== "done" && (
          <p className="text-sm text-neon">
            {film.handle
              ? `Chrome needs you to allow ${film.handle.name} again before the film can be saved there.`
              : "Choose where films are saved: pick the project's outs folder. Films go into its film/ folder."}
          </p>
        )}

        {!needsAccess && items && clipCount < 2 && phase.at === "confirm" && (
          <p className="text-xs text-text-3">Tick at least 2 rendered clips to make a film.</p>
        )}

        {needsAccess && phase.at !== "done" && (
          <p className="text-sm text-neon">
            The story folder needs to be allowed again (Chrome asks after a reload) before the film can be read and
            saved.
          </p>
        )}

        <DialogFooter>
          {working ? (
            <Button variant="outline" onClick={cancel} autoFocus>
              Cancel
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)} autoFocus>
              {phase.at === "done" ? "Close" : "Go back"}
            </Button>
          )}
          {needsAccess && phase.at !== "done" && !working && (
            <Button onClick={() => allowFolderAgain().catch(() => {})}>Allow the folder again</Button>
          )}
          {!needsAccess && !filmReady && phase.at !== "done" && !working && (
            <Button variant="outline" onClick={() => (film.handle ? film.allow() : film.choose()).catch(() => {})}>
              {film.handle ? `Allow ${film.handle.name} again` : "Choose the outs folder"}
            </Button>
          )}
          {!needsAccess && filmReady && (phase.at === "confirm" || phase.at === "error") && clipCount >= 2 && (
            <Button onClick={() => void stitch(phase.items!)}>
              {phase.at === "error" ? "Try again" : `Stitch ${included.length} shots`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
