import { fireEvent, render, screen, within } from '@testing-library/preact'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { expect, it } from 'vitest'
import { BackButton } from './BackButton.tsx'

// These run against the real history, whose traversals land asynchronously.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

const askToDiscard = async () => {
  dispatchEvent(new HashChangeEvent('hashchange'))
  render(
    <TopAppBar title="Somewhere">
      <BackButton fallback="#/fallback" dirty />
    </TopAppBar>,
  )
  await settle()
  fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Back' }))
  await settle()
}

it('leaves the editor on Discard, past both its leave guard and the dialog\'s own history entry', async () => {
  await askToDiscard()
  expect(screen.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
  await settle()
  expect(history.state).toBeNull()
})

it('stays on the editor, its leave guard still armed, on Keep editing', async () => {
  await askToDiscard()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await settle()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(history.state).toMatchObject({ leaveGuard: expect.any(Number) })
})
