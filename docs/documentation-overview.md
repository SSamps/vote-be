# Documentation Overview

This file is the index for everything in `docs/`. Read it first to know which document
to consult for a given question, and to avoid duplicating information that already exists
elsewhere.

---

## Documents in this repo

### [`architecture.md`](architecture.md)
**What it covers:** Full technical design of the backend — project file structure,
in-process state model (`Room`, `Participant`), facilitator auth flow (JWT issuance,
handshake validation via `io.use()` middleware), REST endpoint contracts, Socket.io
handshake auth format, client → server and server → client event reference, room
workflow (lifecycle from creation through expiry), name generation algorithm, results
calculation, environment variables, Cloud Run deployment configuration, and scaling
notes.

**Read this when:** You are working on any backend code or need to understand how the
backend processes a particular event or request.

---

### [`not_implemented.md`](not_implemented.md)
**What it covers:** Features that are consciously deferred — currently: a CI pipeline.
Each entry explains what the feature is, why it matters, and how it should be implemented
when the time comes.

**Read this when:** You are assessing production readiness or planning future work.

---

## What lives where — quick reference

| Question | Document |
|---|---|
| How is the project structured? | `architecture.md` |
| How is in-memory state organised? | `architecture.md` |
| How does facilitator auth work? | `architecture.md` |
| What does the connection middleware validate? | `architecture.md` |
| What are the REST endpoints? | `architecture.md` |
| What socket events exist and what do they do? | `architecture.md` |
| What environment variables are required? | `architecture.md` |
| How does the Docker / Cloud Run deployment work? | `architecture.md` |
| How do I run the tests? | `CLAUDE.md` |
| What CI pipeline is planned? | `not_implemented.md` |
