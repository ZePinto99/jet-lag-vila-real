import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FlagAttemptButton } from '@/components/game/FlagAttemptButton'
import { useGameStore } from '@/store/gameStore'
import { makeEvent, mockStorage, renderWithProviders } from '../test-utils'

const gps = {
  lat: 41.2963268,
  lng: -7.7465163,
  accuracy: 5,
  updated_at: 1000,
}
const target = {
  id: 'enemy-se',
  ref: 'landmark.se-catedral',
  lat: gps.lat,
  lng: gps.lng,
  team_id: 'east',
}

const enabledState = {
  enabled: true,
  visible: true,
  target,
  distance_m: 4,
  reason: 'enabled' as const,
}

const props = { gameId: 'game-1', myPlayerId: 'player-1', myGpsPos: gps, meState: enabledState }

async function draft() {
  const view = renderWithProviders(<FlagAttemptButton {...props} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: /Attempt flag at/ }))
  const input = view.container.querySelector<HTMLInputElement>('input[type=file]')!
  await user.upload(input, new File(['proof'], 'original.jpg', { type: 'image/jpeg' }))
  await user.type(screen.getByRole('textbox'), 'Six')
  return { ...view, user }
}

describe('FlagAttemptButton', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }))
  })

  it('does not instruct a stripped carrier to run home on a late photo receipt', async () => {
    const { user, rerender } = await draft()
    jest.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ result: 'real' })))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    rerender(<FlagAttemptButton {...props} showControl={false} events={[
      makeEvent({ type: 'flag_carrier_stripped', payload: { player_id: props.myPlayerId } }),
    ]} />)
    expect(screen.getByRole('status')).toHaveTextContent(/real flag/i)
    expect(screen.getByRole('status')).not.toHaveTextContent(/run home/i)
  })

  it('checks an uploaded proof outside the event window without eligibility or GPS', async () => {
    const storage = mockStorage()
    const { user, rerender } = await draft()
    jest.mocked(global.fetch).mockRejectedValueOnce(new Error('interrupted'))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    rerender(<FlagAttemptButton {...props} myGpsPos={null} gpsReady={false} events={[]}
      meState={{ ...enabledState, enabled: false, reason: 'not_live', target: null }} />)
    jest.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ result: 'real' })))
    await user.click(screen.getByRole('button', { name: /Check photo result/ }))
    const request = JSON.parse(String(jest.mocked(global.fetch).mock.calls[2][1]?.body))
    expect(request).toMatchObject({ receipt_only: true, landmark_ref: target.ref })
    expect(request).not.toHaveProperty('pos')
    expect(storage.upload).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent(/real flag/i)
  })

  it('restores an old lockout with its original timestamp and keeps the latest events', async () => {
    const { user, rerender } = await draft()
    jest.mocked(global.fetch).mockRejectedValueOnce(new Error('interrupted'))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    const proof = JSON.parse(String(jest.mocked(global.fetch).mock.calls[1][1]?.body))
    const receipt = makeEvent({
      id: 'recovered', type: 'flag_attempt', created_at: '2026-06-18T11:57:00Z',
      payload: { team_id: 'west', landmark_ref: target.ref, photo_url: proof.photo_url, result: 'empty' },
    })
    const recent = Array.from({ length: 200 }, (_, i) => makeEvent({ id: `recent-${i}`, type: 'tag' }))
    useGameStore.setState({ events: recent })
    const refresh = jest.fn()
    rerender(<FlagAttemptButton {...props} refresh={refresh} />)
    jest.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ result: 'empty', receipt })))
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    useGameStore.getState().appendEvent(makeEvent({ id: 'newer', type: 'tag' }))
    expect(useGameStore.getState().events[0]).toEqual(receipt)
    expect(useGameStore.getState().events.at(-1)?.id).toBe('newer')
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('explains offline ineligibility on the high-contrast attempt control', () => {
    renderWithProviders(<FlagAttemptButton {...props} offline />)
    expect(screen.getByRole('button')).toBeDisabled()
    expect(screen.getByRole('button')).toHaveClass('bg-neutral-800', 'text-neutral-200')
    expect(screen.getByText(/Offline/)).toBeVisible()
  })

  it('preserves the file and answer across tab changes, GPS loss and an approach to a different target', async () => {
    const { rerender } = await draft()
    rerender(<FlagAttemptButton {...props} gpsReady={false} />)
    expect(screen.queryByText(/· 4 m/)).not.toBeInTheDocument()
    rerender(<FlagAttemptButton {...props} showControl={false} gpsReady={false} myGpsPos={null} />)
    expect(screen.getByText(/original.jpg/)).not.toBeVisible()
    const leave = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(true)
    // Same-document browser Back and Forward can remount the whole live page.
    rerender(<div>Another page</div>)
    rerender(<FlagAttemptButton {...props} meState={{
      ...enabledState, target: { ...target, ref: 'landmark.igreja-dos-clerigos' },
    }} />)
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByText(/Return to Sé Catedral/)).toBeVisible()
    rerender(<FlagAttemptButton {...props} meState={{
      ...enabledState, target: { ...target, ref: 'landmark.igreja-dos-clerigos' },
      enabled: false, reason: 'already_discovered',
    }} />)
    expect(screen.getByText(/Return to Sé Catedral/)).toBeVisible()
    rerender(<FlagAttemptButton {...props} />)
    expect(screen.getByText(/original.jpg/)).toBeVisible()
    expect(screen.getByRole('textbox')).toHaveValue('Six')
    expect(screen.getByRole('textbox')).toHaveClass('placeholder:text-neutral-200')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('does not direct a player back to a draft target a teammate already discovered', async () => {
    const { rerender } = await draft()
    const status = document.getElementById(screen.getByRole('button', { name: 'Submit' }).getAttribute('aria-describedby')!)
    expect(status).toHaveAttribute('aria-live', 'polite')
    rerender(<FlagAttemptButton {...props} discoveredEnemyKinds={{ [target.ref]: 'flag_empty' }}
      meState={{ ...enabledState, target: { ...target, ref: 'landmark.igreja-dos-clerigos' } }} />)
    expect(status).toHaveTextContent('Already discovered')
    expect(screen.getByRole('button', { name: 'Submit' })).toHaveAccessibleDescription('Already discovered')
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByText(/original.jpg/)).toBeVisible()
  })

  it('reuses the same proof after a lost response and shows the outcome even off the map', async () => {
    const storage = mockStorage()
    const { rerender, user } = await draft()
    const outcome = screen.getByRole('status')
    expect(outcome).toBeEmptyDOMElement()
    jest.mocked(global.fetch).mockRejectedValueOnce(new Error('interrupted'))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/try again/i)
    jest.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ result: 'empty' })))
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(storage.upload).toHaveBeenCalledTimes(1)
    expect(jest.mocked(global.fetch).mock.calls[2][1]?.body).toEqual(
      jest.mocked(global.fetch).mock.calls[1][1]?.body,
    )
    rerender(<FlagAttemptButton {...props} showControl={false} />)
    expect(screen.getByRole('status')).toBe(outcome)
    expect(screen.getByRole('status')).toHaveTextContent('Empty.')
    expect(screen.getByRole('status')).toHaveTextContent('Sé Catedral')
    const leave = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(false)
  })

  it('settles a pending request only from its own receipt and ignores a late failure', async () => {
    const { user, rerender } = await draft()
    let fail!: (error: Error) => void
    jest.mocked(global.fetch).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    await user.dblClick(screen.getByRole('button', { name: 'Submit' }))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
    const body = JSON.parse(String(jest.mocked(global.fetch).mock.calls[1][1]?.body))
    const receipt = makeEvent({
      type: 'flag_attempt',
      payload: { landmark_ref: target.ref, photo_url: body.photo_url, result: 'decoy' },
    })
    rerender(<FlagAttemptButton {...props} events={[{ ...receipt, actor_player_id: 'someone-else' }]} />)
    expect(screen.getByRole('textbox')).toHaveValue('Six')
    rerender(<FlagAttemptButton {...props} events={[receipt]} />)
    await act(async () => fail(new Error('connection lost')))
    expect(screen.getByRole('status')).toHaveTextContent('Decoy!')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('renders the attempt flow in PT-PT', async () => {
    renderWithProviders(
      <FlagAttemptButton
        gameId="game-1"
        myPlayerId="player-1"
        myGpsPos={gps}
        meState={enabledState}
      />,
      { language: 'pt' },
    )

    await userEvent.click(screen.getByRole('button', { name: /Tentar bandeira em Sé Catedral/i }))

    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Submeter' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Tirar \/ escolher foto/i })).toBeVisible()
  })

  it('uses a compact approach hint instead of a disabled full-size action', () => {
    renderWithProviders(
      <FlagAttemptButton
        gameId="game-1"
        myPlayerId="player-1"
        myGpsPos={gps}
        meState={{
          enabled: false,
          visible: true,
          target,
          distance_m: 64,
          reason: 'no_landmark_in_range',
        }}
      />,
      { language: 'pt' },
    )

    expect(
      screen.getByText(/Local adversário próximo · Sé Catedral de Vila Real · 64 m/),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: /desativado/i })).not.toBeInTheDocument()
  })

  it('keeps the photo draft while GPS reacquires after the native camera', async () => {
    const onPanelOpenChange = jest.fn()
    const view = renderWithProviders(
      <FlagAttemptButton
        gameId="game-1"
        myPlayerId="player-1"
        myGpsPos={gps}
        meState={enabledState}
        onPanelOpenChange={onPanelOpenChange}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: /Attempt flag at Sé Catedral/i }))
    const input = view.container.querySelector<HTMLInputElement>('input[type="file"]')
    expect(input).not.toBeNull()
    await userEvent.upload(input!, new File(['photo'], 'flag-proof.jpg', { type: 'image/jpeg' }))

    view.rerender(
      <FlagAttemptButton
        gameId="game-1"
        myPlayerId="player-1"
        myGpsPos={gps}
        meState={{
          enabled: false,
          visible: false,
          target: null,
          distance_m: null,
          reason: 'no_gps',
        }}
        onPanelOpenChange={onPanelOpenChange}
      />,
    )

    expect(screen.getByText(/flag-proof\.jpg/)).toBeVisible()
    expect(screen.getByText(/your photo and answer are safe/i)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()

    view.rerender(
      <FlagAttemptButton
        gameId="game-1"
        myPlayerId="player-1"
        myGpsPos={{ ...gps, updated_at: 2000 }}
        meState={enabledState}
        onPanelOpenChange={onPanelOpenChange}
      />,
    )
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
  })
})
