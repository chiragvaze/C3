# Core Coding Club (C3) — Deployment

Phase 16 (`docs/DEVELOPMENT-PLAN.md`). `docs/PRD.md` §35/§50 left hosting, the
email provider and storage configuration as open decisions "to be finalized
during technical implementation" — this document is that finalization.

Nothing here changes application behaviour. It selects an architecture the
existing code already fits, wires the configuration the code was already
built to read (`server/src/config/env.ts`), and states exactly which steps
require an external account this repository cannot create on your behalf.

The state of the live deployment — what was verified in production, the QA
audit, known limitations and follow-ups — is in
[`PRODUCTION-READINESS.md`](PRODUCTION-READINESS.md). Measured load-test
results are in [`LOAD-TEST-RESULTS.md`](LOAD-TEST-RESULTS.md).

## 1. Architecture

```text
Browser
  │  HTTPS
  ▼
Static host (client/dist)  ──CORS + credentials──▶  Node.js host (server)
  Netlify / Vercel /                                  Render / Railway / Fly.io /
  Cloudflare Pages                                     a VPS with a process manager
                                                          │
                                                          ▼
                                                     MongoDB Atlas
                                                          │
                                              ┌───────────┼───────────┐
                                              ▼                       ▼
                                         SMTP provider          (no file storage —
                                         (verification/           see §5)
                                          reset email)
```

Two independently deployed artifacts, matching the architecture every phase
so far has assumed (`docs/ARCHITECTURE.md` §2 — separate frontend and
backend, connected by REST over CORS): a static frontend bundle and a
long-running Node.js API process. **Not** merged into one origin/one
deployable — that would remove the CORS/CSRF split this project's security
model (`docs/SECURITY.md` §12–§13, §22.2–§22.3) is built and tested around,
which is a bigger change than a deployment phase should make.

### The browser must reach the API on the *same site* as the frontend

The session cookie is `SameSite=Lax` (`docs/SECURITY.md` §3, cookie table).
A browser neither stores nor sends such a cookie on a `fetch` to a different
*site* (registrable domain). The platform domains are each their own site —
`vercel.app`, `netlify.app` and `onrender.com` are public suffixes — so a
frontend on `*.vercel.app` calling an API on `*.onrender.com` **cannot hold a
session at all**: login returns the user, but the cookie is discarded and every
authenticated request answers 401. (Found in the first production smoke test;
reproduced locally with a cross-site origin pair.)

Two ways to satisfy it, neither of which weakens `SameSite`, the Origin check
or CORS:

1. **Proxy `/api` through the frontend host (current deployment).** The static
   host forwards `/api/*` to the backend, so the browser only ever talks to
   the frontend's origin. Build the client with `VITE_API_BASE_URL=/api`.
   `client/vercel.json` does this for Vercel; the Netlify equivalent is a
   first line in `client/public/_redirects`:
   `/api/*  https://<backend-host>/api/:splat  200`. It is still two separately
   deployed artifacts; `CLIENT_URL` stays the frontend's origin, which is what
   the browser sends as `Origin`.
2. **Custom domains on one site**, e.g. `ccc.college.edu` and
   `api.ccc.college.edu`. Same-site, so the cookie works directly; set
   `VITE_API_BASE_URL=https://api.ccc.college.edu/api` and remove the proxy.

Setting the cookie to `SameSite=None` would also "work", and is deliberately
not done: it drops one of the two documented CSRF layers, and browsers that
block third-party cookies (Safari, Firefox strict mode) would still refuse it.

### Why the backend needs an *always-on* process, not serverless functions

`server/src/jobs/scheduler.ts` runs the publication scheduler as an in-process
`setInterval` (`docs/ARCHITECTURE.md` §10). It is already safe under multiple
concurrent instances — each scheduled publication is its own atomic
conditional update, so two instances ticking at once cannot double-publish —
but it only runs at all while *some* instance's Node process is alive and
warm. A serverless/functions-as-a-service backend (AWS Lambda, Vercel
Functions) that spins the process up per-request and tears it down between
requests would silently stop running the scheduler, and scheduled articles
would never publish until the next inbound HTTP request happened to wake the
function.

**This is the deciding constraint on backend hosting**: it must be a platform
that keeps one Node.js process running continuously — a "web service"/VM
tier, not a "function" tier. Every option in §2 below satisfies this.

If you deploy the API as serverless functions anyway, the scheduler must be
replaced with an external cron trigger calling a dedicated, authenticated
endpoint — that endpoint does not exist in this codebase and is not added
here, because it is not needed for the recommended architecture and building
it speculatively would be exactly the kind of unrequested infrastructure
`docs/CODING-RULES.md` §21–§22 warns against. If you need it, the shape would
be: a `POST` route behind `requireAuth` + a new `ADMIN`-only check (or a
shared-secret header, since a real cron caller has no session) that calls
`publishScheduledArticles()` directly, rate-limited and audited like every
other admin-triggered action.

## 2. Hosting options considered

| Component | Options | Chosen | Why |
|---|---|---|---|
| Backend | Render, Railway, Fly.io, a VPS (PM2/systemd + Caddy/nginx), or any of these via `server/Dockerfile` (§11) | **Render** (worked example below); any of the others work identically since the repo only assumes `npm ci && npm run build && npm start` plus env vars — or, equivalently, `server/Dockerfile` | Free/cheap "Web Service" tier keeps a persistent process (§1), automatic TLS on custom domains, a dashboard for secrets, native health-check support against `/api/health` |
| Frontend | Netlify, Vercel, Cloudflare Pages, GitHub Pages, or any Docker host via `client/Dockerfile` (§11) | **Netlify** (worked example below); Vercel config (`client/vercel.json`) is also included; `client/Dockerfile` for a self-hosted/Docker option | Free static hosting, automatic TLS, one-line SPA fallback (`client/public/_redirects`, included in this repo) |
| Database | MongoDB Atlas, self-hosted MongoDB | **MongoDB Atlas** | Managed, matches the `mongodb+srv://` scheme `env.ts` already validates, free M0 tier exists for a college-scale MVP, no server to patch/secure yourself |
| Email | Any SMTP provider (SendGrid, Mailgun, Postmark, AWS SES, a college mail relay) | **Provider-agnostic SMTP** (`server/src/modules/email/transports/smtpTransport.ts`, new this phase) | `docs/PRD.md` §50 asks for a decision without naming a vendor; SMTP works with all of them through configuration alone |
| Scheduler | In-process (current), or external cron + endpoint | **In-process**, unchanged | Already correct for the chosen "always-on process" hosting (§1) — no new infrastructure needed |
| Storage | None, or Cloudinary | **None** | No upload feature exists in this codebase (verified — see §5) |

