import { useEffect, useRef, useState } from 'preact/hooks'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import { afterPendingPop } from 'household-ui/ui/pendingPop.ts'
import { TopAppBarNavigation } from 'household-ui/shell/TopAppBar.tsx'
import ArrowBack from '~icons/material-symbols/arrow-back'
import { canGoBack, dropGuard } from '../routes.ts'
import { DiscardDialog } from './DiscardDialog.tsx'
import { useLeaveGuard } from './useLeaveGuard.ts'

export interface BackButtonProps {
  /** Where Back goes when there is no earlier screen of the app to return to. */
  readonly fallback: string
  /** The screen holds edits that leaving would lose: Back asks to discard them first, and stays put unless confirmed. */
  readonly dirty?: boolean
  /** What the discard prompt says losing the edits costs, in the screen's own words; read when `dirty`. */
  readonly discardMessage?: string
}

/**
 * A back arrow in the enclosing top app bar's leading slot that returns to the screen the user came from;
 * when there is none in the app (a deep link, a shared URL, a fresh launch) it goes to `fallback` instead.
 */
export function BackButton({ fallback, dirty = false, discardMessage = 'Your changes will be lost.' }: BackButtonProps) {
  const [asking, setAsking] = useState(false)
  // Bumped to remount the dialog, so it opens afresh with a history entry of its own.
  const [dialogRun, setDialogRun] = useState(0)
  const leave = () => dropGuard(() => (canGoBack() ? history.back() : location.replace(fallback)))
  // The dialog holds a history entry of its own while open. Discard closes it first and leaves once that entry is popped,
  // so the leave guard's entry is the one `dropGuard` finds on top and takes off.
  const discarding = useRef(false)
  useEffect(() => {
    if (asking || !discarding.current) return
    discarding.current = false
    afterPendingPop(leave)
  }, [asking])
  // The browser's Back from a dirty screen is caught the same way as the arrow, and asks.
  useLeaveGuard(dirty, () => setAsking(true))
  return (
    <TopAppBarNavigation>
      <IconButton symbol={ArrowBack} label="Back" onClick={() => (dirty ? setAsking(true) : leave())} />
      <DiscardDialog
        key={dialogRun}
        supportingText={discardMessage}
        open={asking}
        onDiscard={() => {
          discarding.current = true
          setAsking(false)
        }}
        onCancel={() => {
          // A browser Back that lands on the leave guard's entry has dropped the dialog's own entry: that is not a Cancel, so keep asking.
          if (asking && (history.state as { readonly leaveGuard?: number } | null)?.leaveGuard !== undefined) setDialogRun((run) => run + 1)
          else setAsking(false)
        }}
      />
    </TopAppBarNavigation>
  )
}
