# vote-be — Architecture

## Overview

`vote-be` is a Node.js/Express backend that powers the Vote SPA. It handles room creation via REST and all real-time events via Socket.io. All state is in-process; there is no database.

## Project structure

```
src/
  index.ts          — Entry point: registers global error handlers, listens on PORT
  app.ts            — Express + Socket.io wiring; exports { app, io, server }
  config.ts         — Validates all required env vars at startup; exports typed config
  types.ts          — Shared TypeScript types and Socket.io event maps
  @types/
    environment.d.ts — ProcessEnv interface augmentation
  controllers/
    rest.ts         — POST /rooms, GET /rooms/:roomId, GET /health
    socket.ts       — Connection handler: all socket event registration
  middleware/
    connection.ts   — io.use() middleware: validates handshake auth, sets socket.data
    index.ts        — setupMiddleware(io): registers all connection middleware
  services/
    rooms.ts        — In-memory Map + all room mutation functions
    names.ts        — Word lists + name assignment helper
    auth.ts         — JWT sign / verify for facilitator tokens
docker/
  dev/Dockerfile    — Dev image: node:22-alpine, tsx watch (no compile step)
Dockerfile          — Two-stage prod image: tsc build → node:22-alpine runtime
```

## State model

All state lives in a single `Map<roomId, Room>` held in `services/rooms.ts`. There is no persistence — if the process restarts, all rooms are lost.

```ts
type Stage = 'planning' | 'voting' | 'review'
type Role  = 'facilitator' | 'participant'

interface Room {
  id: string
  stage: Stage
  questions: Array<{ prompt: string; options: number[] }>  // set by facilitator before voting
  results: QuestionResult[] | null                         // populated when voting ends
  participants: Map<string, Participant>
  expiryTimer: ReturnType<typeof setTimeout>  // auto-deletes room after 2 hours
  expiresAt: number                           // Unix ms timestamp of expiry; sent to clients
  facilitatorName: string | null              // persisted across reconnects within grace period
  facilitatorTimer: ReturnType<typeof setTimeout> | null  // pending room-close after facilitator disconnect
}

interface Participant {
  socketId: string
  name: string               // adjective-animal, unique within room
  role: Role
  votes: (number | null)[]   // indexed by question; null until voted; hidden until review stage
}

interface QuestionResult {
  prompt: string
  count: number
  average: number | null   // mean, rounded to 1 d.p.; null if no votes
  median: number | null
  mode: number[] | null    // array — multiple values if tied
  breakdown: Array<{ value: number; votes: number }>  // per-option vote counts (all options, including zero)
}
```

Rooms are deleted when:
- The facilitator explicitly closes the room via the `close-room` event
- The facilitator disconnects and does not reconnect within the grace period (10 seconds)
- The 2-hour expiry timer fires
- All participants leave while there is no active facilitator

## Facilitator auth

Facilitator actions (`start-voting`, `end-voting`, `revote`, `reset`, `close-room`) are protected by a short-lived JWT issued at room creation time.

### Flow

1. `POST /rooms` creates the room and returns `{ roomId, token }`.  
   `token` is a signed JWT: `{ roomId, role: 'facilitator', exp: now + 2h }`.
2. The frontend stores the token in `localStorage` keyed by roomId, so it is shared across browser tabs.
3. When opening a socket, the client passes auth in the handshake options:  
   `io(BACKEND_URL, { auth: { roomId, role, token } })` — `token` required for facilitators.
4. The `io.use()` connection middleware validates the auth before the connection event fires:  
   verifies the JWT signature, confirms `roomId` matches, and rejects if a facilitator is already present.  
   On success it sets `socket.data.roomId` and `socket.data.role`.
5. A server-side `setTimeout` also expires and deletes the room after 2 hours, disconnecting all remaining sockets.

### What this protects against

- A participant claiming the facilitator role without the token.
- A stale facilitator session continuing after the room has expired.

### What it does not protect against

Participants joining freely is intentional — the room URL acts as a shared secret for participants. Participant actions (voting) are scoped to their own record and carry no privilege.

### Environment variable

`JWT_SECRET` must be set. The server throws on startup if it is missing. Use a long random string in production.

## HTTP security headers

