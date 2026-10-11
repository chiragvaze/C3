# Core Coding Club (C3) — Production Readiness Report

**Project:** Core Coding Club (C3) — college publication platform
**Report date:** 2026-09-26
**Scope:** final documentation and QA audit of the live production deployment
**Method:** every statement below is backed by one of these sources:

| Tag | Source |
|---|---|
| **O** | Verified in production by the project owner (deployment, smoke, role and load testing) |
| **A** | Verified in production by this audit on 2026-09-26 with read-only requests |
| **C** | Verified by reading the implementation in this repository |
| **T** | Covered by the automated test suites (server 993 tests, client 60 tests) |

Anything that is none of these is marked **Not yet verified**. Nothing here is
inferred from documentation alone.

---

## 1. Executive Summary

C3 is deployed and serving production traffic: a Vite frontend on Vercel, a
Dockerized Express API on Render, MongoDB Atlas (`ccc_prod`), and Brevo SMTP.
The frontend reaches the API same-origin through a Vercel `/api` rewrite, which
is what lets the `SameSite=Lax` session cookie work.

**Verified in production:** deployment of all components; registration and
email verification; login with persistent sessions through the proxy; Student
article creation; the Reviewer workflow; one-time Admin bootstrap (now closed);
Admin publishing; the security header set, CORS, CSRF origin checks and
unauthenticated-access refusals; and controlled load tests up to 100 k6 VUs.

**Load:** C3 sustained approximately 40 requests/sec with 50 k6 VUs on the
controlled categories workload with 0% HTTP failures and 595 ms p95 latency. At
100 VUs, requests remained successful but p95 latency increased to 2.58
seconds. (VUs are not human users — §10.)

**Teacher onboarding — resolved in the repository, not yet in production.**
The audit found no in-application way to approve a **Teacher** registration,
and Reviewer assignment and account archival also needed database edits.
Admin user management (`docs/API.md` §13.1) now provides all three, with
automated tests. It has **not yet been deployed or verified against
production**, so the blocker stands for the live site until it is (§15).

**Main limitations:** IP-based rate limits share a few proxy buckets rather
than being per-client (§9); free-tier infrastructure (§11, §13); capacity was
measured on one lightweight endpoint only (§10).

**Overall status:** ready for controlled production use by Students,
Reviewers and Admins, with the documented limitations. Teacher onboarding
becomes possible once admin user management is deployed and verified. See §15.

---

## 2. Production Architecture

```text
                User (browser)
                      │  HTTPS
                      ▼
      ┌───────────────────────────────┐
      │  Vercel — static frontend      │  https://corecodingcommittee.vercel.app
      │  (client/dist, Vite build)     │  SPA fallback for deep links
      └───────────────┬───────────────┘
                      │  /api/*  → Vercel external rewrite (client/vercel.json)
                      │  same-origin for the browser; no CDN caching
                      ▼
      ┌───────────────────────────────┐
      │  Cloudflare (Render's edge)    │
      │            ↓                   │
      │  Render routing layer          │  https://c3-backend-m1vk.onrender.com
      └───────────────┬───────────────┘
                      ▼
      ┌───────────────────────────────┐
      │  C3 Express API (Docker)       │  Node 22, runs as `node`, trust proxy = 1
      │  + in-process publish scheduler│
      └───────────────┬───────────────┘
                      ▼
      ┌───────────────────────────────┐
      │  MongoDB Atlas — `ccc_prod`    │
      └───────────────────────────────┘
```

```text
      C3 Express API ── SMTP (port 2525) ──▶ Brevo ──▶ recipient inbox
      (verification and password-reset email)
```

The API is also reachable directly at its Render origin; browsers use the
Vercel path. Measured topology details: §9.

---

## 3. Deployment Components

