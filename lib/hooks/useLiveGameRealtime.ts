'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSnapshotRecovery } from './useSnapshotRecovery'
import { apiGet } from '@/lib/api'
import { POSITION_MAX_FUTURE_SKEW_MS } from '@/lib/geo/positionFreshness'
import { getDeviceId } from '@/lib/device'
import { createClient } from '@/lib/supabase/client'
import { useGameStore } from '@/store/gameStore'
import type {
  ActiveCurse,
  Card,
  Game,
  GameEvent,
  LiveStateResponse,
  Player,
  Team,
} from '@/lib/types'

// Subscribes to postgres_changes for the live phase of a given game.
//
// Channel name: live:{gameId}.
// Watches:
//   - games (by id)            → setGame on UPDATE
//   - teams (by game_id)       → upsertTeam (coin counter, home base)
//   - players                  → upsertPlayer, filtered to this game's teams
//                                client-side (respawning, flag_carrier)
//   - events (by game_id)      → appendEvent on INSERT
//   - active_curses (by game_id) → upsert/remove (we filter by myTeamId client-side)
//   - cards (by team_id)       → upsert/remove (only my team's cards)
//
// Supabase only supports a single equality filter per binding. `teams` carries
// game_id so it filters server-side; `players` only carries team_id, so we
// subscribe game-wide and drop rows for other games in the handler. Without the
// teams/players bindings, coin balances and respawn/flag-carrier state went
// stale mid-game (the snapshot is only fetched on mount) — see PLAYTEST_TRIAGE
// P0-1 / P1-1.
export function useLiveGameRealtime(gameId: string | null, myTeamId: string | null) {
  const setGame = useGameStore((s) => s.setGame)
  const upsertTeam = useGameStore((s) => s.upsertTeam)
  const upsertPlayer = useGameStore((s) => s.upsertPlayer)
  const appendEvent = useGameStore((s) => s.appendEvent)
  const upsertActiveCurse = useGameStore((s) => s.upsertActiveCurse)
  const removeActiveCurse = useGameStore((s) => s.removeActiveCurse)
  const upsertCard = useGameStore((s) => s.upsertCard)
  const removeCard = useGameStore((s) => s.removeCard)
  const setLiveSnapshot = useGameStore((s) => s.setLiveSnapshot)
  const startedFor = useRef<string | null>(null)
  const recovering = useRef(true)
  const joinedAt = useRef<number | null>(null)
  const history = useRef(new Set<string>())
  const load = useCallback(async (signal: AbortSignal) => {
    if (!gameId) throw new Error('missing_game')
    startedFor.current = gameId
    const before = useGameStore.getState()
    const snapshot = await apiGet<LiveStateResponse>(
      `/api/games/${gameId}/live-state?device_id=${encodeURIComponent(getDeviceId())}`,
      { signal },
    )
    return { before, snapshot }
  }, [gameId])
  const apply = useCallback(({ before, snapshot }: Awaited<ReturnType<typeof load>>) => {
    // These immutable slices are replaced by setLiveSnapshot. A change during
    // the request means the response could roll back a more recent update.
    // Events merge by ID; GPS, presence and drafts aren't snapshot data.
    const current = useGameStore.getState()
    if (
      current.game !== before.game || current.teams !== before.teams ||
      current.players !== before.players || current.activeCurses !== before.activeCurses ||
      current.myCards !== before.myCards || current.myPlacedCurses !== before.myPlacedCurses ||
      current.myCurseProofs !== before.myCurseProofs
    ) return false
    // Only pre-join history is quiet. The recovery request can also see
    // events committed after subscription but before their INSERT arrives.
    if (recovering.current) {
      // Phone and Postgres clocks can differ. Give a real channel INSERT
      // the same skew allowance as a GPS fix. Snapshots never emit alerts.
      const cutoff = joinedAt.current === null ? null : joinedAt.current - POSITION_MAX_FUTURE_SKEW_MS
      history.current = new Set([...snapshot.recent_events, ...(snapshot.my_flag_attempts ?? [])]
        .filter((event) => cutoff === null || Date.parse(event.created_at) < cutoff)
        .map((event) => event.id))
      recovering.current = false
    }
    setLiveSnapshot(snapshot)
    return true
  }, [setLiveSnapshot])
  const { phase, connection, refresh: reconcile, setSubscribed } = useSnapshotRecovery(load, apply)
  // History is for rendering and adjudication. Only new channel inserts are
  // candidates for toasts, audio and haptics, never a recovered snapshot.
  const [notifications, setNotifications] = useState<GameEvent[]>([])
  const [retryTick, setRetryTick] = useState(0)
  const delivered = useRef(new Set<string>())

  useEffect(() => {
    delivered.current.clear()
    history.current.clear()
    setNotifications([])
  }, [gameId, myTeamId])

  useEffect(() => {
    if (!gameId) return

    const supabase = createClient()
    const channel = supabase.channel(`live:${gameId}`)
    let cancelled = false
    let hasSubscribed = false
    let retryTimer: number | undefined
    joinedAt.current = null
    recovering.current = true
    setSubscribed(false)

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
      (payload) => {
        if (cancelled) return
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          setGame(payload.new as Game)
        }
      },
    )

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'teams', filter: `game_id=eq.${gameId}` },
      (payload) => {
        if (cancelled) return
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          upsertTeam(payload.new as Team)
        }
      },
    )

    // players has no game_id column, so we can't filter server-side. Subscribe
    // game-wide and accept only rows whose team belongs to this game. Reading
    // teams via getState avoids re-subscribing every time the roster changes.
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'players' },
      (payload) => {
        if (cancelled || payload.eventType === 'DELETE') return
        const player = payload.new as Player
        const teamIds = new Set(useGameStore.getState().teams.map((t) => t.id))
        if (!teamIds.has(player.team_id)) return
        upsertPlayer(player)
      },
    )

    channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'events', filter: `game_id=eq.${gameId}` },
      (payload) => {
        const event = payload.new as GameEvent
        if (cancelled || delivered.current.has(event.id)) return
        delivered.current.add(event.id)
        appendEvent(event)
        if (!history.current.has(event.id)) {
          setNotifications((previous) => [...previous.slice(-49), event])
        }
        const eventPayload = event.payload as Record<string, unknown>

        // DELETE payloads from Postgres Changes may contain only the primary
        // key and table filters are unreliable for DELETEs. The append-only
        // event is the durable, game-filtered signal for removing an expired
        // or geofence-completed curse without a refresh.
        if (event.type === 'curse_expired' || event.type === 'curse_completed') {
          if (
            eventPayload.target_team_id === myTeamId &&
            typeof eventPayload.curse_id === 'string'
          ) {
            removeActiveCurse(eventPayload.curse_id)
          }
        }

        // Hardened landmark details and own placed curses are team-private or
        // hidden tables. Re-fetch the scoped snapshot only when the event says
        // the changed state belongs to this client team.
        const hardenChanged = event.type === 'flag_hardened' && eventPayload.team_id === myTeamId
        const ownPlacementChanged =
          (event.type === 'placed_curse_armed' && eventPayload.team_id === myTeamId) ||
          (event.type === 'placed_curse_triggered' && eventPayload.owner_team_id === myTeamId)
        // Pause/resume changes automatic GPS behavior immediately. Reconcile
        // from the durable event as well as the games-row subscription so a
        // missed/coalesced UPDATE cannot leave a client performing actions
        // under the wrong phase.
        const phaseChanged = event.type === 'game_paused' || event.type === 'game_resumed' ||
          event.type === 'flag_carrier_stripped' || event.type === 'flag_found'
        if (hardenChanged || ownPlacementChanged || phaseChanged) void reconcile()
      },
    )

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'active_curses', filter: `game_id=eq.${gameId}` },
      (payload) => {
        if (cancelled) return
        if (payload.eventType === 'DELETE') {
          const old = payload.old as { id?: string }
          if (old.id) removeActiveCurse(old.id)
          return
        }
        const curse = payload.new as ActiveCurse
        // Filter to my team's incoming curses only. The publication broadcasts
        // both teams' rows because Supabase filters allow only one column.
        if (!myTeamId || curse.target_team_id !== myTeamId) return
        upsertActiveCurse(curse)
      },
    )

    if (myTeamId) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'cards', filter: `team_id=eq.${myTeamId}` },
        (payload) => {
          if (cancelled) return
          if (payload.eventType === 'DELETE') {
            const old = payload.old as { id?: string }
            if (old.id) removeCard(old.id)
            return
          }
          const card = payload.new as Card
          if (card.ref === 'intel.surroundings') {
            // The durable DB payload contains a private object_path, while the
            // team-scoped live-state response replaces it with a fresh signed
            // URL. Never overwrite the UI with the raw realtime row.
            void reconcile()
            return
          }
          upsertCard(card)
        },
      )
    }

    channel.subscribe((status) => {
      if (cancelled) return
      joinedAt.current = status === 'SUBSCRIBED' ? Date.now() : null
      setSubscribed(status === 'SUBSCRIBED')
      if (status !== 'SUBSCRIBED') {
        recovering.current = true
        // Phoenix retries transient errors, but removes closed channels.
        if (status === 'CLOSED') {
          cancelled = true
          retryTimer = window.setTimeout(() => setRetryTick((tick) => tick + 1), 2000)
        }
        return
      }
      // Live starts its initial load independently. A late first join needs
      // the same trailing read as a rejoin, even if HTTP already succeeded.
      if (hasSubscribed || startedFor.current === gameId) void reconcile()
      hasSubscribed = true
    })

    return () => {
      cancelled = true
      window.clearTimeout(retryTimer)
      supabase.removeChannel(channel)
    }
  }, [
    gameId,
    myTeamId,
    retryTick,
    setGame,
    upsertTeam,
    upsertPlayer,
    appendEvent,
    upsertActiveCurse,
    removeActiveCurse,
    upsertCard,
    removeCard,
    reconcile,
    setSubscribed,
  ])
  return { phase, connection, refresh: reconcile, notifications }
}
