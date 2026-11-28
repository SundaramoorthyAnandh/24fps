import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/*
 * Shown before the global human-in-the-loop switch turns off
 * (docs/flow.md, "Warning shown before human in the loop turns off").
 * Closing the dialog keeps approval on.
 */
export function HitlOffDialog({
  open,
  onKeep,
  onTurnOff,
}: {
  open: boolean
  onKeep: () => void
  onTurnOff: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onKeep()}>
      <DialogContent showCloseButton={false} className="max-w-md">
        <DialogHeader>
          <DialogTitle>Turn off human approval?</DialogTitle>
          <DialogDescription className="space-y-3 text-text-2">
            <span className="block">
              Every shot will be rendered and saved without stopping for your review. If the results aren't what
              you wanted, the credits and time spent on them can't be recovered.
            </span>
            <span className="block">The AI review still checks each clip, but it can miss problems you would catch.</span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onTurnOff}>
            Turn off anyway
          </Button>
          <Button onClick={onKeep} autoFocus>
            Keep approval on
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
