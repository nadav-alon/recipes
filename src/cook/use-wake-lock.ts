import { useEffect, useState } from 'preact/hooks'

/**
 * Keeps the screen awake while the component using it is mounted, taking the lock again when the page
 * becomes visible after the browser released it. Returns whether the lock is unavailable: the browser has
 * no Screen Wake Lock, or refused it, so the screen may sleep.
 */
export function useWakeLock(): boolean {
  const [unavailable, setUnavailable] = useState(() => navigator.wakeLock === undefined)
  useEffect(() => {
    const wakeLock = navigator.wakeLock
    if (wakeLock === undefined) return
    let sentinel: WakeLockSentinel | undefined
    let closed = false
    let requesting = false
    const acquire = () => {
      if (closed || requesting || (sentinel !== undefined && !sentinel.released)) return
      requesting = true
      wakeLock.request('screen').then(
        (acquired) => {
          requesting = false
          if (closed) return void acquired.release()
          sentinel = acquired
          setUnavailable(false)
        },
        () => {
          requesting = false
          setUnavailable(true)
        },
      )
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire()
    }
    acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release()
    }
  }, [])
  return unavailable
}