| Component | Implementation | Verified |
|---|---|---|
| **Frontend** | Vercel, project root `client/`, Vite production build. `VITE_API_BASE_URL=/api` (inlined at build; the live bundle calls `/api`). `client/vercel.json`: `/api/:path*` → Render, then SPA fallback to `/index.html`; `x-vercel-enable-rewrite-caching: 0` on `/api`. | O, A |
| **Backend** | Render web service built from `server/Dockerfile` (Root Directory `server`). Health path `/api/health`. | O, A |
| **Database** | MongoDB Atlas, database `ccc_prod`, `mongodb+srv` URI in Render's environment. `/api/health` reports `database: connected`. | O, A |
| **SMTP** | Brevo, via Render on port 2525, `MAIL_TRANSPORT=smtp`. Verification email delivered in production. | O |
| **Docker** | Multi-stage `node:22-alpine`; runtime has production dependencies only; runs as `USER node`; exec-form `CMD` (graceful SIGTERM); `HEALTHCHECK` on `/api/health`; no secrets baked into the image (checked in Phase 16). The client `Dockerfile` exists but is **not** used in production (Vercel builds from source). | C |
| **CDN / proxy** | Vercel edge for the frontend and `/api` proxy; Cloudflare in front of Render. API responses carry `Cache-Control: no-store`, so neither caches them. | A |
| **Domains** | Platform domains only (`*.vercel.app`, `*.onrender.com`). No custom domain; TLS is provided by the platforms. | A |

Environment configuration is documented in `docs/DEPLOYMENT.md` §3. Required
production variables are validated at startup (§8).

---

## 4. Authentication & Authorization

### Authentication (C, T; production login O)

- **Passwords:** argon2 (`@node-rs/argon2`); the hash is `select: false` and
  never returned.
- **Login:** identical errors and equalised timing for unknown email vs wrong
  password (no account enumeration). Then, in order: email must be verified,
  account `ACTIVE`, and a Teacher must be `APPROVED`.
- **Session:** HS256 JWT carrying only the user id, in the `ccc_session`
  cookie (see §8). Role and account status are **re-read from the database on
  every request**, so role changes and archival apply immediately.
- **Session length:** `ACCESS_TOKEN_TTL_MINUTES` (default 15) for a normal
  sign-in, `REMEMBER_ME_TTL_DAYS` (default 30) with "Remember me". The cookie
  is issued only at login; there is no sliding renewal. (Production values of
  these variables were not inspected.)
- **Frontend:** after login the client confirms the session with
  `GET /api/auth/me` before showing the user as signed in.
- **Logout:** clears the cookie. Sessions are stateless JWTs, so a copied token
  is not revoked server-side before it expires.
- **Email verification and password reset:** random tokens, stored only as
  SHA-256 hashes, single-use (atomic consume), with TTL indexes. Forgot-password
  responds identically whether or not the address exists.

### Roles — how each is created

| Role | How it is created (as implemented) | Can sign in when | Verified |
|---|---|---|---|
| **Student** | Self-registration with a college email (`COLLEGE_EMAIL_DOMAINS`), then email verification | Email verified | O |
| **Teacher** | Self-registration; stored with `teacherApprovalStatus: PENDING`. An Admin approves or rejects it — and can reconsider a rejection — in **User management** (`PATCH /api/admin/users/:id/teacher-approval`). | Email verified **and** `APPROVED` | Approval implemented (C, T); **not yet verified in production** |
| **Reviewer** | **Not self-registrable.** Registration accepts only `STUDENT`/`TEACHER` (A: `role: ADMIN` → 400). An Admin grants or revokes it in **User management** (`PATCH /api/admin/users/:id/reviewer`), audited; `grant:role` still refuses production. Reviewers in the current production database were created before this existed, by an out-of-band database update not recorded in the repository. | As for the underlying account | Workflow O; in-app assignment C, T — **not yet verified in production** |
| **Admin** | First Admin: one-time bootstrap (§5). No in-app path creates further Admins. | As for the underlying account | O, A |

