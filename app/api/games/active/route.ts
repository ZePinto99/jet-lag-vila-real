import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import type {
  ActiveGameStatus,
  ActiveGameSummary,
  ActiveGamesResponse,
  TeamSide,
} from '@/lib/types'

const QuerySchema = z.object({
  device_id: z.string().min(1).max(128),
})

const ACTIVE_STATUSES: ActiveGameStatus[] = [
  'lobby',
  'setup',
  'live',
  'flag_found',
  'paused',
]

const STATUS_PRIORITY: Record<ActiveGameStatus, number> = {
  flag_found: 0,
  live: 1,
  paused: 2,
  setup: 3,
  lobby: 4,
}

const MAX_GAMES = 20

interface PlayerIdentityRow {
  id: string
  team_id: string
  display_name: string
  is_host: boolean
}

interface TeamSummaryRow {
  id: string
  game_id: string
  side: TeamSide
  name: string
}

interface GameSummaryRow {
  id: string
  code: string
  status: ActiveGameStatus
  started_at: string | null
  created_at: string
}

interface RosterPlayerRow {
  id: string
  team_id: string
}

function noStoreJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const parsed = QuerySchema.safeParse({
    device_id: url.searchParams.get('device_id') ?? undefined,
  })
  if (!parsed.success) {
    return noStoreJson(
      { error: 'invalid_body', details: parsed.error.issues },
      400,
    )
  }
  const { device_id } = parsed.data
  const supabase = createAdminClient()

  // 1. Find all player enrollments belonging to this device.
  const { data: myPlayersData, error: myPlayersError } = await supabase
    .from('players')
    .select('id, team_id, display_name, is_host')
    .eq('device_id', device_id)

  if (myPlayersError) {
    return noStoreJson(
      { error: 'player_lookup_failed', details: myPlayersError.message },
      500,
    )
  }
  const myPlayers = (myPlayersData ?? []) as PlayerIdentityRow[]
  if (myPlayers.length === 0) {
    return noStoreJson({ games: [] } satisfies ActiveGamesResponse)
  }

  // 2. Resolve which teams (and thus games) those player rows belong to.
  const myTeamIds = Array.from(new Set(myPlayers.map((p) => p.team_id)))
  const { data: myTeamsData, error: myTeamsError } = await supabase
    .from('teams')
    .select('id, game_id, side, name')
    .in('id', myTeamIds)

  if (myTeamsError) {
    return noStoreJson(
      { error: 'team_lookup_failed', details: myTeamsError.message },
      500,
    )
  }
  const myTeams = (myTeamsData ?? []) as TeamSummaryRow[]
  if (myTeams.length === 0) {
    return noStoreJson({ games: [] } satisfies ActiveGamesResponse)
  }
  const myTeamById = new Map(myTeams.map((t) => [t.id, t]))
  const candidateGameIds = Array.from(new Set(myTeams.map((t) => t.game_id)))

  // 3. Keep only ongoing (non-finished) games.
  const { data: gamesData, error: gamesError } = await supabase
    .from('games')
    .select('id, code, status, started_at, created_at')
    .in('id', candidateGameIds)
    .in('status', ACTIVE_STATUSES)

  if (gamesError) {
    return noStoreJson(
      { error: 'game_lookup_failed', details: gamesError.message },
      500,
    )
  }
  const activeGames = (gamesData ?? []) as GameSummaryRow[]
  if (activeGames.length === 0) {
    return noStoreJson({ games: [] } satisfies ActiveGamesResponse)
  }
  const activeGameIds = activeGames.map((g) => g.id)

  // 4. Load team + player counts across those active games so each card shows
  //    up-to-date roster context without leaking private match state.
  const { data: allTeamsData, error: allTeamsError } = await supabase
    .from('teams')
    .select('id, game_id, side, name')
    .in('game_id', activeGameIds)

  if (allTeamsError) {
    return noStoreJson(
      { error: 'team_lookup_failed', details: allTeamsError.message },
      500,
    )
  }
  const allTeams = (allTeamsData ?? []) as TeamSummaryRow[]
  const allTeamIds = allTeams.map((t) => t.id)
  const teamToGameSide = new Map(allTeams.map((t) => [t.id, { gameId: t.game_id, side: t.side }]))

  let rosterPlayers: RosterPlayerRow[] = []
  if (allTeamIds.length > 0) {
    const { data: rosterData, error: rosterError } = await supabase
      .from('players')
      .select('id, team_id')
      .in('team_id', allTeamIds)

    if (rosterError) {
      return noStoreJson(
        { error: 'player_lookup_failed', details: rosterError.message },
        500,
      )
    }
    rosterPlayers = (rosterData ?? []) as RosterPlayerRow[]
  }

  const countsByGame = new Map<string, { west: number; east: number }>()
  for (const player of rosterPlayers) {
    const info = teamToGameSide.get(player.team_id)
    if (!info) continue
    const counts = countsByGame.get(info.gameId) ?? { west: 0, east: 0 }
    if (info.side === 'west') counts.west += 1
    else counts.east += 1
    countsByGame.set(info.gameId, counts)
  }

  const myIdentityByGame = new Map<string, { player: PlayerIdentityRow; team: TeamSummaryRow }>()
  for (const player of myPlayers) {
    const team = myTeamById.get(player.team_id)
    if (!team) continue
    if (!myIdentityByGame.has(team.game_id)) {
      myIdentityByGame.set(team.game_id, { player, team })
    }
  }

  const summaries: ActiveGameSummary[] = []
  for (const game of activeGames) {
    const identity = myIdentityByGame.get(game.id)
    if (!identity) continue
    const counts = countsByGame.get(game.id) ?? { west: 0, east: 0 }
    summaries.push({
      id: game.id,
      code: game.code,
      status: game.status,
      my_player_name: identity.player.display_name,
      my_team_side: identity.team.side,
      my_team_name: identity.team.name,
      is_host: identity.player.is_host,
      player_count: counts.west + counts.east,
      west_count: counts.west,
      east_count: counts.east,
      started_at: game.started_at,
      created_at: game.created_at,
    })
  }

  summaries.sort((a, b) => {
    const priorityDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]
    if (priorityDiff !== 0) return priorityDiff
    const aTime = Date.parse(a.started_at ?? a.created_at) || 0
    const bTime = Date.parse(b.started_at ?? b.created_at) || 0
    return bTime - aTime
  })

  return noStoreJson({
    games: summaries.slice(0, MAX_GAMES),
  } satisfies ActiveGamesResponse)
}
