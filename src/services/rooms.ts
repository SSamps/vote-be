import type { Room, Participant, Role, Stage, ParticipantView, QuestionResult, ResultsPayload, RoomStatePayload } from '../types.js'

export const ROOM_TTL_MS = 2 * 60 * 60 * 1000

const rooms = new Map<string, Room>()

export function createRoom(roomId: string, onExpire: () => void): Room {
  const expiresAt = Date.now() + ROOM_TTL_MS
  const expiryTimer = setTimeout(() => {
    rooms.delete(roomId)
    onExpire()
  }, ROOM_TTL_MS)

  const room: Room = {
    id: roomId,
    stage: 'planning',
    questions: [],
    results: null,
    participants: new Map(),
    expiryTimer,
    expiresAt,
    facilitatorName: null,
    facilitatorTimer: null,
  }
  rooms.set(roomId, room)
  return room
}

export function getRoom(roomId: string): Room | null {
  return rooms.get(roomId) ?? null
}

export function deleteRoom(roomId: string): void {
  const room = rooms.get(roomId)
  if (room) {
    clearTimeout(room.expiryTimer)
    if (room.facilitatorTimer !== null) clearTimeout(room.facilitatorTimer)
    rooms.delete(roomId)
  }
}

export function addParticipant(room: Room, socketId: string, name: string, role: Role): void {
  room.participants.set(socketId, { socketId, name, role, votes: room.questions.map(() => null) })
}

export function removeParticipant(room: Room, socketId: string): void {
  room.participants.delete(socketId)
}

export function hasFacilitator(room: Room): boolean {
  return [...room.participants.values()].some(p => p.role === 'facilitator')
}

export function getVoteCount(participant: Participant): number {
  return participant.votes.filter(v => v !== null).length
}

export function recordVote(participant: Participant, questionIndex: number, value: number): void {
  participant.votes[questionIndex] = value
}

export function setStage(room: Room, stage: Stage): void {
  room.stage = stage
}

export function setQuestions(room: Room, questions: Array<{ prompt: string; options: number[] }>): void {
  room.questions = questions
  for (const p of room.participants.values()) {
    p.votes = questions.map(() => null)
  }
}

export function resetVotes(room: Room): void {
  for (const p of room.participants.values()) {
    p.votes = room.questions.map(() => null)
  }
  room.results = null
}

export function clearVotes(room: Room): void {
  for (const p of room.participants.values()) {
    p.votes = []
  }
  room.questions = []
  room.results = null
}

export function calculateResults(room: Room): QuestionResult[] {
  return room.questions.map((q, i) => {
    const votes = [...room.participants.values()]
      .map(p => p.votes[i])
      .filter((v): v is number => v !== null)

    const breakdown = q.options.map(value => ({
      value,
      votes: votes.filter(v => v === value).length,
    }))

    if (votes.length === 0) {
      return { prompt: q.prompt, count: 0, average: null, median: null, mode: null, breakdown }
    }

    const count = votes.length
    const sum = votes.reduce((acc, v) => acc + v, 0)
    const average = Math.round((sum / count) * 10) / 10

    const sorted = [...votes].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 === 0
      ? Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10
      : sorted[mid]

    const maxVotes = Math.max(...breakdown.map(b => b.votes))
    const mode = breakdown.filter(b => b.votes === maxVotes).map(b => b.value)

    return { prompt: q.prompt, count, average, median, mode, breakdown }
  })
}

export function roomSnapshot(room: Room, mySocketId: string): RoomStatePayload {
  const me = room.participants.get(mySocketId)
  if (!me) throw new Error(`Socket ${mySocketId} not found in room ${room.id}`)

  const participants: ParticipantView[] = [...room.participants.values()].map(p => ({
    name: p.name,
    role: p.role,
    voteCount: getVoteCount(p),
  }))

  const results: ResultsPayload | null = room.results ? { questions: room.results } : null

  return {
    roomId: room.id,
    stage: room.stage,
    questions: room.questions,
    myVotes: me.votes,
    results,
    myName: me.name,
    myRole: me.role,
    participants,
    expiresAt: room.expiresAt,
  }
}
