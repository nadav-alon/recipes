import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'

interface DiscardDialogProps {
  readonly open: boolean
  readonly onDiscard: () => void
  readonly onCancel: () => void
  /** What losing the changes costs, in the screen's own words. */
  readonly supportingText: string
}

/** A modal that asks whether to throw the screen's changes away; closing it any other way than Discard is Cancel. */
export function DiscardDialog({ open, onDiscard, onCancel, supportingText }: DiscardDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      title="Discard changes?"
      supportingText={supportingText}
      confirmLabel="Discard"
      cancelLabel="Cancel"
      destructive
      onConfirm={onDiscard}
      onCancel={onCancel}
    />
  )
}