**Update (2026-09-27).** The admin user-management endpoints in
`docs/API.md` §13, scoped out of Phase 11 and missing at audit time, are now
implemented (§13.1; security model `docs/SECURITY.md` §6.2). An Admin can
approve or reject teachers, grant or revoke Reviewer, and archive or restore
accounts; ADMIN is never assignable, and neither an Admin's own account nor any
Admin account can be changed there. This is covered by 39 server and 18 client
tests but has **not yet been deployed or verified in production**.

### Authorization (C, T; A for unauthenticated refusals)

- `requireAuth` → 401 without a valid session; `requireRole(...)` → 403 for the
  wrong role, without revealing which role is required.
- Admin-only: every `/api/admin/*` router (reviews, articles, analytics,
  reports, removal requests, audit logs) plus the article publish, schedule,
  cancel-schedule and unpublish actions.
- Reviewer or Admin: the review queue, claim, release, decisions and featured
  nominations.
- Ownership (author-only editing, removal requests) is enforced in services.
- Production check (A): `/api/auth/me`, `/api/admin/audit-logs` and
  `/api/admin/articles` return 401 without a session.

---

## 5. Admin Bootstrap

**Purpose.** Registration can never produce an Admin, and the development
`grant:role` script refuses `NODE_ENV=production`. A fresh production
database therefore needed one controlled way to get its first administrator.

**Endpoint.** `POST /api/bootstrap/admin`, body `{ "token": "…" }`
(`docs/API.md` §2.1).

**Security model (C, T — 24 dedicated tests, each protection
mutation-checked):**

- **Closed by default.** Only when `NODE_ENV=production` **and** both
  `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_TOKEN` are set. Otherwise it is
  the standard unknown-route 404, even for a signed-in caller.
- **Two independent proofs.** A normal session for exactly the configured
  address — which only a verified, active account can hold — **and** the token,
  compared in constant time over SHA-256 digests. A wrong account and a wrong
  token return the same 403; a wrong caller never learns whether an Admin
  exists.
- **Promotes, never creates.** Only the authenticated caller can be promoted;
  the body accepts the token and nothing else. The database write re-checks
  verified, `ACTIVE` and not-already-Admin in its own filter.
- **Rate limited** to 5 attempts per hour per account.
- **Audited** as `ADMIN_BOOTSTRAPPED` (actor = target = the new Admin,
  `metadata.previousRole`).
- **No secrets logged.** Refusals are logged by user id only; a test captures
  all log output and checks it for the token and password.

**Configuration validation.** The server refuses to start with only one of
the two variables set, or with a token shorter than 32 characters.

**Lifecycle.**
1. Register and verify the intended Admin account through the site.
2. Set both variables on Render; the startup log reports the bootstrap is open.
3. Sign in as that account and call the endpoint with the token.
4. Remove both variables.

The exact commands are in `docs/DEPLOYMENT.md` §4.1.

**Why it is one-time.** Once any Admin exists it answers 409 permanently, and
there is deliberately **no reset path**. Repeating it as the bootstrapped Admin
changes nothing.

**Current production state.**
- The Admin account was created (O) and both bootstrap variables were removed (O).
- `POST /api/bootstrap/admin` returns **404** both directly and through Vercel (A, 2026-09-26).
- The `ADMIN_BOOTSTRAPPED` audit entry is expected but was not independently checked by this audit.
- No secret values appear in this repository.

---

## 6. Reviewer Workflow

1. **Registration** as Student or Teacher (Reviewer is not a registration role).
2. **Email verification** via the emailed single-use link.
3. **Role promotion** to `REVIEWER` — by an Admin in **User management** (§4; implemented, not yet verified in production). Earlier production reviewers were promoted out-of-band.
4. **Login** as normal; the role is read from the database on each request.
5. **Review queue** — `GET /api/reviews/available` lists articles in
   `SUBMITTED`, `RESUBMITTED`, or `UNDER_REVIEW` with an absent or expired lock.
   `GET /api/reviews/my` lists the reviewer's own locked articles.
6. **Claim** — `POST /api/reviews/:articleId/claim` is a **single atomic
   conditional update**. It requires a claimable status, no live lock, and that
   the reviewer is not the article's author. A losing concurrent claim changes
   nothing. The lock lasts `REVIEW_LOCK_TIMEOUT_MINUTES` (default 30);
   `POST …/release` gives it up.
