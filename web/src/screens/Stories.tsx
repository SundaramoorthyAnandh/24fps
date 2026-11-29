import { useState } from "react"
import { FolderOpen, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { pickStoryFolder } from "@/lib/stories"
import { useStories } from "@/store/stories"

/*
 * Screen 1: the stories (docs/flow.md, "Screens"). A story is a name and one
 * folder holding its script, characters, shot images and voice lines. The
 * list is kept in this browser; the files never move.
 */

function NewStory({ onClose }: { onClose: () => void }) {
  const create = useStories((s) => s.create)
  const open = useStories((s) => s.open)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [handle, setHandle] = useState<FileSystemDirectoryHandle | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function choose() {
    try {
      const picked = await pickStoryFolder()
      setHandle(picked)
      setError(null)
      if (!name.trim()) setName(picked.name)
    } catch {
      // The person closed the folder picker; nothing to report.
    }
  }

  async function save() {
    if (!name.trim() || !handle) {
      setError("A story needs a name and a folder.")
      return
    }
    setSaving(true)
    try {
      const story = await create({ name, description, handle })
      await open(story.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <h2 className="text-sm font-medium text-text-1">New story</h2>
      <div className="mt-3 space-y-3">
        <label className="block text-xs text-text-2">
          Name
          <Input className="mt-1 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your story name" />
        </label>

        <div className="text-xs text-text-2">
          Story assets folder
          <div className="mt-1 flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={choose}>
              <FolderOpen data-icon="inline-start" />
              {handle ? "Change folder" : "Choose folder"}
            </Button>
            <span className="tabular truncate text-xs text-text-1">{handle?.name ?? "None chosen"}</span>
          </div>
          <p className="mt-1 text-xs text-text-3">
            The folder with the script, characters, shot images and voice lines. Clips are saved back into it, under
            outputs/.
          </p>
        </div>

        <label className="block text-xs text-text-2">
          Description <span className="text-text-3">(optional)</span>
          <Textarea
            className="mt-1 min-h-16 text-sm"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this story is, and anything the agent should know about its look."
          />
        </label>

        {error && <p className="text-xs text-err">{error}</p>}

        <div className="flex items-center gap-2">
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? "Opening…" : "Save"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} disabled={saving}>
            Discard
          </Button>
        </div>
      </div>
    </div>
  )
}

function StoryCard({ id }: { id: string }) {
  const story = useStories((s) => s.stories.find((x) => x.id === id))!
  const open = useStories((s) => s.open)
  const remove = useStories((s) => s.remove)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const when = story.lastOpenedAt ?? story.createdAt
  const label = story.lastOpenedAt ? "Last opened" : "Made"

  return (
    <div className="flex flex-col rounded-lg border border-line bg-surface p-4">
      <h3 className="truncate text-sm font-medium text-text-1">{story.name}</h3>
      <p className="tabular mt-0.5 truncate text-xs text-text-2">{story.folderName}</p>
      {story.description && <p className="mt-2 line-clamp-3 text-xs text-text-2">{story.description}</p>}
      <p className="mt-2 text-xs text-text-3">
        {label} {new Date(when).toLocaleDateString()}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await open(id)
            setBusy(false)
          }}
        >
          {busy ? "Opening…" : "Open"}
        </Button>
        {confirming ? (
          <>
            <Button size="sm" variant="outline" className="border-err/60 text-err hover:text-err" onClick={() => remove(id)}>
              Remove
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" className="text-text-2" onClick={() => setConfirming(true)}>
            Remove
          </Button>
        )}
      </div>
      {confirming && <p className="mt-2 text-xs text-text-3">Removes it from this list only. The folder and its files stay.</p>}
    </div>
  )
}

export function Stories() {
  const stories = useStories((s) => s.stories)
  const loaded = useStories((s) => s.loaded)
  const openError = useStories((s) => s.openError)
  const [making, setMaking] = useState(false)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-6 py-8">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="text-lg font-medium text-text-1">Stories</h1>
            <p className="mt-1 text-sm text-text-2">Each story is one folder of inputs, and the clips made from it.</p>
          </div>
          {!making && stories.length > 0 && (
            <Button size="sm" onClick={() => setMaking(true)}>
              <Plus data-icon="inline-start" />
              New story
            </Button>
          )}
        </div>

        {openError && <p className="mt-4 text-xs text-err">{openError}</p>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {making && (
            <div className="sm:col-span-2 lg:col-span-3">
              <NewStory onClose={() => setMaking(false)} />
            </div>
          )}
          {stories.map((s) => (
            <StoryCard key={s.id} id={s.id} />
          ))}
        </div>

        {loaded && stories.length === 0 && !making && (
          <div className="mt-6 rounded-lg border border-line bg-surface p-6">
            <h2 className="text-sm font-medium text-text-1">No stories yet</h2>
            <p className="mt-1 max-w-prose text-sm text-text-2">
              Make one and point it at the folder holding your script, character pictures, shot images and voice lines.
            </p>
            <Button size="sm" className="mt-3" onClick={() => setMaking(true)}>
              <Plus data-icon="inline-start" />
              New story
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
