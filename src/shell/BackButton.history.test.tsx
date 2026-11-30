import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { TopAppBar } from 'household-ui/shell/TopAppBar.tsx'
import { afterEach, expect, it } from 'vitest'
import { historyQuiet } from '../test/history-quiet.ts'
import { BackButton } from './BackButton.tsx'

// These run against the real history, whose traversals land asynchronously.
afterEach(async () => {
  cleanup()
  await historyQuiet()
})

/** Opens the discard prompt from a dirty screen that sits on a history entry of its own, marked so a test can tell it from any other. */
const askToDiscard = async (marker: string) => {
  dispatchEvent(new HashChangeEvent('hashchange'))
  history.pushState({ marker }, '')
  render(
    <TopAppBar title="Somewhere">
      <BackButton fallback="#/fallback" dirty />
    </TopAppBar>,
  )
  await historyQuiet()
  fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Back' }))
  await historyQuiet()
}

it("Discard goes back exactly one entry from the screen, past its leave guard and the dialog's own history entry", async () => {
  history.pushState({ marker: 'below' }, '')
  await askToDiscard('screen')
  expect(screen.getByRole('dialog', { name: 'Discard changes?' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
  await historyQuiet()
  expect(history.state).toEqual({ marker: 'below' })
})

it('Cancel closes the dialog and stays on the screen, its leave guard still armed', async () => {
  await askToDiscard('screen')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await historyQuiet()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(history.state).toMatchObject({ marker: 'screen', leaveGuard: expect.any(Number) })
})
