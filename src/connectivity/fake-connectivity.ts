import type { ConnectivitySource } from './connectivity.tsx'

/** A connectivity source a test drives by hand with `set`. */
export type FakeConnectivity = ConnectivitySource & { set(online: boolean): void }

export function fakeConnectivity(online = true): FakeConnectivity {
  const listeners = new Set<() => void>()
  return {
    online: () => online,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(next) {
      online = next
      listeners.forEach((listener) => listener())
    },
  }
}
