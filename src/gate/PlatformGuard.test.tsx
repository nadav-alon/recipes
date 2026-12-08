import { fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Firestore } from 'firebase/firestore'

const mocks = vi.hoisted(() => ({ data: undefined as unknown, fail: false }))

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, path: string) => path,
  getDoc: async () => {
    if (mocks.fail) throw new Error('permission-denied')
    return { data: () => mocks.data }
  },
}))

import { core } from 'data-platform'
import { HOUSEHOLD_SETUP_DOC_URL, PlatformGuard } from './PlatformGuard.tsx'
import { expectAlertBanner } from '../test/alert-banner.ts'
import { App } from '../App.tsx'
import { ConnectivityProvider } from '../connectivity/connectivity.tsx'
import { fakeConnectivity } from '../connectivity/fake-connectivity.ts'
import { fakeItemsPort } from '../items/fake-items-port.ts'
import { fakeRecipeStore } from '../recipes/fake-recipe-store.ts'

const db = {} as Firestore
const OUTDATED_MESSAGE = /This Household's data setup is out of date\. Some things may not work until it is updated\./

beforeEach(() => {
  mocks.data = undefined
  mocks.fail = false
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('PlatformGuard', () => {
  it('shows nothing when the deployed platform is new enough', async () => {
    mocks.data = { version: core.PLATFORM_VERSION }
    render(<PlatformGuard db={db} />)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('shows a banner when the deployed platform is older than the pin', async () => {
    mocks.data = { version: '0.1.0' }
    render(<PlatformGuard db={db} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(OUTDATED_MESSAGE)
  })

  it('tells the user the app is out of date, with no setup guide, when the deploy requires a newer app', async () => {
    mocks.data = { version: core.PLATFORM_VERSION, minRequiredPlatform: '99.0.0' }
    render(<PlatformGuard db={db} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/This app is out of date/)
    expect(screen.queryByRole('button', { name: 'Setup guide' })).toBeNull()
  })

  it('opens the household setup guide in a new tab and leaves the app in place', async () => {
    mocks.data = { version: '0.1.0' }
    const assign = vi.fn()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    vi.stubGlobal('location', { ...window.location, assign })
    render(<PlatformGuard db={db} />)
    expectAlertBanner(await screen.findByRole('alert'), 'urgent')
    fireEvent.click(screen.getByRole('button', { name: 'Setup guide' }))
    expect(open).toHaveBeenCalledWith(HOUSEHOLD_SETUP_DOC_URL, '_blank', 'noopener,noreferrer')
    expect(assign).not.toHaveBeenCalled()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('shows the banner when nothing has deployed meta/platform', async () => {
    render(<PlatformGuard db={db} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(OUTDATED_MESSAGE)
  })
})

describe('PlatformGuard when the read fails', () => {
  it('says the version could not be checked instead of passing silently', async () => {
    mocks.fail = true
    render(<PlatformGuard db={db} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't check your platform version/i)
    expectAlertBanner(screen.getByRole('alert'), 'urgent')
  })
})

describe('PlatformGuard dismissal', () => {
  it.each([
    ['no deployed version', undefined],
    ['an outdated version', { version: '0.1.0' }],
  ])('hides the banner once dismissed, and shows it again on a fresh mount, with %s', async (_name, data) => {
    mocks.data = data
    const first = render(<PlatformGuard db={db} />)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).toBeNull()
    first.unmount()
    render(<PlatformGuard db={db} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(OUTDATED_MESSAGE)
  })
})

describe('PlatformGuard beside the offline banner', () => {
  it('leaves the two banners adjacent siblings, the shape the 8dp stacking rule matches', async () => {
    mocks.data = { version: '0.1.0' }
    render(
      <ConnectivityProvider source={fakeConnectivity(false)}>
        <PlatformGuard db={db} />
        <App recipeStore={fakeRecipeStore()} itemsPort={fakeItemsPort([])} />
      </ConnectivityProvider>,
    )
    const outdated = (await screen.findByText(OUTDATED_MESSAGE)).closest('.ui-alert-banner') as HTMLElement
    const offline = screen.getByText(/You're offline/).closest('.ui-alert-banner') as HTMLElement
    expectAlertBanner(outdated, 'urgent')
    expectAlertBanner(offline, 'advisory')
    expect(outdated.nextElementSibling).toBe(offline)
  })
})
