import type { AppSocket } from '../types.js'
import { getRoom, hasFacilitator } from '../services/rooms.js'
import { verifyFacilitatorToken } from '../services/auth.js'

export function connectionMiddleware(socket: AppSocket, next: (err?: Error) => void): void {
  const auth = socket.handshake.auth as Record<string, unknown>

  const roomId = typeof auth.roomId === 'string' ? auth.roomId : null
  const role =
    auth.role === 'facilitator' || auth.role === 'participant' ? auth.role : null
  const token = typeof auth.token === 'string' ? auth.token : undefined

  if (!roomId || !role) {
    next(new Error('Invalid connection parameters'))
    return
  }

  const room = getRoom(roomId)
  if (!room) {
    next(new Error('Room not found'))
    return
  }

  if (role === 'facilitator') {
    if (!token || !verifyFacilitatorToken(token, roomId)) {
      next(new Error('Invalid or expired facilitator token'))
      return
    }
    if (hasFacilitator(room)) {
      next(new Error('A facilitator is already in this room'))
      return
    }
  }

  socket.data.roomId = roomId
  socket.data.role = role
  next()
}
