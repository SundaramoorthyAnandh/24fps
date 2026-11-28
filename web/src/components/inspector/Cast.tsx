import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { readCast } from "@/lib/agent"
import { indexAssets } from "@/lib/assets"
import { sheetPictures, smallDataUrl } from "@/lib/cast"
import { useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import { useStories } from "@/store/stories"
import type { Seen, Shot } from "@/types"
import { useMediaUrl } from "./ShotMedia"

/*
 * Who is seen in this shot (docs/flow.md, decision 45). The agent matches the
 * story's character pictures to every shot once; each shot's list can then be
 * changed here before it renders.
 */

function MatchButton({ label }: { label: string }) {
  const project = useRun((s) => s.project)
  const paths = useRun((s) => s.paths)
  const mediaFile = useRun((s) => s.mediaFile)
  const setCast = useRun((s) => s.setCast)
  const excluded = useStories((s) => s.stories.find((x) => x.id === s.currentId)?.excluded)
  const openaiKey = useSettings((s) => s.openaiKey)
  const agentModel = useSettings((s) => s.agentModel)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const off = new Set(excluded ?? [])
  const pictures = indexAssets((paths ?? []).filter((p) => !off.has(p))).characters

  async function match() {
    setWorking(true)
    setError(null)
    try {
      const sent: { path: string; url: string }[] = []
      for (const picture of pictures) {
        const file = await mediaFile(picture.path.includes("/") ? picture.path : picture.name)
        if (file) sent.push({ path: picture.path, url: await smallDataUrl(file, 1024) })
      }
      const shots = []
      for (const shot of project.shots.filter((x) => x.recipeType !== "black")) {
        const file = shot.image ? await mediaFile(shot.image) : undefined
        shots.push({ id: shot.id, whatWeSee: shot.whatWeSee, url: file ? await smallDataUrl(file, 768) : undefined })
      }
      const { cast, seen } = await readCast({ key: openaiKey, model: agentModel }, { pictures: sent, shots })
      setCast(cast, seen)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  if (pictures.length === 0) {
    return (
      <p className="text-xs text-text-3">
        No character pictures among this story's ticked files. They belong in a folder with "character" in its name.
      </p>
    )
  }
  return (
    <>
      <Button size="sm" variant="outline" className="w-full" disabled={working || !openaiKey} onClick={match}>
        {working ? "The agent is matching…" : label}
      </Button>
      {!openaiKey && <p className="mt-1 text-xs text-neon">Needs your OpenAI key in Settings.</p>}
      {error && <p className="mt-1 text-xs text-err">{error}</p>}
    </>
  )
}

function Picture({ path }: { path: string }) {
  const load = useMediaUrl(path)
  return (
    <span className="h-10 w-14 shrink-0 overflow-hidden rounded-sm border border-line bg-surface">
      {load?.state === "ready" && <img src={load.url} alt="" className="size-full object-cover" />}
    </span>
  )
}

/** The look is typed locally and saved on leaving the box, so every key doesn't rewrite the run. */
function Look({ value, label, onSave }: { value: string; label: string; onSave: (look: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <Textarea
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text)}
      aria-label={label}
      placeholder="How they look in this shot: only what is seen"
      className="mt-1 min-h-14 text-xs leading-relaxed"
    />
  )
}

export function ShotCast({ shot }: { shot: Shot }) {
  const project = useRun((s) => s.project)
  const setSeen = useRun((s) => s.setSeen)
  const cast = project.cast
  const seen = shot.seen ?? []
  const change = (name: string, next: Partial<Seen>) =>
    setSeen(shot.id, seen.map((s) => (s.name === name ? { ...s, ...next } : s)))

  return (
    <div className="mt-3 border-t border-line pt-3">
      <h4 className="text-xs text-text-2">Characters</h4>
      {!cast ? (
        <div className="mt-1">
          <p className="mb-2 text-xs text-text-3">
            Not matched yet, so the video model invents anyone who isn't in the first frame.
          </p>
          <MatchButton label="Match characters to every shot" />
        </div>
      ) : (
        <>
          <ul className="mt-1 space-y-3">
            {cast.map((member) => {
              const here = seen.find((s) => s.name === member.name)
              return (
                <li key={member.name}>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-text-1">
                    <input
                      type="checkbox"
                      className="size-3.5 shrink-0"
                      checked={!!here}
                      onChange={(e) =>
                        setSeen(
                          shot.id,
                          e.target.checked
                            ? [...seen, { name: member.name, look: "", picture: true }]
                            : seen.filter((s) => s.name !== member.name),
                        )
                      }
                    />
                    {member.name} is seen
                  </label>
                  {here && (
                    <div className="mt-1 pl-5">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-text-2">
                        <input
                          type="checkbox"
                          className="size-3.5 shrink-0"
                          checked={here.picture}
                          onChange={(e) => change(member.name, { picture: e.target.checked })}
                        />
                        <span className="flex-1">Face is seen: send their pictures</span>
                        {here.picture &&
                          sheetPictures({ ...shot, seen: [here] }, project).map((p) => <Picture key={p} path={p} />)}
                      </label>
                      <Look
                        value={here.look}
                        label={`How ${member.name} looks in ${shot.id}`}
                        onSave={(look) => change(member.name, { look })}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="mt-3">
            <MatchButton label="Match every shot again" />
          </div>
        </>
      )}
    </div>
  )
}
