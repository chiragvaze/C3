# CCC — Core Coding Committee

A college-wide digital publication platform where students and teachers publish
articles, reviewers review submissions, and admins manage the platform.

> **Current status: Phases 0–16 complete.**
> Authentication, articles, the reviewer/publishing workflow, social
> engagement, discovery, analytics, moderation/admin tooling, a redesigned
> UI with light/dark mode, security hardening, a layered test suite,
> performance work, and production deployment configuration are all
> implemented — see [`docs/DEVELOPMENT-PLAN.md`](docs/DEVELOPMENT-PLAN.md)
> for the phase-by-phase breakdown and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
> for how to run this in production.

---

## Documentation

The `docs/` directory is the source of truth for this project. Read it before
changing code.

| Document | Contents |
| --- | --- |
| [`docs/PRD.md`](docs/PRD.md) | Product requirements and scope |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System architecture and structure |
| [`docs/DATABASE.md`](docs/DATABASE.md) | MongoDB data model |
| [`docs/API.md`](docs/API.md) | REST API contracts |
| [`docs/USER-FLOWS.md`](docs/USER-FLOWS.md) | User and system workflows |
| [`docs/UI-UX.md`](docs/UI-UX.md) | Interface and interaction requirements |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Security requirements |
| [`docs/CODING-RULES.md`](docs/CODING-RULES.md) | Implementation conventions |
| [`docs/DEVELOPMENT-PLAN.md`](docs/DEVELOPMENT-PLAN.md) | Implementation phases and order |
| [`docs/TESTING.md`](docs/TESTING.md) | Testing strategy, layers, and the test matrix |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Production architecture, hosting, and external setup steps |
| [`docs/PRODUCTION-READINESS.md`](docs/PRODUCTION-READINESS.md) | Production readiness report: verified status, security audit, known limitations |
| [`docs/LOAD-TEST-RESULTS.md`](docs/LOAD-TEST-RESULTS.md) | Measured production load-test results and how to interpret them |

---

## Tech stack

**Frontend** — React, TypeScript, Vite, Tailwind CSS, React Router
**Backend** — Node.js, Express, TypeScript
**Database** — MongoDB with Mongoose

TipTap (editor), Cloudinary (images), and JWT auth over HTTP-only cookies are
introduced in the phases that require them.

---

## Prerequisites

- **Node.js 20.19+** (developed on 22.x) and npm
- **A reachable MongoDB instance** — a local `mongod`, Docker, or MongoDB Atlas

`client/` and `server/` are independent npm packages. Install each separately.

---

## Setup

### 1. Backend

```bash
cd server
npm install
cp .env.example .env
```