7. **Feedback** — `POST /api/reviews/:articleId` with a decision, overall
   feedback and inline comments, submitted by the lock holder.
8. **Decision** — `REQUEST_CHANGES` → `CHANGES_REQUESTED`, `REJECT` →
   `REJECTED` (terminal), `APPROVE` → `APPROVED`.
9. **Permissions** — `REVIEWER` or `ADMIN` only; reviewer actions are rate
   limited (60 per 5 min). Admins can override or reassign a lock via
   `POST /api/admin/reviews/:articleId/reassign`, which is audited. Reviewers
   can also nominate articles as featured.

Verified: the workflow end to end in production (O); atomic claim and
concurrent-claim tests (C, T).

---

## 7. Article Lifecycle

The server enforces the transition table in
`server/src/modules/articles/articleState.ts` (C, T):

```text
 DRAFT ──submit (author)──▶ SUBMITTED ──claim (reviewer)──▶ UNDER_REVIEW
   ▲                           │                               │
   └───── withdraw (author) ───┴───────────────────────────────┤
                                                               │ decision (reviewer)
                     ┌─────────────────────┬───────────────────┼──────────────────┐
                     ▼                     ▼                   ▼                  │
             CHANGES_REQUESTED          REJECTED            APPROVED              │
                     │                 (terminal)              │                  │
    new version + resubmit (author)                            ├─publish (admin)──▶ PUBLISHED
                     ▼                                         │                        │
                RESUBMITTED ──claim──▶ UNDER_REVIEW            └─schedule (admin)─▶ SCHEDULED
                                                                   ◀─cancel (admin)─┘   │
                                                                                        │ scheduler, when due
                                                                                        ▼
                                                           PUBLISHED ──unpublish (admin, or an
                                                                        approved removal request)──▶ UNPUBLISHED
```

In short: Draft → Submitted → Reviewer → Changes requested / Approval → Admin
publishing → Published.

- Withdrawal is allowed from `SUBMITTED` and `UNDER_REVIEW` (back to `DRAFT`).
- Resubmission creates a new version; earlier versions are kept.
- Published content keeps its original attribution.
- Verified in production (O): creation, submission, review and immediate Admin
  publishing.
- **Not yet verified in production:** scheduled publishing (covered by tests).

---

## 8. Production Security

| Control | Implementation (C) | Production (A) |
|---|---|---|
| **Session cookie** | `ccc_session`: `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/`; JWT only in the cookie, never in a response body. Analytics cookie `ccc_vid` uses the same attributes. | Sessions persist through Vercel (O) |
| **SameSite** | Works because the browser reaches the API same-origin via the Vercel rewrite; `vercel.app` and `onrender.com` are different sites, so a direct cross-site API would drop the cookie. `SameSite=None` deliberately not used. | O |
| **CSRF** | `verifyOrigin` on every non-GET: exact `Origin` match to `CLIENT_URL`, `Referer` fallback, `Sec-Fetch-Site` last resort; plus `SameSite=Lax`; JSON-only body parsing (no form bodies). | Foreign-origin POST → **403** |
| **CORS** | Single exact origin (`CLIENT_URL`), credentials on, no wildcard; unlisted origins receive no CORS headers. | Foreign-origin preflight → no `Access-Control-Allow-Origin` |
| **Rate limiting** | Per-endpoint limiters (`docs/SECURITY.md` §22.4); login also per account; bootstrap per account. Keying: §9. | 429 observed under load (O) |
| **Validation** | Zod `strictObject` schemas at every boundary; flat query parser; 1 MB JSON limit. Rich text is TipTap JSON checked against a node/mark allow-list, with `http(s)`-only link and image URLs. | Invalid registration → 400 |
| **Security headers** | helmet: CSP `default-src 'none'`, `frame-ancestors 'none'`; HSTS (production, 2 years, `includeSubDomains`); `nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: no-referrer`; `CORP: same-site`; `Permissions-Policy`; `Cache-Control: no-store` on `/api`; `x-powered-by` disabled. | All present on `/api/health` |
| **Secrets** | Environment only; `.env` gitignored; `.env.example` placeholders only; env errors never echo values. | No secrets in the repository (scanned) |
| **Production guards** | Refuses to start with: placeholder `JWT_SECRET`; non-`https` `CLIENT_URL`; `MAIL_TRANSPORT=file`; loopback `MONGODB_URI`; SMTP selected without host/user/password; half an Admin-bootstrap configuration or a short token. | — |
| **MongoDB** | `strictQuery`; flat query parser (no operator injection via query strings); schema validation; indexes declared in schemas; concurrency-sensitive writes are atomic conditional updates. | Least-privilege Atlas user and network rules: **not verified** by this audit |
| **SMTP** | Credentials from the environment; failures log recipient and reason only, never the body (which carries the single-use link). `requireTLS` is not set — see §14. | Delivery works (O) |
| **Docker** | Non-root `node` user, production dependencies only, no build-time secrets. | — |
| **Logging** | Leveled logger; no passwords, tokens, cookies or connection strings; users identified by id. The SMTP failure log includes the recipient address. | — |
| **Errors** | Central handler: known errors use the standard envelope; anything unexpected is a generic `INTERNAL_ERROR` with no stack trace in production. | 404/401/400 envelopes observed |

