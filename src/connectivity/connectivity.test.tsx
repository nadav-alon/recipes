import { act, render, screen } from '@testing-library/preact'
import { describe, expect, it, vi } from 'vitest'
import { browserConnectivity, ConnectivityProvider, useOnline } from './connectivity.tsx'
import { fakeConnectivity } from './fake-connectivity.ts'

function Probe() {
  return <p>{useOnline() ? 'online' : 'offline'}</p>
}

describe('useOnline', () => {
  it('follows the source it is given, starting from its current state', () => {
    const source = fakeConnectivity(false)
    render(<ConnectivityProvider source={source}><Probe /></ConnectivityProvider>)
    expect(screen.getByText('offline')).toBeInTheDocument()
    act(() => source.set(true))
    expect(screen.getByText('online')).toBeInTheDocument()
    act(() => source.set(false))
    expect(screen.getByText('offline')).toBeInTheDocument()
  })
})

describe('browserConnectivity', () => {
  it('reads navigator.onLine and listens for the window online and offline events', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      const listener = vi.fn()
      const stop = browserConnectivity.subscribe(listener)
      expect(browserConnectivity.online()).toBe(false)
      onLine.mockReturnValue(true)
      dispatchEvent(new Event('online'))
      dispatchEvent(new Event('offline'))
      expect(listener).toHaveBeenCalledTimes(2)
      expect(browserConnectivity.online()).toBe(true)
      stop()
      dispatchEvent(new Event('online'))
      expect(listener).toHaveBeenCalledTimes(2)
    } finally {
      onLine.mockRestore()
    }
  })
})
