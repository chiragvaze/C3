# CCC — Core Coding Committee

A college-wide digital publication platform where students and teachers publish
articles, reviewers review submissions, and admins manage the platform.

> **Current status: Phase 0 (Foundation) complete.**
> No product features are implemented yet. Authentication, articles, reviews,
> publishing, social features, discovery, analytics and admin tooling are
> delivered by later phases — see [`docs/DEVELOPMENT-PLAN.md`](docs/DEVELOPMENT-PLAN.md).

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
| `CLIENT_URL` | Exact frontend origin, used for the CORS allow-list |
| `LOG_LEVEL` | `error` \| `warn` \| `info` \| `debug` |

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

`server` additionally has `npm start` to run the compiled output from `dist/`.

There is no test suite yet — automated testing is Phase 14.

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

---

## Security notes

- `.env` files are git-ignored. **Never commit real credentials.**
- CORS allows exactly one configured origin with credentials enabled; wildcard
  origins are rejected by configuration.
- Baseline security headers are applied via Helmet. Full CSP/HSTS tuning,
  rate limiting and CSRF protection are Phase 13.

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