---

## 9. Rate-Limit / Proxy Findings

Measured on 2026-09-26 from outside, using anonymous GETs to a public endpoint
and reading the rate limiter's `RateLimit` header. Full method:
`docs/DEPLOYMENT.md` §10.1.

**Measured topology**

```text
Direct:            Client  → Cloudflare / Render edge → Render routing → Express
Through frontend:  Browser → Vercel edge → Cloudflare → Render → Express
```

**Configuration:** `app.set('trust proxy', 1)` in production.

**What `req.ip` is.** It is **not** the browser's IP. It is the address the
nearest trusted proxy reports: one of a small set of rotating Render-side
addresses. Requests from one client spread over about 2–3 counters, and
interleaved direct and Vercel-proxied requests advanced the **same** counter.

**Forged header tests** (direct and through Vercel):

| Forged header | Effect on the rate-limit bucket |
|---|---|
| `X-Forwarded-For` (fixed and rotating values) | None |
| `X-Real-IP` | None |
| `True-Client-IP` | None |
| `Forwarded` | None |
| `CF-Connecting-IP` | Request rejected by Cloudflare with **403** |

**Why `trust proxy = 1` was retained.** It is the only setting the evidence
shows to be non-spoofable: no client-supplied header moved the key.

**Why not `trust proxy = 2` (or deeper).** Only Vercel knows the user's
address, carried in `X-Forwarded-For`. A caller who bypasses Vercel and calls
Render directly can forge leading `X-Forwarded-For` entries. A hop count deep
enough to reach the real user on the Vercel path could therefore let a direct
caller choose their own key. The header chain at Express could not be observed
without deploying instrumentation, so no deeper setting could be shown to be
safe.

**Why not `trust proxy = true`.** It would let any client choose its key by
sending `X-Forwarded-For`.

**Why not `CF-Connecting-IP`.** Cloudflare controls it, but on the production
path Cloudflare's client is Vercel, so it would carry a Vercel address, not the
user's.

**Limitation — not solved.** Every IP-keyed limit applies to all users
together across 2–3 shared buckets, rather than per client.

**Consequences:**
- A single busy client can push other users into `429` responses. The load
  tests reproduced this on `GET /api/articles` (§10).
- Nominal per-IP limits (for example, registration 5/hour) are effectively a
  small multiple of that value for the whole site.
- Account-keyed limits (login per address, Admin bootstrap per account) are
  unaffected.

**Regression protection.** `server/src/middleware/clientIp.test.ts` pins
exactly one trusted hop and verifies that forged headers never change the key.
Changing the setting to `true` or `2` fails three tests each.

