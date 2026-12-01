import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { revisePrompt } from "@/lib/agent"
import { answerNotes, looks, promptFor } from "@/lib/recipe"
import { useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import type { Shot, Take } from "@/types"
import { cn } from "@/lib/utils"
import { ConfirmDialog } from "../ConfirmDialog"
import { ShotCast } from "./Cast"

/*
 * Redo a clip, before or after it was approved (docs/flow.md, decision 40):
 * edit the prompt, or say what should change and let the agent rewrite it.
 * The video model remembers nothing between renders, so a follow-up always
 * becomes a new prompt, shown here before anything is paid for.
 */

/** A file in the project folder as a URL; `version` reloads a file rewritten at the same path. */
export function useClipUrl(path: string | undefined, version?: number): string | null {
  const projectFile = useRun((s) => s.projectFile)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return setUrl(null)
    let made: string | undefined
    let cancelled = false
    projectFile(path).then((file) => {
      if (cancelled || !file) return
      made = URL.createObjectURL(file)
      setUrl(made)
    })
    return () => {
      cancelled = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [path, version, projectFile])
  return url
}

/** An edited prompt doesn't pick up the characters' looks on its own: offer to add them. */
export function MissingLooks({ shot, prompt, onAdd }: { shot: Shot; prompt: string; onAdd: (prompt: string) => void }) {
  const missing = looks(shot).filter((look) => !prompt.includes(look))
  if (missing.length === 0) return null
  return (
    <div className="mt-2 text-xs">
      <p className="text-neon">This prompt doesn't describe the characters. Their pictures only work with the words.</p>
      <Button size="xs" variant="outline" className="mt-1" onClick={() => onAdd(`${prompt.trim()} ${missing.join(" ")}`)}>
        Add how they look
      </Button>
    </div>
  )
}

/** An edited prompt keeps the person's words, so answers given since are offered rather than written in. */
export function MissingAnswers({ shot, prompt, onAdd }: { shot: Shot; prompt: string; onAdd: (prompt: string) => void }) {
  const missing = answerNotes(shot).filter((note) => !prompt.includes(note))
  if (missing.length === 0) return null
  return (
    <div className="mt-2 text-xs">
      <p className="text-neon">This prompt doesn't include your answers to the agent's questions.</p>
      <Button size="xs" variant="outline" className="mt-1" onClick={() => onAdd(`${prompt.trim()} ${missing.join(" ")}`)}>
        Add your answers
      </Button>
    </div>
  )
}

export function RedoPanel({ shot }: { shot: Shot }) {
  const project = useRun((s) => s.project)
  const redoClip = useRun((s) => s.redoClip)
  const openaiKey = useSettings((s) => s.openaiKey)
  const agentModel = useSettings((s) => s.agentModel)
  const demoMode = useSettings((s) => s.demoMode)

  const current = promptFor(shot, project)
  const [open, setOpen] = useState(false)
  const [instruction, setInstruction] = useState("")
  /** The instruction already worked into the prompt below. */
  const [applied, setApplied] = useState<string | null>(null)
  const [prompt, setPrompt] = useState(current)
  const [newSeed, setNewSeed] = useState(false)
  const [working, setWorking] = useState(false)
  const [said, setSaid] = useState<{ changed: string; caution: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)

  const wanted = instruction.trim()
  const pending = wanted !== "" && wanted !== applied
  const samePrompt = prompt.trim() === current.trim()
  // The same prompt from the same seed is the same clip, paid for twice.
  const seedChanges = newSeed || samePrompt

  async function rewrite() {
    setError(null)
    if (!openaiKey) {
      setPrompt(`${prompt.trim()} ${wanted}`)
      setSaid({ changed: "Added your instruction to the end of the prompt, as you wrote it.", caution: null })
      setApplied(wanted)
      return
    }
    setWorking(true)
    try {
      const revised = await revisePrompt(
        { key: openaiKey, model: agentModel },
        { prompt, instruction: wanted, whatWeSee: shot.whatWeSee },
      )
      setPrompt(revised.prompt)
      setSaid({ changed: revised.changed, caution: revised.caution })
      setApplied(wanted)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  if (!open) {
    return (
      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => setOpen(true)}>
        Redo this clip
      </Button>
    )
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <label className="block text-xs text-text-2" htmlFor={`follow-up-${shot.id}`}>
        What should change?
      </label>
      <Textarea
        id={`follow-up-${shot.id}`}
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        placeholder="Turn his head slower, and keep the blade in frame"
        className="mt-1 min-h-14 text-xs leading-relaxed"
      />
      <Button
        size="sm"
        variant={pending ? "default" : "outline"}
        className="mt-2 w-full"
        disabled={!pending || working}
        onClick={rewrite}
      >
        {working ? "The agent is rewriting…" : openaiKey ? "Rewrite the prompt" : "Add it to the prompt"}
      </Button>
      {!openaiKey && (
        <p className="mt-1 text-xs text-text-3">With an OpenAI key in Settings, the agent rewrites the prompt for you.</p>
      )}
      {error && <p className="mt-2 text-xs text-err">{error}</p>}
      {said && (
        <div className="mt-2 space-y-1 text-xs">
          <p className="text-text-1">{said.changed}</p>
          {said.caution && <p className="text-neon">{said.caution}</p>}
        </div>
      )}

      <ShotCast shot={shot} />

      <label className="mt-3 block text-xs text-text-2" htmlFor={`redo-prompt-${shot.id}`}>
        Prompt for the next render <span className="text-text-3">· edit it directly if you prefer</span>
      </label>
      <Textarea
        id={`redo-prompt-${shot.id}`}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        className="mt-1 min-h-28 text-xs leading-relaxed"
      />

      <MissingLooks shot={shot} prompt={prompt} onAdd={setPrompt} />

      <label className="mt-2 flex items-start gap-2 text-xs text-text-2">
        <input
          type="checkbox"
          className="mt-0.5 size-3.5 shrink-0"
          checked={seedChanges}
          disabled={samePrompt}
          onChange={(e) => setNewSeed(e.target.checked)}
        />
        <span>
          Try a different take
          <span className="block text-text-3">
            {samePrompt
              ? "On, because the prompt is unchanged: the same prompt and seed would give the same clip."
              : "Off keeps the same seed, so mostly your change shows. On varies the motion too."}
          </span>
        </span>
      </label>

      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button size="sm" className="flex-1" disabled={pending || working || !prompt.trim()} onClick={() => setAsking(true)}>
          Render again
        </Button>
      </div>
      {pending && !working && (
        <p className="mt-1 text-xs text-text-3">Work your instruction into the prompt first, or clear it.</p>
      )}

      <ConfirmDialog
        open={asking}
        title={`Render ${shot.id} again?`}
        onGoBack={() => setAsking(false)}
        onGoAhead={() => {
          setAsking(false)
          void redoClip(shot.id, { prompt: prompt.trim(), instruction: applied ?? undefined, newSeed: seedChanges })
        }}
      >
        {demoMode ? (
          <span className="block">Demo mode: nothing is sent to Modal, and it costs nothing.</span>
        ) : (
          <span className="block">
            This is a new render on Modal: about <span className="tabular text-text-1">$0.14</span> and 2 minutes.
          </span>
        )}
        <span className="block">The clip you have now is kept as a take, and you can go back to it.</span>
      </ConfirmDialog>
    </div>
  )
}

function TakeRow({ shot, take }: { shot: Shot; take: Take }) {
  const switchTake = useRun((s) => s.switchTake)
  const [watching, setWatching] = useState(false)
  const url = useClipUrl(watching ? take.path : undefined)
  const current = take.n === shot.take

  return (
    <li className="px-3 py-2 text-xs">
      <div className="flex items-center gap-2">
        <span className={cn("tabular shrink-0", current ? "text-text-1" : "text-text-2")}>Take {take.n}</span>
        <span className="min-w-0 flex-1 truncate text-text-3">
          {current ? "The clip above" : (take.instruction ?? (take.n === 1 ? "First render" : "Prompt edited or new seed"))}
        </span>
        {take.dollars !== undefined && <span className="tabular shrink-0 text-text-3">${take.dollars.toFixed(2)}</span>}
        {!current && (
          <>
            <Button size="xs" variant="ghost" onClick={() => setWatching(!watching)}>
              {watching ? "Hide" : "Watch"}
            </Button>
            <Button size="xs" variant="outline" onClick={() => void switchTake(shot.id, take.n)}>
              Use
            </Button>
          </>
        )}
      </div>
      {watching && !current && url && (
        <video src={url} controls className="mt-2 aspect-[2.35/1] w-full rounded-md border border-line bg-surface object-cover" />
      )}
    </li>
  )
}

/** Every render of this shot; shown once there is more than one. */
export function Takes({ shot }: { shot: Shot }) {
  const takes = shot.takes ?? []
  if (takes.length < 2) return null
  return (
    <div className="mt-3">
      <h4 className="text-xs text-text-2">Takes</h4>
      <ul className="mt-1 divide-y divide-line rounded-md border border-line">
        {[...takes].reverse().map((take) => (
          <TakeRow key={take.n} shot={shot} take={take} />
        ))}
      </ul>
    </div>
  )
}
