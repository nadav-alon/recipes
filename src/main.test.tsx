import { fireEvent, screen, waitFor } from '@testing-library/preact'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const registerSW = vi.hoisted(() => vi.fn())
vi.mock('virtual:pwa-register', () => ({ registerSW }))

describe('app entry', () => {
  beforeEach(() => {
    vi.resetModules()
    registerSW.mockReset()
    document.body.innerHTML = '<div id="app"></div>'
  })

  it('registers the service worker once at startup, immediately', async () => {
    await import('./main.tsx')
    expect(registerSW).toHaveBeenCalledTimes(1)
    expect(registerSW).toHaveBeenCalledWith(expect.objectContaining({ immediate: true }))
  })

  it('shows the kit notice when a newer build is waiting, and Reload activates it', async () => {
    const updateSW = vi.fn()
    registerSW.mockReturnValue(updateSW)
    await import('./main.tsx')
    const { onNeedRefresh } = registerSW.mock.calls[0]![0] as { onNeedRefresh: () => void }
    onNeedRefresh()
    await waitFor(() => expect(screen.getByText('A new version is available.')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(updateSW).toHaveBeenCalledWith(true)
  })
})
