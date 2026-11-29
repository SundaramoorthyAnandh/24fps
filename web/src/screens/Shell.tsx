import { useEffect, useState } from "react"
import { SettingsSheet } from "@/components/SettingsSheet"
import { TopBar } from "@/components/TopBar"
import { Assets } from "@/screens/Assets"
import { Scenes } from "@/screens/Scenes"
import { Shots } from "@/screens/Shots"
import { Stories } from "@/screens/Stories"
import { Workflow } from "@/screens/Workflow"
import { useFilmFolder } from "@/store/film"
import { useStories } from "@/store/stories"

/*
 * The flow, screen by screen (docs/flow.md, "Screens"): stories → assets →
 * scenes → shots. "Classic view" is the single-canvas screen the app had
 * before all this; it still works and is kept as a fallback.
 */

export function Shell() {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const screen = useStories((s) => s.screen)
  const load = useStories((s) => s.load)

  useEffect(() => {
    load().catch(() => {})
    useFilmFolder.getState().load().catch(() => {})
  }, [load])

  if (screen === "classic") return <Workflow />

  return (
    <div className="flex h-full flex-col">
      <TopBar onOpenSettings={() => setSettingsOpen(true)} />
      {screen === "stories" && <Stories />}
      {screen === "assets" && <Assets />}
      {screen === "scenes" && <Scenes />}
      {screen === "shots" && <Shots />}
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
