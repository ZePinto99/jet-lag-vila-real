import { act, fireEvent, screen } from '@testing-library/react'
import { useGameStore } from '@/store/gameStore'
import { Live } from '@/app/game/[code]/Live'
import { makeGame, makePlayer, makeTeam, renderWithProviders } from '../test-utils'

jest.mock('next/dynamic', () => () => () => null)
jest.mock('@/lib/hooks/useLiveGameRealtime', () => ({
  useLiveGameRealtime: () => ({
    phase: 'ready',
    connection: 'online',
    refresh: jest.fn(),
    notifications: [],
  }),
}))
let mockTagEnabled = true
jest.mock('@/lib/hooks/useTagButton', () => ({
  TAG_RADIUS_M: 5,
  useTagButton: () => ({
    enabled: mockTagEnabled,
    targets: mockTagEnabled ? [{ player_id: 'raider' }] : [],
    reason: mockTagEnabled ? 'enabled' : 'no_enemies_nearby',
  }),
}))
jest.mock('@/components/game/GameOverOverlay', () => ({
  GameOverOverlay: () => <div role="dialog">Results</div>,
}))

const me = makePlayer()
const game = makeGame({ started_at: new Date().toISOString() })
const storeState = {
  game,
  me,
  players: [me],
  teams: [makeTeam(), makeTeam({ id: 'east', side: 'east' })],
}

it('removes the live footer from finished-game results', () => {
  renderWithProviders(<Live />, { storeState: { ...storeState, game: { ...game, status: 'finished' } } })
  expect(screen.getByRole('dialog')).toHaveTextContent('Results')
  expect(screen.queryByRole('navigation')).toBeNull()
})

it('keeps eligible Tag reachable with the retained photo draft still mounted', () => {
  const target = { id: 'se', ref: 'landmark.se-catedral', team_id: 'east', lat: 41.29, lng: -7.74 }
  renderWithProviders(<Live />, {
    storeState: {
      ...storeState,
      flagDraft: {
        gameId: game.id,
        playerId: me.id,
        target,
        answer: 'Six',
        uploaded: null,
        photo: new File(['proof'], 'original.jpg', { type: 'image/jpeg' }),
      },
    },
  })
  expect(screen.getByText(/original.jpg/)).toBeVisible()
  expect(screen.getByRole('button', { name: /Tag 1 player/ })).toBeEnabled()
})

it('retains the exact Tag result when respawn removes the last target before the response', async () => {
  const { rerender } = renderWithProviders(<Live />, { storeState })
  act(() =>
    useGameStore.setState({ myGps: { lat: 41.295, lng: -7.746, accuracy: 5, updated_at: Date.now() } }),
  )
  const pending = Promise.withResolvers<Response>()
  global.fetch = jest.fn().mockReturnValueOnce(pending.promise)
  fireEvent.click(screen.getByRole('button', { name: /Tag 1 player/ }))
  expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(/\/tag$/), expect.anything())
  mockTagEnabled = false
  try {
    rerender(<Live />)
    expect(screen.queryByRole('button', { name: /Tag 1 player/ })).toBeNull()
    await act(async () =>
      pending.resolve(
        new Response(
          JSON.stringify({
            tagged_player_ids: ['raider'],
            rejected: [],
            coins_drained: 17,
          }),
        ),
      ),
    )
    expect(screen.getByText(/Fined them 17 coins/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(/Fined them 17 coins/)).toBeNull()
  } finally {
    mockTagEnabled = true
  }
})
