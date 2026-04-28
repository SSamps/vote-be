import jwt from 'jsonwebtoken'

import { config } from '../config.js'

const ROOM_TTL_SECONDS = 2 * 60 * 60

interface FacilitatorClaims {
  roomId: string
  role: 'facilitator'
}

export function signFacilitatorToken(roomId: string): string {
  const payload: FacilitatorClaims = { roomId, role: 'facilitator' }
  return jwt.sign(payload, config.jwtSecret, { expiresIn: ROOM_TTL_SECONDS })
}

export function verifyFacilitatorToken(token: string, roomId: string): boolean {
  try {
    const claims = jwt.verify(token, config.jwtSecret) as FacilitatorClaims
    return claims.role === 'facilitator' && claims.roomId === roomId
  } catch {
    return false
  }
}
