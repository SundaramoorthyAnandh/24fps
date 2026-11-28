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
 * "Are you sure?" before an approval or a paid render (docs/flow.md,
 * decision 40). "Go back" has the focus, so a stray Enter never approves or
 * spends; closing the dialog is the same as going back.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  onGoAhead,
  onGoBack,
}: {
  open: boolean
  title: string
  children: React.ReactNode
  onGoAhead: () => void
  onGoBack: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onGoBack()}>
      <DialogContent showCloseButton={false} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="space-y-3 text-text-2">{children}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onGoBack} autoFocus>
            Go back
          </Button>
          <Button onClick={onGoAhead}>Go ahead</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
