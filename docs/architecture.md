# vote-be — Architecture

## Overview

`vote-be` is a Node.js/Express backend that powers the Vote SPA. It handles room creation via REST and all real-time events via Socket.io. All state is in-process; there is no database.

## Project structure

```
src/
  index.ts          — Entry point: reads PORT, calls server.listen()
  app.ts            — Express + Socket.io wiring; exports { app, io, server }
  types.ts          — Shared TypeScript types and Socket.io event maps
  controllers/
    rest.ts         — POST /rooms, GET /rooms/:roomId, GET /health
    socket.ts       — join, vote, end-voting, reset, disconnect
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
type Stage = 'voting' | 'review'
type Role  = 'facilitator' | 'participant'

interface Room {
  id: string
  stage: Stage
  participants: Map<string, Participant>
  expiryTimer: ReturnType<typeof setTimeout>  // auto-deletes room after 2 hours
}

interface Participant {
  socketId: string
  name: string           // adjective-animal, unique within room
  role: Role
  vote: number | null    // hidden until review stage; null until voted
}
```

Rooms are deleted automatically when the last participant disconnects, or after 2 hours (whichever comes first).

## Facilitator auth

Facilitator actions (end-voting, reset) are protected by a short-lived JWT issued at room creation time.

### Flow

1. `POST /rooms` creates the room and returns `{ roomId, token }`.  
   `token` is a signed JWT: `{ roomId, role: 'facilitator', exp: now + 2h }`.
2. The frontend stores the token in `sessionStorage`.
3. When the facilitator opens a socket, the `join` event includes the token: `{ roomId, role: 'facilitator', token }`.
4. The server verifies the JWT signature and confirms `role === 'facilitator'` and `roomId` match before granting facilitator status.
5. A server-side `setTimeout` also expires and deletes the room after 2 hours, disconnecting all remaining sockets.

### What this protects against

- A participant claiming the facilitator role without the token.
- A stale facilitator session continuing after the room has expired.

### What it does not protect against

Participants joining freely is intentional — the room URL acts as a shared secret for participants. Participant actions (voting) are scoped to their own record and carry no privilege.

### Environment variable

`JWT_SECRET` must be set. The server throws on startup if it is missing. Use a long random string in production.

## REST endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check — returns `{ ok: true }` |
| `POST` | `/rooms` | Create a room — returns `{ roomId, token }` |
| `GET` | `/rooms/:roomId` | Check room exists — returns `{ roomId, exists: true }` or 404 |

## Socket.io events

### Client → Server

| Event | Payload | Description |
|---|---|---|
| `join` | `{ roomId, role, token? }` | Register in the room; `token` required for facilitator role |
| `vote` | `{ value }` | Submit or change vote (1–5) |
| `end-voting` | `{}` | Facilitator closes voting |
| `reset` | `{}` | Facilitator clears votes, returns to voting stage |

### Server → Client

| Event | Payload | Description |
|---|---|---|
| `room:state` | Full snapshot | Sent to joining socket only |
| `participant:joined` | `{ name, role, hasVoted }` | Broadcast to existing room members |
| `participant:left` | `{ name }` | Broadcast on disconnect |
| `participant:voted` | `{ name, hasVoted }` | Broadcast on vote (value never revealed) |
| `stage:changed` | `{ stage }` | Broadcast when stage changes |
| `results` | `{ average, count }` | Broadcast when voting ends |
| `room:reset` | `{}` | Broadcast when room resets |
| `error` | `{ message }` | Sent to single socket on rejected action |

## Room workflow

```
POST /rooms → create room (stage: voting), return { roomId, token }
    ↓
socket 'join' (facilitator, with token) → verify JWT, add participant, emit room:state
socket 'join' (participant, no token)   → add participant, emit room:state
    ↓
socket 'vote' → record vote, broadcast participant:voted
    ↓
socket 'end-voting' (facilitator) → stage: review, broadcast stage:changed + results
    ↓
socket 'reset' (facilitator) → clear votes, stage: voting, broadcast stage:changed + room:reset
    ↓
socket disconnect → remove participant, broadcast participant:left; delete room if empty
2-hour timeout  → disconnect all sockets, delete room
```

## Name generation

Names follow the pattern `<adjective>-<animal>`. On join, the server samples a random pair not already held by any participant in the room. With 25 adjectives × 26 animals = 650 combinations, name exhaustion is not a practical concern.

## Results calculation

On `end-voting`, the server calculates the mean of all non-null votes, rounded to 1 decimal place. `average: null` is returned if no participants voted.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port to listen on (Cloud Run sets this automatically) |
| `CORS_ORIGIN` | _(none)_ | Allowed CORS origin, e.g. `http://localhost:5173` in dev |
| `JWT_SECRET` | _(required)_ | Secret for signing facilitator tokens; server throws on startup if missing |

## Deployment (Google Cloud Run)

- Two-stage Dockerfile: `tsc` compile in a build stage, then `node:22-alpine` runtime stage with `npm ci --omit=dev` and compiled `dist/`.
- Set `--max-instances=1` to eliminate multi-instance Socket.io routing concerns.
- Health check path: `GET /health`.
- Cloud Run injects `PORT` (typically 8080 in prod); the app respects it.
- Set `JWT_SECRET` as a Cloud Run secret.

## Scaling notes

With `--max-instances=1`, all WebSocket connections go to the same instance and the in-memory Map is the single source of truth. This is the correct initial approach.

If the service ever needs to scale beyond one instance, the upgrade path is:
1. Add a Redis instance (Cloud Memorystore)
2. Install `@socket.io/redis-adapter`
3. Replace the in-memory socket routing with the Redis pub/sub adapter

The Socket.io event API surface does not need to change.
