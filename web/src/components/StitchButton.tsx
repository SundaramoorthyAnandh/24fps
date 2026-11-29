import { useState } from "react"
import { Clapperboard } from "lucide-react"
import { StitchDialog } from "@/components/StitchDialog"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { isApproved } from "@/lib/stitch"
import { useRun } from "@/store/run"

/*
 * A Stitch button for the whole story or one scene (docs/flow.md, decision
 * 57). It is live once at least 2 clips in that scope are approved; the
 * dialog shows the list, with tick boxes, before anything runs.
 */
export function StitchButton({
  sceneId,
  label,
  variant = "default",
}: {
  sceneId?: string
  label: string
  variant?: "default" | "outline"
}) {
  const approved = useRun((s) => s.project.shots.filter((x) => (!sceneId || x.sceneId === sceneId) && isApproved(x)).length)
  const [open, setOpen] = useState(false)
  const ready = approved >= 2
  const scope = sceneId ? `in ${sceneId}` : "in the story"

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A disabled button gets no pointer events, so the span carries the tooltip. */}
          <span tabIndex={ready ? undefined : 0}>
            <Button size="sm" variant={variant} disabled={!ready} onClick={() => setOpen(true)}>
              <Clapperboard data-icon="inline-start" />
              {label}
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {ready
            ? `Join the approved clips ${scope}, in shot order. You see the list, with tick boxes, first.`
            : `Approve at least 2 clips ${scope} to stitch (${approved} approved so far).`}
        </TooltipContent>
      </Tooltip>
      {open && <StitchDialog open onOpenChange={setOpen} sceneId={sceneId} />}
    </>
  )
}
