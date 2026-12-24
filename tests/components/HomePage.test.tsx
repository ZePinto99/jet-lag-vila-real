import { screen } from '@testing-library/react'
import HomePage from '@/app/page'
import { setLastGameCode } from '@/lib/device'
import { renderWithProviders } from '../test-utils'

describe('HomePage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders mobile adventure hero, quick facts, and focus-ringed primary links', () => {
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
    expect(screen.queryByRole('link', { name: /Rejoin last game/i })).not.toBeInTheDocument()
  })

  it('surfaces a rejoin card with the saved game code badge when returning to an active game', () => {
    setLastGameCode('vr24')
    renderWithProviders(<HomePage />)

    const rejoin = screen.getByRole('link', { name: /Rejoin last game/i })
    expect(rejoin).toHaveAttribute('href', '/game/VR24')
    expect(rejoin).toHaveTextContent('VR24')
    expect(rejoin).toHaveClass('focus-visible:ring-focus')
  })

  it('localizes the quick facts and actions in PT-PT', () => {
    renderWithProviders(<HomePage />, { language: 'pt' })

    expect(screen.getByText('2–8 jogadores')).toBeVisible()
    expect(screen.getByText('Só a pé')).toBeVisible()
    expect(screen.getByText('Oeste vs Este')).toBeVisible()
    expect(screen.getByRole('link', { name: /Entrar num jogo/i })).toBeVisible()
    expect(screen.getByRole('link', { name: /Criar jogo/i })).toBeVisible()
    expect(screen.getByRole('link', { name: /Como se joga/i })).toBeVisible()
  })
})
