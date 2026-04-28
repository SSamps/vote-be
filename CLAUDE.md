# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Project overview

`vote-be` is the Node.js/Express backend for the Vote application. Written in TypeScript. Handles room creation via REST and all real-time session events via Socket.io. State is entirely in-process — no database, no persistence.

## Documentation

See [`docs/documentation-overview.md`](docs/documentation-overview.md) for a description of every document in `docs/`. Read the relevant documents before making changes.

## Development workflow

All local development runs inside Docker containers. `npm run` scripts are the entry point for every workflow — do not run `node` or `docker` commands manually unless debugging a specific script.

**Type-check without building:**
```bash
npm run typecheck
```

Note: test files (`src/**/*.test.ts`, `src/test/`) are excluded from the TypeScript
compilation so they do not end up in `dist/`. Vitest handles their transpilation
independently.

**Run tests** (runs on the host, not inside Docker — requires local `node_modules`):
```bash
npm test              # run all tests once
npm run test:watch    # re-run on file changes
```

Tests use **Vitest** + **Supertest**. Four test files cover the services and REST
endpoints — see `src/services/*.test.ts` and `src/controllers/rest.test.ts`.

**Start dev environment** (watches config files and auto-rebuilds the container on changes):
```bash
npm run dev
```
Server runs at `http://localhost:3000`. Source files in `src/` are volume-mounted; `tsx watch` inside the container handles restarts on file changes.

**Preview production build** (compiles TypeScript, builds the prod image, runs it):
```bash
npm run preview
```
Also served at `http://localhost:3000`.

**Build the prod image and push to registry:**
```bash
npm run prod
```
Update the three `prod:*` script entries in `package.json` to set the correct registry path before using this.

## Docker setup

Two Dockerfiles:

| File | Used by | Description |
|---|---|---|
| `docker/dev/Dockerfile` | `npm run dev` | `node:22-alpine`, installs all deps (including devDeps), runs with `tsx watch` |
| `Dockerfile` | `npm run preview` / `npm run prod` | Two-stage: `tsc` compile → `node:22-alpine` runtime with `npm ci --omit=dev` |

**Environment variables for dev:** Create a `.env.dev` file in the project root (already in `.gitignore`):
```
PORT=3000
CORS_ORIGIN=http://localhost:5173
JWT_SECRET=dev-secret-change-in-production
```
The dev/preview Docker run commands pass this file via `--env-file .env.dev`.

`CORS_ORIGIN` and `JWT_SECRET` are **required** — the server throws on startup if either is missing.

## Key files

| File | Purpose |
|---|---|
| `src/index.ts` | Entry point — global error handlers, listens on PORT |
| `src/config.ts` | Validates all required env vars at startup; exports typed config |
| `src/app.ts` | Express + Socket.io wiring |
| `src/types.ts` | Shared TypeScript types and Socket.io event maps |
| `src/controllers/rest.ts` | HTTP route handlers |
| `src/controllers/socket.ts` | Socket.io connection handler |
| `src/middleware/connection.ts` | io.use() middleware: validates handshake auth |
| `src/services/rooms.ts` | In-memory state and all room mutation functions |
| `src/services/names.ts` | Word lists and name assignment |
| `src/services/auth.ts` | JWT sign / verify for facilitator tokens |
