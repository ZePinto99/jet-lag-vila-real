import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ObserverByCodePage from '@/app/observer/[code]/page'
import { makeGame, makeTeam, mockSupabaseClient, renderWithProviders } from '../test-utils'

it('replaces a closed spectator channel before reporting recovery', async () => {
  const game = makeGame()
  const client = mockSupabaseClient()
  global.fetch = jest.fn(async () => new Response(JSON.stringify({
    game, teams: [makeTeam()], players: [], landmarks: [], recent_events: [], scores: [],
  })))
  const params = Promise.resolve({ code: game.code })
  await act(async () => {
    renderWithProviders(<ObserverByCodePage params={params} />)
  })
  const status = client.channel.mock.results[0].value.subscribe.mock.calls[0][0]
  jest.useFakeTimers()
  try {
    act(() => status('CLOSED'))
    expect(screen.getByText(/last available board/)).toBeVisible()
    await act(async () => { jest.advanceTimersByTime(2000) })
    expect(client.channel).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/last available board/)).toBeNull()
  } finally {
    jest.useRealTimers()
  }
})

it('retries code lookup, keeps a stale spectator board, then replaces it on recovery', async () => {
  const game = makeGame()
  const snapshot = (coins: number) => new Response(JSON.stringify({
    game, teams: [makeTeam({ coins })], players: [], landmarks: [], recent_events: [], scores: [],
  }))
  const fetchMock = jest.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response(JSON.stringify({ game })))
    .mockResolvedValueOnce(snapshot(123))
    .mockResolvedValueOnce(snapshot(123))
    .mockRejectedValueOnce(new Error('disconnected'))
    .mockResolvedValueOnce(snapshot(145))
  global.fetch = fetchMock
  const params = Promise.resolve({ code: game.code })
  await act(async () => {
    renderWithProviders(<ObserverByCodePage params={params} />)
  })
  await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('123')).toBeVisible()
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4))
  act(() => { window.dispatchEvent(new Event('pageshow')) })
  expect(await screen.findByText(/last available board/)).toBeVisible()
  expect(screen.getByText('123')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('145')).toBeVisible()
  expect(screen.queryByText(/last available board/)).toBeNull()
})
