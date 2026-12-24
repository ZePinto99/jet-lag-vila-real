/** @jest-environment node */
import { GET } from '@/app/api/games/active/route'
import { POST as JOIN } from '@/app/api/games/[id]/join/route'
import { createAdminClient } from '@/lib/supabase/admin'

type Row = Record<string, unknown>

function mockActiveDb({
  myPlayers,
  teams,
  games,
  allPlayers,
}: {
  myPlayers: Row[]
  teams: Row[]
  games: Row[]
  allPlayers: Row[]
}) {
  let playersCall = 0
  let teamsCall = 0

  const from = jest.fn((table: string) => {
    if (table === 'players') {
      const idx = playersCall++
      return {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockResolvedValue({ data: idx === 0 ? myPlayers : allPlayers, error: null }),
        in: jest.fn().mockResolvedValue({ data: allPlayers, error: null }),
      }
    }
    if (table === 'teams') {
      const idx = teamsCall++
      return {
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({
          data: idx === 0 ? teams.filter((t) => myPlayers.some((p) => p.team_id === t.id)) : teams,
          error: null,
        }),
      }
    }
    if (table === 'games') {
      const activeStatuses = new Set(['lobby', 'setup', 'live', 'flag_found', 'paused'])
      return {
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockReturnValue({
          in: jest.fn().mockResolvedValue({
            data: games.filter((g) => activeStatuses.has(String(g.status))),
            error: null,
          }),
        }),
      }
    }
    throw new Error(`unexpected table ${table}`)
  })

  jest.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>)
  return { from }
}

describe('GET /api/games/active', () => {
  it('rejects missing device_id with 400', async () => {
    const res = await GET(new Request('https://example.test/api/games/active'))
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'invalid_body' })
  })

  it('returns empty list when this device is not enrolled in any game', async () => {
    mockActiveDb({ myPlayers: [], teams: [], games: [], allPlayers: [] })
    const res = await GET(new Request('https://example.test/api/games/active?device_id=dev-1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toMatch(/no-store/i)
    expect(await res.json()).toEqual({ games: [] })
  })

  it('returns only ongoing games ordered by phase urgency then recency with roster counts', async () => {
    mockActiveDb({
      myPlayers: [
        { id: 'p-lobby', team_id: 't-lobby-w', display_name: 'Ana', is_host: true },
        { id: 'p-live', team_id: 't-live-e', display_name: 'Ana', is_host: false },
        { id: 'p-flag', team_id: 't-flag-w', display_name: 'Ana', is_host: false },
        { id: 'p-done', team_id: 't-done-w', display_name: 'Ana', is_host: true },
      ],
      teams: [
        { id: 't-lobby-w', game_id: 'g-lobby', side: 'west', name: 'Team West' },
        { id: 't-lobby-e', game_id: 'g-lobby', side: 'east', name: 'Team East' },
        { id: 't-live-w', game_id: 'g-live', side: 'west', name: 'Team West' },
        { id: 't-live-e', game_id: 'g-live', side: 'east', name: 'Team East' },
        { id: 't-flag-w', game_id: 'g-flag', side: 'west', name: 'Team West' },
        { id: 't-flag-e', game_id: 'g-flag', side: 'east', name: 'Team East' },
        { id: 't-done-w', game_id: 'g-done', side: 'west', name: 'Team West' },
      ],
      games: [
        { id: 'g-lobby', code: 'LBBY', status: 'lobby', started_at: null, created_at: '2026-12-24T12:00:00Z' },
        { id: 'g-live', code: 'LIVE', status: 'live', started_at: '2026-12-24T11:30:00Z', created_at: '2026-12-24T11:00:00Z' },
        { id: 'g-flag', code: 'FLAG', status: 'flag_found', started_at: '2026-12-24T10:30:00Z', created_at: '2026-12-24T10:00:00Z' },
        { id: 'g-done', code: 'DONE', status: 'finished', started_at: '2026-12-24T09:00:00Z', created_at: '2026-12-24T08:00:00Z' },
      ],
      allPlayers: [
        { id: 'p-lobby', team_id: 't-lobby-w' },
        { id: 'p-live', team_id: 't-live-e' },
        { id: 'p-live-2', team_id: 't-live-w' },
        { id: 'p-live-3', team_id: 't-live-w' },
        { id: 'p-flag', team_id: 't-flag-w' },
        { id: 'p-flag-2', team_id: 't-flag-e' },
      ],
    })

    const res = await GET(new Request('https://example.test/api/games/active?device_id=dev-1'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.games.map((g: { code: string }) => g.code)).toEqual(['FLAG', 'LIVE', 'LBBY'])
    expect(body.games[1]).toMatchObject({
      id: 'g-live',
      code: 'LIVE',
      status: 'live',
      my_player_name: 'Ana',
      my_team_side: 'east',
      is_host: false,
      player_count: 3,
      west_count: 2,
      east_count: 1,
    })
  })
})

describe('POST /api/games/[id]/join idempotent rejoin', () => {
  function mockJoinDb(status: string, existingPlayers: Row[]) {
    const game = { id: 'g-1', code: 'ABCD', status, config: {}, started_at: null, ended_at: null, created_at: '2026-12-24T10:00:00Z' }
    const teams = [
      { id: 't-w', game_id: 'g-1', side: 'west', name: 'Team West', coins: 100, home_landmark_id: 'a', created_at: '2026-12-24T10:00:00Z' },
      { id: 't-e', game_id: 'g-1', side: 'east', name: 'Team East', coins: 100, home_landmark_id: 'b', created_at: '2026-12-24T10:00:00Z' },
    ]
    const from = jest.fn((table: string) => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnValue(
        table === 'games'
          ? { maybeSingle: jest.fn().mockResolvedValue({ data: game, error: null }) }
          : Promise.resolve({ data: teams, error: null }),
      ),
      in: jest.fn().mockReturnValue({
        order: jest.fn().mockResolvedValue({ data: existingPlayers, error: null }),
      }),
    }))
    jest.mocked(createAdminClient).mockReturnValue({ from, rpc: jest.fn() } as unknown as ReturnType<typeof createAdminClient>)
  }

  it('rejoins an already-enrolled device even after the match has started', async () => {
    const me = { id: 'p-1', team_id: 't-w', display_name: 'Ana', device_id: 'dev-1', role: 'player', ready: true, flag_carrier: false, is_host: true, respawning: false, created_at: '2026-12-24T10:00:00Z' }
    mockJoinDb('live', [me])

    const req = new Request('https://example.test/api/games/g-1/join', {
      method: 'POST',
      body: JSON.stringify({ display_name: 'Ana', device_id: 'dev-1' }),
    })
    const res = await JOIN(req, { params: Promise.resolve({ id: 'g-1' }) })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ me: { id: 'p-1' }, game: { status: 'live' } })
  })

  it('still rejects a new device trying to join a live match with 409', async () => {
    const other = { id: 'p-1', team_id: 't-w', display_name: 'Ana', device_id: 'dev-other', role: 'player', ready: true, flag_carrier: false, is_host: true, respawning: false, created_at: '2026-12-24T10:00:00Z' }
    mockJoinDb('live', [other])

    const req = new Request('https://example.test/api/games/g-1/join', {
      method: 'POST',
      body: JSON.stringify({ display_name: 'Intruder', device_id: 'dev-new' }),
    })
    const res = await JOIN(req, { params: Promise.resolve({ id: 'g-1' }) })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'game_not_in_lobby' })
  })
})
