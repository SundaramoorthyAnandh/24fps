import { useEffect, useState } from "react"
import { Inspector } from "@/components/Inspector"
import { SettingsSheet } from "@/components/SettingsSheet"
import { StopStrip } from "@/components/StopStrip"
import { TopBar } from "@/components/TopBar"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { WorkflowCanvas } from "@/components/workflow/WorkflowCanvas"
import { useRun } from "@/store/run"

const WIDE = "(min-width: 1440px)"

function useIsWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const onChange = () => setWide(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return wide
}

/*
 * The main screen (docs/flow.md, screen 4): top bar, step switches, the
 * workflow canvas and the inspector. From 1440 px wide the inspector is
 * docked on the right; on narrower screens (the 720p case) it slides over
 * the canvas when a shot is chosen.
 */
export function Workflow() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const selectedShotId = useRun((s) => s.selectedShotId)
  const selectShot = useRun((s) => s.selectShot)
  const restoreFolder = useRun((s) => s.restoreFolder)
  const wide = useIsWide()

  useEffect(() => {
    restoreFolder().catch(() => {})
  }, [restoreFolder])

  return (
    <div className="flex h-full flex-col">
      <TopBar onOpenSettings={() => setSettingsOpen(true)} />
      <StopStrip />
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1">
          <WorkflowCanvas />
        </main>
        {wide && (
          <aside className="w-[clamp(380px,25vw,640px)] shrink-0 overflow-y-auto border-l border-line bg-surface">
            <Inspector />
          </aside>
        )}
      </div>

      {!wide && (
        <Sheet open={!!selectedShotId} onOpenChange={(open) => !open && selectShot(null)}>
          <SheetContent side="right" className="w-[min(380px,100vw)] gap-0 overflow-y-auto bg-surface p-0 sm:max-w-none">
            <SheetTitle className="sr-only">Shot details</SheetTitle>
            <SheetDescription className="sr-only">Frame, voice, recipe and steps for the chosen shot.</SheetDescription>
            <Inspector />
          </SheetContent>
        </Sheet>
      )}

      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
