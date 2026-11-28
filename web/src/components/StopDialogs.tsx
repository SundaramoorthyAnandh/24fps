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
 * The two stop warnings (docs/flow.md, "Pause and stop"). The safe choice is
 * the main button, and closing the dialog keeps everything running.
 */

export function StopRenderDialog({
  open,
  shotId,
  elapsed,
  cost,
  onKeep,
  onStop,
}: {
  open: boolean
  shotId: string
  elapsed: string
  cost: number
  onKeep: () => void
  onStop: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onKeep()}>
      <DialogContent showCloseButton={false} className="max-w-md">
        <DialogHeader>
          <DialogTitle>Stop this render?</DialogTitle>
          <DialogDescription className="space-y-3 text-text-2">
            <span className="block">
              <span className="tabular text-text-1">{shotId}</span> has been rendering for{" "}
              <span className="tabular text-text-1">{elapsed}</span>. The GPU time it has used (about{" "}
              <span className="tabular text-text-1">${cost.toFixed(2)}</span> so far) is already spent, and there's no clip
              to keep from it.
            </span>
            <span className="block">You can render this shot again later; it starts from the beginning.</span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className="border-err/60 text-err hover:text-err" onClick={onStop}>
            Stop render
          </Button>
          <Button onClick={onKeep} autoFocus>
            Keep rendering
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function StopAllDialog({
  open,
  running,
  cost,
  onPause,
  onStopAll,
  onClose,
}: {
  open: boolean
  running: number
  cost: number
  onPause: () => void
  onStopAll: () => void
  onClose: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="max-w-md">
        <DialogHeader>
          <DialogTitle>Stop every running render?</DialogTitle>
          <DialogDescription className="space-y-3 text-text-2">
            <span className="block">
              {running === 1 ? "1 render is" : `${running} renders are`} running. The GPU time{" "}
              {running === 1 ? "it has" : "they've"} used (about <span className="tabular text-text-1">${cost.toFixed(2)}</span>{" "}
              so far) is already spent, and {running === 1 ? "it won't" : "none of them will"} produce a clip.
            </span>
            <span className="block">To let {running === 1 ? "it" : "them"} finish and start nothing new, pause instead.</span>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className="border-err/60 text-err hover:text-err" onClick={onStopAll}>
            Stop all now
          </Button>
          <Button onClick={onPause} autoFocus>
            Pause instead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
