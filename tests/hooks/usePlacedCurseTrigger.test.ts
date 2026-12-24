import { act, renderHook, waitFor } from '@testing-library/react'
import { usePlacedCurseTrigger } from '@/lib/hooks/usePlacedCurseTrigger'

const gps = { lat: 41.295, lng: -7.746, accuracy: 5, updated_at: 1000 }
const enemyLandmarks = [{ id: 'enemy', ref: 'enemy.zone', lat: 41.295, lng: -7.746, team_id: 'east' }]

describe('usePlacedCurseTrigger', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(4000)
    window.localStorage.setItem('device_id', 'device-1')
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ triggered_curse_refs: [] }), { status: 200 }))
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each(['stale_position', 'lost_response'])(
    'only retries a definitively stale entry: %s',
    async (error) => {
      const post = jest.mocked(global.fetch)
      if (error === 'stale_position') {
        post.mockResolvedValueOnce(new Response(JSON.stringify({ error }), { status: 409 }))
      } else {
        post.mockRejectedValueOnce(new Error('lost_response'))
      }
      const { rerender } = renderHook(
        (fix: typeof gps | null) => usePlacedCurseTrigger('game-1', 'player-1', fix, enemyLandmarks, true),
        { initialProps: gps as typeof gps | null },
      )
      await act(async () => {})
      rerender({ ...gps })
      expect(post).toHaveBeenCalledTimes(1)
      rerender(null)
      rerender({ ...gps, updated_at: 2000 })
      rerender({ ...gps, updated_at: 3000 })
      expect(post).toHaveBeenCalledTimes(error === 'stale_position' ? 2 : 1)
    },
  )

  it('retains a rejected entry while crossing a second zone that also rejected the fix', async () => {
    const zones = [...enemyLandmarks, { ...enemyLandmarks[0], ref: 'enemy.two', lat: 41.2975 }]
    const stale = () => new Response(JSON.stringify({ error: 'stale_position' }), { status: 409 })
    jest.mocked(global.fetch).mockResolvedValueOnce(stale()).mockResolvedValueOnce(stale())
    const { rerender } = renderHook((fix) => usePlacedCurseTrigger('game-1', 'player-1', fix, zones, true), {
      initialProps: gps,
    })
    await act(async () => {})
    rerender({ ...gps, lat: 41.2962, updated_at: 2000 })
    await act(async () => {})
    rerender({ ...gps, updated_at: 3000 })
    rerender({ ...gps, updated_at: 4000 })
    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it.each([200, 409])('waits for the first overlapping request to settle (%s) before retrying', async (status) => {
    const zones = [...enemyLandmarks, { ...enemyLandmarks[0], ref: 'enemy.two', lat: 41.2975 }]
    const first = Promise.withResolvers<Response>()
    const stale = () => new Response(JSON.stringify({ error: 'stale_position' }), { status: 409 })
    jest.mocked(global.fetch).mockReturnValueOnce(first.promise).mockResolvedValueOnce(stale())
    const { rerender } = renderHook((fix) => usePlacedCurseTrigger('game-1', 'player-1', fix, zones, true), {
      initialProps: gps,
    })
    rerender({ ...gps, lat: 41.2962, updated_at: 2000 })
    await act(async () => {})
    rerender({ ...gps, updated_at: 3000 })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    await act(async () => first.resolve(status === 409 ? stale() : new Response('{}')))
    expect(global.fetch).toHaveBeenCalledTimes(status === 409 ? 3 : 2)
  })

  it('ignores stale entry and exit fixes in overlapping zones and resets on player change', () => {
    const overlap = [...enemyLandmarks, { ...enemyLandmarks[0], ref: 'enemy.two', lat: 41.296 }]
    const stale = { ...gps, updated_at: -40000 }
    const { rerender } = renderHook(
      ({ fix, player }) => usePlacedCurseTrigger('game-1', player, fix, overlap, true),
      { initialProps: { fix: stale, player: 'player-1' } },
    )
    expect(global.fetch).not.toHaveBeenCalled()
    rerender({ fix: gps, player: 'player-1' })
    rerender({ fix: { ...stale, lat: 41.3 }, player: 'player-1' })
    rerender({ fix: gps, player: 'player-1' })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    rerender({ fix: gps, player: 'player-2' })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('posts once per entry and retries after leaving and re-entering', async () => {
    // RULEBOOK placed-curses extension: hidden curse triggers on enemy zone entry.
    const { rerender } = renderHook(
      ({ myGps }) => usePlacedCurseTrigger('game-1', 'player-1', myGps, enemyLandmarks, true),
      { initialProps: { myGps: null as typeof gps | null } },
    )

    rerender({ myGps: gps })

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/games/game-1/trigger-placed-curse',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          device_id: 'device-1',
          player_id: 'player-1',
          pos: gps,
        }),
      }),
    )

    rerender({ myGps: { ...gps, updated_at: 2000 } })
    rerender({ myGps: null })
    rerender({ myGps: { ...gps, updated_at: 2500 } })
    expect(global.fetch).toHaveBeenCalledTimes(1)

    rerender({
      myGps: { ...gps, lat: 41.3, lng: -7.75, updated_at: 3000 },
    })
    rerender({ myGps: { ...gps, updated_at: 4000 } })

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
  })
})
