import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen } from '@testing-library/react'
import GuidePage from '@/app/guide/page'
import {
  DECOY_COIN_PENALTY,
  HARDENED_RANGE_M,
  LANDMARK_LOCKOUT_MS,
  NEUTRAL_LEAVE_RADIUS_M,
  TAG_COIN_PENALTY,
} from '@/lib/gameConstants'
import { RADAR_CONFIG } from '@/lib/geo/radar'
import { renderWithProviders } from '../test-utils'

// The Leaflet map is mocked out: it has no logic worth testing here, and Leaflet
// in jsdom is a tar pit. Everything else on this page is pure render.
jest.mock('@/components/guide/GuidePoolMap', () => ({
  __esModule: true,
  default: () => <div data-testid="pool-map" />,
}))

describe('GuidePage', () => {
  it('renders the pool map and every section the jump-nav links to', async () => {
    const { container } = renderWithProviders(<GuidePage />)
    expect(await screen.findByTestId('pool-map')).toBeInTheDocument()

    const anchors = Array.from(
      container.querySelectorAll<HTMLAnchorElement>('nav a[href^="#"]'),
    )
    expect(anchors.length).toBeGreaterThan(0)

    // A jump-nav link with no matching section scrolls nowhere and fails
    // silently — the most likely way this page rots.
    for (const anchor of anchors) {
      const id = anchor.getAttribute('href')!.slice(1)
      expect(container.querySelector(`section#${id}`)).not.toBeNull()
    }
  })

  it('quotes the real game constants rather than hardcoded prose', () => {
    renderWithProviders(<GuidePage />)

    // Spot-check the numbers a player would argue about. These come from
    // lib/gameConstants.ts and lib/geo/*, so the guide never restates them and
    // therefore cannot contradict the code.
    expect(screen.getByText(/1500 m/)).toBeInTheDocument()
    // "200 m" appears both in the prose and as the zone diagram's scale label.
    expect(screen.getAllByText(/200 m/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/45 m/).length).toBeGreaterThan(0)
    expect(screen.getByText(/100 coins/)).toBeInTheDocument()
  })

  it('leaves no interpolation token unresolved', () => {
    const { container } = renderWithProviders(<GuidePage />)
    // A typo'd token name renders literally as "{radius}" with no error.
    expect(container.textContent).not.toMatch(/\{[a-z]+\}/)
  })

  it.each(['en', 'pt'] as const)('explains team fines and respawn in %s', (language) => {
    const { container } = renderWithProviders(<GuidePage />, { language })
    const pt = language === 'pt'
    const tag = container.querySelector('#tag')
    expect(tag).toHaveTextContent(
      pt ? `até ${TAG_COIN_PENALTY} moedas por toque` : `up to ${TAG_COIN_PENALTY} coins per tap`,
    )
    expect(tag).toHaveTextContent(pt ? /saldo zero ou negativo/i : /zero or negative balance/i)
    expect(tag).toHaveTextContent(
      pt
        ? `${NEUTRAL_LEAVE_RADIUS_M} m e confirma a saída`
        : `${NEUTRAL_LEAVE_RADIUS_M} m away and confirm departure`,
    )

    const flag = container.querySelector('#flag')
    expect(flag).toHaveTextContent(`${HARDENED_RANGE_M} m`)
    expect(flag).toHaveTextContent(`${LANDMARK_LOCKOUT_MS / 60_000} min`)
    expect(flag).toHaveTextContent(
      pt
        ? `${DECOY_COIN_PENALTY} moedas, mesmo que fique em dívida`
        : `${DECOY_COIN_PENALTY} coins, even into debt`,
    )
    expect(flag).toHaveTextContent(pt ? /local neutro/ : /neutral landmark/)
    expect(flag).toHaveTextContent(pt ? /nova fotografia/ : /new photo/)

    const on = RADAR_CONFIG.onMs / 1000
    const off = RADAR_CONFIG.offMs / 1000
    expect(container.querySelector('#roles')).toHaveTextContent(
      pt ? `${on} s visível, ${off} s oculto` : `${on} s on, ${off} s off`,
    )
    for (const image of screen.getAllByRole('img')) {
      expect(image.getAttribute('aria-label')).not.toMatch(/\{\w+\}/)
    }
    expect(container.textContent).not.toMatch(/\{\w+\}|guide\.\w+\./)
  })

  it('keeps the printed reference in step with the shared penalties and distances', () => {
    const guide = readFileSync(join(process.cwd(), 'PLAYER_GUIDE.md'), 'utf8').replaceAll('**', '')
    expect(guide).toContain(`up to ${TAG_COIN_PENALTY} coins per tap`)
    expect(guide).toMatch(/zero or negative balance/i)
    expect(guide).toContain(`${NEUTRAL_LEAVE_RADIUS_M} m away and confirm departure`)
    expect(guide).toContain(`${DECOY_COIN_PENALTY} coins, even into debt`)
    expect(guide).toContain(`${HARDENED_RANGE_M} m if hardened`)
    expect(guide).toContain(`${LANDMARK_LOCKOUT_MS / 60_000} min`)
    expect(guide).toContain(`${RADAR_CONFIG.onMs / 1000} s on, ${RADAR_CONFIG.offMs / 1000} s off`)
  })

  it('renders no raw message keys', () => {
    const { container } = renderWithProviders(<GuidePage />)
    // translate() falls back to returning the key itself, so a missing entry is
    // invisible unless asserted.
    expect(container.textContent).not.toMatch(/guide\.[a-z_]+\./)
  })

  it('lists both candidate pools without any retired landmark', () => {
    renderWithProviders(<GuidePage />)

    // Five landmarks are retired and excluded from play; showing them would send
    // players to places that cannot hold a flag.
    expect(screen.queryByText(/UTAD/)).toBeNull()
    expect(screen.queryByText(/Pioledo/)).toBeNull()

    // Both home bases should be named in the pool lists.
    expect(screen.getByText('Miradouro da Vila Velha')).toBeInTheDocument()
    expect(screen.getByText(/Biblioteca Municipal/)).toBeInTheDocument()
  })

  it('translates into PT-PT', () => {
    renderWithProviders(<GuidePage />, { language: 'pt' })

    expect(screen.getByRole('heading', { level: 1, name: 'Como se joga' })).toBeVisible()
    // Portuguese body copy, not just the title.
    expect(screen.getByText(/Só a pé/)).toBeInTheDocument()
  })

  it('gives every diagram an accessible description', () => {
    renderWithProviders(<GuidePage />)

    const figures = screen.getAllByRole('img')
    expect(figures.length).toBeGreaterThanOrEqual(6)
    for (const figure of figures) {
      expect(figure.getAttribute('aria-label')).toBeTruthy()
    }
  })
})
