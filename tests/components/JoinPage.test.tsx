import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JoinGamePage from '@/app/game/join/page'
import { apiGet, apiPost } from '@/lib/api'
import { renderWithProviders } from '../test-utils'

const mockPush = jest.fn()
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => new URLSearchParams('code=abcd'),
}))
jest.mock('@/lib/api', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }))

describe('Join game', () => {
  it('keeps native keyboard team selection and submits the prefilled code', async () => {
    const user = userEvent.setup()
    jest.mocked(apiGet).mockResolvedValueOnce({ game: { id: 'game-1', code: 'ABCD' } })
    renderWithProviders(<JoinGamePage />)
    await user.tab()
    expect(screen.getByLabelText('Game code')).toHaveFocus()
    await user.tab()
    await user.keyboard('Sam')
    await user.tab()
    expect(screen.getByRole('radio', { name: 'West (Vila Velha)' })).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    const east = screen.getByRole('radio', { name: 'East (Biblioteca)' })
    expect(east).toHaveFocus()
    expect(east).toBeChecked()
    await user.tab()
    await user.keyboard('{Enter}')
    expect(apiGet).toHaveBeenCalledWith('/api/games/by-code/ABCD')
    expect(apiPost).toHaveBeenCalledWith('/api/games/game-1/join', {
      display_name: 'Sam', device_id: 'test-device-id', preferred_side: 'east',
    })
    expect(mockPush).toHaveBeenCalledWith('/game/ABCD')
  })

  it('focuses and describes the invalid field until corrected', async () => {
    const user = userEvent.setup()
    renderWithProviders(<JoinGamePage />)
    const code = screen.getByLabelText('Game code')
    await user.clear(code)
    await user.type(code, 'AB')
    await user.type(screen.getByLabelText('Your name'), 'Sam')
    await user.click(screen.getByRole('button', { name: 'Join game' }))
    expect(code).toHaveFocus()
    expect(code).toHaveAttribute('aria-invalid', 'true')
    expect(code).toHaveAccessibleDescription('Enter the 4-letter game code.')
    await user.keyboard('CD')
    expect(code).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('announces a full team in Portuguese and returns focus to the selected side', async () => {
    const user = userEvent.setup()
    jest.mocked(apiGet).mockResolvedValueOnce({ game: { id: 'game-1', code: 'ABCD' } })
    jest.mocked(apiPost).mockRejectedValueOnce(new Error('team_full'))
    renderWithProviders(<JoinGamePage />, { language: 'pt' })
    await user.type(screen.getByLabelText('O teu nome'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Entrar num jogo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Esta equipa está cheia.')
    const west = screen.getByRole('radio', { name: 'Oeste (Vila Velha)' })
    expect(west).toHaveFocus()
    expect(west).toHaveAccessibleDescription(/Esta equipa está cheia/)
    await user.keyboard('{ArrowRight}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
