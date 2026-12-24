'use client'

// useGameToasts — in-app discovery notifications (PLAYTEST_TRIAGE P2-5).
//
// Two stages, foregrounded PWA only (no Notification API, no native push):
//   1. Attempt start  — driven by `flag_attempt_started` events.
//   2. Attempt resolve — driven by `flag_found` (real) and `flag_attempt`
//                        (decoy/empty) events.
// Plus an enemy-proximity ping when an enemy raider enters one of MY defense
// zones (presence-derived, fired once per entry).
//
// The attempter themselves never gets a toast (they have the in-UI result).

import { useEffect, useMemo, useRef, useState } from 'react'
import { haversineMeters } from '@/lib/geo/haversine'
import { isPositionFresh } from '@/lib/geo/positionFreshness'
import { DEFENSE_ZONE_RADIUS_M } from '@/lib/geo/zones'
import { DECOY_COIN_PENALTY } from '@/lib/gameConstants'
import { getSeedLandmarkByRef } from '@/lib/landmarks'
import type {
  GameEvent,
  Landmark,
  Player,
  PresencePayload,
} from '@/lib/types'

export type ToastTone = 'alert' | 'info' | 'success' | 'warn'

export interface GameToast {
  id: string
  text: string
  tone: ToastTone
}

const MAX_VISIBLE = 4
const TOAST_TTL_MS = 6000

interface UseGameToastsParams {
  events: GameEvent[]
  myTeamId: string | null
  myPlayerId: string | null
  players: Player[]
  presence: Record<string, PresencePayload>
  myTeamLandmarks: Landmark[]
  /**
   * True once the live-state snapshot has been applied. Seeding must wait for
   * this: seeding against the empty pre-snapshot `events` array made the whole
   * snapshot batch look "new" and replayed it as a toast burst on every load
   * (playtest items F18–F20).
   */
  ready: boolean
  /** Channel-only queues already exclude recovered history. */
  liveOnly?: boolean
  t: (key: string, tokens?: Record<string, string | number>) => string
}

function landmarkName(ref: string): string {
  return getSeedLandmarkByRef(ref)?.name ?? ref
}

// Moving between overlapping defense circles is still one incursion. Across
// disconnected groups, an exit is certain even if GPS missed the gap.
function zoneGroups(landmarks: Landmark[]) {
  const groups = new Map<string, string>()
  for (const start of landmarks) {
    if (groups.has(start.ref)) continue
    const group = new Set([start])
    for (const current of group) {
      for (const candidate of landmarks) {
        if (haversineMeters(current, candidate) <= 2 * DEFENSE_ZONE_RADIUS_M) group.add(candidate)
      }
    }
    const id = Array.from(group, (lm) => lm.ref).sort()[0]
    for (const lm of group) groups.set(lm.ref, id)
  }
  return groups
}

