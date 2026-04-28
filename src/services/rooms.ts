import type { Room, Participant, Role, Stage, ParticipantView, ResultsPayload, RoomStatePayload } from '../types.js'

export const ROOM_TTL_MS = 2 * 60 * 60 * 1000

const rooms = new Map<string, Room>()

export function createRoom(roomId: string, onExpire: () => void): Room {
  const expiresAt = Date.now() + ROOM_TTL_MS
  const expiryTimer = setTimeout(() => {
    rooms.delete(roomId)
    onExpire()
  }, ROOM_TTL_MS)

  const room: Room = { id: roomId, stage: 'planning', prompt: null, options: [], participants: new Map(), expiryTimer, expiresAt, facilitatorName: null, facilitatorTimer: null }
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
  room.participants.set(socketId, { socketId, name, role, vote: null })
}

export function removeParticipant(room: Room, socketId: string): void {
  room.participants.delete(socketId)
}

export function hasFacilitator(room: Room): boolean {
  return [...room.participants.values()].some(p => p.role === 'facilitator')
}

export function recordVote(participant: Participant, value: number): void {
  participant.vote = value
}

export function setStage(room: Room, stage: Stage): void {
  room.stage = stage
}

export function setVoteConfig(room: Room, prompt: string, options: number[]): void {
  room.prompt = prompt
  room.options = options
}

export function clearVotes(room: Room): void {
  for (const participant of room.participants.values()) {
    participant.vote = null
  }
}

export function calculateResults(room: Room): ResultsPayload {
  const votes = [...room.participants.values()]
    .map(p => p.vote)
    .filter((v): v is number => v !== null)

  if (votes.length === 0) return { average: null, count: 0 }

  const sum = votes.reduce((acc, v) => acc + v, 0)
  const average = Math.round((sum / votes.length) * 10) / 10

  return { average, count: votes.length }
}

export function roomSnapshot(room: Room, mySocketId: string): RoomStatePayload {
  const me = room.participants.get(mySocketId)
  if (!me) throw new Error(`Socket ${mySocketId} not found in room ${room.id}`)

  const participants: ParticipantView[] = [...room.participants.values()].map(p => ({
    name: p.name,
    role: p.role,
    hasVoted: p.vote !== null,
  }))

  return { roomId: room.id, stage: room.stage, prompt: room.prompt, options: room.options, myName: me.name, myRole: me.role, participants, expiresAt: room.expiresAt }
}