All responses include security headers set by the `helmet` middleware (registered before the CORS and route middleware). The defaults cover:

| Header | Value | Purpose |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` | Restricts resource loading to same origin |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing |
| `X-Frame-Options` | `SAMEORIGIN` | Blocks clickjacking via iframe embedding |
| `Strict-Transport-Security` | `max-age=15552000` | Enforces HTTPS in supporting browsers |
| `Referrer-Policy` | `no-referrer` | Suppresses the Referer header on cross-origin requests |

## REST endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check — returns `{ ok: true }` |
| `POST` | `/rooms` | Create a room — returns `{ roomId, token }` |
| `GET` | `/rooms/:roomId` | Check room exists — returns `{ roomId, exists: true }` or 404 |

## Socket.io events

### Handshake auth

Auth is passed in the Socket.io handshake `auth` object (not as events):

| Field | Type | Description |
|---|---|---|
| `roomId` | `string` | Room to join |
| `role` | `'facilitator' \| 'participant'` | Requested role |
| `token` | `string?` | Facilitator JWT; required when `role === 'facilitator'` |

### Client → Server

| Event | Payload | Who | Description |
|---|---|---|---|
| `start-voting` | `{ questions: Array<{ prompt, options }> }` | Facilitator | Moves from planning to voting; sets the questions. Validated: 1–20 questions; prompt non-empty and ≤ 500 chars; 2–20 options per question; options must be unique finite numbers |
| `vote` | `{ questionIndex: number, value: number }` | Anyone | Submit a vote for one question; value must be in `options` |
| `unvote` | `{ questionIndex: number }` | Anyone | Withdraw a vote for one question |
| `end-voting` | `{}` | Facilitator | Closes voting, calculates results, moves to review |
| `revote` | `{}` | Facilitator | From review: clears votes, returns to voting with the same questions |
| `reset` | `{}` | Facilitator | Clears questions and votes, returns to planning |
| `close-room` | `{}` | Facilitator | Immediately closes the room for all participants (bypasses the reconnect grace period) |

### Server → Client

| Event | Payload | Description |
|---|---|---|
| `room:state` | Full snapshot (see below) | Sent to joining socket only |
| `participant:joined` | `{ name, role, voteCount: 0 }` | Broadcast to existing room members |
| `participant:left` | `{ name }` | Broadcast on disconnect |
| `participant:voted` | `{ name, voteCount: number }` | Broadcast on vote/unvote; voteCount is number of questions answered |
| `stage:changed` | `{ stage, questions? }` | Broadcast when stage changes; `questions` included when entering voting |
| `results` | `{ questions: QuestionResult[] }` | Broadcast when voting ends |
| `room:reset` | `{}` | Broadcast alongside `stage:changed` when room resets to planning |
| `room:closed` | `{}` | Broadcast to all remaining sockets when the room is closed |
| `error` | `{ message }` | Sent to single socket on rejected action |

#### `room:state` payload

```ts
{
  roomId: string
  stage: 'planning' | 'voting' | 'review'
  questions: Array<{ prompt: string; options: number[] }>  // empty during planning
  myVotes: (number | null)[]   // current user's votes, indexed by question
  results: { questions: QuestionResult[] } | null          // only populated in review
  myName: string
  myRole: 'facilitator' | 'participant'
  participants: Array<{ name: string; role: Role; voteCount: number }>
  expiresAt: number  // Unix ms timestamp — use to drive a client-side countdown
}
```

Vote values are never included in any server → client payload during voting. `voteCount` (number of questions a participant has answered) is the only vote-related field visible to others.

## Room workflow

```
POST /rooms → create room (stage: planning), return { roomId, token }
    ↓
socket connect (facilitator, auth.token) → middleware verifies JWT
socket connect (participant, no token)   → middleware validates roomId
    ↓  [connection handler]
clear any pending facilitatorTimer (covers facilitator page-refresh reconnect)
add participant, emit room:state to socket, broadcast participant:joined to room
    ↓
[planning stage]
socket 'start-voting' (facilitator) → set questions, stage: voting
    broadcast stage:changed { stage: 'voting', questions }
    ↓
