/** @jest-environment node */
import { POST } from '@/app/api/games/[id]/attempt-flag/route'
import { createAdminClient } from '@/lib/supabase/admin'

jest.mock('@/lib/server/storageProof', () => ({ validatePublicProofPhoto: async () => ({ ok: true }) }))
jest.mock('@/lib/server/actionLock', () => ({ isTeamActionLocked: async () => false }))

const playerId = 'fe733f6c-0129-4cb8-b2c9-165ef487715c'
const proof = 'https://storage.test/game-1/previous.jpg'

function attempt(receiptOnly = false) {
  const request = new Request('https://example.test/attempt-flag', {
    method: 'POST',
    body: JSON.stringify({
      device_id: 'test-device', player_id: playerId, landmark_ref: 'landmark.se-catedral',
      ...(receiptOnly ? { receipt_only: true } :
        { pos: { lat: 41.295, lng: -7.746, accuracy: 5, updated_at: Date.now() } }),
      photo_url: proof,
    }),
  })
  return POST(request, { params: Promise.resolve({ id: 'game-1' }) })
}

function fixture(receipt: { payload: { result: string } } | null, authorised = true, respawning = true) {
  const game = { id: 'game-1', status: 'live' }
  const player = { id: playerId, team_id: 'west', respawning }
  const landmark = { team_id: 'east', kind: 'flag_empty', lat: 41.295, lng: -7.746 }
  const rpc = jest.fn().mockResolvedValue({ data: { game } })
  const eq = jest.fn().mockReturnThis()
  const from = jest.fn((table: string) => ({
    select: jest.fn().mockReturnThis(),
    eq: table === 'teams'
      ? jest.fn().mockResolvedValue({ data: [{ id: 'west' }, { id: 'east' }] })
      : table === 'players'
        ? jest.fn().mockResolvedValue({ data: authorised ? [player] : [] })
        : eq,
    in: jest.fn().mockReturnThis(),
    gte: jest.fn().mockResolvedValue({ data: [] }),
    maybeSingle: jest.fn().mockResolvedValue({ data: table === 'games' ? game :
      table === 'landmarks' ? landmark : respawning || rpc.mock.calls.length ? receipt : null }),
  }))
  jest.mocked(createAdminClient).mockReturnValue({ from, rpc } as unknown as ReturnType<typeof createAdminClient>)
  return { eq, from, rpc }
}

it('includes the original ledger timestamp on first submission even if realtime is lost', async () => {
  const receipt = { id: 'success', created_at: '2026-06-18T12:00:00Z', payload: { result: 'empty' } }
  const { rpc } = fixture(receipt, true, false)
  const response = await attempt()
  expect(rpc).toHaveBeenCalledTimes(1)
  expect(await response.json()).toMatchObject({ result: 'empty', receipt })
})

it('returns the original receipt after a lost decoy response without charging again', async () => {
  const receipt = { id: 'attempt', created_at: '2026-06-18T12:00:00Z', payload: { result: 'decoy' } }
  const { eq, rpc } = fixture(receipt)
  const response = await attempt()
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ result: 'decoy', receipt })
  expect(eq.mock.calls).toEqual(expect.arrayContaining([
    ['game_id', 'game-1'], ['actor_player_id', playerId], ['type', 'flag_attempt'],
    ['payload->>landmark_ref', 'landmark.se-catedral'], ['payload->>photo_url', proof],
  ]))
  expect(rpc).not.toHaveBeenCalled()
})

it('keeps the existing respawn guard for a new proof', async () => {
  const { rpc } = fixture(null)
  const response = await attempt()
  expect(response.status).toBe(409)
  expect(await response.json()).toEqual({ error: 'player_respawning' })
  expect(rpc).not.toHaveBeenCalled()
})

it('allows a GPS-free check of an old receipt without making another attempt', async () => {
  const { rpc } = fixture({ payload: { result: 'real' } })
  const response = await attempt(true)
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ result: 'real', message: 'Real flag photographed.' })
  expect(rpc).not.toHaveBeenCalled()
  const missing = fixture(null)
  expect((await attempt(true)).status).toBe(404)
  expect(missing.rpc).not.toHaveBeenCalled()
})

it('verifies membership before looking for a receipt', async () => {
  const { from } = fixture({ payload: { result: 'real' } }, false)
  expect((await attempt()).status).toBe(403)
  expect(from).not.toHaveBeenCalledWith('events')
})
