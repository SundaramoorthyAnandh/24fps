import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, Check, ChevronRight, FileText, Image as ImageIcon, Loader2, Sparkles, Volume2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AssetTabs, ClutterList } from "@/components/assets/AssetTabs"
import { FileList } from "@/components/assets/FileList"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { FilePreview } from "@/components/assets/FilePreview"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { useIsWide } from "@/lib/useIsWide"
import { AgentError, readStory, type CharacterRead, type Finding } from "@/lib/agent"
import { assetsForShot, indexAssets, isClutter } from "@/lib/assets"
import { useRun } from "@/store/run"
import { useSettings } from "@/store/settings"
import { useStories } from "@/store/stories"
import { cn } from "@/lib/utils"

/*
 * Screen 2: what's in the story folder, and whether it's enough to render
 * (docs/flow.md, "Screens"). The counting is done here; the judging is the
 * agent's, in one call that also reads the script into scenes and shots.
 */

function Group({
  icon: Icon,
  title,
  count,
  children,
}: {
  icon: typeof FileText
  title: string
  count: number
  children?: React.ReactNode
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-text-2" aria-hidden />
        <h3 className="text-sm text-text-1">{title}</h3>
        <span className="tabular ml-auto text-sm text-text-1">{count}</span>
      </div>
      {children && <div className="mt-2 min-w-0 text-xs text-text-2">{children}</div>}
    </div>
  )
}

const LEVEL_MARK = {
  ok: { Icon: Check, cls: "text-text-2" },
  warn: { Icon: AlertTriangle, cls: "text-neon" },
  problem: { Icon: X, cls: "text-err" },
}

function FindingRow({ finding }: { finding: Finding }) {
  const { Icon, cls } = LEVEL_MARK[finding.level]
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} aria-hidden />
      <span className="min-w-0">
        <span className="block text-xs text-text-1">{finding.title}</span>
        <span className="block text-xs text-text-2">{finding.detail}</span>
      </span>
    </li>
  )
}

type View = "tabs" | "folders"
const VIEW_KEY = "24fps-assets-view"

