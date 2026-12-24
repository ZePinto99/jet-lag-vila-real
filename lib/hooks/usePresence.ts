'use client'

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { isPositionFresh } from '@/lib/geo/positionFreshness'
import type { GpsPosition, PresencePayload } from '@/lib/types'

// Wraps a Supabase Realtime Presence channel keyed by player_id. The channel
// is named game:{gameId}:positions. Every connected phone tracks its latest
// GPS reading; every phone receives the merged presence map.
//
// presence: { [player_id]: latest PresencePayload }.
export function usePresence(
  gameId: string | null,
  myPlayerId: string | null,
  myTeamId: string | null,
  myPosition: GpsPosition | null,
): {
  presence: Record<string, PresencePayload>
  connected: boolean
} {
  const [presence, setPresence] = useState<Record<string, PresencePayload>>({})
  const [connected, setConnected] = useState(false)
  // Bumped when a subscribe attempt errors/times out, forcing the subscribe
  // effect to re-run and rebuild the channel. Without this a single failed
  // handshake (common on flaky mobile networks) left that device with a
  // permanently empty presence map — the real cause of "only some players see
  // enemies" (playtest item C11).
  const [retryTick, setRetryTick] = useState(0)
  const publish = useRef<(fix: GpsPosition | null) => void>(() => {})
  const needsAck = useRef(false)
  const currentFix = useRef<GpsPosition | null>(null)
  useEffect(() => {
    currentFix.current = myPosition
    publish.current(myPosition)
  }, [myPosition])

  // 1) Subscribe to the channel when ids are known. Cleanup on change/unmount.
  useEffect(() => {
    if (!gameId || !myPlayerId || !myTeamId) return
    let disposed = false
    let joined = false
    let latest: GpsPosition | null = null
    let sent = 0
    let acknowledged = 0
    let retryTimer: ReturnType<typeof setTimeout> | null = null

    const supabase = createClient()
    const channel = supabase.channel(`game:${gameId}:positions`, {
      config: {
        presence: { key: myPlayerId },
      },
    })

    const lost = () => {
      if (disposed || retryTimer !== null) return
      joined = false
      setConnected(false)
      setPresence({})
      retryTimer = setTimeout(() => setRetryTick((n) => n + 1), 2000)
    }
    // A later GPS reading isn't evidence of delivery. Only a newer successful
    // publish (or removal) supersedes a timeout on this channel.
    const monitor = (operation: Promise<string>) => {
      const sequence = ++sent
      const failed = () => {
        if (disposed || !joined || sequence <= acknowledged) return
        needsAck.current = true
        lost()
      }
      void operation.then((status) => {
        if (disposed || !joined || sequence <= acknowledged) return
        if (status !== 'ok') return failed()
        acknowledged = sequence
        if (needsAck.current) {
          needsAck.current = false
          setConnected(true)
        }
      }).catch(failed)
    }
    publish.current = (fix) => {
      const previous = latest
      latest = fix
      if (!joined) return
      if (!fix || !isPositionFresh(fix.updated_at, Date.now())) {
        if (previous || needsAck.current) monitor(channel.untrack())
        return
      }
      monitor(channel.track({ ...fix, player_id: myPlayerId, team_id: myTeamId }))
    }
    const rebuild = () => {
      if (disposed || !joined) return
      const state = channel.presenceState<PresencePayload>()
      const next: Record<string, PresencePayload> = {}
      for (const [key, entries] of Object.entries(state)) {
        if (!entries || entries.length === 0) continue
        // Each key may have multiple metas if the same key tracks more than
        // once; we pick the most recent by updated_at.
        let best: PresencePayload | null = null
        for (const e of entries) {
          if (!best || (e.updated_at ?? 0) > (best.updated_at ?? 0)) {
            best = e
          }
        }
        if (
          best &&
          best.player_id === key &&
          isPositionFresh(best.updated_at, Date.now())
        ) {
          next[key] = best
        }
      }
      setPresence(next)
    }

    channel
      .on('presence', { event: 'sync' }, rebuild)
      .on('presence', { event: 'join' }, rebuild)
      .on('presence', { event: 'leave' }, rebuild)
      .subscribe((status) => {
        if (disposed) return
        if (status !== 'SUBSCRIBED') return lost()
        if (retryTimer !== null) clearTimeout(retryTimer)
        retryTimer = null
        joined = true
        acknowledged = sent
        setConnected(!needsAck.current)
        publish.current(currentFix.current)
      })

    return () => {
      disposed = true
      publish.current = () => {}
      setConnected(false)
      if (retryTimer) clearTimeout(retryTimer)
      // untrack is best-effort; removeChannel tears everything down anyway.
      channel.untrack().catch(() => {})
      supabase.removeChannel(channel)
      setPresence({})
    }
  }, [gameId, myPlayerId, myTeamId, retryTick])

  // Presence leave events are not instantaneous on a dropped mobile network.
  // Prune any last-known fix that has not been refreshed for 30 seconds, as
  // required by ARCHITECTURE §8, so radar/tagging cannot use ghost players.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowMs = Date.now()
      setPresence((prev) => {
        const next = Object.fromEntries(
          Object.entries(prev).filter(([, entry]) =>
            isPositionFresh(entry.updated_at, nowMs),
          ),
        )
        return Object.keys(next).length === Object.keys(prev).length ? prev : next
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  return { presence, connected }
}
