import type { Server, Socket } from 'socket.io'

export type Stage = 'planning' | 'voting' | 'review'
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
  prompt: string | null
  options: number[]
  participants: Map<string, Participant>
  expiryTimer: ReturnType<typeof setTimeout>
  expiresAt: number
  facilitatorName: string | null
  facilitatorTimer: ReturnType<typeof setTimeout> | null
}

export interface ParticipantView {
  name: string
  role: Role
  hasVoted: boolean
}

export interface SocketData {
  roomId: string
  role: Role
}

// ── Socket.io event maps ──────────────────────────────────────────────────────

export interface ClientToServerEvents {
  vote: (payload: VotePayload) => void
  unvote: (payload: Record<string, never>) => void
  'start-voting': (payload: StartVotingPayload) => void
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
  'room:closed': (payload: Record<string, never>) => void
  error: (payload: ErrorPayload) => void
}

export type AppServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>
export type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>

// ── Client → Server payloads ──────────────────────────────────────────────────

export interface VotePayload {
  value: number
}

export interface StartVotingPayload {
  prompt: string
  options: number[]
}

// ── Server → Client payloads ──────────────────────────────────────────────────

export interface RoomStatePayload {
  roomId: string
  stage: Stage
  prompt: string | null
  options: number[]
  myName: string
  myRole: Role
  participants: ParticipantView[]
  expiresAt: number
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
  hasVoted: boolean
}

export interface StageChangedPayload {
  stage: Stage
  prompt?: string
  options?: number[]
}

export interface ResultsPayload {
  average: number | null
  count: number
}

export interface ErrorPayload {
  message: string
}