This selection is a recommendation with a concrete worked example, not a
hard requirement: the repository is provider-agnostic (standard `npm`
scripts, environment variables, a `_redirects`/`vercel.json` pair) and any
equivalent platform in each row works without code changes.

## 3. Environment variables

`server/.env.example` is the authoritative list, with descriptions. Every
variable below is validated at startup by `server/src/config/env.ts`
(`guardedEnvSchema`) — the process refuses to start rather than run
misconfigured, and the production-only guards below only apply when
`NODE_ENV=production`.

| Variable | Required in production | Notes |
|---|---|---|
| `NODE_ENV` | Yes — set to `production` | Enables the guards in this table |
| `PORT` | No (defaults 5000) | Most hosts inject their own `PORT`; Render/Railway do this automatically |
| `MONGODB_URI` | Yes | Must not be a loopback address in production — **enforced at startup, new this phase** |
| `CLIENT_URL` | Yes | Must be `https://` in production — enforced (Phase 13) |
| `JWT_SECRET` | Yes, ≥32 chars, not the shipped placeholder | Enforced (Phase 13) |
| `COLLEGE_EMAIL_DOMAINS` | Yes | The real college domain(s) — `docs/PRD.md` §50 |
| `MAIL_TRANSPORT` | Yes — must be `smtp` | `file` is **rejected** in production — **enforced, new this phase** |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Yes, when `MAIL_TRANSPORT=smtp` | Enforced in any environment once `smtp` is selected — **new this phase** |
| `SMTP_PORT`, `SMTP_SECURE` | No (defaults 587 / false) | 465 needs `SMTP_SECURE=true` |
| `EMAIL_FROM` | Recommended | Not enforced (a deliverability concern, not a security one) but should be a real, provider-verified address |
| `ACCESS_TOKEN_TTL_MINUTES`, `REMEMBER_ME_TTL_DAYS`, `EMAIL_VERIFICATION_TTL_HOURS`, `PASSWORD_RESET_TTL_MINUTES` | No | Sensible defaults; tune per `docs/PRD.md` §50 if a value is finalized |
| `REVIEW_LOCK_TIMEOUT_MINUTES` | No | Same |
| `PUBLISH_SCHEDULER_ENABLED`, `PUBLISH_SCHEDULER_INTERVAL_SECONDS`, `PUBLISH_MAX_SCHEDULE_DAYS` | No | Leave the scheduler on in production |
| `REDIS_URL` | No — **required to run more than one API instance with shared rate limits** | `redis://` or `rediss://` (use TLS in production); may embed a password, never logged. Unset: per-process rate limits, no cache (`docs/SCALABILITY.md` §3, §5) |
| `REDIS_KEY_PREFIX`, `REDIS_CONNECT_TIMEOUT_MS` | No (defaults `ccc:` / 5000) | Key namespace; per-attempt connection timeout |
| `JOB_QUEUE_ENABLED` | No (default `false`) — **`true` only together with a deployed worker** | `true` (requires `REDIS_URL`): the API queues verification/reset emails and runs no scheduler; the worker (`npm run worker`) sends them and runs scheduled jobs. Set identically on API and worker (`docs/SCALABILITY.md` §8) |
| `WORKER_HEALTH_PORT` | Worker only (default 5001; 0 disables) | Loopback-only health endpoint |
| `ENGAGEMENT_RECONCILE_ENABLED`, `ENGAGEMENT_RECONCILE_INTERVAL_MINUTES`, `ENGAGEMENT_RECONCILE_APPLY` | Worker only (defaults `true` / 60 / `false`) | Scheduled counter reconciliation; measures drift, corrects only when `APPLY=true` |
| `RATE_LIMIT_INSTANCE_COUNT` | No (default 1) — **set it to the instance count whenever more than one API instance runs** | Used only while counters are per process (no Redis, or Redis unreachable): each instance then enforces 1/N of every ceiling so the total never exceeds the documented limit (`docs/SCALABILITY.md` §5.2) |
| `MONGODB_MAX_POOL_SIZE` | No (driver default 100) | Per-instance connection cap; keep instances × value below the cluster's connection limit |
| `SHUTDOWN_TIMEOUT_SECONDS` | No (default 8) | Drain time on SIGTERM before remaining connections are closed; keep below the platform's kill timeout |
| `MEDIA_STORAGE` | No — unset means **uploads off** in production (`none`) | `cloudinary` to enable image uploads (§5). `local` is development-only and **refused at startup in production** |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Yes, when `MEDIA_STORAGE=cloudinary` | Enforced at startup in any environment once `cloudinary` is selected. The secret only signs server-side requests; never sent to the browser or logged |
| `CLOUDINARY_FOLDER` | No (default `c3/articles`) | Folder images are stored under |
| `CLOUDINARY_DELIVERY_TYPE` | No (default `authenticated`) | `authenticated`: assets are reachable only through signed URLs the API hands to permitted viewers (draft images stay private). `upload`: public assets — a fallback only |
| `MEDIA_PUBLIC_BASE_URL` | No | Base of the image URLs stored in articles (`<base>/images/<id>`). Default `<CLIENT_URL origin>/api/media` in production — right for the Vercel `/api` rewrite; set it if browsers reach the API on another origin. Must be `https` in production |
| `MEDIA_MAX_IMAGE_BYTES`, `MEDIA_MAX_IMAGE_DIMENSION`, `MEDIA_MAX_IMAGE_PIXELS` | No (defaults 4 MiB / 8000 px / 40 MP) | Keep `MEDIA_MAX_IMAGE_BYTES` under any proxy's request-body limit in front of the API (Vercel rewrites: ~4.5 MB) |
| `MEDIA_ABANDONED_UPLOAD_HOURS` | No (default 48, minimum 1) | Grace period before the cleanup task may remove an upload that no article version uses |
| `MEDIA_LOCAL_DIR` | Development only | Where `MEDIA_STORAGE=local` writes files (served through `/api/media/images/:id`) |
| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_TOKEN` | No — **unset** except during §4.1 | Set together, only to create the first administrator; the server refuses to start with just one, or a token under 32 characters. Remove both afterwards |

Client (`client/.env.example`): `VITE_API_BASE_URL` — `/api` when the
frontend host proxies the API (the current Vercel deployment, §1), or the
API's full public URL plus `/api` when both are on one site. Nothing else;
only `VITE_`-prefixed variables reach the bundle, and none of them may ever be
a secret (`docs/SECURITY.md` §22.9). It is inlined at build time, so changing
it needs a rebuild/redeploy of the frontend.

**No production secret is included in this repository or in `.env.example`.**
Placeholders only — see §10 for what a reviewer should verify.

## 4. MongoDB Atlas setup (external — cannot be performed from this repository)

1. Create a free account and an M0 (or higher) cluster at
   [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. **Database Access** → add a database user with a generated password and the
   built-in `readWrite` role scoped to the `ccc_prod` database (not an
   admin-wide role — least privilege, `docs/SECURITY.md` §18).
3. **Network Access** → add the IP address(es) of your backend host. Most
   PaaS backends (Render, Railway, Fly.io) have dynamic or pooled egress IPs;
   their docs list the addresses to allow, or you may need "Allow access from
   anywhere" (`0.0.0.0/0`) if the platform does not publish static IPs —
   Atlas still requires the database-user credentials on top of network
   access, so this is a reduced but non-zero risk, not an open database.
4. **Connect** → "Drivers" → copy the `mongodb+srv://` connection string,
   substitute the real password, and set it as `MONGODB_URI`. Replace the
   whole `<db_password>` placeholder **including the angle brackets**
   (leaving them in fails with `bad auth : authentication failed`), and
   percent-encode any of `: / ? # [ ] @ %` in the password (e.g. `@` → `%40`).
   Add the database name before the `?` (`...mongodb.net/ccc_prod?...`);
   without it the driver silently uses a database named `test`. Atlas-generated
   strings already include `retryWrites=true&w=majority`; keep them as
   Atlas provides them rather than hand-editing.