export function Assets() {
  const story = useStories((s) => s.stories.find((x) => x.id === s.currentId))
  const go = useStories((s) => s.go)
  const paths = useRun((s) => s.paths)
  const access = useRun((s) => s.access)
  const folderName = useRun((s) => s.folderName)
  const allowFolderAgain = useRun((s) => s.allowFolderAgain)
  const projectFile = useRun((s) => s.projectFile)
  const project = useRun((s) => s.project)
  const loadProject = useRun((s) => s.loadProject)
  const isSample = useRun((s) => s.isSample)
  const openaiKey = useSettings((s) => s.openaiKey)
  const agentModel = useSettings((s) => s.agentModel)
  const renderSize = useSettings((s) => s.renderSize)

  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [findings, setFindings] = useState<Finding[] | null>(null)
  const [characters, setCharacters] = useState<CharacterRead[]>([])
  const [scriptPath, setScriptPath] = useState<string | null>(null)

  const setExcluded = useStories((s) => s.setExcluded)
  const [previewPath, setPreviewPath] = useState<string | null>(null)
  const wide = useIsWide()
  const excluded = useMemo(() => new Set(story?.excluded ?? []), [story?.excluded])

  // Tabs by default; the folder view is one click away and remembered.
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "folders" ? "folders" : "tabs"))
  const [showClutter, setShowClutter] = useState(false)

  // Everything in the folder, minus clutter (dot files, hidden folders,
  // unusable formats); only the ticked files go further.
  const everything = useMemo(() => indexAssets(paths ?? []), [paths])
  const clutter = useMemo(() => everything.all.filter(isClutter), [everything])
  const visiblePaths = useMemo(() => everything.all.filter((a) => !isClutter(a)).map((a) => a.path), [everything])
  const allFiles = useMemo(() => indexAssets(visiblePaths), [visiblePaths])
  const includedPaths = useMemo(() => visiblePaths.filter((p) => !excluded.has(p)), [visiblePaths, excluded])
  const index = useMemo(() => indexAssets(includedPaths), [includedPaths])
  const preview = everything.all.find((a) => a.path === previewPath) ?? null

  useEffect(() => {
    // Keep the chosen script only while it is still ticked.
    if (scriptPath && index.scripts.some((a) => a.path === scriptPath)) return
    setScriptPath(index.scripts[0]?.path ?? null)
  }, [index.scripts, scriptPath])

  // Shots whose image or voice we can already see, without asking the agent.
  const coverage = useMemo(() => {
    if (isSample) return null
    return project.shots.map((shot) => ({
      id: shot.id,
      image: assetsForShot(index, shot.id, "image").length > 0,
      voice: assetsForShot(index, shot.id, "voice").length > 0,
    }))
  }, [index, project.shots, isSample])

  async function check() {
    if (!scriptPath) {
      setError("No PDF among the ticked files. The script is read from a PDF.")
      return
    }
    setChecking(true)
    setError(null)
    try {
      const script = await projectFile(scriptPath)
      if (!script) throw new AgentError(`Couldn't open ${scriptPath}.`)
      const plan = await readStory(
        { key: openaiKey, model: agentModel },
        {
          script,
          paths: includedPaths,
          storyName: story?.name ?? project.title,
          description: story?.description,
          renderSize,
          fps: project.fps,
        },
      )
      loadProject(plan.project)
      setFindings(plan.findings)
      setCharacters(plan.characters)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setChecking(false)
    }
  }

  if (access !== "granted") {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-6 py-8">
          <h1 className="text-lg font-medium text-text-1">Allow the folder again</h1>
          <p className="mt-1 text-sm text-text-2">
            Chrome asks once per visit before an app may read and write {folderName ?? "this folder"}.
          </p>
          <Button size="sm" className="mt-3" onClick={() => allowFolderAgain().catch(() => {})}>
            Allow {folderName} again
          </Button>
        </div>
      </div>
    )
  }

  const problems = (findings ?? []).filter((f) => f.level === "problem").length

  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-6 py-8">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h1 className="text-lg font-medium text-text-1">Assets</h1>
            <p className="tabular mt-1 text-sm text-text-2">
              {folderName} ·{" "}
              {paths === null
                ? "reading…"
                : `${includedPaths.length} of ${visiblePaths.length} files go to the agent`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={check} disabled={checking || !openaiKey}>
              <Sparkles data-icon="inline-start" />
              {checking ? "The agent is reading…" : findings ? "Validate again" : "Validate with agent"}
            </Button>
            <Button
              size="sm"
              variant={findings && problems === 0 ? "default" : "outline"}
              onClick={() => go("scenes")}
              disabled={checking}
              title={checking ? "Wait for the agent to finish: it is building the scenes" : undefined}
            >
              Go to Scenes
              <ChevronRight data-icon="inline-end" />
            </Button>
          </div>
        </div>

        {!openaiKey && (
          <p className="mt-3 text-xs text-neon">Add your OpenAI key in Settings before the agent can read the script.</p>
        )}
        {error && <p className="mt-3 text-xs text-err">{error}</p>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Group icon={FileText} title="Script" count={index.scripts.length}>
            {index.scripts.length === 0 ? (
              <span className="text-text-3">No PDF found</span>
            ) : index.scripts.length === 1 ? (
              <span className="tabular block truncate" title={index.scripts[0].name}>
                {index.scripts[0].name}
              </span>
            ) : (
              <select
                value={scriptPath ?? ""}
                onChange={(e) => setScriptPath(e.target.value)}
                className="tabular h-7 w-full rounded-md border border-line bg-raised px-2 text-xs text-text-1"
                aria-label="Which PDF is the script"
              >
                {index.scripts.map((a) => (
                  <option key={a.path} value={a.path}>
                    {a.path}
                  </option>
                ))}
              </select>
            )}
          </Group>

          <Group icon={ImageIcon} title="Characters" count={index.characters.length}>
            {characters.length > 0 ? (
              <span>{characters.map((c) => c.name).join(", ")}</span>
            ) : (
              <span className="text-text-3">Pictures in a folder named characters</span>
            )}
          </Group>

          <Group icon={ImageIcon} title="Shot images" count={index.images.length} />
          <Group icon={Volume2} title="Voice lines" count={index.voices.length} />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={view}
            onValueChange={(v) => {
              if (!v) return
              setView(v as View)
              localStorage.setItem(VIEW_KEY, v)
            }}
            aria-label="How to show the files"
          >
            <ToggleGroupItem value="tabs">Tab view</ToggleGroupItem>
            <ToggleGroupItem value="folders">Folder view</ToggleGroupItem>
          </ToggleGroup>
          {clutter.length > 0 && (
            <span className="text-xs text-text-3">
              {clutter.length} hidden or unusable {clutter.length === 1 ? "file" : "files"} left out, never sent to the agent ·{" "}
              <button type="button" className="text-text-2 underline-offset-2 hover:underline" onClick={() => setShowClutter(!showClutter)}>
                {showClutter ? "Hide" : "Show"}
              </button>
            </span>
          )}
        </div>
        {showClutter && <ClutterList assets={clutter} />}

        {checking && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-center gap-3 rounded-lg border border-run/50 bg-surface px-4 py-3"
          >
            <Loader2 className="size-4 shrink-0 text-run motion-safe:animate-spin" aria-hidden />
            <span className="text-sm text-text-1">The agent is looking into your assets. Please wait.</span>
          </div>
        )}

        {view === "tabs" ? (
          <AssetTabs
            index={allFiles}
            excluded={excluded}
            onExclude={(next) => story && setExcluded(story.id, next)}
            selected={previewPath}
            onSelect={setPreviewPath}
            scriptPath={scriptPath}
            onScript={setScriptPath}
            findings={findings}
            shots={isSample || project.shots.length === 0 ? null : project.shots}
            onValidate={check}
            validating={checking}
            cannotValidate={openaiKey ? null : "Add your OpenAI key in Settings first."}
          />
        ) : (
          <>
          <FileList
            index={allFiles}
            excluded={excluded}
            onChange={(next) => story && setExcluded(story.id, next)}
            selected={previewPath}
            onSelect={setPreviewPath}
          />

          {findings && (
            <section className="mt-6">
              <h2 className="text-sm font-medium text-text-1">What the agent found</h2>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {findings.map((f, i) => (
                  <FindingRow key={`${f.title}-${i}`} finding={f} />
                ))}
              </ul>
            </section>
          )}

          {coverage && coverage.length > 0 && (
            <section className="mt-6">
              <h2 className="text-sm font-medium text-text-1">Each shot's files</h2>
              <ul className="mt-2 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
                {coverage.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 bg-surface px-4 py-2 text-xs">
                    <span className="tabular flex-1 text-text-1">{c.id}</span>
                    <span className={c.image ? "text-text-2" : "text-err"}>{c.image ? "image" : "no image"}</span>
                    <span className={c.voice ? "text-text-2" : "text-text-3"}>{c.voice ? "voice" : "no voice"}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          </>
        )}

        </div>
      </div>

      {wide && preview && (
        <aside className="w-[clamp(380px,28vw,680px)] shrink-0 overflow-hidden border-l border-line bg-surface">
          <FilePreview asset={preview} onClose={() => setPreviewPath(null)} />
        </aside>
      )}

      {!wide && (
        // Not modal: the file list stays clickable, so you can step from one
        // file to the next without closing the preview each time.
        <Sheet modal={false} open={!!preview} onOpenChange={(open) => !open && setPreviewPath(null)}>
          <SheetContent
            side="right"
            overlay={false}
            showCloseButton={false}
            onInteractOutside={(e) => e.preventDefault()}
            className="w-[min(32rem,100vw)] gap-0 border-l border-line bg-surface p-0 shadow-none sm:max-w-none"
          >
            <SheetTitle className="sr-only">File preview</SheetTitle>
            <SheetDescription className="sr-only">The chosen file, shown as it is.</SheetDescription>
            {preview && <FilePreview asset={preview} onClose={() => setPreviewPath(null)} />}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
