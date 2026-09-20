# CCC — System Architecture

## 1. Architecture Goal
CCC uses a modular MERN + TypeScript architecture:
- React + TypeScript frontend
- Node.js + Express + TypeScript backend
- MongoDB + Mongoose
- REST API
- JWT authentication with secure HTTP-only cookies
- TipTap for rich article editing
- Cloudinary for images
- Transactional email for verification/password reset

## 2. High-Level Architecture
```text
Browser
  ↓
React + TypeScript
  ↓ HTTPS / REST JSON
Express + TypeScript API
  ├─ Auth
  ├─ Users
  ├─ Articles / Versions
  ├─ Reviews
  ├─ Comments / Likes / Reposts / Bookmarks
  ├─ Reports
  ├─ Analytics
  ├─ Publishing
  ├─ Trending / Featured
  └─ Admin
  ↓
Mongoose → MongoDB

External:
Cloudinary → images
Email provider → verification/reset emails
```

## 3. Repository
```text
ccc/
├── client/
├── server/
├── docs/
├── README.md
└── .gitignore
```

Suggested frontend:
```text
client/src/
├── components/
├── features/
├── layouts/
├── pages/
├── hooks/
├── services/
├── store/
├── types/
└── utils/
```

Suggested backend:
```text
server/src/
├── config/
├── middleware/
├── modules/
├── jobs/
├── types/
├── utils/
├── app.ts
└── server.ts
```

Backend modules:
```text
auth users articles reviews comments likes reposts bookmarks
categories tags reports analytics publishing featured trending admin
```

## 4. Backend Module Pattern
Each major module should normally contain:
```text
module.controller.ts
module.service.ts
module.repository.ts
module.routes.ts
module.validation.ts
module.model.ts
module.types.ts
```
Controllers handle HTTP. Services contain business rules. Repositories handle persistence where useful.

## 5. Request Lifecycle
```text
Request
 ↓ security middleware
 ↓ authentication
 ↓ authorization
 ↓ validation
 ↓ controller
 ↓ service
 ↓ repository/Mongoose
 ↓ MongoDB
 ↓ response
```

## 6. Authentication
- Passwords: Argon2id preferred, bcrypt acceptable.
- JWT access authentication.
- Secure HTTP-only cookies.
- Refresh-session strategy for persistent login if needed.
- Never store auth tokens in localStorage.

## 7. Authorization
Roles:
`STUDENT`, `TEACHER`, `REVIEWER`, `ADMIN`

Account status:
`ACTIVE`, `ARCHIVED`

Teacher approval:
`NOT_APPLICABLE`, `PENDING`, `APPROVED`, `REJECTED`

Backend must enforce role and ownership checks.

## 8. Article State Machine
```text
DRAFT
 ↓
SUBMITTED
 ↓
UNDER_REVIEW
 ├─ CHANGES_REQUESTED → RESUBMITTED → UNDER_REVIEW
 ├─ REJECTED
 └─ APPROVED ⇄ SCHEDULED → PUBLISHED → UNPUBLISHED
```
Only valid transitions are allowed.

`APPROVED → PUBLISHED` is publish-now; `APPROVED → SCHEDULED → PUBLISHED` is
scheduled publication. An Admin may also publish a `SCHEDULED` article early.

`SCHEDULED → APPROVED` is cancellation of a scheduled publication
(`PRD.md` §22); it clears `publication.scheduledAt` and leaves the article
eligible to be scheduled or published again.

`UNPUBLISHED` is terminal. Republication is not defined and is not
implemented.

`SUBMITTED → DRAFT` and `UNDER_REVIEW → DRAFT` are author withdrawal
(`PRD.md` §27).

## 9. Reviewer Claim
Claiming must be atomic. Use a conditional MongoDB update so two reviewers cannot claim the same article. Store reviewer ID, claim time, and lock expiry. Admin can release/reassign.

## 10. Scheduled Publishing
A backend scheduler finds scheduled articles whose publication time has arrived and changes them to `PUBLISHED`. Frontend timers must never be the source of truth.

Implementation: a `setInterval` poll over MongoDB in `server/src/jobs/`, started
from `server.ts` after the database connection succeeds and stopped during
shutdown. It is never started inside `createApp()`, and it is disabled under
`NODE_ENV=test`.

All scheduler state lives in the database (`status` and
`publication.scheduledAt`), so a restart loses nothing and an article that fell
due while the process was down publishes on the next tick. Each article is
published by its own conditional update, which makes concurrent ticks and
multiple server instances safe. A failure on one article is logged and the
batch continues; the article keeps its `SCHEDULED` status and the next tick
retries it.

Configuration: `PUBLISH_SCHEDULER_ENABLED`,
`PUBLISH_SCHEDULER_INTERVAL_SECONDS`, `PUBLISH_MAX_SCHEDULE_DAYS`.

## 11. Images
Use Cloudinary or equivalent. Do not store binary image data in MongoDB.

## 12. Analytics
Record meaningful article views with reasonable deduplication. Public view counts remain hidden.

## 13. Trending
Implemented in Phase 9 (decisions BD-2/BD-4) as a deterministic formula,
computed on every read — there is no stored `trendingScore` field, no job and
no persisted aggregate:

```text
score = (likes + 2 × comments + 3 × reposts) / (1 + ageInDays)
```

- **Candidate window:** published within the last 14 days.
- **Tiebreaker:** `_id` descending, so ordering never depends on document
  insertion order or floating-point equality.
- **Weights and the window are configuration** (`discovery/discovery.constants.ts`),
  never database fields.
- **Known limitation:** views and shares are excluded. View tracking belongs
  to Phase 10, and `engagement.shareCount` is never incremented (Phase 8
  decision A7) — a number the server does not maintain cannot be ranked on.

`GET /api/trending` (`API.md` §14) is its own endpoint, not an Explore sort.

## 14. Frontend State
Separate server state, authentication state, UI state, and editor state. TanStack Query is recommended for server state.

## 15. Error Handling
Use a consistent response format:
```json
{
  "success": false,
  "error": {
    "code": "ARTICLE_NOT_FOUND",
    "message": "Article not found."
  }
}
```

## 16. Scalability
Use a modular monolith for MVP. Do not introduce microservices prematurely.

## 17. Principles
1. TypeScript everywhere.
2. Backend owns business rules.
3. Never trust client role/status.
4. Validate all external input.
5. Use indexes for common queries.
6. Keep controllers thin.
7. Keep UI components reusable.
8. Avoid premature abstraction.
9. Keep deployment simple.
