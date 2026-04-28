import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import express from 'express'
import request from 'supertest'
import { createRestRouter } from './rest.js'
import { getRoom, deleteRoom } from '../services/rooms.js'
import type { AppServer } from '../types.js'

// The REST router calls io.in(roomId).emit(...) only inside the room-expiry
// callback. Fake timers prevent that callback from ever firing during tests,
// so a minimal mock is all we need — no real Socket.io server required.
const mockIo = {
  in: () => ({ emit: vi.fn(), disconnectSockets: vi.fn() }),
} as unknown as AppServer

const app = express()
app.use(express.json())
app.use('/', createRestRouter(mockIo))

describe('REST endpoints', () => {
  // Fake timers stop the 2-hour room-expiry setTimeouts from running.
  beforeAll(() => vi.useFakeTimers())
  afterAll(() => vi.useRealTimers())

  // ── GET /health ────────────────────────────────────────────────────────────

  describe('GET /health', () => {
    it('returns { ok: true } with a 200 status', async () => {
      const res = await request(app).get('/health')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
    })
  })

  // ── POST /rooms ────────────────────────────────────────────────────────────

  describe('POST /rooms', () => {
    // Keep track of the room created in each test so we can clean it up.
    let createdRoomId = ''

    afterEach(() => {
      if (createdRoomId) {
        deleteRoom(createdRoomId)
        createdRoomId = ''
      }
    })

    it('creates a room and returns a roomId string and a JWT token string', async () => {
      const res = await request(app).post('/rooms')
      expect(res.status).toBe(201)
      expect(typeof res.body.roomId).toBe('string')
      expect(res.body.roomId.length).toBeGreaterThan(0)
      expect(typeof res.body.token).toBe('string')
      expect(res.body.token.length).toBeGreaterThan(0)
      createdRoomId = res.body.roomId
    })

    it('adds the new room to the in-memory store', async () => {
      const res = await request(app).post('/rooms')
      createdRoomId = res.body.roomId
      expect(getRoom(createdRoomId)).not.toBeNull()
    })

    it('each POST creates a room with a unique ID', async () => {
      const res1 = await request(app).post('/rooms')
      const res2 = await request(app).post('/rooms')
      expect(res1.body.roomId).not.toBe(res2.body.roomId)
      deleteRoom(res1.body.roomId)
      deleteRoom(res2.body.roomId)
    })
  })

  // ── GET /rooms/:roomId ─────────────────────────────────────────────────────

  describe('GET /rooms/:roomId', () => {
    let testRoomId = ''

    // Create one room shared across all tests in this describe block
    beforeAll(async () => {
      const res = await request(app).post('/rooms')
      testRoomId = res.body.roomId
    })

    afterAll(() => {
      if (testRoomId) deleteRoom(testRoomId)
    })

    it('returns the room ID and exists:true for a real room', async () => {
      const res = await request(app).get(`/rooms/${testRoomId}`)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ roomId: testRoomId, exists: true })
    })

    it('returns 404 for a room code that was never created', async () => {
      const res = await request(app).get('/rooms/doesnotexist')
      expect(res.status).toBe(404)
    })

    it('returns 404 for a room code that is too long or contains special characters', async () => {
      // ROOM_ID_RE = /^[A-Za-z0-9_-]{1,12}$/ — anything outside that is rejected
      const tooLong = await request(app).get('/rooms/this-is-way-too-long-to-be-a-room-id')
      expect(tooLong.status).toBe(404)

      const specialChars = await request(app).get('/rooms/bad!chars')
      expect(specialChars.status).toBe(404)
    })
  })
})
