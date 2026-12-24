/** @jest-environment node */
import { GET } from '@/app/api/games/[id]/live-state/route'
import { createAdminClient } from '@/lib/supabase/admin'
import { useGameStore } from '@/store/gameStore'

it('recovers team discoveries older than the 50-event feed without replaying or duplicating them', async () => {
  const game = { id: 'game-1', status: 'live' }
  const team = { id: 'west' }
  const player = { id: 'ally', team_id: team.id, device_id: 'test-device' }
  const attempt = {
    id: 'old',
    game_id: game.id,
    actor_player_id: 'ally',
    created_at: '2026-06-18T11:57:00Z',
    type: 'flag_attempt',
    payload: { landmark_ref: 'a', team_id: 'west', result: 'empty' },
  }
  const newer = {
    ...attempt,
    id: 'recent',
    created_at: '2026-06-18T12:00:00Z',
    payload: { ...attempt.payload, landmark_ref: 'b' },
  }
  const feed = [
    newer,
    ...Array.from({ length: 49 }, (_, id) => ({
      ...newer,
      id: String(id),
      type: 'time_tick',
      payload: {},
    })),
  ]
  const filters = jest.fn().mockReturnThis()
  const from = (table: string) => ({
    data:
      table === 'teams'
        ? [team, { id: 'east' }]
        : table === 'players'
          ? [player]
          : table === 'events'
            ? [newer, attempt]
            : [],
    select: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    eq: table === 'events' ? filters : jest.fn().mockReturnThis(),
    maybeSingle: () => ({ data: game }),
    order: jest.fn().mockReturnThis(),
    limit: () => ({ data: feed }),
  })
  jest.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>)
  const res = await GET(new Request('https://example.test/live-state?device_id=test-device'), {
    params: Promise.resolve({ id: game.id }),
  })
  const snapshot = await res.json()
  expect(snapshot.recent_events).toHaveLength(50)
  useGameStore.getState().setLiveSnapshot(snapshot)
  expect(useGameStore.getState().events.filter((e) => e.type === 'flag_attempt')).toEqual([attempt, newer])
  expect(filters.mock.calls).toEqual(
    expect.arrayContaining([
      ['type', 'flag_attempt'],
      ['game_id', game.id],
      ['payload->>team_id', 'west'],
    ]),
  )
})
