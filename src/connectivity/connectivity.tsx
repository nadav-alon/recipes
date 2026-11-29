import { createContext, type ComponentChildren } from 'preact'
import { useContext, useEffect, useState } from 'preact/hooks'

/** Where the app learns whether the device is online; the browser's in the app, a fake in tests. */
export interface ConnectivitySource {
  /** Whether the device is online right now. */
  online(): boolean
  /** Calls `listener` whenever connectivity changes; returns the way to stop listening. */
  subscribe(listener: () => void): () => void
}

/** The browser's own signal: `navigator.onLine`, followed by the window's `online` and `offline` events. */
export const browserConnectivity: ConnectivitySource = {
  online: () => typeof navigator === 'undefined' || navigator.onLine,
  subscribe(listener) {
    addEventListener('online', listener)
    addEventListener('offline', listener)
    return () => {
      removeEventListener('online', listener)
      removeEventListener('offline', listener)
    }
  },
}

const ConnectivityContext = createContext<ConnectivitySource>(browserConnectivity)

/** Makes `source` the connectivity everything beneath it reads. */
export function ConnectivityProvider({ source, children }: { source: ConnectivitySource; children: ComponentChildren }) {
  return <ConnectivityContext.Provider value={source}>{children}</ConnectivityContext.Provider>
}

/** Whether the device is online, re-rendering the caller when that changes. */
export function useOnline(): boolean {
  const source = useContext(ConnectivityContext)
  const [online, setOnline] = useState(() => source.online())
  useEffect(() => {
    const update = () => setOnline(source.online())
    update()
    return source.subscribe(update)
  }, [source])
  return online
}

/** The advisory shown on every screen while the device is offline. */
export const OFFLINE_MESSAGE = "You're offline. Changes are saved on this device and sync when you're back online."

/** What a save made while offline says: the store has taken it, and the server will get it later. */
export const SAVED_OFFLINE_MESSAGE = "Saved on this device. It will sync when you're back online."