5. Reference data: on startup the server seeds the documented initial
   categories (`docs/PRD.md` §12) **only if the `categories` collection is
   empty** — a fresh database is ready without a manual step, and an existing
   one is never modified. Look for `Category seed complete: 15 inserted` in
   the first deploy's log. `npm run seed:categories` (from `server/`, pointed
   at the cluster) or `node dist/scripts/seedCategories.js` (inside the
   image) re-adds any documented category that is missing, without touching
   existing ones.
6. Create the database (`ccc_prod` or your chosen name) — Mongoose creates
   collections and indexes automatically the first time each model is used
   (`Model.init()` in the test suite forces this immediately; in production
   they are created lazily on first write, which is safe here since nothing
   in this schema requires indexes to pre-exist before the first document is
   inserted).

No destructive migration exists or is needed — every model's indexes are
declared in the Mongoose schema and Mongoose ensures they exist on first use.

## 4.1 First administrator (one-time Admin bootstrap)

A new production database has no administrator, registration can never create
one, and `npm run grant:role` refuses to run in production. The one-time
bootstrap below fills that gap (design and guarantees: `docs/SECURITY.md` §6.1;
endpoint: `docs/API.md` §2.1). It needs no shell on the host, so it works on
Render's free instance type.

1. **Register the account** that will become the administrator, normally,
   through the deployed site, and **verify its email** from the inbox. Sign in
   once to confirm it works. (The bootstrap never creates accounts.)
2. **Generate a token** on your own machine — never reuse another secret:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
3. **Render → the backend service → Environment**, add both, then save (Render
   redeploys):
   - `ADMIN_BOOTSTRAP_EMAIL` = the account's email address, exactly as
     registered
   - `ADMIN_BOOTSTRAP_TOKEN` = the generated token

   The deploy log then shows `Admin bootstrap is OPEN (POST
   /api/bootstrap/admin) until an administrator exists.`
4. **Sign in** at the site as that account. In the same tab open the browser
   DevTools **Console** and run (Chrome may first ask you to type
   `allow pasting`):
   ```js
   await fetch('/api/bootstrap/admin', {
     method: 'POST',
     credentials: 'include',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({ token: 'PASTE-THE-TOKEN-HERE' }),
   }).then((r) => r.json());
   ```
   Expected: `{ success: true, data: { user: { role: "ADMIN", … }, alreadyAdmin: false } }`.
   Reload the page — the administrator navigation appears. The request is
   same-origin through the `/api` proxy, so it carries the session cookie and
   passes the Origin check unchanged.
5. **Close it: delete both variables** in Render and save (another redeploy).
   `POST /api/bootstrap/admin` is an ordinary `404` again. Even if you forget,
   it answers `409` to everyone now that an administrator exists, and every
   start-up logs a reminder to remove the variables.
6. Optional check: user menu → **Moderation** → **Audit log** shows one
   `admin bootstrapped` entry.

Responses you may see at step 4: `404` — the variables are not set (or not
yet deployed), or `NODE_ENV` is not `production`; `401` — not signed in in
that tab; `403` — wrong token, or signed in as a different account than
`ADMIN_BOOTSTRAP_EMAIL`; `409` — an administrator already exists; `429` — more
than 5 attempts in an hour from that account.

There is no reset: once an administrator exists the bootstrap stays closed.
Replacing a lost sole administrator is an operator action on the database
(Atlas), not an application feature.

## 4.2 Managing users (teachers, reviewers, archived accounts)

Once an administrator exists, day-to-day account administration happens in the
application — no database edits. Signed in as an Admin: user menu → **User
management** (`/admin/users`; API: `docs/API.md` §13.1; security model:
`docs/SECURITY.md` §6.2).

- **Approve a teacher.** The **Pending teachers** view lists teacher
  registrations awaiting a decision. **Approve teacher** lets them sign in
  immediately; **Reject** (confirmed) makes sign-in fail with a rejection
  message. A teacher who has not verified their email cannot be decided yet.
  A rejected teacher (find them under **All users**) can be reversed with
  **Reconsider & approve** (confirmed), recorded as a teacher approval in the
  audit log. An approved teacher cannot be switched to rejected — archive the
  account instead.
- **Reviewers.** **Make reviewer** on an active, verified student or approved
  teacher; **Revoke reviewer** (confirmed) returns them to the role they
  registered with. A review they hold stays locked until it times out or an
  administrator reassigns it.
