import jwt from 'jsonwebtoken'

const ROOM_TTL_SECONDS = 2 * 60 * 60

const rawSecret = process.env.JWT_SECRET
if (!rawSecret) throw new Error('JWT_SECRET environment variable is required')
const JWT_SECRET: string = rawSecret

interface FacilitatorClaims {
  roomId: string
  role: 'facilitator'
}

export function signFacilitatorToken(roomId: string): string {
  const payload: FacilitatorClaims = { roomId, role: 'facilitator' }
  return jwt.sign(payload, JWT_SECRET, { expiresIn: ROOM_TTL_SECONDS })
}

export function verifyFacilitatorToken(token: string, roomId: string): boolean {
  try {
    const claims = jwt.verify(token, JWT_SECRET) as FacilitatorClaims
    return claims.role === 'facilitator' && claims.roomId === roomId
  } catch {
    return false
  }
}