[voting stage — all questions shown simultaneously]
socket 'vote'   → record vote for questionIndex, broadcast participant:voted { voteCount }
socket 'unvote' → clear vote for questionIndex, broadcast participant:voted { voteCount }
socket 'reset'  → clear questions+votes, stage: planning, broadcast stage:changed + room:reset
    ↓
socket 'end-voting' (facilitator) → calculate results for all questions, stage: review
    broadcast stage:changed { stage: 'review' } + results { questions: [...] }
    ↓
[review stage]
socket 'revote' (facilitator) → clear votes (keep questions), stage: voting
    broadcast stage:changed { stage: 'voting', questions }
socket 'reset'  (facilitator) → clear questions+votes, stage: planning
    broadcast stage:changed { stage: 'planning' } + room:reset
    ↓
socket 'close-room' (facilitator) → broadcast room:closed to all, deleteRoom
    ↓
facilitator disconnects → remove from participants, broadcast participant:left,
                          start 10-second facilitatorTimer
  ├─ facilitator reconnects within 10s → timer cancelled, room stays open, name preserved
  └─ timer fires → broadcast room:closed to remaining sockets, delete room
    ↓
participant disconnects → remove participant, broadcast participant:left
                          delete room if no participants remain
    ↓
2-hour timeout → broadcast room:closed to all sockets, disconnect all, delete room
```

## Name generation

Names follow the pattern `<adjective>-<animal>`. On join, the server samples a random pair not already held by any participant in the room. With 25 adjectives × 26 animals = 650 combinations, name exhaustion is not a practical concern.

The facilitator's name is stored on the room (`facilitatorName`) so it can be reused if they reconnect within the grace period. This prevents their name changing on every page refresh.

## Results calculation

On `end-voting`, the server calculates the following for each question, using only non-null votes:

- **Mean** (`average`): sum of votes ÷ count, rounded to 1 decimal place
- **Median**: middle value of the sorted vote array (average of two middle values for even counts), rounded to 1 d.p.
- **Mode**: the option value(s) with the highest vote count; an array to handle ties
- **Breakdown**: vote count for every option the facilitator configured (including zero-vote options)

All fields are `null` if no participant voted on that question.

## Environment variables

All required variables are validated together in `src/config.ts` at startup — if any are
missing the process throws immediately with a single error listing every absent variable.

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `3000` | Port to listen on. Cloud Run sets this automatically (typically `8080`). |
| `CORS_ORIGIN` | Yes | — | Allowed origin for CORS and Socket.io, e.g. `http://localhost:5173` in dev. |
| `JWT_SECRET` | Yes | — | Secret for signing facilitator tokens. Use a long random string in production. |
| `REDIS_HOST` | No | — | Redis hostname. If set, the Socket.io Redis adapter is enabled. |
| `REDIS_PORT` | No | `6379` | Redis port. |
| `REDIS_PASSWORD` | No | — | Redis password. |
| `REDIS_KEY_PREFIX` | No | `vote` | Key prefix for Socket.io Redis adapter entries. |

## Redis adapter

When `REDIS_HOST` is set, `app.ts` connects a Redis pub/sub client pair and passes them to `@socket.io/redis-adapter` before the server starts accepting connections. This allows multiple backend instances to route Socket.io events to the correct socket regardless of which instance it is connected to.

When `REDIS_HOST` is absent the server runs without an adapter — all Socket.io routing is in-process. This is correct for single-instance deployments.

## Deployment (Google Cloud Run)

- Two-stage Dockerfile: `tsc` compile in a build stage, then `node:22-alpine` runtime stage with `npm ci --omit=dev` and compiled `dist/`.
- Set `--max-instances=1` if not using Redis; with Redis, multiple instances are safe.
- Health check path: `GET /health`.
- Cloud Run injects `PORT` (typically 8080 in prod); the app respects it.
- Set `JWT_SECRET` as a Cloud Run secret.

## Scaling notes

**Single instance (default):** Set `--max-instances=1`. All WebSocket connections go to the same instance and the in-memory Map is the single source of truth. Simple and correct at small scale.

**Multiple instances:** Set `REDIS_HOST` (and related env vars) to point at a Redis instance (e.g. Cloud Memorystore). The Socket.io Redis adapter is already wired up — no code changes required. The in-memory room Map on each instance is still the source of truth for room data; Redis is only used for pub/sub routing of Socket.io events across instances.