- **Archive / restore.** **Archive** (confirmed) signs the account out on its
  next request and blocks sign-in; published work stays under a Former Member
  profile. **Restore** reverses it.
- Administrator accounts — including your own — are not changeable here, so
  this page cannot lock the platform out of its administrators. Every change
  is recorded in Moderation → **Audit log**.
- Reviewers created earlier by direct database edits need no migration:
  revoking derives their original role from the same `teacherApprovalStatus`
  field.
- **Reviewer publishing permission.** In the **Reviewer permissions** view,
  each reviewer shows **Can publish: Enabled/Disabled**, who granted it and
  when. **Grant publishing** / **Revoke publishing** (both confirmed) take
  effect on the reviewer's next request. A reviewer with the permission gets a
  **Ready to publish** tab on their review dashboard; they can publish,
  schedule and cancel schedules for approved articles — never their own — and
  cannot unpublish (`docs/SECURITY.md` §6.3). Existing accounts need no
  migration: a user without the field is simply "not granted".

*Status: implemented and covered by automated tests; not yet deployed or
verified against production (`PRODUCTION-READINESS.md` §15).*

## 5. Storage — image uploads (Cloudinary)

Article image uploads (`docs/API.md` §15, `docs/SECURITY.md` §22.7) need
persistent object storage: a platform disk (Render, Docker) is ephemeral and
per-instance, so `MEDIA_STORAGE=local` is refused in production. The
supported production provider is **Cloudinary** (`docs/PRD.md` §35), used
through its signed REST API — no SDK.

**Until this is configured, production keeps working with uploads switched
off:** `MEDIA_STORAGE` unset means `none`, the editor's upload answers
"Image uploads are not configured on this server," and everything else is
unaffected.

**What the application reads.** Exactly `MEDIA_STORAGE`,
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and
optionally `CLOUDINARY_FOLDER` (default `c3/articles`),
`CLOUDINARY_DELIVERY_TYPE` (default `authenticated`) and
`MEDIA_PUBLIC_BASE_URL`. **`CLOUDINARY_URL` is not read** — set the three
separate variables. Values are trimmed. With `MEDIA_STORAGE=cloudinary` and any
of the three missing, the server refuses to start and names the variable
(never its value).

**API key permissions.** The key must be allowed to **create** assets (upload)
and **delete** them (cleanup, `media:verify`). Cloudinary accounts can issue
keys with restricted roles; such a key authenticates (its "ping" succeeds) but
every upload fails with HTTP 403 "Request forbidden due to missing
permissions (actions=["create"])" — the API answers the editor with `502
MEDIA_STORAGE_FAILED` and logs Cloudinary's reason. This is exactly what the
key configured locally on 2026-10-11 did (§5.4).

To enable (external steps — cannot be performed from this repository):

1. In the Cloudinary console, use a key whose role permits creating and
   deleting media (e.g. the account's main key, or a custom role with those
   actions).
2. On the API service (Render) set `MEDIA_STORAGE=cloudinary`,
   `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   Leave `MEDIA_PUBLIC_BASE_URL` unset when the frontend reaches the API
   through the Vercel `/api` rewrite.
3. **Deploy code that contains the upload API** — changing environment
   variables only restarts whatever revision is deployed (§5.4).
4. Run `node dist/scripts/verifyMediaStorage.js` in a Render Shell (or
   `npm run media:verify` locally with the same variables). It uploads a
   generated 16×16 PNG to `<CLOUDINARY_FOLDER>-verify`, fetches it through
   the signed URL, checks the unsigned URL is refused, deletes it, and exits
   non-zero if any step failed. It touches no database.
5. In the app: sign in, **Insert image**, upload a small PNG. The article's
   image URL is `https://<frontend>/api/media/images/<id>`; opening it signed
   in redirects (302) to `https://res.cloudinary.com/<cloud>/image/authenticated/s--…--/v…/<folder>/<uuid>.<ext>`;
   opening it in a private window returns 404 until the article is published.
6. Schedule the cleanup (§5.1).

The API never stores image bytes in MongoDB; the `media` collection holds only
references (`docs/DATABASE.md` §18). How images reach readers: the article
contains `<MEDIA_PUBLIC_BASE_URL>/images/<id>`; `GET /api/media/images/:id`
checks who may see it and redirects to the Cloudinary URL (`docs/API.md` §15).

**Current production state (observed 2026-10-11, read-only).** The deployed
frontend and API predate the upload feature: the bundle has no upload code
and the API has no `/api/media` route. The two images visible in published
articles are hotlinked from third-party sites (inserted by pasting HTML into
the editor), not stored by C3 — see
`C3_COMPLETE_PROJECT_DOCUMENTATION.md` §33.2. Deploying this code does not
move them.

**Persistence check after enabling** (with an administrator's agreement, on a
test draft): upload an image; restart the Render service; confirm the image
still loads; redeploy; confirm again; confirm the asset is listed in the
Cloudinary media library under `CLOUDINARY_FOLDER`.

### 5.1 Cleanup job

`node dist/scripts/cleanupMedia.js` (built into the API image; `npm run
media:cleanup` from source) removes uploads that no stored article version
uses, once they are older than `MEDIA_ABANDONED_UPLOAD_HOURS` and no save has
referenced them within that time (`docs/DATABASE.md` §18). It:

- needs the API's environment (`MONGODB_URI`, `MEDIA_STORAGE`, the
  `CLOUDINARY_*` values, and the variables `env.ts` requires to start —
  `JWT_SECRET`, `CLIENT_URL`, `COLLEGE_EMAIL_DOMAINS`, mail settings);
- does nothing and exits 0 when `MEDIA_STORAGE` resolves to `none`;
- deletes the Cloudinary asset (with CDN invalidation, and the asset's own
  delivery type) before the database record, retries each deletion three times, and keeps the record — with
  `lastDeleteError` and `deleteAttempts` — when deletion fails, so nothing is
  ever left untracked;
- logs one summary line (`examined / removed / still in use / failed`) and
  **exits 1 if any deletion failed**, so a scheduler marks the run failed.
  Inspect failures with a read-only query on `media` for a non-null
  `lastDeleteError`;
- is safe to run repeatedly or concurrently with the API.

It is not scheduled by the application. On Render, add a **Cron Job** service
from the same repository/Dockerfile and environment, command
`node dist/scripts/cleanupMedia.js`, schedule daily (e.g. `0 3 * * *`).
Render Cron Jobs are a paid service type; check the plan before creating one.
Without it, unused uploads simply accumulate (storage cost only).

