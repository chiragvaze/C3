# Core Coding Club (C3)

[![CI](https://github.com/chiragvaze/C3/actions/workflows/ci.yml/badge.svg)](https://github.com/chiragvaze/C3/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-20.19%2B-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-optional-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)
![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18?logo=vitest&logoColor=white)

A college publication platform. Students and teachers write articles, reviewers
review them, and admins publish and moderate.

## Features

- **Accounts** — college-email registration, email verification, roles: Student, Teacher, Reviewer, Admin
- **Writing** — rich-text editor (TipTap) with image uploads, drafts and version history
- **Review workflow** — submit → review with inline annotations → approve / request changes → publish or schedule
- **Engagement** — likes, reposts, bookmarks, threaded comments, sharing
- **Discovery** — search, category/tag filters, trending, featured, personalised feed
- **Analytics** — private per-author readership and admin overview
- **Moderation** — reports, removal requests, warnings and an append-only audit log

## Architecture

```mermaid
flowchart LR
    U(["👤 Students · Teachers<br/>Reviewers · Admins"])

    subgraph Frontend["Frontend · Vercel"]
        C["React SPA<br/>Vite · Tailwind · TipTap"]
    end

    subgraph Backend["Backend · Render"]
        API["Express API<br/>auth · articles · reviews<br/>engagement · discovery · moderation"]
        W["Worker<br/>emails · scheduled publishing<br/>counter reconciliation"]
    end

    subgraph Data["Data & services"]
        DB[("MongoDB Atlas<br/>source of truth")]
        R[("Redis<br/>rate limits · cache · job queue")]
        IMG[("Cloudinary<br/>article images")]
        MAIL["SMTP<br/>verification & reset emails"]
    end

    U -->|HTTPS| C
    C -->|"REST /api · JWT in HttpOnly cookie"| API
    API --> DB
    API --> IMG
    API -.->|optional| R
    R -.->|BullMQ jobs| W
    W --> DB
    W --> MAIL
    API -->|"without worker"| MAIL
```

- `client/` and `server/` are independent npm packages.
- The API is organised in feature modules (`routes → controller → service → model`).
- Redis and the worker are optional; without them the API rate-limits per process and
  runs the publishing scheduler itself. See [docs/SCALABILITY.md](docs/SCALABILITY.md).

## Tech stack

| Layer    | Tools |
| -------- | ----- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router, TipTap |
| Backend  | Node.js, Express 5, TypeScript, Zod, JWT, Argon2 |
| Data     | MongoDB + Mongoose, Redis + BullMQ (optional) |
| Testing  | Vitest, Testing Library, Supertest, mongodb-memory-server |
| Deploy   | Vercel (client), Render (API), MongoDB Atlas, Docker, GitHub Actions |

## Project structure

```text
c3/
├── client/                 React frontend
│   └── src/
│       ├── components/     Shared UI (ui/, brand/)
│       ├── features/       Feature modules (articles, auth, comments, …)
│       ├── layouts/        App shell
│       ├── pages/          Route-level pages
│       ├── routes/         Route table
│       └── services/       Typed API client
├── server/                 Express API
│   └── src/
│       ├── config/         Env validation, DB and Redis connections
│       ├── modules/        Feature modules (auth, articles, reviews, media, …)
│       ├── middleware/     Auth, validation, rate limits, errors
│       ├── jobs/           Scheduled and queued jobs
│       ├── app.ts          Express app
│       ├── server.ts       API entry point
│       └── worker.ts       Background worker entry point
├── docs/                   Full product and technical specs
├── docker-compose.yml      API + client containers
└── .github/workflows/      CI
```

## Getting started

Requires **Node.js 20.19+** and a MongoDB instance (local, Docker or Atlas).

```bash
# API → http://localhost:5000
cd server
npm install
cp .env.example .env     # set MONGODB_URI, JWT_SECRET (32+ chars), COLLEGE_EMAIL_DOMAINS
npm run dev
```

```bash
# Web → http://localhost:5173
cd client
npm install
cp .env.example .env
npm run dev
```

Check it works: `curl http://localhost:5000/api/health`.

In development, emails (verification, password reset) are written as HTML files
to `server/.mail/` instead of being sent.

## Scripts

Run inside `client/` or `server/`:

| Command | Purpose |
| ------- | ------- |
| `npm run dev` | Start in watch mode |
| `npm run build` | Production build |
| `npm test` | Run tests (server uses an in-memory MongoDB) |
| `npm run lint` / `npm run typecheck` | Lint / type-check |
| `npm run format` | Format with Prettier |

CI runs lint, format check, typecheck, tests and build for both packages on every
pull request.

## Documentation

| Doc | What's in it |
| --- | ------------ |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design |
| [API.md](docs/API.md) | REST endpoints and response format |
| [DATABASE.md](docs/DATABASE.md) | Data model |
| [SECURITY.md](docs/SECURITY.md) | Security model |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production setup and all environment variables |
| [TESTING.md](docs/TESTING.md) | Test strategy |

More in [`docs/`](docs/).

## License

See [LICENSE](LICENSE).
