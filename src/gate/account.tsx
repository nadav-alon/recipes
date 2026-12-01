import { createContext } from 'preact'
import { useContext, useState } from 'preact/hooks'
import { TopAppBarActions } from 'household-ui/shell/TopAppBar.tsx'
import { IconButton } from 'household-ui/ui/IconButton.tsx'
import AccountCircle from '~icons/material-symbols/account-circle'
import { Dialog } from 'household-ui/ui/Dialog.tsx'
import { DialogActions } from 'household-ui/ui/DialogActions.tsx'
import { Button } from 'household-ui/ui/Button.tsx'

/** The signed-in Member, and how they sign out; provided by the AuthGate to everything it lets in. */
export interface SignedInMember {
  email: string
  signOut: () => void
}

export const MemberContext = createContext<SignedInMember | null>(null)

/**
 * The top app bar's account action: opens the signed-in account's email and a Sign out action.
 * Renders nothing outside an AuthGate, where nobody is signed in.
 */
export function AccountAction() {
  const member = useContext(MemberContext)
  const [open, setOpen] = useState(false)
  if (member === null) return null
  const close = () => setOpen(false)
  return (
    <TopAppBarActions>
      <IconButton symbol={AccountCircle} label="Account" onClick={() => setOpen(true)} />
      <Dialog open={open} title="Account" onClose={close}>
        <p>{member.email}</p>
        <DialogActions>
          <SignOutButton variant="text" onClick={member.signOut} />
          <Button variant="text" onClick={close}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </TopAppBarActions>
  )
}

export function SignOutButton({ variant = 'tonal', onClick }: { variant?: 'tonal' | 'text'; onClick: () => void }) {
  return (
    <Button variant={variant} onClick={onClick}>
      Sign out
    </Button>
  )
}