### 5.2 Article metadata and link previews

Article pages set their own tab title, description, canonical URL and Open
Graph / Twitter tags in the browser (`client/src/hooks/usePageMetadata.ts`);
unpublished articles get `noindex` and no descriptive tags. Because the
frontend is a static SPA, these tags exist only after JavaScript runs:
search engines that render JavaScript see them, but most link-preview bots
(Slack, WhatsApp, X, LinkedIn, Facebook) read the raw `index.html` and show
the generic site card. Per-article previews would need server-side help for
`/articles/:slug` — e.g. a Vercel Edge Middleware/Function that fetches the
public article and injects the tags, or prerendering. Not implemented.

### 5.3 Existing external images (migration)

Since the server-side image rule (`docs/SECURITY.md` §22.7), a save may only
*add* images uploaded to C3. Images already in an article — including
hotlinked third-party images pasted in before the rule — are kept on save and
keep displaying, so published articles are unaffected.

1. List them: `node dist/scripts/auditExternalImages.js` (or `npm run
   media:audit-external`) prints, read-only, each affected article's id,
   status, slug and the external hosts (never full URLs).
2. For each, decide editorially. If the image should stay and C3 has the
   right to use it, obtain the original file from its owner, upload it with
   **Insert image** in a new revision, and remove the external one. Do not
   bulk-download images from other websites: their copyright is not ours.
3. Images that expire at the source (e.g. signed Instagram CDN links) will
   break on their own; replace or remove them first.

### 5.4 Production state and evidence (2026-10-11)

Read-only checks against the deployed API show it runs a revision without
the media API: `GET /api/media/images/<id>` and `POST /api/media/images`
both return the generic `Route … not found`, and the frontend is still titled
"C3 — Core Coding Committee". Setting Cloudinary variables on Render cannot
change that; uploads start working only after this code is deployed **and**
the API key may create assets. The key's permissions were then fixed: the
owner's `media:verify` run passed all four steps (upload; fetch 200; unsigned
URL 401; delete), and a local end-to-end run against the real account
(throwaway local database, test folder `c3/e2e-tests`) verified upload,
insertion, reload, the access rules, publish/unpublish, failure handling and
cleanup with real deletion — `C3_COMPLETE_PROJECT_DOCUMENTATION.md` §34.7.
None of it has run in production, which still serves the old revision.

After the deploy, note that deleting an asset invalidates Cloudinary's CDN
copy asynchronously: in one measurement a deleted, previously viewed image
stopped being served about 15 s after cleanup removed it.

## 6. Email — SMTP (this phase)

`server/src/modules/email/email.service.ts` selects a transport by
`MAIL_TRANSPORT`. `file` (the local development outbox) was the only
implementation before this phase; `SmtpTransport`
(`server/src/modules/email/transports/smtpTransport.ts`) is added here,
using `nodemailer` against the `SMTP_*` variables in §3.

**External action required:** create an account with an SMTP-capable
provider and obtain host/port/username/password credentials. Any of the
following work without further code changes — none is required by this
codebase over another:

- **SendGrid**, **Mailgun**, **Postmark**, **AWS SES** — free tiers exist at
  low volume, all expose a standard SMTP endpoint.
- A college's own outgoing mail relay, if the IT department provides one.

Whichever is chosen, verify the sending domain (SPF/DKIM) with that
provider so verification and reset emails do not land in spam — this is a
provider-dashboard step, not a code change.

Failure handling is unchanged from Phase 1: `sendQuietly()` logs a delivery
failure but never lets it change the response the caller receives (a
registration or password-reset response must not reveal whether delivery
succeeded, `docs/SECURITY.md` §4).

## 7. Scheduler — no change needed

Covered in depth in §1. Given the recommended "always-on process" hosting,
the existing in-process scheduler requires no external cron, no additional
endpoint, and no code change. It restarts safely (state lives entirely in
MongoDB, `docs/ARCHITECTURE.md` §10) and multiple instances cannot
double-publish (atomic conditional update per article).

**Optional background worker (Phase 3, `docs/SCALABILITY.md` §8).** Not
enabled in the current deployment. To move emails and scheduled jobs off
the API: provision a persistent Redis with `maxmemory-policy noeviction`
(TLS, `rediss://`), add a second service from the same repository running
`npm run worker` (on Render, a *Background Worker* with the same build
command and environment as the API), and set `REDIS_URL` and
`JOB_QUEUE_ENABLED=true` on **both** services. Deploy the worker before (or
together with) the API change — an API with the queue enabled and no worker
leaves emails and scheduled publications waiting in Redis.

## 8. Backups and recovery

**Not currently automated — requires an external decision at the provider
level.** Stated plainly rather than implied: no backup currently exists
until one of the following is configured.

| Tier | What you get | Action |
|---|---|---|
| Atlas M0 (free) | No automated backups | Run manual `mongodump` on a schedule (e.g., a weekly GitHub Actions job, or `cron` on any machine with network access to Atlas) and store the archive somewhere durable (encrypted, off the same host) |
| Atlas M10+ (paid) | Continuous cloud backups, point-in-time restore | Enable in the Atlas dashboard — no application change |

**Restore process** (either tier): `mongorestore` against a fresh or
existing cluster from the backup archive, then verify with `GET
/api/health` and a manual login. Restoring does not require a code change;
`MONGODB_URI` simply needs to point at the restored cluster.

**Not covered by any backup here:** the SMTP provider's own send logs, and
(there being none) uploaded files. Both are out of scope because neither is
implemented or holds durable application state that isn't already in
MongoDB.

## 9. Logging and monitoring

`server/src/utils/logger.ts` — a small leveled logger to `stdout`/`stderr`,
unchanged in this phase. This is deliberately not upgraded to a structured
(JSON) logging library: every recommended host (Render, Railway, Fly.io)
already captures and searches stdout/stderr natively, so a dedicated log
pipeline would be infrastructure with no current consumer
(`docs/CODING-RULES.md` §21). `docs/CODING-RULES.md` §18's rule — never log
passwords, tokens, cookies or connection strings — is unchanged and was
re-verified in this phase (see §11).