**Future options** (each a separate decision; none made):
1. Establish the header chain at Express with a temporary, operator-enabled
   diagnostic.
2. Custom domains on one site (`app.` + `api.`) to remove Vercel from the path.
3. Account-based keys for authenticated actions.
4. Restrict the origin so it is reachable only through the proxy.

---

## 10. Production Load Testing

Tool: k6 v2.2.0. Complete results and interpretation: `docs/LOAD-TEST-RESULTS.md`.

### Controlled capacity test — `GET /api/categories` (Render origin)

The endpoint is public with no rate limiter. Each request is one indexed MongoDB
read (about 15 active categories) with a small stable response, no writes, no
authentication and no user-specific data.

| Test | VUs | Duration | Requests | Req/s | p50 | p95 | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|
| Categories | 25 | 60 s | 1,290 | 21.1 | 140 ms | 362 ms | 0% |
| Categories | 50 | 60 s | 2,443 | 39.97 | 151 ms | 595 ms | 0% |
| Categories | 100 | 60 s | 3,099 | 50.54 | 784 ms | 2.58 s | 0% |

p90 was 212 ms, 529 ms and 1.69 s; max was 1.28 s, 899 ms and 4.88 s.

- **25 VUs:** healthy.
- **50 VUs:** healthy.
- **100 VUs:** functional but significantly degraded latency. It exceeded the
  `p95 < 2 s` threshold, though every request returned HTTP 200.

> C3 sustained approximately 40 requests/sec with 50 k6 VUs on the controlled
> categories workload with 0% HTTP failures and 595 ms p95 latency. At 100
> VUs, requests remained successful but p95 latency increased to 2.58 seconds.

- VUs are **not** equivalent to real human users.
- This was **one lightweight, database-backed GET workload** — not a
  full-user-behaviour capacity model. No maximum user count is derived from it.
- Results apply to the current production infrastructure and configuration.

### Generic smoke and diagnostic tests

The workload mixed `/`, `/api/health`, `/api/articles?limit=10` and
`/api/categories`.

| Test | VUs | Duration | Requests | Req/s | p50 | p95 | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|
| Generic smoke | 10 | n/r | 1,568 | 25.57 | n/r | 364 ms | 5.54% |
| Diagnostic | 10 | n/r | 752 | 24.18 | n/r | 419 ms | 0% |
| Generic | 25 | n/r | 3,528 | 57.56 | n/r | 665 ms | 14.79% |

*n/r = not recorded.*

**Why these failures are not capacity failures:**
- The 10-VU failures were not reproduced by an immediately following
  diagnostic run (0%), so they were not treated as a confirmed capacity
  failure.
- A corrected 25-VU diagnostic identified the generic-test failures as **HTTP
  429 `RATE_LIMITED` on `GET /api/articles?limit=10`**. That is the
  application's own public-read limiter (120/min per key) over the shared
  buckets described in §9, not backend exhaustion.

---

## 11. Infrastructure Observations

From dashboard screenshots taken during and around the 100-VU test:

- **Render:** memory roughly 20–25%; a short CPU spike to roughly 55–60%; no
  obvious sustained memory saturation.
- **MongoDB Atlas:** connections peaked around 35; operations peaked around
  40–45 ops/sec; no obvious operation-throttling spike; network traffic stayed
  relatively small.

No obvious memory, connection or operation-throttling saturation was visible,
while CPU showed short spikes. **These observations do not establish the
bottleneck** behind the 100-VU latency increase; no server-side profiling was
performed.

Both services run on **free-tier plans**. The Render free instance spins down
after inactivity, adding roughly a 50 s cold start and delaying scheduled
publications while asleep (`docs/DEPLOYMENT.md` §12).

---

## 12. Production QA Checklist

`[x]` = performed in production, with the source tag. `[ ]` = not performed in
production; the reason is given.

