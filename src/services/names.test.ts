import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createRoom, deleteRoom, addParticipant } from './rooms.js'
import { assignName } from './names.js'

const ROOM = 'test-room'

describe('name generation', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    deleteRoom(ROOM)
    vi.useRealTimers()
  })

  it('returns a name in adjective-animal format', () => {
    const room = createRoom(ROOM, vi.fn())
    const name = assignName(room)
    // Two lowercase words separated by a hyphen
    expect(name).toMatch(/^[a-z]+-[a-z]+$/)
  })

  it('never assigns a name that is already taken in the room', () => {
    const room = createRoom(ROOM, vi.fn())
    addParticipant(room, 'socket-1', 'brave-fox', 'participant')

    // Run many times to confirm 'brave-fox' is never returned again
    for (let i = 0; i < 30; i++) {
      expect(assignName(room)).not.toBe('brave-fox')
    }
  })

  it('produces a unique name for each new participant', () => {
    const room = createRoom(ROOM, vi.fn())
    const names = new Set<string>()

    for (let i = 0; i < 20; i++) {
      const name = assignName(room)
      expect(names.has(name)).toBe(false) // must not have been seen before
      names.add(name)
      addParticipant(room, `socket-${i}`, name, 'participant')
    }
  })
})
