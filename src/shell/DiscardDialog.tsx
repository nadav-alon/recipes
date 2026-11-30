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
  /** What losing the changes costs, in the screen's own words. */
  readonly supportingText: string
}

/** The backdrop belongs to the dialog element, so a pointer event on it targets the dialog itself, as does one on its padding: only a point outside the box is the backdrop. */
function isBackdropPoint(event: MouseEvent & { currentTarget: HTMLDialogElement }) {
  if (event.target !== event.currentTarget) return false
  const box = event.currentTarget.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

/**
 * A modal that asks whether to throw the screen's changes away; closing it any other way than Discard is Cancel.
 * Not household-ui's ConfirmDialog: that renders through Dialog, which pushes and pops its own history entry and so
 * collides with the leave guard's entry when Discard goes back (see BackButton), and sets no aria-describedby.
 */
export function DiscardDialog({ open, onDiscard, onCancel, supportingText }: DiscardDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useUniqueId()
  const supportingId = useUniqueId()
  const pressedBackdrop = useRef(false)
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
      onMouseDown={(event) => {
        pressedBackdrop.current = isBackdropPoint(event)
      }}
      onClick={(event) => {
        // A drag that starts inside the box and ends outside it still clicks the dialog element, so only a press and a release both on the backdrop count.
        const pressed = pressedBackdrop.current
        pressedBackdrop.current = false
        if (pressed && isBackdropPoint(event)) onCancel()
      }}
      onClose={() => open && onCancel()}
    >
      <div class="ui-dialog__header">
        <h2 class="ui-dialog__title" id={titleId}>
          Discard changes?
        </h2>
      </div>
      <p class="ui-confirm-dialog__supporting-text" id={supportingId}>
        {supportingText}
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
