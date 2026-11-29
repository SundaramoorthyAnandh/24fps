import { useMemo, useState } from "react"
import { AlertTriangle, Check, ChevronRight, Sparkles, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Finding } from "@/lib/agent"
import { assetsForShot, sceneOf, type Asset, type AssetIndex } from "@/lib/assets"
import { cn } from "@/lib/utils"
import type { Shot } from "@/types"
import { KIND_LABEL, Thumb, TriCheckbox, useFileInfo, type FileInfo } from "./FileList"
import { formatSize } from "./FilePreview"

/*
 * The assets screen as tabs (docs/flow.md, decision 56): one kind of file per
 * tab, grouped by scene and folded, so a big story never becomes one long
 * scroll. The folder view is the other way to see the same files.
 */

export type AssetTab = "summary" | "script" | "characters" | "images" | "voices" | "findings"

interface Props {
  index: AssetIndex
  excluded: Set<string>
  onExclude: (excluded: string[]) => void
  selected: string | null
  onSelect: (path: string) => void
  scriptPath: string | null
  onScript: (path: string) => void
  findings: Finding[] | null
  shots: Shot[] | null
  /** Run the agent's check (the same as the button at the top of the page). */
  onValidate: () => void
  validating: boolean
  /** Why the agent can't run yet (no OpenAI key), or null. */
  cannotValidate: string | null
}

/** Tick or untick some paths, keeping every other choice. */
function useToggle(excluded: Set<string>, onExclude: (excluded: string[]) => void) {
  return (paths: string[], include: boolean) => {
    const next = new Set(excluded)
    for (const p of paths) {
      if (include) next.delete(p)
      else next.add(p)
    }
    onExclude([...next])
  }
}

function TabButton({
  id,
  active,
  onPick,
  children,
  count,
  tone,
}: {
  id: AssetTab
  active: boolean
  onPick: (id: AssetTab) => void
  children: React.ReactNode
  count?: number
  tone?: "err"
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`assets-tab-${id}`}
      aria-selected={active}
      aria-controls={`assets-panel-${id}`}
      onClick={() => onPick(id)}
      className={cn(
        "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none",
        active ? "border-neon text-text-1" : "border-transparent text-text-2 hover:text-text-1",
      )}
    >
      {children}
      {count !== undefined && (
        <span className={cn("tabular", tone === "err" ? "text-err" : "text-text-3")}>{count}</span>
      )}
    </button>
  )
}

function Filter({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Filter, e.g. SH05"
      aria-label={label}
      className="h-8 w-48 text-xs"
    />
  )
}

/** "Tick all · Untick all" for whatever the tab shows. */
function BulkTicks({ paths, toggle }: { paths: string[]; toggle: (paths: string[], include: boolean) => void }) {
  return (
    <span className="flex items-center gap-1">
      <Button size="xs" variant="ghost" className="text-text-2" onClick={() => toggle(paths, true)}>
        Tick all
      </Button>
      <Button size="xs" variant="ghost" className="text-text-2" onClick={() => toggle(paths, false)}>
        Untick all
      </Button>
    </span>
  )
}

