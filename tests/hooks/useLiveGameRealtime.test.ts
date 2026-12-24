import { act, renderHook, waitFor } from '@testing-library/react'
import { useLiveGameRealtime } from '@/lib/hooks/useLiveGameRealtime'
import { useGameStore } from '@/store/gameStore'
import {
  makeCard,
  makeCurse,
  makeEvent,
  makeGame,
  makeLandmark,
  makePlayer,
  makeTeam,
  mockRealtimeChannel,
  mockSupabaseClient,
} from '../test-utils'

function emitTable(
  channel: {
    callbacks: Array<{
      filter: Record<string, unknown>
      callback: (payload: unknown) => void
    }>
  },
  table: string,
  payload: unknown,
) {
  const callback = channel.callbacks.find((entry) => entry.filter.table === table)
  if (!callback) throw new Error(`No realtime callback for table ${table}`)
  act(() => { callback.callback(payload) })
}

describe('useLiveGameRealtime', () => {
  it('ends the carrier run on a strip even with no player update or working refresh', async () => {
    const client = mockSupabaseClient()
    const carrier = makePlayer({ flag_carrier: true })
    useGameStore.setState({ game: makeGame({ status: 'flag_found' }), players: [carrier], me: carrier })
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'))
    renderHook(() => useLiveGameRealtime('game-1', carrier.team_id))
    const channel = client.channel.mock.results[0].value
    await act(async () => emitTable(channel, 'events', {
      eventType: 'INSERT', new: makeEvent({ type: 'flag_carrier_stripped', payload: { player_id: carrier.id } }),
    }))
    expect(useGameStore.getState().me?.flag_carrier).toBe(false)
    expect(useGameStore.getState().players[0].flag_carrier).toBe(false)
  })

  it('notifies once for a live attempt committed during the rejoin read, not older history', async () => {
    const client = mockSupabaseClient()
    const past = makeEvent({ id: 'past', type: 'tag', created_at: new Date(Date.now() - 60000).toISOString() })
    const discovery = makeEvent({ id: 'older', type: 'flag_attempt', created_at: past.created_at })
    // The phone clock is five seconds ahead of the database.
    const fresh = makeEvent({ id: 'new', type: 'flag_attempt_started', created_at: new Date(Date.now() - 4000).toISOString() })
    const snapshot = (recent_events: typeof past[]) => new Response(JSON.stringify({
      game: makeGame(), teams: [], players: [], my_team_landmarks: [], enemy_landmarks: [],
      active_curses: [], my_cards: [], recent_events, my_flag_attempts: [discovery],
    }))
    global.fetch = jest.fn().mockResolvedValueOnce(snapshot([])).mockResolvedValueOnce(snapshot([past, fresh]))
    const { result } = renderHook(() => useLiveGameRealtime('game-1', 'west'))
    const channel = client.channel.mock.results[0].value
    const status = channel.subscribe.mock.calls[0][0]
    await act(async () => result.current.refresh())
    await act(async () => { status('CHANNEL_ERROR'); status('SUBSCRIBED') })
    for (const event of [discovery, past, fresh, fresh]) emitTable(channel, 'events', { eventType: 'INSERT', new: event })
    expect(result.current.notifications).toEqual([fresh])
  })

  it('replaces a terminally closed channel and ignores late writes from the old one', async () => {
    jest.useFakeTimers()
    try {
      const client = mockSupabaseClient()
      global.fetch = jest.fn(async () => new Response(JSON.stringify({
        game: makeGame(), teams: [], players: [], my_team_landmarks: [], enemy_landmarks: [],
        active_curses: [], my_cards: [], recent_events: [],
      })))
      const { result } = renderHook(() => useLiveGameRealtime('game-1', 'west'))
      await act(async () => result.current.refresh())
      const old = client.channel.mock.results[0].value
      act(() => old.subscribe.mock.calls[0][0]('CLOSED'))
      expect(result.current.connection).toBe('reconnecting')
      await act(async () => { jest.advanceTimersByTime(2000) })
      expect(client.channel).toHaveBeenCalledTimes(2)
      expect(result.current.connection).toBe('online')
      emitTable(old, 'games', { eventType: 'UPDATE', new: makeGame({ status: 'finished' }) })
      expect(useGameStore.getState().game?.status).not.toBe('finished')
      const channel = client.channel.mock.results[1].value
      emitTable(channel, 'events', { eventType: 'INSERT', new: makeEvent({ id: 'after-rejoin' }) })
      expect(result.current.notifications[0].id).toBe('after-rejoin')
    } finally {
      jest.useRealTimers()
    }
  })

  it('delivers channel effects once even when a routine poll saw the event first', async () => {
    const client = mockSupabaseClient()
    const start = makeEvent({ id: 'start', type: 'flag_attempt_started' })
    const pause = makeEvent({ id: 'pause', type: 'game_paused' })
    const snapshot = (recent_events: typeof start[], paused = false) => new Response(JSON.stringify({
      game: makeGame({ status: paused ? 'paused' : 'live' }), teams: [], players: [],
      my_team_landmarks: [], enemy_landmarks: [], active_curses: [], my_cards: [], recent_events,
    }))
    global.fetch = jest.fn().mockResolvedValueOnce(snapshot([]))
      .mockResolvedValueOnce(snapshot([start, pause]))
      .mockResolvedValueOnce(snapshot([start, pause], true))
    const { result } = renderHook(() => useLiveGameRealtime('game-1', 'west'))
    const channel = client.channel.mock.results[0].value
    await act(async () => result.current.refresh())
    await act(async () => result.current.refresh())
    expect(result.current.notifications).toEqual([])
    for (const event of [start, start, pause, pause]) {
      emitTable(channel, 'events', { eventType: 'INSERT', new: event })
    }
    expect(result.current.notifications).toEqual([start, pause])
    await waitFor(() => expect(useGameStore.getState().game?.status).toBe('paused'))
    expect(global.fetch).toHaveBeenCalledTimes(3)
    expect(useGameStore.getState().events).toHaveLength(2)
  })

  it('stays reconnecting until a snapshot started after the first join or rejoin succeeds', async () => {
    const channel = mockRealtimeChannel()
    channel.subscribe.mockImplementation(() => channel)
    mockSupabaseClient({ channel: jest.fn(() => channel) })
    const snapshot = () => new Response(JSON.stringify({
      game: makeGame(), teams: [], players: [], my_team_landmarks: [], enemy_landmarks: [],
      active_curses: [], my_cards: [], recent_events: [],
    }))
    let finish!: (value: Response) => void
    global.fetch = jest.fn().mockResolvedValueOnce(snapshot())
      .mockImplementation(() => new Promise<Response>((resolve) => { finish = resolve }))
    const { result } = renderHook(() => useLiveGameRealtime('game-1', 'west'))
    await act(async () => result.current.refresh())
    const status = channel.subscribe.mock.calls[0][0]
    if (!status) throw new Error('missing subscription callback')
    for (const count of [2, 3]) {
      act(() => status('SUBSCRIBED'))
      expect(result.current.connection).toBe('reconnecting')
      expect(global.fetch).toHaveBeenCalledTimes(count)
      await act(async () => finish(snapshot()))
      expect(result.current.connection).toBe('online')
      act(() => status('CHANNEL_ERROR'))
    }
  })

  it('discards a delayed reconnect response after newer realtime changes and retries once', async () => {
    const client = mockSupabaseClient()
    const snapshot = (coins: number, respawning: boolean) => new Response(JSON.stringify({
      game: makeGame(), teams: [makeTeam({ id: 'west', coins })],
      players: [makePlayer({ team_id: 'west', respawning })],
      my_team_landmarks: [], enemy_landmarks: [], active_curses: [], my_cards: [], recent_events: [],
    }))
    let finishSlowRead!: (res: Response) => void
    let finishRetry!: (res: Response) => void
    global.fetch = jest.fn()
      .mockResolvedValueOnce(snapshot(100, false))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finishSlowRead = resolve }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finishRetry = resolve }))
    const { result } = renderHook(() => useLiveGameRealtime('game-1', 'west'))
    const channel = client.channel.mock.results[0].value
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.phase).toBe('ready'))
    act(() => { window.dispatchEvent(new Event('online')) })
    emitTable(channel, 'teams', { eventType: 'UPDATE', new: makeTeam({ id: 'west', coins: 75 }) })
    emitTable(channel, 'players', {
      eventType: 'UPDATE', new: makePlayer({ team_id: 'west', respawning: true }),
    })
    await act(async () => finishSlowRead(snapshot(100, false)))
    expect(useGameStore.getState().teams[0].coins).toBe(75)
    expect(useGameStore.getState().players[0].respawning).toBe(true)
    expect(result.current.connection).toBe('reconnecting')
    expect(global.fetch).toHaveBeenCalledTimes(3)
    await act(async () => finishRetry(snapshot(70, true)))
    expect(useGameStore.getState().teams[0].coins).toBe(70)
    expect(result.current.connection).toBe('online')
  })

  it('retries an initial failure, reconciles on reconnect and never announces recovered history', async () => {
    const client = mockSupabaseClient()
    const history = makeEvent({ id: 'history', type: 'tag' })
    const snapshot = (coins: number) => new Response(JSON.stringify({
      game: makeGame(), teams: [makeTeam({ coins })], players: [makePlayer()],
      my_team_landmarks: [], enemy_landmarks: [], active_curses: [], my_cards: [],
      recent_events: coins === 80 ? [history] : [],
    }))
    global.fetch = jest.fn()
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce(snapshot(100))
      .mockResolvedValueOnce(snapshot(80))
    const { result } = renderHook(() => useLiveGameRealtime('game-1', 'team-west'))
    const channel = client.channel.mock.results[0].value
    const status = channel.subscribe.mock.calls[0][0]
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.phase).toBe('error'))
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.connection).toBe('online'))
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => { window.dispatchEvent(new Event('offline')) })
    expect(result.current.connection).toBe('offline')
    act(() => status('CHANNEL_ERROR'))
    act(() => status('SUBSCRIBED'))
    expect(result.current.connection).toBe('offline')
    online.mockReturnValue(true)
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(result.current.connection).toBe('reconnecting')
    await waitFor(() => expect(useGameStore.getState().teams[0].coins).toBe(80))
    expect(useGameStore.getState().events).toEqual([history])
    expect(result.current.notifications).toEqual([])
    const fresh = makeEvent({ id: 'new', type: 'flag_attempt' })
    act(() => {
      for (const event of [history, fresh, fresh]) {
        emitTable(channel, 'events', { eventType: 'INSERT', new: event })
      }
    })
    expect(result.current.notifications).toEqual([fresh])
  })

  it('subscribes to live game tables and mutates the Zustand store', () => {
    const west = makeTeam({ id: 'west' })
    const east = makeTeam({ id: 'east', side: 'east' })
    useGameStore.setState({ teams: [west, east] })
    const client = mockSupabaseClient()

    renderHook(() => useLiveGameRealtime('game-1', west.id))

    expect(client.channel).toHaveBeenCalledWith('live:game-1')
    const channel = client.channel.mock.results[0].value
    expect(
      channel.callbacks.map((entry: { filter: Record<string, unknown> }) => entry.filter.table),
    ).toEqual(['games', 'teams', 'players', 'events', 'active_curses', 'cards'])

    const game = makeGame({ status: 'flag_found' })
    emitTable(channel, 'games', { eventType: 'UPDATE', new: game })
    expect(useGameStore.getState().game?.status).toBe('flag_found')

    const updatedWest = makeTeam({ id: west.id, coins: 75 })
    emitTable(channel, 'teams', { eventType: 'UPDATE', new: updatedWest })
    expect(useGameStore.getState().teams.find((t) => t.id === west.id)?.coins).toBe(75)

    const player = makePlayer({ id: 'player-1', team_id: west.id, respawning: true })
    emitTable(channel, 'players', { eventType: 'UPDATE', new: player })
    expect(useGameStore.getState().players.find((p) => p.id === player.id)?.respawning).toBe(true)

    emitTable(channel, 'events', { eventType: 'INSERT', new: makeEvent({ id: 'event-live' }) })
    expect(useGameStore.getState().events.map((e) => e.id)).toContain('event-live')

    const curse = makeCurse({ id: 'curse-live', target_team_id: west.id })
    emitTable(channel, 'active_curses', { eventType: 'INSERT', new: curse })
    expect(useGameStore.getState().activeCurses.map((c) => c.id)).toContain('curse-live')

    const card = makeCard({ id: 'card-live', team_id: west.id })
    emitTable(channel, 'cards', { eventType: 'INSERT', new: card })
    expect(useGameStore.getState().myCards.map((c) => c.id)).toContain('card-live')
  })

  it('filters player and curse updates to the current game/team and removes deleted rows', () => {
    const west = makeTeam({ id: 'west' })
    useGameStore.setState({
      teams: [west],
      activeCurses: [
        makeCurse({ id: 'curse-event', target_team_id: west.id }),
        makeCurse({ id: 'curse-live', target_team_id: west.id }),
      ],
      myCards: [makeCard({ id: 'card-live', team_id: west.id })],
    })
    const client = mockSupabaseClient()

    renderHook(() => useLiveGameRealtime('game-1', west.id))
    const channel = client.channel.mock.results[0].value

    emitTable(channel, 'players', {
      eventType: 'UPDATE',
      new: makePlayer({ id: 'outsider', team_id: 'other-team' }),
    })
    expect(useGameStore.getState().players).toHaveLength(0)

    emitTable(channel, 'active_curses', {
      eventType: 'INSERT',
      new: makeCurse({ id: 'enemy-curse', target_team_id: 'east' }),
    })
    expect(useGameStore.getState().activeCurses.map((c) => c.id)).not.toContain('enemy-curse')

    emitTable(channel, 'events', {
      eventType: 'INSERT',
      new: makeEvent({
        id: 'curse-expired-event',
        type: 'curse_expired',
        payload: { curse_id: 'curse-event', target_team_id: west.id },
      }),
    })
    expect(useGameStore.getState().activeCurses.map((c) => c.id)).not.toContain('curse-event')

    emitTable(channel, 'active_curses', {
      eventType: 'DELETE',
      old: { id: 'curse-live' },
    })
    expect(useGameStore.getState().activeCurses).toHaveLength(0)

    emitTable(channel, 'cards', {
      eventType: 'DELETE',
      old: { id: 'card-live' },
    })
    expect(useGameStore.getState().myCards).toHaveLength(0)
  })

  it('reconciles team-private hardening and placed-curse state from scoped events', async () => {
    const west = makeTeam({ id: 'west' })
    const east = makeTeam({ id: 'east', side: 'east' })
    const me = makePlayer({ id: 'player-1', team_id: west.id })
    const hardened = makeLandmark({ id: 'flag-row', team_id: west.id, hardened: true })
    const placement = {
      id: 'placed-1',
      game_id: 'game-1',
      owner_team_id: west.id,
      landmark_ref: 'landmark.miradouro-vila-velha',
      placed_ref: 'placed.tripwire',
      curse_ref: 'curse.slow-walk',
      armed: true,
      created_at: '2026-06-18T12:00:00.000Z',
      triggered_at: null,
      triggered_by_team_id: null,
    }
    useGameStore.setState({ game: makeGame(), teams: [west, east], players: [me], me })
    const client = mockSupabaseClient()
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          game: makeGame(),
          teams: [west, east],
          players: [me],
          my_team_landmarks: [hardened],
          enemy_landmarks: [],
          active_curses: [],
          my_cards: [],
          my_placed_curses: [placement],
          recent_events: [],
        }),
        { status: 200 },
      ),
    )
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    })

    renderHook(() => useLiveGameRealtime('game-1', west.id))
    const channel = client.channel.mock.results[0].value
    emitTable(channel, 'events', {
      eventType: 'INSERT',
      new: makeEvent({
        id: 'hardened-event',
        type: 'flag_hardened',
        payload: { team_id: west.id },
      }),
    })

    await waitFor(() => {
      expect(useGameStore.getState().myTeamLandmarks[0]?.hardened).toBe(true)
      expect(useGameStore.getState().myPlacedCurses[0]?.id).toBe('placed-1')
    })

    fetchMock.mockClear()
    emitTable(channel, 'events', {
      eventType: 'INSERT',
      new: makeEvent({
        id: 'enemy-placement-event',
        type: 'placed_curse_triggered',
        payload: { owner_team_id: east.id },
      }),
    })
    expect(fetchMock).not.toHaveBeenCalled()

    emitTable(channel, 'events', {
      eventType: 'INSERT',
      new: makeEvent({
        id: 'own-placement-event',
        type: 'placed_curse_triggered',
        payload: { owner_team_id: west.id },
      }),
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    fetchMock.mockClear()
    emitTable(channel, 'events', {
      eventType: 'INSERT',
      new: makeEvent({ id: 'resume-event', type: 'game_resumed', payload: {} }),
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  })

  it('reconciles missed events when realtime reconnects', async () => {
    const west = makeTeam({ id: 'west' })
    const east = makeTeam({ id: 'east', side: 'east' })
    const me = makePlayer({ id: 'player-1', team_id: west.id })
    const missed = makeEvent({ id: 'event-missed' })
    useGameStore.setState({ game: makeGame(), teams: [west, east], players: [me], me })
    const client = mockSupabaseClient()
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          game: makeGame(),
          teams: [west, east],
          players: [me],
          my_team_landmarks: [],
          enemy_landmarks: [],
          active_curses: [],
          my_cards: [],
          my_placed_curses: [],
          recent_events: [missed],
        }),
        { status: 200 },
      ),
    )
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    })

    renderHook(() => useLiveGameRealtime('game-1', west.id))
    const channel = client.channel.mock.results[0].value
    const statusCallback = channel.subscribe.mock.calls[0][0]

    act(() => statusCallback?.('SUBSCRIBED'))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/games/game-1/live-state?device_id=test-device-id',
        expect.objectContaining({ method: 'GET' }),
      )
      expect(useGameStore.getState().events.map((event) => event.id)).toContain(missed.id)
    })
  })

  it('reconciles surroundings intel instead of storing its private object path', async () => {
    const west = makeTeam({ id: 'west' })
    const east = makeTeam({ id: 'east', side: 'east' })
    const me = makePlayer({ id: 'player-1', team_id: west.id })
    const signed = makeCard({
      id: 'surroundings-card',
      team_id: west.id,
      ref: 'intel.surroundings',
      payload: {
        intel_ref: 'intel.surroundings',
        photo_url: 'https://signed.test/photo',
      },
    })
    useGameStore.setState({ game: makeGame(), teams: [west, east], players: [me], me })
    const client = mockSupabaseClient()
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          game: makeGame(),
          teams: [west, east],
          players: [me],
          my_team_landmarks: [],
          enemy_landmarks: [],
          active_curses: [],
          my_cards: [signed],
          my_placed_curses: [],
          recent_events: [],
        }),
        { status: 200 },
      ),
    )
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      writable: true,
      value: fetchMock,
    })

    renderHook(() => useLiveGameRealtime('game-1', west.id))
    const channel = client.channel.mock.results[0].value
    emitTable(channel, 'cards', {
      eventType: 'INSERT',
      new: {
        ...signed,
        payload: {
          intel_ref: 'intel.surroundings',
          object_path: 'private/game/team/real.jpg',
        },
      },
    })

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled()
      const stored = useGameStore.getState().myCards.find((card) => card.id === signed.id)
      expect(stored?.payload).toEqual(signed.payload)
      expect(stored?.payload).not.toHaveProperty('object_path')
    })
  })
})
