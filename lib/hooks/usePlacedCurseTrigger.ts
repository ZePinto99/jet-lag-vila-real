'use client'

// usePlacedCurseTrigger (PLAYTEST_TRIAGE P2-2) — when the local player enters an
// enemy candidate's defense zone, POST /trigger-placed-curse so the server can
// fire any hidden placement armed there. Fires once per zone entry (resets when
// the player leaves), so we don't spam the endpoint while loitering. The player
// doesn't know whether a trap exists — the server decides and stays silent if
// not.

import { useEffect, useReducer, useRef } from 'react'
import { apiPost } from '@/lib/api'
import { getDeviceId } from '@/lib/device'
import { haversineMeters } from '@/lib/geo/haversine'
import { isPositionFresh } from '@/lib/geo/positionFreshness'
import { DEFENSE_ZONE_RADIUS_M } from '@/lib/geo/zones'
import type { EnemyLandmark, GpsPosition } from '@/lib/types'

type ZoneEntry = { pending: number; lastFix: number; settled: boolean }

export function usePlacedCurseTrigger(
  gameId: string | null,
  myPlayerId: string | null,
  myGps: GpsPosition | null,
  enemyLandmarks: EnemyLandmark[],
  active: boolean,
): void {
  const insideRef = useRef(new Map<string, ZoneEntry>())
  const owner = useRef({ gameId, myPlayerId })
  const [retry, recheck] = useReducer((value: number) => value + 1, 0)

  useEffect(() => {
    if (owner.current.gameId !== gameId || owner.current.myPlayerId !== myPlayerId) {
      insideRef.current.clear()
      owner.current = { gameId, myPlayerId }
    }
    // Losing GPS (or temporarily pausing) isn't evidence of leaving. Keep
    // zone membership until another fix confirms an exit.
    if (!active || !gameId || !myPlayerId || !myGps || !enemyLandmarks.length) return
    if (!isPositionFresh(myGps.updated_at, Date.now())) return
    const stillInside = new Map<string, ZoneEntry>()
    for (const lm of enemyLandmarks) {
      const d = haversineMeters(
        { lat: myGps.lat, lng: myGps.lng },
        { lat: lm.lat, lng: lm.lng },
      )
      if (d <= DEFENSE_ZONE_RADIUS_M) {
        stillInside.set(lm.ref, insideRef.current.get(lm.ref) ?? {
          pending: 0, lastFix: -Infinity, settled: false,
        })
      }
    }
    insideRef.current = stillInside

    // One POST covers every overlapping zone. A zone is retryable only if
    // *all* requests covering this entry were rejected before adjudication.
    const covered = [...stillInside.values()].filter((zone) => !zone.settled)
    if (!covered.some((zone) => zone.pending === 0 && myGps.updated_at > zone.lastFix)) return
    for (const zone of covered) {
      zone.pending++
      zone.lastFix = myGps.updated_at
    }
    function finish(stale: boolean) {
      for (const zone of covered) {
        zone.pending--
        // Ambiguous failures may have consumed a trap. Never replay them.
        if (!stale) zone.settled = true
      }
      if (stale) recheck()
    }
    apiPost(`/api/games/${gameId}/trigger-placed-curse`, {
      device_id: getDeviceId(),
      player_id: myPlayerId,
      pos: myGps,
    }).then(
      () => finish(false),
      (error: unknown) => finish(error instanceof Error && error.message === 'stale_position'),
    )
  }, [gameId, myPlayerId, myGps, enemyLandmarks, active, retry])
}
