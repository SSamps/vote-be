# Not Implemented

This document lists production-quality features that have been consciously deferred.
Each item is sound practice and should be added as the project matures — they were
left out to keep the initial build simple, not because they are unimportant.

---

## HTTP security headers

The Express server does not set standard HTTP security response headers:
`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Strict-Transport-Security`. These are flagged by automated
security scanners and some enterprise network proxies.

The `helmet` package adds all of them in one line:

```ts
import helmet from 'helmet'
app.use(helmet())
```

The CSP policy will need tuning to allow the Socket.io client script and the
frontend origin. All other headers can be applied with the defaults.

---

## Tests

There are no automated tests. The following are the highest-value targets — all pure
functions with no I/O, easy to test in isolation:

| Target | What to verify |
|---|---|
| `services/rooms.ts` — `calculateResults` | Mean calculation, rounding, empty votes (`average: null`) |
| `services/names.ts` — `assignName` | Uniqueness within a room, pool exhaustion throw |
| `middleware/connection.ts` — `connectionMiddleware` | Valid participant passes, valid facilitator passes, bad token rejected, missing roomId rejected, duplicate facilitator rejected |
| `controllers/rest.ts` — `GET /rooms/:roomId` | Known room returns 200, unknown returns 404, malformed roomId returns 404 |

Recommended tooling: **Vitest** (zero-config for ESM TypeScript, same runner as
vote-fe if tests are ever added there).

---

## CI pipeline

There is no automated CI. On every push or pull request, the following should run:

```yaml
- npm run typecheck
- npm run build
```

Recommended: GitHub Actions, triggered on `push` and `pull_request` to `main`.
