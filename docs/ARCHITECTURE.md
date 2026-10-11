# Core Coding Club (C3) — System Architecture

## 1. Architecture Goal
C3 uses a modular MERN + TypeScript architecture:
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
  ├─ Media (image uploads)
  └─ Admin
  ↓
Mongoose → MongoDB          (image references only — never image bytes)

External:
Cloudinary → image bytes + CDN delivery (production; signed REST from the API)
Email provider → verification/reset emails
```

## 3. Repository
```text
c3/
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

Capabilities beyond a role are checked the same way. The one that exists is
**reviewer publishing permission** (`users.publishing.canPublish`, granted by
an Admin): `requirePublishingPermission` admits an Admin or a Reviewer holding
it to publish, schedule and cancel schedules, and the publishing service
re-checks it and refuses a reviewer's own article (`SECURITY.md` §6.3). It is
read from the database on every request, like the role.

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
scheduled publication. An Admin — or a Reviewer with publishing permission —
may also publish a `SCHEDULED` article early.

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

Before publishing, the tick re-reads the account in `publication.scheduledBy`.
An Admin's schedule proceeds; a Reviewer's proceeds only while they still hold
publishing permission — otherwise the schedule is cancelled (`SCHEDULED →
APPROVED`, audited) instead of published. Revoking a reviewer's permission,
role or account also withdraws their pending schedules immediately
(`API.md` §5). The publish update matches on `scheduledBy` so the decision
applies to exactly the schedule that was checked.

Configuration: `PUBLISH_SCHEDULER_ENABLED`,
`PUBLISH_SCHEDULER_INTERVAL_SECONDS`, `PUBLISH_MAX_SCHEDULE_DAYS`.

## 11. Images
Cloudinary in production; never binary image data in MongoDB.

- `POST /api/media/images` takes the image bytes, decides the format from the
  content, strips metadata, and stores the file under a random name through
  the `ImageStorage` interface (`server/src/modules/media/storage.ts`):
  `CloudinaryStorage` (production, signed REST, no SDK) or `LocalDiskStorage`
  (development only — refused in production because platform disks are
  ephemeral and per-instance). `MEDIA_STORAGE` unset means `local` in
  development and `none` (uploads off) in production.
- A `media` record holds the owner, provider key, delivery URL and type,
  verified properties, and the articles that use it; the article version holds
  only `<MEDIA_PUBLIC_BASE_URL>/images/<id>`. `GET /api/media/images/:id`
  decides who may see the image and redirects to the provider's CDN (signed
  URL for `authenticated` assets) or streams a development file.
- `node dist/scripts/cleanupMedia.js` (scheduled outside the API) removes
  uploads that no stored article version uses after a grace period, deleting
  the provider file before the record (`DATABASE.md` §18).
- Saves may only add uploads the author owns (or already public ones);
  existing external images are kept (`SECURITY.md` §22.7).

## 12. Analytics
Record meaningful article views with reasonable deduplication. Public view counts remain hidden.

Implemented in Phase 10 as a single `analytics` module
(`routes → controller → service → repository`), writing exactly two things: a
row in `article_view_events` and `articles.viewStats.totalViews`. Everything
else it does is a read.

- **A view** is one client page-mount ping to `POST /api/articles/:id/view`.
  There is no dwell threshold — deduplication, not the client, decides what
  counts.
- **Deduplication** is one view per article per identity per rolling 24 hours,
  arbitrated by a unique index rather than by application logic
  (`DATABASE.md` §13). The counter moves only when an event was actually
  created, so a refresh, a retry and two concurrent requests all leave it
  untouched.
- **Identity** is the user id for a signed-in reader and an opaque
  analytics-only HttpOnly cookie for an anonymous one. No IP address and no
  user-agent fingerprint is used (`SECURITY.md` §19).
- **Self-views do not count.** An author reading their own article would
  otherwise inflate the one figure they are shown.
- **Only `PUBLISHED` articles accrue views**, the same precondition every
  other interaction carries.
- **Retention** is a 90-day TTL index on the event stream; the lifetime
  counter survives it.
- **Reconciliation** (`DATABASE.md` §7) measures the Phase 8 engagement
  counters against their interaction records. It is a diagnostic, not a job:
  nothing schedules it, and correcting drift is opt-in.

Analytics reach exactly two audiences — an article's author, and an Admin
(`API.md` §8, §13). No viewer identity and no raw event is exposed to either.

## 13. Trending
A deterministic formula, computed on every read — there is no stored
`trendingScore` field, no job and no persisted aggregate. Introduced in
Phase 9 (decisions BD-2/BD-4); views were added in Phase 10 (decision BD-8),
once the server maintained a view counter it could stand behind:

