import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { gpsHealth, LiveHealth } from '@/components/game/LiveHealth'
import { getPlayAreaStateForGps } from '@/lib/geo/playArea'
import { POSITION_MAX_AGE_MS } from '@/lib/geo/positionFreshness'
import { renderWithProviders } from '../test-utils'

const position = { lat: 41.295, lng: -7.746, accuracy: 5, updated_at: 10_000 }

it('distinguishes denied, unavailable, acquiring, uncertain and stale fixes without changing the freshness boundary', () => {
  const now = position.updated_at + POSITION_MAX_AGE_MS
  const area = getPlayAreaStateForGps(position)
  expect(gpsHealth(false, null, null, now, null)).toBe('off')
  expect(gpsHealth(true, null, null, now, null)).toBe('acquiring')
  expect(gpsHealth(true, position, 'gps_permission_denied', now, area)).toBe('denied')
  expect(gpsHealth(true, null, 'gps_timeout', now, null)).toBe('unavailable')
  expect(gpsHealth(true, { ...position, accuracy: 500 }, null, now, null)).toBe('uncertain')
  expect(gpsHealth(true, position, null, now, area)).toBe('fresh')
  expect(gpsHealth(true, position, null, now + 1, area)).toBe('stale')
})

it('uses the live play-area history when accuracy drops from 5 m to 275 m', () => {
  const initial = getPlayAreaStateForGps(position)
  const next = { ...position, accuracy: 275, updated_at: position.updated_at + 5000 }
  const retained = getPlayAreaStateForGps(next, undefined, undefined, initial?.status ?? null)
  expect(retained).not.toBeNull()
  expect(gpsHealth(true, next, null, next.updated_at, retained)).toBe('fresh')
  expect(gpsHealth(true, next, null, next.updated_at, getPlayAreaStateForGps(next))).toBe('uncertain')
})

it.each(['en', 'pt'] as const)('shows GPS guidance and a connection warning in %s', async (language) => {
  const props = { retryGps: jest.fn(), refresh: jest.fn(), position }
  const { rerender } = renderWithProviders(
    <LiveHealth {...props} health="denied" connection="offline" />, { language },
  )
  expect(screen.getByText(language === 'en' ? /browser settings/ : /no navegador/)).toBeVisible()
  const gpsStatus = screen.getAllByRole('status')[0]
  expect(screen.getByText(language === 'en' ? /Offline/ : /Sem rede/)).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: /GPS/ }))
  expect(props.retryGps).toHaveBeenCalledTimes(1)
  rerender(<LiveHealth {...props} health="fresh" connection="online" />)
  expect(screen.getByRole('status')).toBe(gpsStatus)
  expect(gpsStatus).toHaveTextContent(language === 'en' ? /GPS ready/ : /GPS disponível/)
  expect(gpsStatus).not.toHaveTextContent(/±5 m/)
  expect(screen.getByText(/±5 m/)).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
  rerender(<LiveHealth {...props} health="fresh" connection="online" positionsConnected={false} />)
  expect(screen.getByText(language === 'en' ? /Radar and Tag/ : /Radar e Apanhar/)).toBeVisible()
})
