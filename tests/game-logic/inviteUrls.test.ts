/** @jest-environment node */

import { buildInviteUrls } from '@/lib/share/inviteUrls'

describe('buildInviteUrls', () => {
  it('builds join and observer links for a game code', () => {
    expect(buildInviteUrls('https://play.example', 'WXYZ')).toEqual({
      join: 'https://play.example/game/join?code=WXYZ',
      observer: 'https://play.example/observer/WXYZ',
    })
  })

  it('strips a trailing slash from the origin', () => {
    expect(buildInviteUrls('https://play.example/', 'AB CD')).toEqual({
      join: 'https://play.example/game/join?code=AB%20CD',
      observer: 'https://play.example/observer/AB%20CD',
    })
  })
})