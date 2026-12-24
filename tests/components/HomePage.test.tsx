import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HomePage from '@/app/page'
import { setLastGameCode } from '@/lib/device'
import type { ActiveGameSummary } from '@/lib/types'
import { renderWithProviders } from '../test-utils'

function makeActiveGame(overrides: Partial<ActiveGameSummary> = {}): ActiveGameSummary {
  return {
    id: 'game-1',
    code: 'VR24',
    status: 'live',
    my_player_name: 'Ana',
    my_team_side: 'west',
    my_team_name: 'Team West',
    is_host: true,
    player_count: 4,
    west_count: 2,
    east_count: 2,
    started_at: new Date(Date.now() - 10 * 60_000).toISOString(),
    created_at: new Date(Date.now() - 15 * 60_000).toISOString(),
    ...overrides,
  }
}

describe('HomePage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ games: [] }), { status: 200 }),
    )
  })

  it('renders mobile adventure hero, quick facts, and focus-ringed primary links with no active games', () => {
    renderWithProviders(<HomePage />)

    expect(screen.getByRole('heading', { name: 'Jet Lag: Vila Real' })).toBeVisible()
    expect(screen.getByText('2–8 players')).toBeVisible()
    expect(screen.getByText('On foot')).toBeVisible()
    expect(screen.getByText('West vs East')).toBeVisible()

    const join = screen.getByRole('link', { name: /Join game/i })
    const create = screen.getByRole('link', { name: /Create game/i })
    const guide = screen.getByRole('link', { name: /How to play/i })

    expect(join).toHaveAttribute('href', '/game/join')
    expect(create).toHaveAttribute('href', '/game/new')
    expect(guide).toHaveAttribute('href', '/guide')

    for (const link of [join, create, guide]) {
      expect(link).toHaveClass('focus-visible:ring-focus')
    }
    expect(screen.queryByRole('heading', { name: /Active games/i })).not.toBeInTheDocument()
    // Fresh device with no stored device_id skips unnecessary network calls.
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('loads ongoing games for this device, shows phase & team context, and expands extra matches', async () => {
    window.localStorage.setItem('device_id', 'dev-123')
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          games: [
            makeActiveGame({ id: 'g1', code: 'LIVE', status: 'live', my_team_side: 'west', player_count: 4 }),
            makeActiveGame({ id: 'g2', code: 'SETU', status: 'setup', my_team_side: 'east', player_count: 2 }),
            makeActiveGame({ id: 'g3', code: 'LBBY', status: 'lobby', my_team_side: 'west', player_count: 1 }),
          ],
        }),
        { status: 200 },
      ),
    )

    const user = userEvent.setup()
    renderWithProviders(<HomePage />)

    expect(await screen.findByRole('heading', { name: /Active games/i })).toBeVisible()
    const liveLink = screen.getByRole('link', { name: /LIVE/i })
    expect(liveLink).toHaveAttribute('href', '/game/LIVE')
    expect(liveLink).toHaveTextContent('Live')
    expect(liveLink).toHaveTextContent('Team West')
    expect(liveLink).toHaveTextContent('4 players')
    expect(liveLink).toHaveClass('focus-visible:ring-focus')

    expect(screen.getByRole('link', { name: /SETU/i })).toHaveAttribute('href', '/game/SETU')
    // Third match is tucked behind "Show 1 more" so Join/Create stay reachable on mobile.
    expect(screen.queryByRole('link', { name: /LBBY/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Show 1 more/i }))
    expect(screen.getByRole('link', { name: /LBBY/i })).toHaveAttribute('href', '/game/LBBY')
  })

  it('falls back to cached last game code when offline and lets the player retry', async () => {
    window.localStorage.setItem('device_id', 'dev-123')
    setLastGameCode('vr24')
    const fetchMock = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ games: [makeActiveGame({ code: 'VR24', status: 'paused' })] }), {
          status: 200,
        }),
      )
    global.fetch = fetchMock

    const user = userEvent.setup()
    renderWithProviders(<HomePage />)

    const fallback = await screen.findByRole('link', { name: /VR24/i })
    expect(fallback).toHaveAttribute('href', '/game/VR24')
    expect(screen.getByText(/Offline/i)).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Retry/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Paused')).toBeVisible()
  })

  it('localizes quick facts, active games, and actions in PT-PT', async () => {
    window.localStorage.setItem('device_id', 'dev-123')
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ games: [makeActiveGame({ code: 'PT01', status: 'flag_found', my_team_side: 'east' })] }),
        { status: 200 },
      ),
    )

    renderWithProviders(<HomePage />, { language: 'pt' })

    expect(screen.getByText('2–8 jogadores')).toBeVisible()
    expect(screen.getByText('Só a pé')).toBeVisible()
    expect(screen.getByText('Oeste vs Este')).toBeVisible()
    expect(await screen.findByRole('heading', { name: /Jogos ativos/i })).toBeVisible()
    expect(screen.getByText('Bandeira apanhada!')).toBeVisible()
    expect(screen.getByText('Equipa Este')).toBeVisible()
    expect(screen.getByRole('link', { name: /Entrar num jogo/i })).toBeVisible()
    expect(screen.getByRole('link', { name: /Criar jogo/i })).toBeVisible()
    expect(screen.getByRole('link', { name: /Como se joga/i })).toBeVisible()
  })
})