Edit `server/.env` and set at minimum:

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` \| `test` \| `production` |
| `PORT` | API port (default `5000`) |
| `MONGODB_URI` | MongoDB connection string — **required, no default** |
| `CLIENT_URL` | Exact frontend origin: CORS allow-list and email link base |
| `LOG_LEVEL` | `error` \| `warn` \| `info` \| `debug` |
| `JWT_SECRET` | Session signing key, min 32 chars — **required, no default** |
| `COLLEGE_EMAIL_DOMAINS` | Comma-separated registration allow-list — **required** |
| `ACCESS_TOKEN_TTL_MINUTES` | Normal sign-in length (default 15) |
| `REMEMBER_ME_TTL_DAYS` | "Remember Me" length in days (default 30) |
| `EMAIL_VERIFICATION_TTL_HOURS` | Verification link lifetime (default 24) |
| `PASSWORD_RESET_TTL_MINUTES` | Reset link lifetime (default 30) |
| `MAIL_TRANSPORT` | `file` (local dev outbox) or `smtp` (production — **required** in production) |
| `MAIL_OUTBOX_DIR` | Outbox directory, git-ignored (default `.mail`); only used by `file` |
| `EMAIL_FROM` | From address on outgoing mail |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Required when `MAIL_TRANSPORT=smtp` — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §6 |
| `SMTP_PORT`, `SMTP_SECURE` | SMTP connection settings (defaults `587` / `false`) |
| `REVIEW_LOCK_TIMEOUT_MINUTES` | Reviewer claim lifetime (default 30) |
| `PUBLISH_SCHEDULER_ENABLED` | Run the publication scheduler (default `true`; always off under `test`) |
| `PUBLISH_SCHEDULER_INTERVAL_SECONDS` | Scheduler poll interval (default 60) |
| `PUBLISH_MAX_SCHEDULE_DAYS` | Furthest a publication may be scheduled (default 365) |
| `REDIS_URL` | Optional Redis for shared rate limits and a short public-read cache (unset: per-process limits, no cache) — see [`docs/SCALABILITY.md`](docs/SCALABILITY.md) |
| `REDIS_KEY_PREFIX`, `REDIS_CONNECT_TIMEOUT_MS` | Redis key namespace (default `ccc:`) and connection timeout (default 5000 ms) |
| `JOB_QUEUE_ENABLED` | `true` queues emails and moves scheduled jobs to the worker (`npm run worker` / `npm run dev:worker`); requires `REDIS_URL` and a running worker (default `false`) — see [`docs/SCALABILITY.md`](docs/SCALABILITY.md) |
| `WORKER_HEALTH_PORT`, `ENGAGEMENT_RECONCILE_*` | Worker only: health port (default 5001) and scheduled counter reconciliation (hourly, measure-only by default) |
| `RATE_LIMIT_INSTANCE_COUNT` | Number of API instances (default 1); divides rate limits only while counters are per process — see [`docs/SCALABILITY.md`](docs/SCALABILITY.md) |
| `MONGODB_MAX_POOL_SIZE` | Optional per-instance MongoDB connection cap (driver default 100) |
| `SHUTDOWN_TIMEOUT_SECONDS` | Drain time for in-flight requests on SIGTERM/SIGINT (default 8) |

In production (`NODE_ENV=production`), the server also refuses to start with
a placeholder `JWT_SECRET`, a non-`https` `CLIENT_URL`, `MAIL_TRANSPORT=file`,
or a loopback `MONGODB_URI` — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §3.

Generate a signing key with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

The server validates its environment at startup and exits with a readable
message if anything is missing or malformed.

### 2. Frontend

```bash
cd client
npm install
cp .env.example .env
```

`client/.env` sets `VITE_API_BASE_URL` (default `http://localhost:5000/api`).
Only `VITE_`-prefixed variables reach the browser bundle — **never put secrets
in it**.

---

## Running locally

Start MongoDB first, then run each package in its own terminal.

```bash
cd server && npm run dev
```

```bash
cd client && npm run dev
```

- API → http://localhost:5000
- Web → http://localhost:5173

### Verify the stack

```bash
curl http://localhost:5000/api/health
```

Expected when MongoDB is connected:

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "environment": "development",
    "uptimeSeconds": 12,
    "timestamp": "2026-09-18T15:47:33.086Z",
    "database": "connected"
  }
}
```

If the database is unreachable the endpoint returns **HTTP 503** with the
standard error envelope. `GET /health` is an alias of `GET /api/health` for
infrastructure probes.

The home page also shows live API connectivity, so loading
http://localhost:5173 confirms the client → API → MongoDB path end to end.

---

## Scripts

Available in **both** `client/` and `server/`:

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start in watch mode |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript check, no emit |
| `npm run lint` | ESLint |
| `npm run lint:fix` | ESLint with autofix |
| `npm run format` | Apply Prettier |
| `npm run format:check` | Verify formatting |

`server` additionally has:

| Script | Purpose |
| --- | --- |
| `npm start` | Run the compiled output from `dist/` |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run the suite in watch mode |

Server tests run against an in-memory MongoDB, so no local database is needed.
The first run downloads a MongoDB binary and therefore takes longer.

The client has no test suite yet; broader end-to-end testing is Phase 14.

## Development email

Local development uses no SMTP provider by default. `MAIL_TRANSPORT=file`
writes each outgoing message to `server/.mail/` as an HTML file — open the
newest one and click the verification or reset link. Production uses
`MAIL_TRANSPORT=smtp` against a real provider — see
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §6.

That directory is git-ignored because the files contain live single-use tokens.
Tokens and links are deliberately **never written to the logs**
([`docs/SECURITY.md`](docs/SECURITY.md) §4).

---

## Project structure

```text
c3/
├── client/                  React + TypeScript frontend
│   └── src/
│       ├── components/      Reusable UI components
│       ├── features/        Feature modules (added per phase)
│       ├── hooks/           Shared React hooks
│       ├── layouts/         Application shell
│       ├── pages/           Route-level pages
│       ├── routes/          Route table
│       ├── services/        Typed API layer
│       ├── store/           Client state (added when needed)
│       ├── types/           Shared types
│       └── utils/           Helpers
├── server/                  Express + TypeScript API
│   └── src/
│       ├── config/          Env validation, MongoDB connection
│       ├── jobs/            Scheduled jobs (Phase 7)
│       ├── middleware/      Error handling, 404
│       ├── modules/         Feature modules (controller/service/routes)
│       ├── routes/          /api root router
│       ├── types/           Shared types
│       ├── utils/           Logger, errors, response helpers
│       ├── app.ts           Express app assembly
│       └── server.ts        Startup, shutdown, DB connection
├── docs/                    Product and technical specification
└── README.md
```

---

## API conventions

All responses use the envelopes defined in [`docs/API.md`](docs/API.md):

```jsonc
// success
{ "success": true, "data": {} }

