import type { Server, Socket } from 'socket.io'

export type Stage = 'planning' | 'voting' | 'review'
export type Role = 'facilitator' | 'participant'

export interface Participant {
  socketId: string
  name: string
  role: Role
  votes: (number | null)[]
}

export interface Room {
  id: string
  stage: Stage
  questions: Array<{ prompt: string; options: number[] }>
  results: QuestionResult[] | null
  participants: Map<string, Participant>
  expiryTimer: ReturnType<typeof setTimeout>
  expiresAt: number
  facilitatorName: string | null
  facilitatorTimer: ReturnType<typeof setTimeout> | null
}

export interface ParticipantView {
  name: string
  role: Role
  voteCount: number
}

export interface SocketData {
  roomId: string
  role: Role
}

// ── Socket.io event maps ──────────────────────────────────────────────────────

export interface ClientToServerEvents {
  vote: (payload: VotePayload) => void
  unvote: (payload: { questionIndex: number }) => void
  'start-voting': (payload: StartVotingPayload) => void
  'end-voting': (payload: Record<string, never>) => void
  revote: (payload: Record<string, never>) => void
  reset: (payload: Record<string, never>) => void
  'close-room': (payload: Record<string, never>) => void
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
  questionIndex: number
  value: number
}

export interface StartVotingPayload {
  questions: Array<{ prompt: string; options: number[] }>
}

// ── Server → Client payloads ──────────────────────────────────────────────────

export interface RoomStatePayload {
  roomId: string
  stage: Stage
  questions: Array<{ prompt: string; options: number[] }>
  myVotes: (number | null)[]
  results: ResultsPayload | null
  myName: string
  myRole: Role
  participants: ParticipantView[]
  expiresAt: number
}

export interface ParticipantJoinedPayload {
  name: string
  role: Role
  voteCount: 0
}

export interface ParticipantLeftPayload {
  name: string
}

export interface ParticipantVotedPayload {
  name: string
  voteCount: number
}

export interface StageChangedPayload {
  stage: Stage
  questions?: Array<{ prompt: string; options: number[] }>
}

export interface QuestionResult {
  prompt: string
  count: number
  average: number | null
  median: number | null
  mode: number[] | null
  breakdown: Array<{ value: number; votes: number }>
}

export interface ResultsPayload {
  questions: QuestionResult[]
}

export interface ErrorPayload {
  message: string
}
