import type { AppServer, AppSocket, VotePayload, StartVotingPayload } from '../types.js'
import {
  getRoom,
  addParticipant,
  removeParticipant,
  hasFacilitator,
  recordVote,
  getVoteCount,
  setStage,
  setQuestions,
  resetVotes,
  clearVotes,
  calculateResults,
  roomSnapshot,
  deleteRoom,
} from '../services/rooms.js'
import { assignName } from '../services/names.js'

// How long to wait after the facilitator disconnects before closing the room.
// Covers the gap between a tab unloading and reloading on refresh.
const FACILITATOR_GRACE_MS = 10_000

export function registerSocketHandlers(io: AppServer, socket: AppSocket): void {
  const { roomId, role } = socket.data

  const room = getRoom(roomId)
  if (!room) {
    // Room expired between middleware check and connection handler (very unlikely)
    socket.emit('error', { message: 'Room not found' })
    socket.disconnect()
    return
  }

  if (role === 'facilitator' && hasFacilitator(room)) {
    // Guard against a race between two simultaneous facilitator connections
    socket.emit('error', { message: 'A facilitator is already in this room' })
    socket.disconnect()
    return
  }

  // Facilitator reconnected within the grace period — cancel the pending close
  if (role === 'facilitator' && room.facilitatorTimer !== null) {
    clearTimeout(room.facilitatorTimer)
    room.facilitatorTimer = null
  }

  let name: string
  const taken = new Set([...room.participants.values()].map(p => p.name))
  if (role === 'facilitator' && room.facilitatorName !== null && !taken.has(room.facilitatorName)) {
    name = room.facilitatorName
  } else {
    try {
      name = assignName(room)
    } catch (err) {
      console.error(`[connection] name pool exhausted in room ${roomId}:`, (err as Error).message)
      socket.emit('error', { message: 'Room is full' })
      socket.disconnect()
      return
    }
    if (role === 'facilitator') room.facilitatorName = name
  }

  addParticipant(room, socket.id, name, role)
  socket.join(roomId)

  socket.emit('room:state', roomSnapshot(room, socket.id))
  socket.to(roomId).emit('participant:joined', { name, role, voteCount: 0 as const })

  socket.on('vote', (raw: unknown) => {
    if (!isVotePayload(raw)) return

    const participant = room.participants.get(socket.id)
    if (!participant) return
    if (room.stage !== 'voting') return

    const { questionIndex, value } = raw
    const question = room.questions[questionIndex]
    if (!question || !question.options.includes(value)) {
      socket.emit('error', { message: 'Invalid vote' })
      return
    }

    recordVote(participant, questionIndex, value)
    io.to(room.id).emit('participant:voted', { name: participant.name, voteCount: getVoteCount(participant) })
  })

  socket.on('unvote', (raw: unknown) => {
    const participant = room.participants.get(socket.id)
    if (!participant) return
    if (room.stage !== 'voting') return

    const questionIndex = (raw as Record<string, unknown>)?.questionIndex
    if (typeof questionIndex !== 'number') return
    if (participant.votes[questionIndex] === null) return

    participant.votes[questionIndex] = null
    io.to(room.id).emit('participant:voted', { name: participant.name, voteCount: getVoteCount(participant) })
  })

  socket.on('start-voting', (raw: unknown) => {
    const participant = room.participants.get(socket.id)
    if (!participant) return

    if (participant.role !== 'facilitator') {
      socket.emit('error', { message: 'Not authorised: only the facilitator can start voting' })
      return
    }
    if (room.stage !== 'planning') return
    if (!isStartVotingPayload(raw)) return

    const { questions } = raw
    setQuestions(room, questions)
    setStage(room, 'voting')
    io.to(room.id).emit('stage:changed', { stage: 'voting', questions })
  })

  socket.on('end-voting', () => {
    const participant = room.participants.get(socket.id)
    if (!participant) return

    if (participant.role !== 'facilitator') {
      socket.emit('error', { message: 'Not authorised: only the facilitator can end voting' })
      return
    }
    if (room.stage !== 'voting') return

    const results = calculateResults(room)
    room.results = results
    setStage(room, 'review')

    io.to(room.id).emit('stage:changed', { stage: 'review' })
    io.to(room.id).emit('results', { questions: results })
  })

  socket.on('revote', () => {
    const participant = room.participants.get(socket.id)
    if (!participant) return

    if (participant.role !== 'facilitator') {
      socket.emit('error', { message: 'Not authorised: only the facilitator can restart voting' })
      return
    }
    if (room.stage !== 'review') return

    resetVotes(room)
    setStage(room, 'voting')
    io.to(room.id).emit('stage:changed', { stage: 'voting', questions: room.questions })
  })

  socket.on('reset', () => {
    const participant = room.participants.get(socket.id)
    if (!participant) return

    if (participant.role !== 'facilitator') {
      socket.emit('error', { message: 'Not authorised: only the facilitator can reset the room' })
      return
    }

    clearVotes(room)
    setStage(room, 'planning')

    io.to(room.id).emit('stage:changed', { stage: 'planning' })
    io.to(room.id).emit('room:reset', {})
  })

  socket.on('close-room', () => {
    const participant = room.participants.get(socket.id)
    if (!participant || participant.role !== 'facilitator') return

    io.to(room.id).emit('room:closed', {})
    deleteRoom(room.id)
  })

  socket.on('disconnect', () => {
    if (!getRoom(roomId)) return  // already closed via close-room

    const participant = room.participants.get(socket.id)
    if (!participant) return

    removeParticipant(room, socket.id)

    if (participant.role === 'facilitator') {
      socket.to(room.id).emit('participant:left', { name: participant.name })
      room.facilitatorTimer = setTimeout(() => {
        room.facilitatorTimer = null
        io.to(room.id).emit('room:closed', {})
        deleteRoom(room.id)
      }, FACILITATOR_GRACE_MS)
      return
    }

    socket.to(room.id).emit('participant:left', { name: participant.name })

    if (room.participants.size === 0) {
      deleteRoom(room.id)
    }
  })
}

function isVotePayload(data: unknown): data is VotePayload {
  if (typeof data !== 'object' || data === null) return false
  const d = data as Record<string, unknown>
  return typeof d.questionIndex === 'number' && typeof d.value === 'number'
}

const MAX_QUESTIONS = 20
const MAX_OPTIONS = 20
const MAX_PROMPT_LENGTH = 500

function isStartVotingPayload(data: unknown): data is StartVotingPayload {
  if (typeof data !== 'object' || data === null) return false
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.questions)) return false
  if (d.questions.length === 0 || d.questions.length > MAX_QUESTIONS) return false
  return (d.questions as unknown[]).every((q) => {
    if (typeof q !== 'object' || q === null) return false
    const qd = q as Record<string, unknown>
    if (typeof qd.prompt !== 'string') return false
    if (qd.prompt.trim().length === 0 || qd.prompt.length > MAX_PROMPT_LENGTH) return false
    if (!Array.isArray(qd.options)) return false
    const opts = qd.options as unknown[]
    if (opts.length < 2 || opts.length > MAX_OPTIONS) return false
    if (!opts.every((v) => typeof v === 'number' && Number.isFinite(v))) return false
    return new Set(opts).size === opts.length
  })
}
