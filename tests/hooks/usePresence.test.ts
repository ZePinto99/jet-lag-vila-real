import { act, renderHook } from '@testing-library/react'
import { usePresence } from '@/lib/hooks/usePresence'
import { mockRealtimeChannel, mockSupabaseClient } from '../test-utils'

const position = { lat: 41.295, lng: -7.746, accuracy: 5, updated_at: 1000 }

describe('usePresence', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(1000)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('clears stale targets, reports loss, and ignores events from retired channels', () => {
    const client = mockSupabaseClient()
    const { result } = renderHook(() => usePresence('game-1', 'player-1', 'west', position))
    const channel = client.channel.mock.results[0].value
    const status = channel.subscribe.mock.calls[0][0]
    act(() => {
      channel.setPresenceState({ other: [{ ...position, player_id: 'other', team_id: 'east' }] })
      channel.emitPresence('sync')
      status('CLOSED')
    })
    expect(result.current.presence).toEqual({})
    expect(result.current.connected).toBe(false)
    act(() => jest.advanceTimersByTime(2000))
    act(() => {
      channel.emitPresence('sync')
      status('CHANNEL_ERROR')
    })
    expect(result.current.presence).toEqual({})
    expect(result.current.connected).toBe(true)
  })

  it('signals a failed GPS publish even if the channel joined', async () => {
    const client = mockSupabaseClient()
    const { result, rerender } = renderHook((fix) => usePresence('game-1', 'player-1', 'west', fix),
      { initialProps: position })
    const channel = client.channel.mock.results[0].value
    channel.track.mockResolvedValueOnce('timed out')
    await act(async () => rerender({ ...position, updated_at: 1001 }))
    expect(result.current.connected).toBe(false)
    const replacement = mockRealtimeChannel()
    let ack!: (status: string) => void
    replacement.track.mockImplementation(() => new Promise((resolve) => { ack = resolve }))
    client.channel.mockReturnValueOnce(replacement)
    act(() => jest.advanceTimersByTime(2000))
    expect(result.current.connected).toBe(false)
    await act(async () => ack('ok'))
    expect(result.current.connected).toBe(true)
  })

  it('does not let a newer pending fix hide a timed-out publish', async () => {
    const client = mockSupabaseClient()
    const { result, rerender } = renderHook((fix) => usePresence('game-1', 'player-1', 'west', fix),
      { initialProps: position })
    const channel = client.channel.mock.results[0].value
    let timeout!: (status: string) => void
    channel.track.mockImplementationOnce(() => new Promise((resolve) => { timeout = resolve }))
      .mockImplementationOnce(() => new Promise(() => {}))
    rerender({ ...position, updated_at: 1001 })
    rerender({ ...position, updated_at: 1002 })
    await act(async () => timeout('timed out'))
    expect(result.current.connected).toBe(false)
  })

  it('rebuilds after a failed removal without re-publishing a disabled GPS fix', async () => {
    const client = mockSupabaseClient()
    const { result, rerender } = renderHook((enabled) =>
      usePresence('game-1', 'player-1', 'west', enabled ? position : null), { initialProps: true })
    const channel = client.channel.mock.results[0].value
    channel.untrack.mockResolvedValueOnce('error')
    await act(async () => rerender(false))
    expect(result.current.connected).toBe(false)
    await act(async () => { jest.advanceTimersByTime(2000) })
    expect(client.channel.mock.results[1].value.track).not.toHaveBeenCalled()
    expect(result.current.connected).toBe(true)
  })

  it('subscribes to the game positions channel and tracks the latest GPS payload', () => {
    const client = mockSupabaseClient()
    renderHook(() => usePresence('game-1', 'player-1', 'team-west', position))

    expect(client.channel).toHaveBeenCalledWith('game:game-1:positions', {
      config: { presence: { key: 'player-1' } },
    })
    const channel = client.channel.mock.results[0].value
    expect(channel.track).toHaveBeenCalledWith({
      player_id: 'player-1',
      team_id: 'team-west',
      ...position,
    })
  })

  it('rebuilds presence by choosing the newest meta per player', () => {
    const client = mockSupabaseClient()
    const { result } = renderHook(() =>
      usePresence('game-1', 'player-1', 'team-west', position),
    )
    const channel = client.channel.mock.results[0].value

    act(() => {
      channel.setPresenceState({
        'player-1': [
          { player_id: 'player-1', team_id: 'team-west', lat: 1, lng: 1, accuracy: 10, updated_at: 900 },
          { player_id: 'player-1', team_id: 'team-west', lat: 2, lng: 2, accuracy: 4, updated_at: 1000 },
        ],
      })
      channel.emitPresence('sync')
    })

    expect(result.current.presence['player-1']).toMatchObject({
      lat: 2,
      lng: 2,
      updated_at: 1000,
    })
  })

  it('drops stale and identity-mismatched presence entries', () => {
    const client = mockSupabaseClient()
    const { result } = renderHook(() =>
      usePresence('game-1', 'player-1', 'team-west', position),
    )
    const channel = client.channel.mock.results[0].value

    act(() => {
      channel.setPresenceState({
        stale: [
          { player_id: 'stale', team_id: 'team-east', lat: 1, lng: 1, accuracy: 5, updated_at: -30_001 },
        ],
        spoofed: [
          { player_id: 'somebody-else', team_id: 'team-east', lat: 1, lng: 1, accuracy: 5, updated_at: 1000 },
        ],
      })
      channel.emitPresence('sync')
    })

    expect(result.current.presence).toEqual({})
  })
})