**Health check:** `GET /api/health` (and the bare `/health` alias) already
returns `503` when MongoDB is unreachable and `200` otherwise, with
`environment`, `uptimeSeconds` and `database` fields
(`server/src/modules/health/*`, Phase 0). Point your host's health-check
configuration at this path — for Render, the "Health Check Path" field in
the Web Service settings.

**Liveness and readiness** (`docs/SCALABILITY.md` §4): for a load balancer
in front of several instances, `GET /health/live` (also
`/api/health/live`) answers 200 whenever the process runs, and `GET /ready`
(also `/health/ready`, `/api/health/ready`) answers 200 only when MongoDB
answers a ping and the instance is not shutting down — 503 otherwise. It
also reports `redis` (`disabled` / `connected` / `unavailable`), which never
makes an instance unready (`docs/SCALABILITY.md` §4). The existing
`/api/health` above is unchanged.

Every log line carries the instance (`host:pid`), and request-scoped errors
and rate-limit warnings carry the request id, which is also returned in the
`X-Request-Id` response header.

**Uptime monitoring** (external, optional but recommended): a free service
such as UptimeRobot or Better Uptime polling `GET /api/health` on an
interval and alerting on a non-200 response. No code or repository change
is needed to add this — it is a third-party dashboard pointed at a public
URL.

Full observability (traces, metrics, dashboards) is explicitly not built
here — nothing in this project's scale or documented requirements justifies
it, and `docs/CODING-RULES.md` §22 warns against infrastructure without a
demonstrated need.

## 10. Security recheck (Phase 13 guarantees, re-verified for Phase 16)

Every item below was checked against the current code, not assumed:

- **HTTPS** — not application code; it is the hosting platform's job
  (Render/Netlify/Vercel/Cloudflare all provide automatic TLS on both the
  default and a custom domain). The application already *assumes* it
  correctly: `Secure` cookies and the `CLIENT_URL` `https://` guard both
  activate under `NODE_ENV=production` (`docs/SECURITY.md` §22.1, §22.9).
- **Secure cookies** — unchanged, verified still `HttpOnly` + `SameSite=Lax`
  + `Secure` in production (`utils/cookies.ts`).
- **CORS** — unchanged, still exactly one allowed origin (`CLIENT_URL`), no
  wildcard possible by construction (`app.ts`).