/** Files of one kind, folded by scene; the first scene starts open. */
function SceneGroups({
  assets,
  layout,
  info,
  excluded,
  toggle,
  selected,
  onSelect,
}: {
  assets: Asset[]
  layout: "grid" | "rows"
  info: Record<string, FileInfo>
  excluded: Set<string>
  toggle: (paths: string[], include: boolean) => void
  selected: string | null
  onSelect: (path: string) => void
}) {
  const groups = useMemo(() => {
    const by = new Map<string, Asset[]>()
    for (const a of assets) {
      const key = sceneOf(a.path) ?? "No scene in the name"
      const list = by.get(key)
      if (list) list.push(a)
      else by.set(key, [a])
    }
    return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [assets])
  const [open, setOpen] = useState<Set<string>>(() => new Set(groups[0] ? [groups[0][0]] : []))

  if (assets.length === 0) return <p className="px-1 py-6 text-xs text-text-3">Nothing here.</p>
  return (
    <div className="space-y-2">
      {groups.map(([scene, list]) => {
        const paths = list.map((a) => a.path)
        const out = paths.filter((p) => excluded.has(p)).length
        const isOpen = open.has(scene)
        return (
          <section key={scene} className="overflow-hidden rounded-lg border border-line bg-surface">
            <div className="flex items-center gap-2 bg-raised px-3 py-1.5">
              <TriCheckbox
                checked={out === 0}
                someChecked={out < paths.length}
                onChange={(on) => toggle(paths, on)}
                label={`Every file in ${scene}`}
              />
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => {
                  const next = new Set(open)
                  if (isOpen) next.delete(scene)
                  else next.add(scene)
                  setOpen(next)
                }}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs text-text-1 focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
              >
                <ChevronRight className={cn("size-3.5 shrink-0 text-text-3 transition-transform", isOpen && "rotate-90")} aria-hidden />
                <span className="tabular">{scene}</span>
                <span className="tabular text-text-3">
                  · {list.length} {list.length === 1 ? "file" : "files"}
                  {out > 0 && `, ${out} unticked`}
                </span>
              </button>
            </div>
            {isOpen &&
              (layout === "grid" ? (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 p-2">
                  {list.map((a) => (
                    <li key={a.path}>
                      <GridCard asset={a} info={info[a.path]} off={excluded.has(a.path)} toggle={toggle} selected={selected === a.path} onSelect={onSelect} />
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((a) => (
                    <li key={a.path}>
                      <Row asset={a} info={info[a.path]} off={excluded.has(a.path)} toggle={toggle} selected={selected === a.path} onSelect={onSelect} />
                    </li>
                  ))}
                </ul>
              ))}
          </section>
        )
      })}
    </div>
  )
}

interface ItemProps {
  asset: Asset
  info?: FileInfo
  off: boolean
  toggle: (paths: string[], include: boolean) => void
  selected: boolean
  onSelect: (path: string) => void
}

function GridCard({ asset, info, off, toggle, selected, onSelect }: ItemProps) {
  return (
    <div className={cn("overflow-hidden rounded-md border bg-raised", selected ? "border-neon" : "border-line")}>
      <button
        type="button"
        onClick={() => onSelect(asset.path)}
        className={cn("block aspect-[2.35/1] w-full bg-surface focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none", off && "opacity-40")}
        aria-label={`Preview ${asset.name}`}
      >
        {info?.url ? <img src={info.url} alt="" className="size-full object-cover" /> : null}
      </button>
      <label className="flex cursor-pointer items-center gap-1.5 px-2 py-1">
        <input
          type="checkbox"
          className="size-3.5 shrink-0"
          checked={!off}
          onChange={(e) => toggle([asset.path], e.target.checked)}
          aria-label={`Send ${asset.path} to the agent`}
        />
        <span className={cn("tabular min-w-0 flex-1 truncate text-xs", off ? "text-text-3 line-through" : "text-text-2")}>
          {asset.name}
        </span>
      </label>
    </div>
  )
}

function Row({ asset, info, off, toggle, selected, onSelect }: ItemProps) {
  return (
    <div className={cn("flex items-center gap-2 border-l-2 py-1 pr-3 pl-2", selected ? "border-neon bg-raised" : "border-transparent hover:bg-raised")}>
      <input
        type="checkbox"
        className="size-3.5 shrink-0"
        checked={!off}
        onChange={(e) => toggle([asset.path], e.target.checked)}
        aria-label={`Send ${asset.path} to the agent`}
      />
      <button
        type="button"
        onClick={() => onSelect(asset.path)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
      >
        <span className={cn(off && "opacity-40")}>
          <Thumb asset={asset} info={info} />
        </span>
        <span className={cn("tabular min-w-0 flex-1 truncate text-xs", off ? "text-text-3 line-through" : "text-text-2")}>
          {asset.name}
        </span>
        <span className="tabular w-16 shrink-0 text-right text-xs text-text-3">{info ? formatSize(info.size) : ""}</span>
      </button>
    </div>
  )
}

const LEVEL = {
  problem: { Icon: X, cls: "text-err", order: 0 },
  warn: { Icon: AlertTriangle, cls: "text-neon", order: 1 },
  ok: { Icon: Check, cls: "text-text-2", order: 2 },
}

function Mark({ ok, label }: { ok: boolean | null; label: string }) {
  if (ok === null) return <span className="text-text-3" aria-label={`${label}: not needed`}>—</span>
  return ok ? (
    <Check className="mx-auto size-3.5 text-text-2" aria-label={`${label}: found`} />
  ) : (
    <X className="mx-auto size-3.5 text-err" aria-label={`${label}: missing`} />
  )
}

export function AssetTabs(props: Props) {
  const { index, excluded, onExclude, selected, onSelect, scriptPath, onScript, findings, shots } = props
  const { onValidate, validating, cannotValidate } = props
  const [tab, setTab] = useState<AssetTab>("summary")
  const [filter, setFilter] = useState("")
  const toggle = useToggle(excluded, onExclude)
  const info = useFileInfo(index.all)

  const match = (a: Asset) => !filter.trim() || a.path.toLowerCase().includes(filter.trim().toLowerCase())
  const ticked = (list: Asset[]) => list.filter((a) => !excluded.has(a.path))
  const problems = (findings ?? []).filter((f) => f.level === "problem").length
  const pick = (id: AssetTab) => {
    setTab(id)
    setFilter("")
  }

  // What each shot has, from the ticked files only: what the agent would see.
  const coverage = useMemo(() => {
    if (!shots) return null
    const inIndex = { ...index, images: ticked(index.images), voices: ticked(index.voices) }
    return shots
      .filter((s) => s.recipeType !== "black")
      .map((s) => ({
        shot: s,
        image: assetsForShot(inIndex, s.id, "image").length > 0,
        voice: s.voice ? assetsForShot(inIndex, s.id, "voice").length > 0 : null,
        characters: s.seen === undefined ? null : s.seen.map((x) => x.name).join(", ") || "—",
      }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, index, excluded])

  const fileTab = (list: Asset[], layout: "grid" | "rows", label: string) => {
    const shown = list.filter(match)
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Filter value={filter} onChange={setFilter} label={`Filter ${label}`} />
          <span className="flex items-center gap-2">
            <span className="tabular text-xs text-text-3">
              {ticked(list).length} of {list.length} go to the agent
            </span>
            <BulkTicks paths={shown.map((a) => a.path)} toggle={toggle} />
          </span>
        </div>
        <SceneGroups
          key={filter}
          assets={shown}
          layout={layout}
          info={info}
          excluded={excluded}
          toggle={toggle}
          selected={selected}
          onSelect={onSelect}
        />
      </>
    )
  }

  return (
    <section className="mt-6">
      <div role="tablist" aria-label="Kinds of files" className="flex flex-wrap border-b border-line">
        <TabButton id="summary" active={tab === "summary"} onPick={pick}>Summary</TabButton>
        <TabButton id="script" active={tab === "script"} onPick={pick} count={index.scripts.length}>Script</TabButton>
        <TabButton id="characters" active={tab === "characters"} onPick={pick} count={index.characters.length}>Characters</TabButton>
        <TabButton id="images" active={tab === "images"} onPick={pick} count={index.images.length}>Shot images</TabButton>
        <TabButton id="voices" active={tab === "voices"} onPick={pick} count={index.voices.length}>Voice lines</TabButton>
        <TabButton id="findings" active={tab === "findings"} onPick={pick} count={findings ? findings.length : undefined} tone={problems ? "err" : undefined}>
          Agent findings
        </TabButton>
      </div>

      <div role="tabpanel" id={`assets-panel-${tab}`} aria-labelledby={`assets-tab-${tab}`} className="pt-4">
        {tab === "summary" &&
          (coverage ? (
            <div className="overflow-hidden rounded-lg border border-line bg-surface">
              <table className="w-full text-xs">
                <thead className="bg-raised text-text-2">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-normal">Shot</th>
                    <th className="w-20 px-2 py-1.5 font-normal">Image</th>
                    <th className="w-20 px-2 py-1.5 font-normal">Voice</th>
                    <th className="px-3 py-1.5 text-left font-normal">Characters seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {coverage.map((c) => (
                    <tr key={c.shot.id}>
                      <td className="tabular px-3 py-1.5 text-text-1">{c.shot.id}</td>
                      <td className="px-2 py-1.5 text-center"><Mark ok={c.image} label="Image" /></td>
                      <td className="px-2 py-1.5 text-center"><Mark ok={c.voice} label="Voice" /></td>
                      <td className="truncate px-3 py-1.5 text-text-2">{c.characters ?? <span className="text-text-3">Not matched yet</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {findings && (
                <p className="border-t border-line px-3 py-2 text-xs text-text-2">
                  The agent found {problems} {problems === 1 ? "problem" : "problems"}.{" "}
                  <button type="button" className="text-neon underline-offset-2 hover:underline" onClick={() => pick("findings")}>
                    See its findings
                  </button>
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-text-3">
              Press "Validate with agent" to read the script into shots; then each shot's files show here.
            </p>
          ))}

        {tab === "script" &&
          (index.scripts.length === 0 ? (
            <p className="text-xs text-text-3">No PDF in this folder. The script is read from a PDF.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {index.scripts.map((a) => (
                <li key={a.path} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                  <input
                    type="radio"
                    name="script"
                    className="size-3.5 shrink-0 accent-[var(--fps-neon)]"
                    checked={scriptPath === a.path}
                    disabled={excluded.has(a.path)}
                    onChange={() => onScript(a.path)}
                    aria-label={`Use ${a.path} as the script`}
                  />
                  <button type="button" onClick={() => onSelect(a.path)} className="tabular min-w-0 flex-1 truncate text-left text-text-1 hover:underline">
                    {a.path}
                  </button>
                  <span className="tabular text-text-3">{info[a.path] ? formatSize(info[a.path].size) : ""}</span>
                  <label className="flex items-center gap-1 text-text-2">
                    <input type="checkbox" className="size-3.5" checked={!excluded.has(a.path)} onChange={(e) => toggle([a.path], e.target.checked)} />
                    Send
                  </label>
                </li>
              ))}
            </ul>
          ))}

        {tab === "characters" && (
          <>
            <div className="mb-3 flex items-center justify-end gap-2">
              <span className="tabular text-xs text-text-3">
                {ticked(index.characters).length} of {index.characters.length} go to the agent
              </span>
              <BulkTicks paths={index.characters.map((a) => a.path)} toggle={toggle} />
            </div>
            {index.characters.length === 0 ? (
              <p className="text-xs text-text-3">No character pictures. They belong in a folder with "character" in its name.</p>
            ) : (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
                {index.characters.map((a) => (
                  <li key={a.path}>
                    <GridCard asset={a} info={info[a.path]} off={excluded.has(a.path)} toggle={toggle} selected={selected === a.path} onSelect={onSelect} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "images" && fileTab(index.images, "grid", "shot images")}
        {tab === "voices" && fileTab(index.voices, "rows", "voice lines")}

        {tab === "findings" && (
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Button size="sm" variant={findings ? "outline" : "default"} onClick={onValidate} disabled={validating || !!cannotValidate}>
              <Sparkles data-icon="inline-start" />
              {validating ? "The agent is reading…" : findings ? "Validate again" : "Validate with agent"}
            </Button>
            {cannotValidate ? (
              <span className="text-xs text-neon">{cannotValidate}</span>
            ) : (
              !findings &&
              !validating && <span className="text-xs text-text-3">What the agent finds, and what to do about it, shows here.</span>
            )}
          </div>
        )}
        {tab === "findings" &&
          !validating &&
          (!findings ? null : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {[...findings]
                .sort((a, b) => LEVEL[a.level].order - LEVEL[b.level].order)
                .map((f, i) => {
                  const { Icon, cls } = LEVEL[f.level]
                  return (
                    <li key={`${f.title}-${i}`} className="flex gap-3 px-4 py-3">
                      <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-xs text-text-1">{f.title}</span>
                        <span className="block text-xs text-text-2">{f.detail}</span>
                      </span>
                    </li>
                  )
                })}
            </ul>
          ))}
      </div>
    </section>
  )
}

/** Files left out of every list: shown read-only, on request. */
export function ClutterList({ assets }: { assets: Asset[] }) {
  return (
    <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface text-xs">
      {assets.map((a) => (
        <li key={a.path} className="flex items-center gap-2 px-3 py-1">
          <span className="tabular min-w-0 flex-1 truncate text-text-3">{a.path}</span>
          <span className="text-text-3">{a.kind === "other" ? KIND_LABEL.other : "hidden"}</span>
        </li>
      ))}
    </ul>
  )
}