// error
{ "success": false, "error": { "code": "NOT_FOUND", "message": "..." } }
```

Error `code` values are stable and safe to branch on. Internal errors are
logged server-side and reported to clients as a generic `INTERNAL_ERROR` —
stack traces are never returned.

### Implemented endpoints

```text
GET  /api/health              service and database status
POST /api/auth/register       student or teacher registration
POST /api/auth/verify-email   consume a verification token
POST /api/auth/login          sets the session cookie
POST /api/auth/logout         clears the session cookie
POST /api/auth/forgot-password
POST /api/auth/reset-password
GET  /api/auth/me             current user (requires a session)

GET  /api/articles            public list of published articles
GET  /api/articles/:slug      published article, or own/admin draft
POST /api/articles            create a draft
...                           see docs/API.md §3 for the full article surface

POST  /api/articles/:id/publish           publish now (admin)
POST  /api/articles/:id/schedule          schedule publication (admin)
POST  /api/articles/:id/schedule/cancel   cancel a schedule (admin)
POST  /api/articles/:id/unpublish         unpublish (admin)
PATCH /api/articles/:id/featured          nominate (reviewer) or feature (admin)
GET   /api/admin/articles                 publishing queue (admin)
GET   /api/reviews/nominations            pending featured nominations

GET    /api/explore                ?q&category&tag&sort&page&limit — search, filter, sort
GET    /api/trending               ?page&limit                     — deterministic ranking
GET    /api/featured               ?page&limit                     — public Featured browsing
GET    /api/me/feed                ?page&limit                     — personalized feed (session)
GET    /api/users/search           ?q&page&limit                   — name/username only, no email
POST   /api/categories/:id/follow                                  — follow a category (session)
DELETE /api/categories/:id/follow                                  — unfollow a category (session)
GET    /api/me/followed-categories                                 — the caller's followed categories

POST   /api/articles/:id/view                                      — record a read; returns { recorded }
GET    /api/me/analytics           ?page&limit                     — the author's own readership
GET    /api/admin/analytics/overview                               — platform totals (admin)
GET    /api/admin/analytics/articles ?page&limit                   — per-article analytics (admin)

