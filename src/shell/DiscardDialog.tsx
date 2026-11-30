import { useLayoutEffect, useRef } from 'preact/hooks'
import { Button } from 'household-ui/ui/Button.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { useUniqueId } from 'household-ui/ui/useUniqueId.ts'
import 'household-ui/ui/Dialog.css'
import 'household-ui/ui/ConfirmDialog.css'

interface DiscardDialogProps {
  readonly open: boolean
  readonly onDiscard: () => void
  readonly onCancel: () => void
}

/** A modal that asks whether to throw the screen's changes away; closing it any other way than Discard is Cancel. */
export function DiscardDialog({ open, onDiscard, onCancel }: DiscardDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useUniqueId()
  const supportingId = useUniqueId()
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      class="ui-dialog"
      aria-labelledby={titleId}
      aria-describedby={supportingId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onClose={() => open && onCancel()}
    >
      <div class="ui-dialog__header">
        <h2 class="ui-dialog__title" id={titleId}>
          Discard changes?
        </h2>
      </div>
      <p class="ui-confirm-dialog__supporting-text" id={supportingId}>
        Your changes to this Recipe will be lost.
      </p>
      <DialogActions>
        <Button variant="text" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="text" destructive onClick={onDiscard}>
          Discard
        </Button>
      </DialogActions>
    </dialog>
  )
}
