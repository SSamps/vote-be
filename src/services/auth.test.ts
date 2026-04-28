import { describe, it, expect } from 'vitest'
import { signFacilitatorToken, verifyFacilitatorToken } from './auth.js'

// These tests cover the JWT sign/verify round-trip used to protect
// facilitator-only socket events (start-voting, end-voting, etc.).

describe('facilitator auth', () => {
  it('issues a token that verifies successfully for the correct room', () => {
    const token = signFacilitatorToken('room-abc')
    expect(verifyFacilitatorToken(token, 'room-abc')).toBe(true)
  })

  it('rejects a token when the roomId does not match the one it was issued for', () => {
    const token = signFacilitatorToken('room-abc')
    expect(verifyFacilitatorToken(token, 'room-xyz')).toBe(false)
  })

  it('rejects a completely invalid token string', () => {
    expect(verifyFacilitatorToken('not-a-jwt', 'room-abc')).toBe(false)
  })

  it('rejects an empty token string', () => {
    expect(verifyFacilitatorToken('', 'room-abc')).toBe(false)
  })

  it('each room gets a distinct token', () => {
    const token1 = signFacilitatorToken('room-1')
    const token2 = signFacilitatorToken('room-2')
    expect(token1).not.toBe(token2)
  })
})
