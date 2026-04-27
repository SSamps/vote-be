import type { Server, Socket } from 'socket.io'

export type Stage = 'voting' | 'review'
export type Role = 'facilitator' | 'participant'

export interface Participant {
  socketId: string
  name: string
  role: Role
  vote: number | null
}

export interface Room {
  id: string
  stage: Stage
  participants: Map<string, Participant>
  expiryTimer: ReturnType<typeof setTimeout>
}

export interface ParticipantView {
  name: string
  role: Role
  hasVoted: boolean
}

// ── Socket.io event maps ──────────────────────────────────────────────────────

export interface ClientToServerEvents {
  join: (payload: JoinPayload) => void
  vote: (payload: VotePayload) => void
  'end-voting': (payload: Record<string, never>) => void
  reset: (payload: Record<string, never>) => void
}

export interface ServerToClientEvents {
  'room:state': (payload: RoomStatePayload) => void
  'participant:joined': (payload: ParticipantJoinedPayload) => void
  'participant:left': (payload: ParticipantLeftPayload) => void
  'participant:voted': (payload: ParticipantVotedPayload) => void
  'stage:changed': (payload: StageChangedPayload) => void
  results: (payload: ResultsPayload) => void
  'room:reset': (payload: Record<string, never>) => void
  error: (payload: ErrorPayload) => void
}

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents>
export type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>

// ── Client → Server payloads ──────────────────────────────────────────────────

export interface JoinPayload {
  roomId: string
  role: Role
  token?: string
}

export interface VotePayload {
  value: number
}

// ── Server → Client payloads ──────────────────────────────────────────────────

export interface RoomStatePayload {
  roomId: string
  stage: Stage
  myName: string
  myRole: Role
  participants: ParticipantView[]
}

export interface ParticipantJoinedPayload {
  name: string
  role: Role
  hasVoted: false
}

export interface ParticipantLeftPayload {
  name: string
}

export interface ParticipantVotedPayload {
  name: string
  hasVoted: true
}

export interface StageChangedPayload {
  stage: Stage
}

export interface ResultsPayload {
  average: number | null
  count: number
}

export interface ErrorPayload {
  message: string
}
