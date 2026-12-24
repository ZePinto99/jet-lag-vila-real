'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Initial load, manual retries, re-joins and the safety poll share one writer.
// A signal during a fetch schedules one trailing read, never a racing response.
export function useSnapshotRecovery<T>(
  load: (signal: AbortSignal) => Promise<T>,
  apply: (snapshot: T) => boolean | void,
) {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [network, setNetwork] = useState<'offline' | 'reconnecting' | 'online'>('reconnecting')
  const [subscribed, setJoined] = useState(false)
  const subscription = useRef(0)
  const setSubscribed = useCallback((joined: boolean) => {
    subscription.current++
    setJoined(joined)
    setNetwork(navigator.onLine ? 'reconnecting' : 'offline')
  }, [])
  const request = useRef<() => void>(() => {})
  const refresh = useCallback(() => { request.current() }, [])

  useEffect(() => {
    let disposed = false
    let active: AbortController | null = null
    let pending = false
    let loaded = false
    let timer: number | undefined
    setPhase('loading')

    const failed = () => {
      if (!loaded) setPhase('error')
      setNetwork(navigator.onLine ? 'reconnecting' : 'offline')
    }
    const offline = () => {
      active?.abort()
      window.clearTimeout(timer)
      active = null
      pending = false
      if (!loaded) setPhase('error')
      setNetwork('offline')
    }
    const reconcile = async () => {
      if (disposed) return
      if (!navigator.onLine) return offline()
      if (active) {
        pending = true
        return
      }
      if (!loaded) setPhase('loading')
      const controller = new AbortController()
      const generation = subscription.current
      active = controller
      timer = window.setTimeout(() => controller.abort(), 12_000)
      try {
        const snapshot = await load(controller.signal)
        if (disposed || active !== controller) return
        if (controller.signal.aborted) return failed()
        // A newer local/realtime write superseded this read. Don't mark the
        // connection healthy until the trailing read is accepted.
        if (apply(snapshot) === false) {
          pending = true
          return
        }
        loaded = true
        setPhase('ready')
        // An in-flight pre-join read can populate the board, but only the
        // post-join read can close the subscription gap.
        if (generation === subscription.current) setNetwork('online')
      } catch {
        if (!disposed && active === controller) failed()
      } finally {
        if (active === controller) {
          window.clearTimeout(timer)
          active = null
          if (pending) {
            pending = false
            void reconcile()
          }
        }
      }
    }
    request.current = reconcile
    const reconnect = () => {
      setNetwork('reconnecting')
      void reconcile()
    }
    const whenVisible = () => {
      if (document.visibilityState === 'visible') void reconcile()
    }
    const interval = window.setInterval(whenVisible, 15_000)
    window.addEventListener('offline', offline)
    window.addEventListener('online', reconnect)
    window.addEventListener('pageshow', whenVisible)
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      disposed = true
      active?.abort()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', reconnect)
      window.removeEventListener('pageshow', whenVisible)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [load, apply])

  const connection = network === 'online' && !subscribed ? 'reconnecting' : network
  return { phase, connection, refresh, setSubscribed }
}
