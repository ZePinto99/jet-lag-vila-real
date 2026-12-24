import { screen } from '@testing-library/react'
import { MomentOverlay } from '@/components/game/MomentOverlay'
import { renderWithProviders } from '../test-utils'

jest.mock('@/lib/sound', () => ({ playCue: jest.fn() }))

it('lets a short tab scroll the full Tag message without covering the action area', () => {
  renderWithProviders(<MomentOverlay moment={{
    id: 'tag', tone: 'bad', cue: 'bad', title: 'Tagged', subtitle: 'Walk to a neutral landmark', icon: '!',
  }} onDismiss={jest.fn()} />)
  const card = screen.getByRole('button', { name: /Walk to a neutral landmark/ })
  expect(card).toHaveClass('max-h-full', 'overflow-y-auto')
})