**Deployment**
- [x] Backend deployed on Render from the Docker image — O; `/api/health` 200 — A
- [x] Frontend deployed on Vercel; SPA deep links resolve — O, A
- [x] Vercel `/api` rewrite reaches Render; bundle uses `/api` — O, A
- [x] MongoDB Atlas `ccc_prod` connected (`database: connected`) — O, A
- [x] SMTP (Brevo, port 2525) delivers verification email — O
- [x] Categories seeded on first start — O

**Accounts**
- [x] Registration (Student) — O
- [x] Email verification — O
- [x] Login with a session that persists through the proxy — O
- [x] Registration refuses `role: ADMIN` (400) — A
- [ ] Logout in production — not recorded (covered by tests)
- [ ] Password reset in production — not recorded (covered by tests)
- [ ] Teacher registration → Admin approval → login — implemented and tested; **not yet verified in production**
- [ ] Admin user management (reviewer grant/revoke, archive/restore) in production — not yet verified

**Roles and workflows**
- [x] Student: article creation and submission (editor fixes verified) — O
- [x] Reviewer: queue, claim, decision — O
- [x] Admin: bootstrap and account creation — O
- [x] Admin: immediate publishing — O
- [x] Role testing — O
- [ ] Scheduled publishing in production — not recorded (covered by tests)
- [ ] Moderation (reports, removal requests, warnings) in production — not recorded (covered by tests)
- [ ] Analytics (author and admin) in production — not recorded (covered by tests)

**Authorization and security**
- [x] Unauthenticated `/api/auth/me` and admin endpoints return 401 — A
- [x] Bootstrap closed: `POST /api/bootstrap/admin` returns 404 directly and via Vercel — A
- [x] Bootstrap environment variables removed — O
- [x] Security headers present, including HSTS — A
- [x] CORS refuses a foreign origin — A
- [x] CSRF: foreign-origin POST returns 403 — A
- [x] Forged client-IP headers do not change rate-limit keys — A (investigation)
- [x] Rate limiting returns 429 under load — O

**Operations**
- [x] Health endpoint — A
- [x] Error handling: standard JSON envelopes for 404/401/400 — A
- [x] Controlled load tests at 25/50/100 VUs — O
- [ ] Database backups — not configured or verified (`docs/SECURITY.md` §21)
- [ ] Monitoring/alerting — not set up

---

## 13. Known Limitations

1. **Shared proxy-based rate-limit buckets.** IP-keyed limits are shared by all
   users across 2–3 Render-side buckets, not per client (§9). Not solved.
2. **Free-tier infrastructure.** Render (spins down when idle; cold starts;
   scheduled publications delayed while asleep) and MongoDB Atlas free tier.
   Measured performance applies to this configuration only.
3. **Load tests are not real concurrent human users.** k6 VUs loop requests
   and cannot be converted into a user count.
4. **The 100-VU categories workload shows significant latency degradation**
   (p95 2.58 s, p50 784 ms), although every request succeeded.
5. **Only one lightweight database-backed endpoint** was used for controlled
   capacity testing. Writes, authenticated pages, search and editor traffic
   were not capacity-tested.
6. **Admin user management is implemented but not yet verified in
   production** (`docs/API.md` §13.1). Until it is deployed and verified,
   Teachers on the live site cannot be approved. By design it cannot change
   Admin accounts: a lost sole Admin is still recovered by an operator action
   on the database.

---

## 14. Recommendations / Future Improvements

None of these is implemented by this report.

**Immediate**
- **Teacher onboarding:** deploy admin user management (`docs/API.md`
  §13.1, implemented) and verify it in production: approve a real teacher,
  grant/revoke a reviewer, archive/restore a test account, and check the audit
  log. Until then, do not rely on Teacher accounts.
- **Don't load-test rate-limited endpoints in production:** shared buckets
  mean real users receive 429s.
- **SMTP hardening:** set nodemailer `requireTLS` when `SMTP_SECURE=false`, so
  a stripped STARTTLS upgrade cannot expose SMTP credentials.