```text
score = (totalViews + likes + 2 × comments + 3 × reposts) / (1 + ageInDays)
```

- **Candidate window:** published within the last 14 days.
- **Tiebreaker:** `_id` descending, so ordering never depends on document
  insertion order or floating-point equality.
- **Weights and the window are configuration** (`discovery/discovery.constants.ts`),
  never database fields.
- **Views are the lifetime `viewStats.totalViews`**, not a count of events
  inside the window. Raw events expire after 90 days (`DATABASE.md` §13), so
  ranking on them would make today's ordering depend on when retention last
  ran. A view is weighted the same as a like: it is the cheapest signal a
  reader can give, so it must not outweigh a deliberate one.
- **Known limitation:** shares are excluded. `engagement.shareCount` is never
  incremented (Phase 8 decision A7) — a number the server does not maintain
  cannot be ranked on.

Trending exposes no view count: it reads `viewStats.totalViews` to order
results, and the public payload it returns carries neither the score nor the
views behind it (`PRD.md` §4).

`GET /api/trending` (`API.md` §14) is its own endpoint, not an Explore sort.

## 13a. Moderation

Implemented in Phase 11 across two modules — `reports` (extended from
Phase 8) and a new `removals` module — plus a read-only viewer added to the
existing `audit` module. No new architectural pattern: `routes → controller →
service → repository → model`, the same as every other phase.

- **Report resolution** (`API.md` §11) closes the loop Phase 8 left open:
  filing was implemented then, resolution now. `DISMISS` applies to any
  report; `DELETE_CONTENT` (soft-delete, reusing the Phase 8 tombstone) and
  `WARN` apply only to a `COMMENT` report — an `ARTICLE` report is instead
  handled through the existing `unpublish` endpoint or a removal request, so
  resolving a report is never the thing that silently takes down an article.
- **Removal requests** are a new, small module. An author cannot delete a
  published article directly (`PRD.md` §27); they file a request, and an
  Admin's approval reuses the existing `PUBLISHED → UNPUBLISHED` repository
  transition rather than inventing a second one. Concurrency is a unique
  partial index, not application code — the same idiom Phase 9's category
  follows and Phase 10's view dedup already established.
- **The audit-log viewer** adds one read-only endpoint over the append-only
  `audit_logs` collection every earlier phase already writes to. It performs
  no writes and introduces no new logging path.

Deliberately out of this phase: admin user management (teacher approval,
reviewer grant/revoke, account status) and category/tag admin CRUD. Both are
listed in `DEVELOPMENT-PLAN.md`'s Phase 11 bullet list, but neither is
detailed anywhere in the moderation requirements this phase actually
implements, and reviewer assignment/lock override (Phase 5–6) and the
featured decision (Phase 7) already cover the rest of that list. See the
Phase 11 report for this scoping decision.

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

## 18. Frontend Bundle & Code Splitting

Implemented in Phase 15 (`docs/PRD.md` §43 — "fast initial page load").

A bundle analysis (`rollup-plugin-visualizer`, run via `ANALYZE=1 npm run
build` in `client/`, output git-ignored) found TipTap/ProseMirror at ~865 kB
pre-gzip — larger than React itself, and pulled into the single bundle every
visitor downloaded regardless of whether they ever opened an article or the
editor.

Eight routes are code-split with `React.lazy()` (`client/src/routes/
AppRoutes.tsx`), in two groups:

- The three routes that render article content (`ArticlePage`,
  `WriteArticlePage`, `ReviewArticlePage`) — the TipTap/ProseMirror payload
  now loads only on navigation to one of them, and is fetched once and shared
  across all three (Rollup's automatic shared-chunk deduplication, not a
  manual `manualChunks` configuration).
- The admin, moderation, reviewer-queue and analytics routes — visited by a
  small fraction of sessions (Admin/Reviewer roles only).

Measured effect on the production build: the initial bundle dropped from
897.6 kB (272.2 kB gzip) to 372.9 kB (112.1 kB gzip) — a ~58% reduction in
what the landing page, Explore, Trending and every other non-lazy route now
require. Full before/after figures are in the Phase 15 report.

Every lazy route is wrapped in one shared `<Suspense>` fallback
(`RouteFallback`) and one shared error boundary (`RouteErrorBoundary`) that
catches a chunk failing to load — a stale hash after a deploy, a dropped
connection — and offers a reload rather than a blank page. Route guards
(`ProtectedRoute`) wrap the lazy element exactly as they wrapped the eager
one; authorization is unaffected because it happens server-side regardless
of when the client-side code arrives (`SECURITY.md` §1).

Deliberately not split: auth screens, profile/settings, discovery listings,
Saved and My Articles — small, dependency-light components where a second
network round trip would cost more than it saves.
