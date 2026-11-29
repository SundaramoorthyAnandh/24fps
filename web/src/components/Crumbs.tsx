import { ChevronRight } from "lucide-react"
import { useRun } from "@/store/run"
import { useStories } from "@/store/stories"

/*
 * Where you are: Stories › this story › this scene (docs/flow.md, "Screens").
 * Every step back is a button, so the flow can be walked in both directions.
 */

function Crumb({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  if (!onClick) return <span className="truncate text-sm text-text-1">{children}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      className="truncate rounded-sm text-sm text-text-2 hover:text-text-1 focus-visible:ring-2 focus-visible:ring-neon focus-visible:outline-none"
    >
      {children}
    </button>
  )
}

const Arrow = () => <ChevronRight className="size-3.5 shrink-0 text-text-3" aria-hidden />

export function Crumbs() {
  const screen = useStories((s) => s.screen)
  const story = useStories((s) => s.stories.find((x) => x.id === s.currentId))
  const sceneId = useStories((s) => s.sceneId)
  const go = useStories((s) => s.go)
  const scenes = useRun((s) => s.project.scenes)
  const isSample = useRun((s) => s.isSample)

  const scene = scenes.find((x) => x.id === sceneId)
  const onStories = screen === "stories"

  return (
    <nav aria-label="Where you are" className="flex min-w-0 items-center gap-2">
      <Crumb onClick={onStories ? undefined : () => go("stories")}>Stories</Crumb>
      {/* On the stories list no story is open, even if one was opened before. */}
      {story && !onStories && (
        <>
          <Arrow />
          <Crumb onClick={screen === "assets" ? undefined : () => go("assets")}>{story.name}</Crumb>
        </>
      )}
      {story && (screen === "scenes" || screen === "shots") && (
        <>
          <Arrow />
          <Crumb onClick={screen === "scenes" ? undefined : () => go("scenes", null)}>Scenes</Crumb>
        </>
      )}
      {scene && screen === "shots" && (
        <>
          <Arrow />
          <Crumb>
            {scene.id} · {scene.title}
          </Crumb>
        </>
      )}
      {screen === "classic" && (
        <>
          <Arrow />
          <Crumb>Classic view</Crumb>
        </>
      )}
      {isSample && screen !== "stories" && (
        <span className="hidden shrink-0 text-xs text-text-3 min-[1200px]:inline">Sample run</span>
      )}
    </nav>
  )
}
