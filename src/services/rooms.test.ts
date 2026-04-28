import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  createRoom,
  deleteRoom,
  getRoom,
  addParticipant,
  removeParticipant,
  hasFacilitator,
  getVoteCount,
  recordVote,
  setQuestions,
  resetVotes,
  clearVotes,
  calculateResults,
} from './rooms.js'

// Each test creates a room with this ID and cleans it up in afterEach.
// This prevents state leaking between tests (rooms live in a module-level Map).
const ROOM = 'test-room'

describe('rooms service', () => {
  // Fake timers prevent the real 2-hour expiry setTimeout from running.
  // Without this, Node would warn about open handles after the tests finish.
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    deleteRoom(ROOM)
    vi.useRealTimers()
  })

  // ── createRoom / getRoom / deleteRoom ──────────────────────────────────────

  it('creates a room that can be retrieved by its ID', () => {
    createRoom(ROOM, vi.fn())
    const room = getRoom(ROOM)
    expect(room).not.toBeNull()
    expect(room!.id).toBe(ROOM)
    expect(room!.stage).toBe('planning')
    expect(room!.questions).toHaveLength(0)
  })

  it('returns null for a room that does not exist', () => {
    expect(getRoom('no-such-room')).toBeNull()
  })

  it('removes a room so it is no longer retrievable', () => {
    createRoom(ROOM, vi.fn())
    deleteRoom(ROOM)
    expect(getRoom(ROOM)).toBeNull()
  })

  // ── addParticipant / removeParticipant / hasFacilitator ───────────────────

  it('tracks participants and detects the facilitator role', () => {
    const room = createRoom(ROOM, vi.fn())

    expect(hasFacilitator(room)).toBe(false)
    expect(room.participants.size).toBe(0)

    addParticipant(room, 'socket-1', 'gentle-otter', 'facilitator')
    expect(hasFacilitator(room)).toBe(true)
    expect(room.participants.size).toBe(1)

    addParticipant(room, 'socket-2', 'brave-fox', 'participant')
    expect(room.participants.size).toBe(2)

    removeParticipant(room, 'socket-1') // facilitator leaves
    expect(hasFacilitator(room)).toBe(false)
    expect(room.participants.size).toBe(1)
  })

  // ── getVoteCount / recordVote ─────────────────────────────────────────────

  it('counts only questions that have been answered (non-null votes)', () => {
    const room = createRoom(ROOM, vi.fn())
    setQuestions(room, [
      { prompt: 'Q1', options: [1, 2, 3] },
      { prompt: 'Q2', options: [1, 2, 3] },
    ])
    addParticipant(room, 's1', 'alice', 'participant')
    const p = room.participants.get('s1')!

    expect(getVoteCount(p)).toBe(0)

    recordVote(p, 0, 2) // answer Q1
    expect(getVoteCount(p)).toBe(1)

    recordVote(p, 1, 3) // answer Q2
    expect(getVoteCount(p)).toBe(2)
  })

  // ── setQuestions / resetVotes / clearVotes ────────────────────────────────

  it('setQuestions resets all participant votes to unanswered', () => {
    const room = createRoom(ROOM, vi.fn())
    setQuestions(room, [{ prompt: 'Q1', options: [1, 2, 3] }])
    addParticipant(room, 's1', 'alice', 'participant')
    recordVote(room.participants.get('s1')!, 0, 3)

    // Changing questions clears votes even for the same question set
    setQuestions(room, [{ prompt: 'Q1', options: [1, 2, 3] }])
    expect(getVoteCount(room.participants.get('s1')!)).toBe(0)
  })

  it('resetVotes clears votes but keeps the questions in place', () => {
    const room = createRoom(ROOM, vi.fn())
    setQuestions(room, [{ prompt: 'Q1', options: [1, 2, 3] }])
    addParticipant(room, 's1', 'alice', 'participant')
    recordVote(room.participants.get('s1')!, 0, 2)

    resetVotes(room)

    expect(getVoteCount(room.participants.get('s1')!)).toBe(0)
    expect(room.questions).toHaveLength(1) // questions still there
  })

  it('clearVotes removes both votes and questions', () => {
    const room = createRoom(ROOM, vi.fn())
    setQuestions(room, [{ prompt: 'Q1', options: [1, 2, 3] }])
    addParticipant(room, 's1', 'alice', 'participant')
    recordVote(room.participants.get('s1')!, 0, 2)

    clearVotes(room)

    expect(room.questions).toHaveLength(0)
    expect(room.participants.get('s1')!.votes).toHaveLength(0)
  })

  // ── calculateResults ──────────────────────────────────────────────────────

  describe('calculateResults', () => {
    it('returns all-null stats when no one has voted', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Task size', options: [1, 2, 3, 5, 8] }])

      const [result] = calculateResults(room)
      expect(result.count).toBe(0)
      expect(result.average).toBeNull()
      expect(result.median).toBeNull()
      expect(result.mode).toBeNull()
    })

    it('calculates average rounded to one decimal place', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Q', options: [1, 2, 3, 5, 8] }])
      addParticipant(room, 's1', 'a', 'participant')
      addParticipant(room, 's2', 'b', 'participant')
      addParticipant(room, 's3', 'c', 'participant')
      recordVote(room.participants.get('s1')!, 0, 5)
      recordVote(room.participants.get('s2')!, 0, 5)
      recordVote(room.participants.get('s3')!, 0, 3)
      // (5 + 5 + 3) / 3 = 4.333... → rounds to 4.3

      const [result] = calculateResults(room)
      expect(result.count).toBe(3)
      expect(result.average).toBe(4.3)
    })

    it('calculates median for an even number of votes (average of two middle values)', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Q', options: [1, 2, 3, 5, 8] }])
      addParticipant(room, 's1', 'a', 'participant')
      addParticipant(room, 's2', 'b', 'participant')
      addParticipant(room, 's3', 'c', 'participant')
      addParticipant(room, 's4', 'd', 'participant')
      recordVote(room.participants.get('s1')!, 0, 3)
      recordVote(room.participants.get('s2')!, 0, 1)
      recordVote(room.participants.get('s3')!, 0, 5)
      recordVote(room.participants.get('s4')!, 0, 2)
      // Sorted: [1, 2, 3, 5] → two middle values are 2 and 3 → median = 2.5

      const [result] = calculateResults(room)
      expect(result.median).toBe(2.5)
    })

    it('identifies a single mode when one value appears most', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Q', options: [1, 2, 3, 5, 8] }])
      addParticipant(room, 's1', 'a', 'participant')
      addParticipant(room, 's2', 'b', 'participant')
      addParticipant(room, 's3', 'c', 'participant')
      recordVote(room.participants.get('s1')!, 0, 5)
      recordVote(room.participants.get('s2')!, 0, 5)
      recordVote(room.participants.get('s3')!, 0, 3)

      const [result] = calculateResults(room)
      expect(result.mode).toEqual([5])
    })

    it('returns multiple values in mode when there is a tie', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Q', options: [1, 2, 3, 5, 8] }])
      addParticipant(room, 's1', 'a', 'participant')
      addParticipant(room, 's2', 'b', 'participant')
      addParticipant(room, 's3', 'c', 'participant')
      addParticipant(room, 's4', 'd', 'participant')
      recordVote(room.participants.get('s1')!, 0, 3)
      recordVote(room.participants.get('s2')!, 0, 3)
      recordVote(room.participants.get('s3')!, 0, 5)
      recordVote(room.participants.get('s4')!, 0, 5)

      const [result] = calculateResults(room)
      expect(result.mode).toHaveLength(2)
      expect(result.mode).toEqual(expect.arrayContaining([3, 5]))
    })

    it('includes all configured options in the breakdown even when vote count is zero', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [{ prompt: 'Q', options: [1, 2, 3, 5, 8] }])
      addParticipant(room, 's1', 'a', 'participant')
      recordVote(room.participants.get('s1')!, 0, 1)

      const [result] = calculateResults(room)
      expect(result.breakdown).toHaveLength(5) // one entry per option
      expect(result.breakdown.find((b) => b.value === 1)?.votes).toBe(1)
      expect(result.breakdown.find((b) => b.value === 8)?.votes).toBe(0)
    })

    it('calculates results independently for each question', () => {
      const room = createRoom(ROOM, vi.fn())
      setQuestions(room, [
        { prompt: 'Q1', options: [1, 2, 3] },
        { prompt: 'Q2', options: [1, 2, 3] },
      ])
      addParticipant(room, 's1', 'alice', 'participant')
      recordVote(room.participants.get('s1')!, 0, 1)
      recordVote(room.participants.get('s1')!, 1, 3)

      const results = calculateResults(room)
      expect(results[0].average).toBe(1)
      expect(results[1].average).toBe(3)
    })
  })
})
