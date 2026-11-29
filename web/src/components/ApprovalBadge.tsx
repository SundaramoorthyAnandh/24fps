import { AlertTriangle, Check } from "lucide-react"
import { isApproved } from "@/lib/stitch"
import { cn } from "@/lib/utils"
import type { Shot } from "@/types"

/*
 * In the Stitch list: whether this shot's clip is approved, at a glance. It is
 * the rule Stitch itself uses, so only "Approved" shots can be ticked. A black
 * shot has no clip to approve and gets no badge.
 */
export function ApprovalBadge({ shot }: { shot: Shot }) {
  if (shot.recipeType === "black") return null
  const approved = isApproved(shot)
  const Icon = approved ? Check : AlertTriangle
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-px text-[0.7rem] leading-4",
        approved ? "border-line text-text-2" : "border-neon/60 text-neon",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {approved ? "Approved" : "Not approved yet"}
    </span>
  )
}
