import { render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWakeLock } from './use-wake-lock.ts'

function Probe() {
  return <p>{useWakeLock() ? 'may sleep' : 'awake'}</p>
}

function installWakeLock(request: (type: string) => Promise<unknown>) {
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
}

afterEach(() => {
  delete (navigator as { wakeLock?: unknown }).wakeLock
})

describe('useWakeLock', () => {
  it('requests a screen wake lock while mounted and releases it on unmount', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async (_type: string) => ({ released: false, release }))
    installWakeLock(request)
    const { unmount } = render(<Probe />)
    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'))
    expect(screen.getByText('awake')).toBeInTheDocument()
    expect(release).not.toHaveBeenCalled()
    unmount()
    expect(release).toHaveBeenCalled()
  })

  it('releases a lock that arrives after unmount', async () => {
    const release = vi.fn(async () => {})
    let grant: (sentinel: unknown) => void = () => {}
    installWakeLock(() => new Promise((resolve) => (grant = resolve)))
    render(<Probe />).unmount()
    grant({ released: false, release })
    await waitFor(() => expect(release).toHaveBeenCalled())
  })

  it('takes the lock again when the page becomes visible after the browser released it', async () => {
    const sentinels: { released: boolean }[] = []
    const request = vi.fn(async () => {
      const sentinel = { released: false, release: async () => {} }
      sentinels.push(sentinel)
      return sentinel
    })
    installWakeLock(request)
    render(<Probe />)
    await waitFor(() => expect(sentinels).toHaveLength(1))
    sentinels[0]!.released = true
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  })

  it('does not request again while the first request is still pending', async () => {
    const request = vi.fn(() => new Promise<never>(() => {}))
    installWakeLock(request)
    render(<Probe />)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('says the screen may sleep when the browser has no wake lock, or refuses it', async () => {
    const { unmount } = render(<Probe />)
    expect(screen.getByText('may sleep')).toBeInTheDocument()
    unmount()
    installWakeLock(async () => {
      throw new Error('denied')
    })
    render(<Probe />)
    await waitFor(() => expect(screen.getByText('may sleep')).toBeInTheDocument())
  })
})