GET    /api/admin/reports          ?status&targetType&page&limit   — report queue (admin)
PATCH  /api/admin/reports/:id                                      — resolve: DISMISS/DELETE_CONTENT/WARN (admin)
POST   /api/articles/:id/removal-request                           — request removal of your own published article
GET    /api/admin/removal-requests ?status&page&limit              — removal-request queue (admin)
PATCH  /api/admin/removal-requests/:id                             — APPROVED (unpublishes) or REJECTED (admin)
GET    /api/admin/audit-logs       ?action&targetType&actorId&page&limit — read-only audit log (admin)
```

### View tracking

Views are recorded internally and never shown publicly. A read counts at most
once per article per reader per 24 hours; an author's own views do not count,
and only published articles accrue them. Signed-in readers are identified by
their user id, anonymous readers by an opaque analytics-only cookie — no IP
address or user-agent fingerprint is stored. Raw events expire after 90 days,
while `viewStats.totalViews` is a lifetime figure visible only to the
article's author and to an Admin.

### Publication scheduling

Approved articles can be published immediately or scheduled. A background job
polls MongoDB every `PUBLISH_SCHEDULER_INTERVAL_SECONDS` and publishes anything
whose time has arrived. The schedule lives entirely in the database, so
restarting the server never loses one — an article that fell due while the
process was down publishes on the next tick.

A scheduled article is not public until it is published.

### Moderation

Admins review filed reports and either dismiss them, delete the reported
comment, or warn its author — `WARN` and `DELETE_CONTENT` only apply to a
comment report; an article report is instead handled through unpublishing or
a removal request. An author cannot delete a published article directly:
they file a removal request, and an Admin's approval unpublishes it (a
rejection leaves it published). Every one of these decisions, plus the
lock-override, reassignment and publication actions from earlier phases, is
recorded in an append-only audit log with a read-only admin viewer.

---

## Security notes

- `.env` files and `server/.mail/` are git-ignored. **Never commit real
  credentials.**
- Passwords are hashed with Argon2id and never returned by any endpoint.
- The session JWT lives only in an `HttpOnly`, `SameSite=Lax` cookie —
  `Secure` is always set in production. It is never exposed to JavaScript and
  never stored in `localStorage`.
- The JWT carries only the user id. Role and account status are re-read from
  the database on every request, so revocation takes effect immediately.
- Verification and reset tokens are random, single-use, expiring, and stored
  only as SHA-256 digests.
- Registration accepts only `STUDENT` or `TEACHER`; reviewer and admin roles
  cannot be self-assigned.
- CORS allows exactly one configured origin with credentials enabled; wildcard
  origins are rejected by configuration.
- Auth endpoints are rate-limited and validate the request origin.
- A full security-header policy (CSP, HSTS in production, frame protection,
  `Permissions-Policy`, `Cache-Control: no-store`) is applied — see
  [`docs/SECURITY.md`](docs/SECURITY.md) §22.
- The server refuses to start in production with a placeholder JWT secret, a
  non-HTTPS `CLIENT_URL`, the local-disk mail transport, or a loopback
  database URI — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §3.

---

## Deployment

Production architecture, the chosen hosting approach and why, every required
environment variable, MongoDB Atlas setup, SMTP provider setup, backups, and
the exact external (non-repository) steps are all in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). In short: a static frontend build
on any static host (Netlify/Vercel/Cloudflare Pages — SPA fallback config for
both is already in this repo), a long-running Node.js API on any host that
keeps a persistent process (Render/Railway/Fly.io/a VPS — required because
the publication scheduler runs in-process), and MongoDB Atlas.

The live deployment (Vercel + Render + MongoDB Atlas + Brevo) and what has and
has not been verified in it are recorded in
[`docs/PRODUCTION-READINESS.md`](docs/PRODUCTION-READINESS.md); measured load
results are in [`docs/LOAD-TEST-RESULTS.md`](docs/LOAD-TEST-RESULTS.md).

### Docker

A production `Dockerfile` is provided for both packages
(`server/Dockerfile`, `client/Dockerfile`) as an alternative to a platform's
native buildpack — full details, verified build/run commands, and image
sizes in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §11.

```bash
# Backend — reads all configuration from the environment at container start
docker build -t ccc-server ./server
docker run -d -p 5000:5000 --env-file server/.env ccc-server

# Frontend — the API URL is baked in at build time (see docs/DEPLOYMENT.md §11)
docker build -t ccc-client --build-arg VITE_API_BASE_URL=http://localhost:5000/api ./client
docker run -d -p 8080:8080 ccc-client

# Or both together (no MongoDB container — MongoDB Atlas is the production database)
docker compose up -d --build
```

---

## Contributing

Work is strictly phase-gated. Implement only the current phase in
[`docs/DEVELOPMENT-PLAN.md`](docs/DEVELOPMENT-PLAN.md), verify it, then stop.
See [`CLAUDE.md`](CLAUDE.md) for the full working agreement.

Commit style:

```text
feat(auth): add college email registration
fix(articles): prevent invalid state transition
```
