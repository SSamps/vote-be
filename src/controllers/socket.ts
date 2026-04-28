import type { AppServer, AppSocket, VotePayload, StartVotingPayload } from '../types.js'
import {
  getRoom,
  addParticipant,
  removeParticipant,
  hasFacilitator,
  recordVote,
  setStage,
  setVoteConfig,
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
  socket.to(roomId).emit('participant:joined', { name, role, hasVoted: false })

  socket.on('vote', (raw: unknown) => {
    if (!isVotePayload(raw)) return

    const participant = room.participants.get(socket.id)
    if (!participant) return
    if (room.stage !== 'voting') return

    const { value } = raw
    if (!room.options.includes(value)) {
      socket.emit('error', { message: 'Invalid vote value' })
      return
    }

    recordVote(participant, value)
    io.to(room.id).emit('participant:voted', { name: participant.name, hasVoted: true })
  })

  socket.on('unvote', () => {
    const participant = room.participants.get(socket.id)
    if (!participant) return
    if (room.stage !== 'voting') return
    if (participant.vote === null) return

    participant.vote = null
    io.to(room.id).emit('participant:voted', { name: participant.name, hasVoted: false })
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

    const { prompt, options } = raw
    setVoteConfig(room, prompt, options)
    setStage(room, 'voting')
    io.to(room.id).emit('stage:changed', { stage: 'voting', prompt, options })
  })

  socket.on('end-voting', () => {
    const participant = room.participants.get(socket.id)
    if (!participant) return

    if (participant.role !== 'facilitator') {
      socket.emit('error', { message: 'Not authorised: only the facilitator can end voting' })
      return
    }
    if (room.stage !== 'voting') return

    setStage(room, 'review')
    const results = calculateResults(room)

    io.to(room.id).emit('stage:changed', { stage: 'review' })
    io.to(room.id).emit('results', results)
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

  socket.on('disconnect', () => {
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
  return typeof (data as Record<string, unknown>).value === 'number'
}

function isStartVotingPayload(data: unknown): data is StartVotingPayload {
  if (typeof data !== 'object' || data === null) return false
  const d = data as Record<string, unknown>
  return (
    typeof d.prompt === 'string' &&
    Array.isArray(d.options) &&
    (d.options as unknown[]).every((v) => typeof v === 'number')
  )
}
