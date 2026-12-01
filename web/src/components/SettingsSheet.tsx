import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { checkKey, type KeyCheck } from "@/lib/openai"
import { testService } from "@/lib/renderService"
import { useFilmFolder } from "@/store/film"
import { useRun } from "@/store/run"
import {
  MAX_STEPS,
  MAX_TEXT_SIZE,
  MIN_STEPS,
  MIN_TEXT_SIZE,
  RENDERS_AT_ONCE,
  RENDER_SIZES,
  useSettings,
  type RendersAtOnce,
  type Retries,
} from "@/store/settings"
import { useTextSize } from "@/lib/useTextSize"
import type { StopId } from "@/types"
import { HumanInTheLoopSwitch } from "./HumanInTheLoopSwitch"

/*
 * Settings (docs/flow.md, "Settings" and screen 6). Everything here is saved
 * in the browser. The key is shown only as its first characters.
 */

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <h3 className="text-sm font-medium text-text-1">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-text-2">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

function maskKey(key: string): string {
  return key ? `${key.slice(0, 6)}…${"•".repeat(8)}` : ""
}

/** Where stitched films go: pick the project's outs folder; films land in outs/film/. */
function FilmFolderSection() {
  const film = useFilmFolder()
  return (
    <Section title="Film folder" hint="Stitched films are saved in its film/ folder. Pick the project's outs folder.">
      <div className="flex items-center justify-between gap-2">
        <span className="tabular truncate text-xs text-text-1">
          {film.handle ? `${film.handle.name}/film/` : "None chosen"}
          {film.handle && film.access !== "granted" && <span className="text-neon"> · needs allowing again</span>}
        </span>
        <span className="flex gap-2">
          {film.handle && film.access !== "granted" && (
            <Button size="sm" onClick={() => film.allow().catch(() => {})}>
              Allow again
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => film.choose().catch(() => {})}>
            {film.handle ? "Change" : "Choose folder"}
          </Button>
        </span>
      </div>
    </Section>
  )
}

const STOP_ROWS: { id: StopId; label: string }[] = [
  { id: "shotList", label: "Shot list" },
  { id: "questions", label: "Questions" },
  { id: "recipe", label: "Recipe" },
  { id: "clipReview", label: "Clip review" },
]

export function SettingsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const s = useSettings()
  const folderName = useRun((r) => r.folderName)
  const chooseFolder = useRun((r) => r.chooseFolder)
  const isSample = useRun((r) => r.isSample)
  const resetSample = useRun((r) => r.resetSample)
  const [draftKey, setDraftKey] = useState("")
  const [draftUrl, setDraftUrl] = useState(s.renderUrl)
  const [draftToken, setDraftToken] = useState("")
  const textSize = useTextSize()
  const [serviceCheck, setServiceCheck] = useState<string | null>(null)
  const [keyCheck, setKeyCheck] = useState<KeyCheck | null>(null)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(32rem,100vw)] gap-0 overflow-y-auto p-0 sm:max-w-none">
        <SheetHeader className="px-5 py-4">
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>Saved in this browser and kept for your next visit.</SheetDescription>
        </SheetHeader>

        <Section title="Text size" hint="Follows the screen on its own. Move the slider to fix it, 10 to 32 px.">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={MIN_TEXT_SIZE}
              max={MAX_TEXT_SIZE}
              step={1}
              value={textSize.px}
              onChange={(e) => s.setTextSize(Number(e.target.value))}
              className="h-5 min-w-0 flex-1"
              aria-label="Text size in pixels"
            />
            <span className="tabular w-20 shrink-0 text-right text-xs text-text-1">
              {textSize.px} px{textSize.auto && <span className="text-text-3"> auto</span>}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="text-text-2"
              disabled={textSize.auto}
              onClick={s.setAutoTextSize}
            >
              Auto
            </Button>
          </div>
        </Section>

        <Section title="OpenAI key" hint="Saved in this browser only. Sent to OpenAI and nowhere else.">
          {s.openaiKey ? (
            <div className="flex items-center gap-2">
              <span className="tabular flex-1 truncate rounded-md border border-line bg-surface px-3 py-1.5 text-xs">
                {maskKey(s.openaiKey)}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  setKeyCheck({ ok: true, message: "Checking…", models: [] })
                  const result = await checkKey(s.openaiKey)
                  setKeyCheck(result)
                  // Keep the person's own choice if the key can still use it.
                  if (result.suggested && !result.models.includes(s.agentModel)) s.setAgentModel(result.suggested)
                }}
              >
                Test
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  s.setOpenaiKey("")
                  setKeyCheck(null)
                }}
              >
                Forget
              </Button>
            </div>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (draftKey.trim()) {
                  s.setOpenaiKey(draftKey)
                  setDraftKey("")
                }
              }}
            >
              <Input
                type="password"
                autoComplete="off"
                placeholder="sk-..."
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                className="tabular text-xs"
              />
              <Button size="sm" type="submit">
                Save key
              </Button>
            </form>
          )}
          {keyCheck && <p className={keyCheck.ok ? "mt-2 text-xs text-text-2" : "mt-2 text-xs text-err"}>{keyCheck.message}</p>}
          <div className="mt-3 grid grid-cols-[1fr_14rem] items-center gap-2 text-xs text-text-2">
            <label htmlFor="agent-model">Agent model</label>
            <select
              id="agent-model"
              value={s.agentModel}
              onChange={(e) => s.setAgentModel(e.target.value)}
              className="tabular h-8 w-full rounded-md border border-line bg-surface px-2 text-xs text-text-1"
            >
              {(keyCheck?.models.includes(s.agentModel) ? keyCheck.models : [s.agentModel, ...(keyCheck?.models ?? [])]).map(
                (m) => (
                  <option key={m} value={m}>
                    {m === keyCheck?.suggested ? `${m} · best for this` : m}
                  </option>
                ),
              )}
            </select>
          </div>
          {!keyCheck?.models.length && s.openaiKey && (
            <p className="mt-1 text-xs text-text-3">Test the key to see every model it can use.</p>
          )}
        </Section>

        <Section title="Project folder" hint="Inputs are read from it; clips and progress are saved into outputs/.">
          <div className="flex items-center justify-between gap-2">
            <span className="tabular truncate text-xs text-text-1">{folderName ?? "None chosen"}</span>
            <Button size="sm" variant="outline" onClick={() => chooseFolder().catch(() => {})}>
              {folderName ? "Change" : "Choose folder"}
            </Button>
          </div>
          {isSample && (
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-text-2">
              <span>The sample run's progress is made up.</span>
              <Button size="sm" variant="ghost" onClick={resetSample}>
                Start the sample again
              </Button>
            </div>
          )}
        </Section>

        <FilmFolderSection />

        <Section
          title="Demo mode"
          hint="For a walkthrough or a recording. Nothing is sent to Modal and renders cost nothing."
        >
          <label htmlFor="settings-demo-mode" className="flex cursor-pointer items-center justify-between text-xs text-text-2">
            Render without Modal
            <Switch id="settings-demo-mode" size="sm" checked={s.demoMode} onCheckedChange={s.setDemoMode} />
          </label>
          <p className="mt-2 text-xs text-text-3">
            Each shot replays a clip already in its story folder (an earlier real render). A shot with none holds its
            first frame for its planned length, with its voice line. The agent still uses your OpenAI key.
          </p>
        </Section>

        <Section title="Render service" hint="The Modal web service that renders shots. The token is saved in this browser only.">
          <div className="space-y-2">
            <Input
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="https://…modal.run"
              className="tabular text-xs"
              aria-label="Render service URL"
            />
            <Input
              type="password"
              autoComplete="off"
              value={draftToken}
              onChange={(e) => setDraftToken(e.target.value)}
              placeholder={s.renderToken ? `Token saved (${maskKey(s.renderToken)})` : "Render token"}
              className="tabular text-xs"
              aria-label="Render token"
            />
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => {
                  s.setRenderService(draftUrl, draftToken || s.renderToken)
                  setDraftToken("")
                  setServiceCheck(null)
                }}
              >
                Save
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  setServiceCheck("Checking…")
                  const result = await testService({ url: draftUrl, token: draftToken || s.renderToken })
                  setServiceCheck(result === "ok" ? "Connected: the service accepted the token." : result)
                }}
              >
                Test
              </Button>
              {serviceCheck && (
                <span className={serviceCheck.startsWith("Connected") ? "text-xs text-text-2" : "text-xs text-err"}>
                  {serviceCheck}
                </span>
              )}
            </div>
          </div>
        </Section>

        <Section title="Human in the loop" hint="The global switch wins. While it's on, each step's own switch decides.">
          <HumanInTheLoopSwitch id="hitl-settings" />
          <div className="mt-3 space-y-2 border-l border-line pl-4">
            {STOP_ROWS.map((row) => (
              <label
                key={row.id}
                htmlFor={`settings-stop-${row.id}`}
                className="flex cursor-pointer items-center justify-between text-xs text-text-2"
              >
                Stop at {row.label.toLowerCase()}
                <Switch
                  id={`settings-stop-${row.id}`}
                  size="sm"
                  checked={s.stops[row.id]}
                  onCheckedChange={(on) => s.setStop(row.id, on)}
                />
              </label>
            ))}
          </div>
        </Section>

        <Section title="Agent question style">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={s.questionStyle}
            onValueChange={(v) => v && s.setQuestionStyle(v as "cards" | "chat")}
          >
            <ToggleGroupItem value="cards">Cards</ToggleGroupItem>
            <ToggleGroupItem value="chat">Free chat</ToggleGroupItem>
          </ToggleGroup>
        </Section>

        <Section
          title="Render quality"
          hint="Bigger and more steps look better, take longer and cost more."
        >
          <div className="space-y-3">
            <div className="grid grid-cols-[1fr_14rem] items-center gap-2 text-xs text-text-2">
              <label htmlFor="render-size">Size</label>
              <select
                id="render-size"
                value={s.renderSize.join("x")}
                onChange={(e) => {
                  const picked = RENDER_SIZES.find((r) => r.size.join("x") === e.target.value)
                  if (picked) s.setRenderSize(picked.size)
                }}
                className="tabular h-8 w-full rounded-md border border-line bg-surface px-2 text-xs text-text-1"
              >
                {RENDER_SIZES.map((r) => (
                  <option key={r.label} value={r.size.join("x")}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-text-3">
              {RENDER_SIZES.find((r) => r.size.join("x") === s.renderSize.join("x"))?.note}
            </p>

            <div className="flex items-center gap-3 text-xs text-text-2">
              <label htmlFor="render-steps" className="shrink-0">
                Steps
              </label>
              <input
                id="render-steps"
                type="range"
                min={MIN_STEPS}
                max={MAX_STEPS}
                step={1}
                value={s.renderSteps}
                onChange={(e) => s.setRenderSteps(Number(e.target.value))}
                className="h-5 min-w-0 flex-1"
              />
              <span className="tabular w-8 shrink-0 text-right text-text-1">{s.renderSteps}</span>
            </div>
            <p className="text-xs text-text-3">
              Denoising steps in the first stage. 30 is the model's own default; the second stage refines on its own
              schedule either way.
            </p>
          </div>
        </Section>

        <Section
          title="Renders at once"
          hint="Each runs on its own GPU and costs the same. More means less waiting, and more spent before you see a mistake."
        >
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={String(s.rendersAtOnce)}
            onValueChange={(v) => v && s.setRendersAtOnce(Number(v) as RendersAtOnce)}
          >
            {RENDERS_AT_ONCE.map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className="tabular">
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Section>

        <Section title="Automatic retries" hint="After the AI review finds a problem.">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={String(s.retries)}
            onValueChange={(v) => v && s.setRetries(Number(v) as Retries)}
          >
            {[0, 1, 2, 3].map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className="tabular">
                {n}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Section>

        <Section title="Budget" hint="Counted by our own meter. Modal's own spend limit still applies.">
          <div className="grid grid-cols-[1fr_7rem] items-center gap-2 text-xs text-text-2">
            <label htmlFor="cap">Spending cap per run ($)</label>
            <Input
              id="cap"
              inputMode="decimal"
              placeholder="None"
              className="tabular text-xs"
              value={s.spendingCap ?? ""}
              onChange={(e) => {
                const v = e.target.value.trim()
                s.setSpendingCap(v === "" || Number.isNaN(Number(v)) ? null : Number(v))
              }}
            />
            <label htmlFor="credit">Starting Modal credit ($)</label>
            <Input
              id="credit"
              inputMode="decimal"
              className="tabular text-xs"
              value={s.startingCredit}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (!Number.isNaN(v)) s.setStartingCredit(v)
              }}
            />
          </div>
        </Section>

        <Section title="Save clips to" hint="Google Drive comes after the core.">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={s.saveTo}
            onValueChange={(v) => v === "computer" && s.setSaveTo("computer")}
          >
            <ToggleGroupItem value="computer">This computer</ToggleGroupItem>
            <ToggleGroupItem value="drive" className="text-text-3">
              Google Drive
            </ToggleGroupItem>
          </ToggleGroup>
        </Section>
      </SheetContent>
    </Sheet>
  )
}