- **CSRF/origin protection** — unchanged (`middleware/verifyOrigin.ts`).
- **Security headers** — unchanged (`middleware/securityHeaders.ts`). Note
  for the frontend host: the CSP declared there governs only API responses;
  the static host serving `client/dist` should also set reasonable headers
  (most listed hosts apply sane defaults, e.g. Netlify's default headers) —
  no CSP is prescribed here for the client bundle because it is now
  code-split (Phase 15) and served as static assets with no inline scripts,
  so a default-safe static-host configuration is sufficient without a
  bespoke policy.
- **JWT secret** — startup refuses the shipped placeholder in production
  (unchanged, re-verified with a passing test this phase).
- **Rate limits** — unchanged, all Phase 13 per-endpoint limits intact.
- **New this phase — production secret/config guards**: refuses to start in
  production with (a) the placeholder `JWT_SECRET`, (b) a non-`https`
  `CLIENT_URL` — both pre-existing — plus (c) `MAIL_TRANSPORT=file` and (d) a
  loopback `MONGODB_URI`. (a)/(b) were Phase 13; (c)/(d) are new.
- **No debug/dev endpoint is exposed** — confirmed by inspecting
  `routes/index.ts`: every mounted router is a documented feature module;
  nothing conditional on `NODE_ENV=development` is ever mounted.
- **No source map or config leakage** — the server ships compiled `dist/`
  output only (`tsc`, no bundler, nothing to leak); the client's Vite build
  does not emit source maps by default and none were added.
- **Error responses** — unchanged: `errorHandler` still returns a generic
  `INTERNAL_ERROR` for anything unexpected, never a stack trace.
- **Logging of sensitive data** — unchanged; the new `SmtpTransport` follows
  the same "recipient and failure reason only, never the message body"
  rule as `FileOutboxTransport` (verified by a dedicated test,
  `smtpTransport.test.ts`).

Nothing in Phase 13's security posture was weakened to make deployment
easier.

### 10.1 Client IP and rate-limit keying (measured 2026-09-26)

Every IP-keyed limiter keys on `req.ip`, and production sets
`trust proxy` to exactly **1** hop (`server/src/app.ts`). What that yields was
measured from outside against the live deployment, using only anonymous GETs
to a public endpoint and reading the draft-7 `RateLimit` header: each key has
its own 60-second counter, so the counters a client lands in reveal what the
key is.

**Proxy chain.** Direct: client → Cloudflare (Render's edge; responses carry
`Server: cloudflare`, `CF-RAY`, `x-render-origin-server: Render`) → Render's
routing layer → Express. Through the frontend: browser → Vercel edge
(`x-vercel-id: bom1…`) → Cloudflare → Render → Express.

**Findings.**

| Test | Direct to Render | Via Vercel `/api` |
|---|---|---|
| Same client, repeated | spread over 2–3 counters | spread over 2–3 counters |
| Forged `X-Forwarded-For`, fixed or rotating per request | no effect — no fresh counter per value | no effect |
| Forged `X-Real-IP`, `True-Client-IP`, `Forwarded` | no effect | no effect |
| Forged `CF-Connecting-IP` | `403` from Cloudflare | `403` (Vercel forwards the header; Cloudflare rejects it) |
| Direct and Vercel requests interleaved | **share the same counter** | ← same |

So `req.ip` is **not the client**. It is the address of the Render-side hop
nearest Express — one of a few rotating infrastructure addresses, the same
whoever the caller is. The key cannot be chosen by a client (forged headers
never moved it), but every user shares those few counters: effectively each
IP-keyed limit is a small multiple of its nominal value **for the whole
site**. On a quiet college deployment this is harmless; under real load it
could throttle legitimate users together (registration is 5/hour per counter).

**Why no deeper setting is used.** A trustworthy per-client address was not
established:

- `CF-Connecting-IP` is controlled by Cloudflare (client values are refused),
  but on the production path Cloudflare's client *is Vercel*, so it would hold
  a Vercel address, not the user's.
- Only Vercel knows the user's address, carried in `X-Forwarded-For`. By the
  documented append behaviour its position differs from a direct caller's, and
  any hop count deep enough to reach it would let a caller who bypasses Vercel
  choose their key by forging leading `X-Forwarded-For` entries. The exact
  header contents at Express could not be observed without deploying
  instrumentation, which this investigation deliberately did not do.
- `trust proxy: true` would make the key entirely client-chosen and is never
  used.

`server/src/middleware/clientIp.test.ts` pins the current setting — exactly
one hop, forged headers ignored — so it cannot drift to `true` or a larger
count without a failing test.

**To get real per-client keys**, first establish the header chain at Express
(a temporary, operator-enabled diagnostic that records `req.ip`, `req.ips` and
the forwarding headers for a handful of requests, deployed deliberately), then
choose one of: a custom domain on one site for both (`api.` + `app.`, §1
option 2 — removes Vercel from the path, leaving Cloudflare/Render's own
client-address header to verify), keying authenticated endpoints on the
account instead of the address, or making the origin reachable only through
the proxy. Each is a separate decision; none is made here.

## 11. Docker (containerized alternative)

An alternative to §2's platform-native builds, for hosts that deploy a
Dockerfile directly (Render, Railway and Fly.io all support this) or a
single VPS running both containers. This changes *how* the same two
artifacts are built and run — it does not change the architecture in §1:
still a static frontend and a persistent Node backend talking to MongoDB
Atlas, and the backend still must run as a long-lived container (not a
one-off/scheduled task) for the same reason given in §1 — the in-process
scheduler.

### Files

| File | Purpose |
|---|---|
| `server/Dockerfile` | Three-stage build (`deps` → `build` → `runtime`); ships compiled JS and production-only `node_modules`, nothing else |
| `server/.dockerignore` | Excludes `node_modules`, `.env*` (except `.env.example`), `.mail`, test files, `.git` from the build context |
| `client/Dockerfile` | Two-stage build; `nginx:alpine` serves the static bundle, no Node in the runtime image |
| `client/docker/nginx.conf` | SPA fallback (`try_files ... /index.html`) and cache headers, listening on unprivileged port 8080 |
| `client/.dockerignore` | Same exclusions as the server |
| `docker-compose.yml` (repo root) | Builds and runs both containers together for local rehearsal or a single-host deployment |

### Images

Built and measured locally (`docker build`, this machine, Windows/Docker
Desktop):

| Image | Size | Base | Runs as |
|---|---|---|---|
| `ccc-server:local` | 280 MB | `node:22-alpine` | `node` (uid 1000, the image's own built-in user) |
| `ccc-client:local` | 96.2 MB | `nginx:alpine` | `nginx` (uid 101, the image's own built-in user) |

Neither image adds a new user of its own — both reuse the unprivileged user
their base image already declares. `server/dist` measured 1.5 MB and
production `node_modules` 30.2 MB inside the container; the remainder of the
280 MB is the Node runtime itself (`node:22-alpine` is not as small as
"alpine" suggests — Node's own binary and npm account for most of it).

No native compilation toolchain (`gcc`/`make`/`python3`) was needed or
added: `@node-rs/argon2` ships a prebuilt musl/alpine binary, so
`npm ci --omit=dev` in the final stage completed without one.

### Secrets

**No secret is baked into either image.** Verified, not assumed: after
building with real-looking runtime values passed only via `docker run -e`,
`docker save` + inspecting every layer found none of those values anywhere
in the image, and `docker inspect --format '{{json .Config.Env}}'` shows
only `NODE_ENV=production` (a non-secret default set in the Dockerfile) plus
standard base-image metadata. This is the expected result of the design, not
luck: the server reads every secret from the environment at container
*startup* (`server/src/config/env.ts`), never at build time, and the only
frontend build-time value (`VITE_API_BASE_URL`) is a public API URL, not a
secret.

`VITE_API_BASE_URL` is the one exception to "runtime configuration" worth
calling out explicitly: Vite inlines `import.meta.env.VITE_*` into the
compiled JavaScript during `vite build`, so there is no running process left
to read an environment variable from afterward — this is unchanged from how
the non-Docker build already works (§3) and is not something the Dockerfile
can turn into a true runtime variable without changing application source.
Pass it as a build argument (`--build-arg` / compose `args:`), not an
environment variable on the running container.

### Build and run

```bash
# Backend
docker build -t ccc-server:local ./server
docker run -d --name ccc-server -p 5000:5000 \
  -e NODE_ENV=production \
  -e MONGODB_URI="mongodb+srv://user:pass@your-cluster.mongodb.net/ccc_prod" \
  -e CLIENT_URL="https://your-frontend-domain" \
  -e JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")" \
  -e COLLEGE_EMAIL_DOMAINS="your-college.edu" \
  -e MAIL_TRANSPORT=smtp \
  -e SMTP_HOST="..." -e SMTP_USER="..." -e SMTP_PASSWORD="..." \
  ccc-server:local

# Frontend — VITE_API_BASE_URL is a build arg, not a runtime -e
docker build -t ccc-client:local \
  --build-arg VITE_API_BASE_URL="https://your-api-domain/api" \
  ./client
docker run -d --name ccc-client -p 8080:8080 ccc-client:local
```

Or both together:

```bash
# server/.env must exist (the same file local, non-Docker development uses)
VITE_API_BASE_URL="https://your-api-domain/api" docker compose up -d --build
```

`docker-compose.yml` intentionally has **no MongoDB service** — the chosen
production database is Atlas (§4), and adding a `mongo` container here would
contradict that and risk a deployment quietly writing to a container's
throwaway volume instead of the real database.

### Verified locally (this phase)

Real `docker build` and `docker run`/`docker compose up`, not just written
and assumed to work:

- Both images build successfully from a clean context.
- `docker run` with `NODE_ENV=production` and realistic (non-placeholder)
  values: connected to a MongoDB instance reachable at
  `host.docker.internal` (proving outbound connectivity from inside the
  container — Atlas would be reached the same way, over the public internet
  instead of the Docker host bridge), scheduler started, listened on 5000,
  `GET /api/health` returned `200` with the full production security-header
  set including `Strict-Transport-Security`.
- A registration request with an intentionally unreachable fake SMTP host
  still returned success to the caller, with the delivery failure logged
  (recipient and reason only) — the exact documented behavior (§6), now
  proven inside a container specifically.
- `docker stop` sent `SIGTERM`, and the container's logs showed the existing
  graceful-shutdown sequence run to completion — stop scheduler, close HTTP
  server, close the MongoDB connection — confirming the scheduler and
  shutdown handling both survive containerization (§16 of the original
  Phase 16 task list). This only works because the Dockerfile's `CMD` uses
  exec form (`["node", "dist/server.js"]`); a shell-form `CMD` would make a
  shell PID 1 that swallows the signal instead of forwarding it.
- The client container served the SPA at `/` and correctly returned
  `index.html` (HTTP 200) for a deep-link path with no matching file
  (`/articles/some-slug`) — the containerized equivalent of the
  `_redirects`/`vercel.json` fallback in §2, done via nginx `try_files`.
- **Real frontend-container → backend-container connectivity**, verified in
  an actual browser (not just `curl`): the nginx-served client fetched
  `/api/health`, `/api/featured`, `/api/trending`, `/api/articles` and
  `/api/categories` from the separately-running server container and
  rendered the page correctly, with only the expected anonymous
  `/api/auth/me` 401.
- `docker compose up` brought up `server` first, waited for its healthcheck
  to report `healthy`, then started `client` — proving the
  `depends_on: condition: service_healthy` ordering actually works, not just
  that it parses.
- The full server test suite (914/914), typecheck, lint, and format were
  re-run after adding the Docker files and pass unchanged — containerizing
  the deployment touched no application code.

### What Docker does not change

- The architecture in §1 (still two artifacts, still Atlas, still an
  always-on backend process).
- The hosting recommendation in §2 — Docker is an additional way to satisfy
  the same "Render/Railway/Fly.io/a VPS" row, not a replacement for it.
  Render, for instance, can deploy either the native Node buildpack or this
  Dockerfile directly; both land on the same running container shape.
- Any Phase 13 security control (§10) — every guard, header, and cookie
  attribute behaves identically inside a container, verified above.

## 12. Deployment steps (worked example: Render + Netlify + Atlas)

These are the concrete external steps for the recommended pairing. Every
step below requires a dashboard/account this repository cannot access —
they are documented, not performed.

**Backend (Render):**
1. Create a Render account, connect the GitHub repository.
2. New → Web Service → select this repo, root directory `server/`.
3. Build command: `npm ci && npm run build`. Start command: `npm start`.
   *Docker runtime instead:* keep Root Directory `server` and leave Dockerfile
   Path `./Dockerfile` and Docker Build Context Directory `.` — both are
   relative to the root directory. With Root Directory empty, the build
   context becomes the repository root, which has no `package.json` or
   `src/`, and the build fails with `"/src": not found`.
4. Set every environment variable from §3 in the Render dashboard (never in
   the repository).
5. Health Check Path: `/api/health`.
6. Once deployed, note the assigned `https://<service>.onrender.com` URL (or
   attach a custom domain in Render's settings, which also provisions TLS
   automatically).
7. Render's *free* instance type spins down after inactivity, so it is not
   the always-on process §1 assumes: the first request after idle waits
   ~50 s, and scheduled publications due while it sleeps go out late (on the
   next wake-up). Fine for evaluation; use a paid instance for production.

**Frontend (Netlify):**
1. Create a Netlify account, connect the same repository.
2. Base directory `client/`, build command `npm run build`, publish
   directory `client/dist`.
3. `*.netlify.app` and `*.onrender.com` are different sites (§1), so proxy
   the API: add `/api/*  https://<service>.onrender.com/api/:splat  200` as
   the **first** line of `client/public/_redirects`, and set
   `VITE_API_BASE_URL=/api`. (With custom domains on one site instead, set it
   to the API's full URL plus `/api` and skip the proxy line.)
4. `client/public/_redirects` (already in this repository) is picked up
   automatically for SPA deep-link fallback — no dashboard configuration
   needed.
5. Once deployed, take the Netlify URL (or a custom domain) and set it as
   `CLIENT_URL` back on the Render backend, then redeploy the backend so CORS
   allows the real frontend origin.

**Frontend (Vercel) — the current deployment:**
1. Root directory `client/`; framework preset Vite (build `npm run build`,
   output `dist`).
2. `client/vercel.json` rewrites `/api/*` to the Render backend
   (`https://c3-backend-m1vk.onrender.com`) ahead of the SPA fallback, and
   opts those responses out of CDN caching (the API already sends
   `Cache-Control: no-store`). If the backend URL changes, update the
   destination there.
3. Environment variable `VITE_API_BASE_URL=/api`, then redeploy — the value
   is inlined at build time.
4. `CLIENT_URL` on Render stays `https://<project>.vercel.app` (or the custom
   domain): that is still the origin the browser sends.
5. Check: signing in and reloading the page keeps you signed in, and the
   browser's Network tab shows API calls going to the Vercel origin
   (`/api/...`), not to `onrender.com`.

**Database:** §4 above.

**Email:** §6 above.

**Order matters once**: the backend's `CLIENT_URL` and the frontend's proxy
destination (or `VITE_API_BASE_URL`, without a proxy) reference each other's
final URLs, so deploy both once to get real URLs, then update each side and
redeploy once more.

## 13. Rollback

Both recommended hosts (Render, Netlify) keep a history of previous
deployments with a one-click "redeploy this version" action — the standard
rollback path, requiring no code or configuration in this repository.
Database rollback means restoring from the backup in §8; there is no
in-place schema migration to roll back, since none was introduced. The
fields and collection added since (`users.publishing`,
`reviews.inlineComments[].quotePrefix/quoteSuffix`, `media`) are additive and
ignored by older code, so rolling the API back needs no data step. Images
uploaded to Cloudinary stay there after a rollback; articles referencing them
keep working because the URLs point at Cloudinary, not at the API.

## 14. Intentionally deferred

- Automated backup execution (§8) — requires either an Atlas plan upgrade or
  an external scheduled job neither of which this repository can provision.
- A CDN in front of the static frontend — the chosen static hosts already
  serve through their own CDN by default; adding a separate one would be
  redundant infrastructure.
- Structured/JSON logging — no current consumer justifies it (§9).
- An external cron fallback for the scheduler — not needed under the
  recommended always-on hosting (§1, §7); documented for completeness only.
- Automatic scheduling of the media cleanup — needs a separate (Cron Job)
  service (§5.1).
- A container registry / CI pipeline to build and push the images in §11 —
  no CI exists in this repository yet (`docs/TESTING.md` §2 made the same
  observation about e2e); building locally or in whatever pipeline a chosen
  host provides is unaffected by this.