- **Database backups:** choose an Atlas plan with backups or schedule
  `mongodump` (`docs/DEPLOYMENT.md` §8).

**Near-term**
- Monitoring and alerting: an uptime check on `/api/health`, plus Render and
  Atlas alerts.
- Decide on session renewal. A 15-minute default with no renewal can expire
  during long editing sessions.
- Revoke existing sessions on password reset (for example, a token version).
- Account-based rate limiting for authenticated actions (§9 option 3).
- Decide whether unlimited public reads (`/api/categories`, `/api/tags`,
  `/api/users/:username`) need a limiter.
- Scheduled publishing on a sleeping free instance (always-on plan).

**Long-term**
- A proper client-IP architecture (§9 options 1, 2 and 4).
- Infrastructure upgrade (always-on Render instance, Atlas beyond free tier).
- Realistic multi-endpoint load testing with think time and authenticated
  flows.
- Database or index optimisation **where evidence supports it** — current
  measurements do not point to a specific query.

---

## 15. Production Readiness Status

| Area | Status |
|---|---|
| Deployment (Vercel, Render/Docker, Atlas, Brevo) | **Verified** |
| Same-origin `/api` proxy and session cookies | **Verified** |
| Student registration, verification, login | **Verified** |
| Article creation and submission | **Verified** |
| Reviewer workflow | **Verified with limitation** — in-app reviewer assignment implemented, not yet verified in production |
| Admin bootstrap and closure | **Verified** |
| Admin publishing (immediate) | **Verified** |
| Scheduled publishing | **Not yet verified** in production (tests pass); free-tier sleep caveat |
| Teacher onboarding | **Not yet verified** — admin approval implemented and tested; blocked on the live site until deployed and verified |
| Admin user management | **Not yet verified** in production (39 server + 18 client tests pass) |
| Moderation | **Not yet verified** in production (tests pass) |
| Analytics | **Not yet verified** in production (tests pass) |
| Logout / password reset | **Not yet verified** in production (tests pass) |
| Security headers, CORS, CSRF, auth refusal | **Verified** |
| Rate limiting | **Verified with limitation** — shared proxy buckets |
| Error handling and health endpoint | **Verified** |
| Performance | **Verified with limitation** — one lightweight endpoint; degraded at 100 VUs |
| Backups | **Recommended follow-up** — not configured or verified |
| Monitoring/alerting | **Recommended follow-up** |

**Conclusion:** C3 is suitable for controlled production use by Students,
Reviewers and Admins within the limitations above. It is **not** 100%
production ready: Teacher onboarding awaits deployment and production
verification of admin user management, backups and monitoring are not in
place, and several flows are verified only by automated tests.

---

## 16. Test Evidence

| Item | Value |
|---|---|
| Report date / audit production checks | 2026-09-26 |
| Rate-limit / proxy measurements | 2026-09-26 (`docs/DEPLOYMENT.md` §10.1) |
| Load tests | k6 v2.2.0; on or before 2026-09-26 (exact timestamps not recorded) |
| Frontend | https://corecodingcommittee.vercel.app |
| Backend | https://c3-backend-m1vk.onrender.com |
| Database | MongoDB Atlas, `ccc_prod` |
| Relevant commits | `adbbd36` deployment, SMTP, startup guards, Docker · `2e951f3` production fixes (Vercel `/api` proxy, session confirmation, category seeding, editor) · `d74b650` one-time Admin bootstrap · `7eb8e04` proxy rate-limit keying tests and documentation |
| Server test suite | 993 tests / 48 files — Vitest, in-memory MongoDB (954 at audit time; +39 admin user management) |
| Client test suite | 60 tests / 6 files — Vitest + Testing Library (42 at audit time; +18 admin user management) |
| Static checks | typecheck, lint, format check and production build for server and client |
| Infrastructure observations | Render memory ~20–25%, CPU short spike ~55–60%; Atlas connections ≤ ~35, ops ≤ ~40–45/s, no visible throttling spike (§11) |
| Detailed load results | `docs/LOAD-TEST-RESULTS.md` |