export function useGameToasts({
  events,
  myTeamId,
  myPlayerId,
  players,
  presence,
  myTeamLandmarks,
  ready,
  liveOnly = false,
  t,
}: UseGameToastsParams): {
  toasts: GameToast[]
  dismiss: (id: string) => void
} {
  const [toasts, setToasts] = useState<GameToast[]>([])
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  // Stable push that auto-expires. seq ref guarantees unique ids.
  const seqRef = useRef(0)
  const pushRef = useRef<(text: string, tone: ToastTone) => void>(() => {})
  pushRef.current = (text: string, tone: ToastTone) => {
    const id = `t${seqRef.current++}`
    setToasts((prev) => [...prev, { id, text, tone }].slice(-MAX_VISIBLE))
    const timer = setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id))
      timersRef.current.delete(id)
    }, TOAST_TTL_MS)
    timersRef.current.set(id, timer)
  }

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  // --- event-driven toasts ---------------------------------------------------
  // Seed once the snapshot has loaded (ready), capturing every event known at
  // that moment as history. Only events that arrive AFTER seeding get toasted.
  const processedRef = useRef<Set<string>>(new Set())
  const seededRef = useRef(liveOnly)
  useEffect(() => {
    if (!ready) return
    if (!seededRef.current) {
      for (const e of events) processedRef.current.add(e.id)
      seededRef.current = true
      return
    }
    for (const e of events) {
      if (processedRef.current.has(e.id)) continue
      processedRef.current.add(e.id)
      handleEvent(e)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, ready, myTeamId, myPlayerId])

  function handleEvent(e: GameEvent) {
    const p = e.payload as Record<string, unknown>

    // NOTE: flag_found, tag and placed_curse_triggered are handled by
    // useGameMoments (the animated big-moment overlay), not here.

    // A tag stripped the flag from a carrier (finding P2, migration 0053).
    //
    // 0053's own rationale was that the event exists "so the client can tell the
    // player their run ended, rather than silently discovering it at the home
    // base" — but nothing consumed it, so that was exactly what happened: the
    // carrier walked all the way home and simply found that nothing happened.
    //
    // Handled here rather than in useGameMoments because the `tag` event already
    // drives the big-moment overlay; this adds the one fact the tag alone does
    // not convey — that the flag went with it. Both teams are told, because it
    // changes what each of them should do next.
    if (e.type === 'flag_carrier_stripped') {
      const strippedTeam = typeof p.team_id === 'string' ? p.team_id : null
      const victim =
        players.find((pl) => pl.id === p.player_id)?.display_name ?? 'Teammate'
      if (strippedTeam === myTeamId) {
        // The losing side: the run is over and someone must photograph it again.
        pushRef.current(
          p.player_id === myPlayerId
            ? t('toast.you_lost_the_flag')
            : t('toast.teammate_lost_the_flag', { player: victim }),
          'alert',
        )
      } else {
        // The defending side: the interception worked.
        pushRef.current(t('toast.we_stripped_the_flag'), 'alert')
      }
      return
    }

    // A challenge photo submitted by the enemy needs MY team to review it (D14).
    if (e.type === 'challenge_submitted') {
      const reviewing =
        typeof p.reviewing_team_id === 'string' ? p.reviewing_team_id : null
      if (reviewing === myTeamId) {
        pushRef.current(t('challenge.review_toast'), 'alert')
      }
      return
    }

    const ref = typeof p.landmark_ref === 'string' ? p.landmark_ref : null
    if (!ref) return
    const name = landmarkName(ref)
    const attackerTeam = typeof p.team_id === 'string' ? p.team_id : null
    const iAmAttacker = attackerTeam != null && attackerTeam === myTeamId

    if (e.type === 'flag_attempt_started') {
      const defendingTeam =
        typeof p.defending_team_id === 'string' ? p.defending_team_id : null
      if (defendingTeam === myTeamId) {
        pushRef.current(t('toast.defender_attempt_start', { name }), 'alert')
      } else if (iAmAttacker && e.actor_player_id !== myPlayerId) {
        const player =
          players.find((pl) => pl.id === e.actor_player_id)?.display_name ??
          'Teammate'
        pushRef.current(
          t('toast.teammate_attempt_start', { player, name }),
          'info',
        )
      }
      return
    }

    if (e.type === 'flag_attempt') {
      const result = typeof p.result === 'string' ? p.result : null
      if (result !== 'decoy' && result !== 'empty') return // 'real' → flag_found
      if (iAmAttacker) {
        if (e.actor_player_id !== myPlayerId) {
          pushRef.current(
            result === 'decoy'
              ? t('toast.teammate_hit_decoy', { name, c: DECOY_COIN_PENALTY })
              : t('toast.teammate_attempt_failed', { name }),
            result === 'decoy' ? 'warn' : 'info',
          )
        }
      } else {
        pushRef.current(t('toast.defender_failed', { name }), 'info')
      }
    }
  }

  // --- enemy-proximity ping --------------------------------------------------
  // Fire once when an enemy enters any of my defense zones; reset on exit so a
  // re-entry pings again.
  const groups = useMemo(() => zoneGroups(myTeamLandmarks), [myTeamLandmarks])
  const enemiesInZoneRef = useRef(new Map<string, string>())
  useEffect(() => {
    if (!ready || !myTeamId || myTeamLandmarks.length === 0) return
    // Absence alone isn't an exit. Remember only group IDs, not positions.
    const inside = enemiesInZoneRef.current
    for (const entry of Object.values(presence)) {
      if (!entry || entry.team_id === myTeamId || !isPositionFresh(entry.updated_at, Date.now())) continue
      let nearestRef: string | null = null
      let nearestDist = Infinity
      for (const lm of myTeamLandmarks) {
        const d = haversineMeters(
          { lat: entry.lat, lng: entry.lng },
          { lat: lm.lat, lng: lm.lng },
        )
        if (d < nearestDist) {
          nearestDist = d
          nearestRef = lm.ref
        }
      }
      if (nearestRef != null && nearestDist <= DEFENSE_ZONE_RADIUS_M) {
        const group = groups.get(nearestRef)
        if (group && inside.get(entry.player_id) !== group) {
          inside.set(entry.player_id, group)
          pushRef.current(
            t('toast.enemy_near', { name: landmarkName(nearestRef) }),
            'warn',
          )
        }
      } else inside.delete(entry.player_id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, presence, myTeamId, myTeamLandmarks, groups])

  function dismiss(id: string) {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((x) => x.id !== id))
  }

  return { toasts, dismiss }
}
