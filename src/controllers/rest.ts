import { Router } from 'express'
import { nanoid } from 'nanoid'
import rateLimit from 'express-rate-limit'

import type { AppServer } from '../types.js'
import { createRoom, getRoom } from '../services/rooms.js'
import { signFacilitatorToken } from '../services/auth.js'

const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,12}$/

const createRoomLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
})

export function createRestRouter(io: AppServer): Router {
  const router = Router()

  router.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  router.post('/rooms', createRoomLimiter, (_req, res) => {
    const roomId = nanoid(6)
    createRoom(roomId, () => {
      io.in(roomId).emit('room:closed', {})
      io.in(roomId).disconnectSockets(true)
      console.log(`Room ${roomId} expired after 2 hours`)
    })
    const token = signFacilitatorToken(roomId)
    res.status(201).json({ roomId, token })
  })

  router.get('/rooms/:roomId', (req, res) => {
    if (!ROOM_ID_RE.test(req.params.roomId)) {
      res.status(404).json({ error: 'Room not found' })
      return
    }
    const room = getRoom(req.params.roomId)
    if (!room) {
      res.status(404).json({ error: 'Room not found' })
      return
    }
    res.json({ roomId: room.id, exists: true })
  })

  return router
}
