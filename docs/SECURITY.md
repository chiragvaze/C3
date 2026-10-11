# Core Coding Club (C3) — Security Requirements

## 1. Principles
- Never trust the client.
- Authenticate private operations.
- Authorize every sensitive action.
- Validate all input.
- Minimize sensitive data.
- Never expose secrets.
- Log security-relevant actions safely.

## 2. Passwords
Use Argon2id preferred or bcrypt. Never store/log plaintext passwords.

## 3. Authentication
JWT with secure HTTP-only cookies. Production cookies should use `HttpOnly`, `Secure`, and appropriate `SameSite`. Never store JWTs in localStorage.

## 4. Email Verification / Reset
Tokens must be random, short-lived, single-use, and preferably stored hashed. Never log raw tokens.

Forgot-password responses must not reveal whether an account exists.

## 5. College Domain
Validate official college domain on the server. Frontend validation is not sufficient.

## 6. RBAC
Roles:
`STUDENT`, `TEACHER`, `REVIEWER`, `ADMIN`

Client cannot grant itself Reviewer/Admin.

### 6.1 First administrator (production bootstrap)
Registration can never produce `ADMIN`, and the development `grant:role`
script refuses to run under `NODE_ENV=production` — deliberately, and still
unchanged. A fresh production database therefore needs one controlled way to
acquire its first administrator: `POST /api/bootstrap/admin` (`API.md` §2.1),
used as described in `DEPLOYMENT.md` §4.1.

It is built so that no single stolen secret is enough:
- **Off unless the operator opens it.** Only in production, and only while
  both `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_TOKEN` are set in the
  host's secret store (the server refuses to start with just one, or with a
  token under 32 characters). Closed, the route is an ordinary unknown-route
  `404`, even to a signed-in caller.
- **Two independent proofs.** A session for the configured address — so the
  account's password and a verified inbox — **and** the bootstrap token, which
  lives only in the host's secret store. The token is compared in constant
  time over SHA-256 digests; a wrong account and a wrong token fail
  identically, and a wrong caller is refused before anything else is revealed
  (not even whether an administrator exists).
- **Promotes, never creates.** The target is the authenticated caller, never a
  value from the request; the body accepts the token and nothing else. The
  account must be verified, `ACTIVE`, and — if a teacher — approved; the
  database write re-asserts all of this in its own filter.
- **Once.** As soon as any `ADMIN` exists it answers `409`, permanently. There
  is deliberately no reset mechanism: later role changes belong to an
  administrator, and recovering from a lost administrator is an operator
  action on the database itself. Re-running it as the bootstrapped
  administrator is a no-op.
- **Bounded and recorded.** 5 attempts per account per hour; success is
  audited as `ADMIN_BOOTSTRAPPED` (actor and target both the new
  administrator); refusals are logged by user id. The token, passwords and
  other secrets are never logged, and every start-up logs a reminder while the
  variables remain set.

### 6.2 Admin user management
Teacher approval, Reviewer grant/revoke and account archive/restore
(`API.md` §13.1) are the only in-application way to change another user's
approval, role or status.

- **ADMIN only**, enforced server-side on every route (`requireAuth` +
  `requireRole('ADMIN')`); the UI's admin-only page and menu entry are
  convenience, not the control.
- **No arbitrary roles.** No request body names a role. The only roles ever
  written are `REVIEWER` (grant) and, on revoke, the identity the account
  registered with, derived from its `teacherApprovalStatus`
  (`NOT_APPLICABLE` → STUDENT, otherwise TEACHER). `ADMIN` is never assigned,
  so the one-time bootstrap (§6.1) remains the only way to create an Admin.
- **No self-service, no Admin targets.** An administrator cannot change their
  own account, and no action accepts an ADMIN target — so these endpoints can
  neither escalate nor downgrade an administrator, and cannot archive the last
  one.
- **State is checked twice.** The service explains an invalid state with a
  `409`; the write itself is a single conditional `findOneAndUpdate` whose
  filter repeats every precondition (e.g. teacher approval matches only a
  verified, `ACTIVE` TEACHER whose approval status is still exactly the one
  the decision was made against — `PENDING`, or `REJECTED` when an Admin
  reconsiders). Concurrent duplicates therefore produce one change and one
  audit record, and a stale approval cannot override a newer rejection.
- **Immediate effect.** Roles and status are read from the database on every
  request, so a granted, revoked or archived role takes effect on the user's
  next request, without re-login.
- **Audited** as `TEACHER_APPROVED`, `TEACHER_REJECTED`, `REVIEWER_GRANTED`,
  `REVIEWER_REVOKED`, `USER_ARCHIVED`, `USER_RESTORED` (actor = the
  administrator, target = the user, `metadata` = previous and new role or
  status only). Server logs identify users by id; no address, password or
  token is logged.
- **Email visible to Admins only.** §19 keeps email private from the public;
  the admin list includes it because an administrator needs it to recognise a
  college account. It is still never written to an audit record.

### 6.3 Reviewer publishing permission
An administrator can grant a REVIEWER one extra capability: publishing
approved work without an administrator performing the final step
(`PATCH /api/admin/users/:id/publishing`, `API.md` §13.1).

- **A capability, not a role.** Stored as `users.publishing.canPublish`
  (`DATABASE.md` §2). The account stays `REVIEWER`; nothing about user
  management, roles, reviewer assignment, unpublishing, analytics, audit logs,
  moderation or configuration changes. Every admin-only route still checks
  `requireRole('ADMIN')`.
- **Server-side, every time.** `requirePublishingPermission` guards
  `publish`, `schedule` and `schedule/cancel` and the reviewer publishing list;
  the publishing service checks again (`hasPublishingPermission`) so no caller
  can bypass the route. The check reads the database-loaded user on every
  request: a grant or revocation applies on the next request, with no re-login
  and no token claim to expire. The flag is ignored on any role but REVIEWER,
  and revoking the reviewer role clears it in the same write.
- **Never bypasses review.** Only `APPROVED` (or `SCHEDULED`) articles can be
  published or scheduled — the same atomic, status-filtered updates
  administrators use. A reviewer can never publish, schedule or cancel the
  schedule of an article they wrote. Unpublishing stays Admin-only.
- **Granted only by an Admin**, to an `ACTIVE`, email-verified REVIEWER; never
  to the caller's own account or an Admin (§6.2 rules apply). A reviewer
  cannot grant it to themselves.
- **Audited**: `PUBLISHING_PERMISSION_GRANTED` / `_REVOKED` with previous and
  new values; publications record whether an Admin or a Reviewer acted.
- **Schedules do not outlive the authority that set them.** A publication a
  reviewer scheduled is carried out only while that reviewer still holds
  publishing permission. Revoking the permission, revoking the reviewer role
  or archiving the account returns every pending schedule the reviewer
  created to `APPROVED` (schedule cleared, one `ARTICLE_SCHEDULE_CANCELLED`
  audit entry each with the reason, ids listed on the revocation's own audit
  entry). The scheduler independently re-checks the scheduling account just
  before publishing and cancels, rather than publishes, a schedule whose
  creator is no longer authorized. Administrator schedules — including a
  reviewer's schedule an administrator has since rescheduled — are not
  affected. Nothing is deleted; an administrator can reschedule the article.
- **Race with the scheduler:** the withdrawal runs on both sides of the
  revocation write and the scheduler's publish matches the exact
  `scheduledBy` it checked, so a tick that passed its authority check a moment
  before the revocation finds the article already `APPROVED` and publishes
  nothing (`reviewerPublishing.test.ts`).

## 7. Ownership
Server must check resource ownership before edit/delete actions.

## 8. Reviewer Lock
Claiming must be atomic. Admin overrides must be authorized and audited.

## 9. Rich Text / XSS
Validate TipTap node/mark types. Sanitize before rendering. Reject dangerous URLs and scripts. Do not trust raw HTML.

## 10. Image Uploads
Validate MIME, extension, file signature where practical, and size. Initial formats: JPEG, PNG, WebP. Never execute uploads. Store in isolated media storage.
Implemented as described in §22.7.

## 11. Rate Limiting
Rate-limit login, registration, verification, password reset, comments, reports, views, expensive search, and sensitive Admin APIs.

**Keying.** Address-keyed limiters use `req.ip`, with production trusting
exactly one proxy hop — never `trust proxy: true`, which would let a client
choose its own bucket through `X-Forwarded-For`. No client-supplied header
(`X-Forwarded-For` beyond the nearest hop, `X-Real-IP`, `True-Client-IP`,
`CF-Connecting-IP`, `Forwarded`) can change the key; this is pinned by
`middleware/clientIp.test.ts`. The login-by-account limiter (§22.4), the
admin-bootstrap limiter (§6.1) and the admin user-management limiter (§6.2)
key on the account instead.

**Known limitation (measured 2026-09-26, `docs/DEPLOYMENT.md` §10.1).** On the
current Render deployment, with and without the Vercel `/api` proxy, that one
hop is Render's own infrastructure: `req.ip` rotates among a few internal
addresses shared by every caller. Keys are therefore non-spoofable but not
per-client, so each address-keyed limit applies to all users together. A
per-client address that is also non-spoofable could not be established from
outside, and none is guessed; the options are listed in the deployment doc.

## 12. CSRF
Because cookies are used, implement an appropriate CSRF/origin protection strategy using SameSite cookies plus CSRF/origin validation where required.

## 13. CORS
Allow only configured frontend origins. Do not use wildcard origins with credentialed requests.

## 14. HTTP Security
Use secure headers such as Helmet. Configure CSP, HSTS, X-Content-Type-Options, Referrer-Policy, and frame protections appropriately.

## 15. Validation
Use a schema validator such as Zod for body, params, query, editor structures, and upload metadata.

## 16. NoSQL Injection
Never pass raw user objects into MongoDB queries. Construct query objects explicitly.

## 17. Secrets
Keep database URI, JWT secrets, Cloudinary credentials, and email credentials in environment/secrets management. Never commit them.

## 18. Database
Restrict MongoDB access, use authentication/encrypted transport, least privilege, and production backups.

## 19. Privacy
Private: email, password, tokens, internal audit data. Public: approved profile fields and published articles. Public article view counts remain hidden.

## 20. Audit
Audit teacher approvals, reviewer permission changes, lock overrides, article approval/rejection/publication, moderation, account archival, and removal decisions.

Implemented in Phase 11: report resolution (`REPORT_DISMISSED`,
`REPORT_ACTION_TAKEN`), a warning issued against a comment's author
(`USER_WARNED`), and removal-request decisions (`REMOVAL_REQUEST_APPROVED`,
`REMOVAL_REQUEST_REJECTED`) — alongside the lock-override, reassignment and
publication actions Phases 5–7 already record. `GET /api/admin/audit-logs` is
the read-only viewer this requirement implies: ADMIN only, and there is no
corresponding write endpoint anywhere.

## 21. Production Checklist
- [ ] HTTPS *(the hosting platform's responsibility — application already assumes it correctly; see `docs/DEPLOYMENT.md` §10)*
- [x] Secure cookies
- [x] CORS
- [x] CSRF/origin protection
- [x] Rate limiting
- [x] Validation
- [x] XSS sanitization
- [x] Upload validation *(§22.7 — implemented in the working tree; not yet deployed)*
- [x] NoSQL injection protection
- [x] Security headers
- [x] Secrets management *(production now refuses to start with `MAIL_TRANSPORT=file` or a loopback `MONGODB_URI`, alongside the Phase 13 JWT/CLIENT_URL guards — `docs/DEPLOYMENT.md` §3)*
- [ ] Database backups *(requires an Atlas plan choice or an external scheduled job — not application code; see `docs/DEPLOYMENT.md` §8)*
- [x] Audit logs
- [x] Auth/RBAC tests

Which of these controls were observed on the live deployment (headers, CORS,
CSRF origin checks, unauthenticated-access refusals, Admin bootstrap closure)
and which remain verified by tests only is recorded in
`docs/PRODUCTION-READINESS.md` §8 and §12.

## 22. Implemented Security Configuration (Phase 13)

What the running system actually does, so an operator can verify it without
reading the code. No values are recorded here — only behaviour.

### 22.1 Cookies
Two cookies exist. Neither is readable by page scripts.

| Cookie | Purpose | Attributes |
| --- | --- | --- |
| `ccc_session` | The session JWT | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production. No `Max-Age` for a normal sign-in (it dies with the browser); `Max-Age` = `REMEMBER_ME_TTL_DAYS` when "Remember Me" is chosen. |
| `ccc_vid` | Anonymous analytics identity | `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production, fixed `Max-Age`. Opaque random bytes; means nothing outside this system and is never returned by any endpoint. |

Password reset and email verification use no cookie at all — the token travels
in the emailed link, is stored only as a SHA-256 digest, and is single-use.

`Secure` follows `NODE_ENV` and is never relaxed for convenience; local
development works because it runs over http with `NODE_ENV=development`.

### 22.2 CORS
One origin, `CLIENT_URL`, with `credentials: true`. A wildcard is impossible by
construction. An origin that is not on the list receives no
`Access-Control-Allow-Origin` header at all rather than a mismatched one.
Allowed methods are `GET, POST, PATCH, PUT, DELETE, OPTIONS`; allowed request
headers are `Content-Type` and `Accept` only.

### 22.3 CSRF / origin policy
Origin validation, not a synchroniser token. `SameSite=Lax` already blocks
cross-*site* state-changing requests; what it cannot see is a same-site
sibling origin, and that is exactly the case an `Origin` header reveals. Every
non-`GET`/`HEAD`/`OPTIONS` request is checked against three signals:
`Sec-Fetch-Site` (must be `same-origin` or `none` when present), then `Origin`,
falling back to `Referer` only when `Origin` is absent entirely. A present but
unparseable `Origin` — the literal `null` a sandboxed iframe sends — is
rejected. A request with none of these headers is a non-browser client carrying
no ambient cookie authority and is allowed.

A token scheme would protect the same requests at the cost of a second
credential to mint and rotate, so it is deliberately not added.

The API accepts `application/json` only; no form parser is mounted, so the one
request shape a cross-site page can send without a preflight carries nothing
the application can read.

### 22.4 Rate limits
Per-endpoint, never one global ceiling. Registration 5/hour; login 10 per
15 min per IP **and** 10 per 15 min per submitted address (a distributed
attack on one account is bounded even when no single IP is); password reset
5/hour; token submission 10/hour; profile 20 per 15 min; username 5/hour;
article writes 120 per 5 min; reviewer actions 60 per 5 min; publishing and
moderation 60 per 15 min; comments 30 per 5 min; reports 20/hour; engagement
toggles 600 per 5 min; public reads 120/min; search 30/min; views 120/min;
admin bootstrap 5/hour per account (§6.1); admin user management 120 per 15 min
per administrator account (§6.2); image uploads 40/hour per account (§22.7).

Exceeding a limit returns `429` with the standard `RATE_LIMITED` envelope and a
draft-7 `RateLimit` header. Limits are relaxed under `NODE_ENV=test`.

### 22.5 Validation
Every body, query and path parameter is validated at the boundary. Bodies use
Zod `strictObject`, which is the mass-assignment defence: `role`, `status`,
`authorId` and every other privileged field is absent from the schema, so no
request can reach it. Path identifiers are checked against the ObjectId shape
before any query is built. Query strings are parsed flatly, so `?x[$ne]=1` is a
literal key that a strict schema rejects rather than an object that becomes a
filter.

### 22.6 XSS
Article bodies are stored as TipTap JSON and rebuilt from an allow-list of
nodes, marks and attributes — nothing is copied across unless it is explicitly
permitted, so an unknown node is refused and an unknown attribute is dropped.
Links and images accept absolute `http(s)` URLs only. Stored links are rewritten
with `rel="noopener noreferrer nofollow"`. No HTML string is ever accepted or
stored, and the client contains no `dangerouslySetInnerHTML`: content renders
through TipTap from JSON, and every other user field renders as a React text
node. Profile links are re-checked against the `http(s)` rule at render time.

### 22.7 Uploads
`POST /api/media/images` (`API.md` §15) is the only route that accepts a file.

- **Who:** any signed-in account (`requireAuth`), behind the origin check
  (§22.3) and a per-account limiter (40/hour) — both before a body byte is
  read. No multipart parser is mounted: the body is the image itself, parsed
  by `express.raw` only for `image/jpeg|png|webp` and only up to
  `MEDIA_MAX_IMAGE_BYTES` (default 4 MiB, under the ~4.5 MB request limit of
  common serverless proxies in front of the API).
- **What:** the bytes decide. The file must parse as JPEG, PNG or WebP from
  its signature and container structure; the declared type and the `ext`
  parameter must agree with it. SVG, GIF, HTML, polyglots and anything
  unrecognised are refused (`415`). Width, height and total pixels are read
  from the headers (nothing is decoded) and capped
  (`MEDIA_MAX_IMAGE_DIMENSION`, `MEDIA_MAX_IMAGE_PIXELS`).
- **Privacy:** EXIF (including GPS), XMP, IPTC, comments and PNG text chunks
  are removed before storage; a JPEG's orientation is rewritten as a minimal
  EXIF block so photos stay upright.
- **Naming and storage:** a random UUID plus the canonical extension — no
  client-supplied name reaches storage. Bytes never go into MongoDB; a `media`
  record tracks owner, key and verified properties (`DATABASE.md` §18).
  Production storage is Cloudinary via signed server-side requests (the API
  secret signs, and is never sent, logged or exposed; refusals are logged
  with Cloudinary's reason, the API key masked). `MEDIA_STORAGE=local`
  (development only) is refused in production by the env guard.
- **In articles (server-enforced):** every image a save adds must be a
  recorded upload owned by the author, or one already public through a
  published article (`assertImageSourcesAllowed`). External URLs and other
  members' unpublished uploads are refused (`400`). Images the stored version
  already had are kept, so older articles — including ones that hotlink
  third-party images, like production's two on 2026-10-11 — keep saving and
  displaying; `npm run media:audit-external` lists them (migration:
  `DEPLOYMENT.md` §5.3). The editor drops `<img>` from other websites out of
  pasted or dropped HTML and tells the author. Alt text and caption are plain
  text, 300 characters.
- **Who can see an upload:** articles never contain a storage URL — they
  contain `/api/media/images/:id`, and that route decides per request
  (`resolveImageForViewer`): public while a published article shows the image
  in its **current** version (an image used only in an earlier version stays
  private — the author may have removed it on purpose); otherwise only the
  uploader, the author of an article that has contained it, its assigned or
  past reviewers, and admins — everyone else gets `404`. Reusing another
  member's upload in a new article follows the same rule. New
  Cloudinary uploads are `authenticated` assets: unreachable without a
  signature, which the API hands out only to those viewers. Private responses
  are `no-store`, so nothing stays in a shared browser's cache.
  **Limits:** a signed URL does not expire (Cloudinary's expiring tokens are a
  paid feature), so someone who was allowed to see a draft image can share
  its signed URL; unpublishing makes images private again for new requests,
  but does not recall copies already made — public image responses are
  cacheable for 5 minutes (`public, max-age=300`, reduced from an hour), a
  browser may keep the image it already loaded, and a signed URL someone
  already has keeps working (verified 2026-10-11: after unpublishing, fresh
  requests get 404 while a browser that had viewed the image could still
  load its cached copy). Deleted assets stop being served once Cloudinary's CDN invalidation
  completes (≈15 s in one measurement). Development files have the same
  access rules.
- **Logged refusals** carry Cloudinary's reason with the API key and secret,
  any echoed request signature or other hex token of 16+ characters (however
  it is delimited, any case) and long digit runs masked — e.g. `Invalid
  Signature <redacted>`; empty or very short credentials are ignored rather
  than matched. The client only ever sees a generic message.
- **Cleanup:** uploads that no stored article version uses are deleted after
  `MEDIA_ABANDONED_UPLOAD_HOURS` by `npm run media:cleanup`, which checks the
  versions themselves, never deletes a referenced file, and keeps the record
  of any file whose deletion failed (`DATABASE.md` §18). Cloudinary deletions
  also invalidate cached CDN copies.
- **Uploads made before protected delivery** (if any) are public `upload`
  assets; the route still controls who learns their URL, but the URL itself
  is public. `CLOUDINARY_DELIVERY_TYPE=upload` restores that behaviour for
  new uploads too — a fallback only.
- **Client CSP:** the React host sets no Content-Security-Policy today. If one
  is added, `img-src` must include the API origin (image URLs point there)
  and `https://res.cloudinary.com` (the redirect target).

### 22.8 Security headers
`Content-Security-Policy: default-src 'none'; frame-ancestors 'none';
base-uri 'none'; form-action 'none'` — written for a JSON API, which loads
nothing. Plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-site`, a
`Permissions-Policy` denying every powerful feature, and `Cache-Control:
no-store` on all `/api` responses so a shared cache cannot serve one reader's
private response to another. HSTS is sent in production only.

The React application is served by a different host, so its CSP belongs to
that host's configuration rather than to this API. Addressed in Phase 16
(`docs/DEPLOYMENT.md` §10): the client is a code-split static bundle with no
inline scripts, so the chosen static host's default header set is sufficient
without a bespoke policy.

### 22.9 Secrets
Everything sensitive comes from the environment. `.env` is git-ignored;
`.env.example` carries placeholders only. Only `VITE_`-prefixed variables reach
the browser bundle, and none of them is a secret. In production the server
**refuses to start** if `JWT_SECRET` is still a known placeholder, if
`CLIENT_URL` is not https, if `MAIL_TRANSPORT` is still `file` (writes to
local disk, which most hosts do not persist or expose — Phase 16), or if
`MONGODB_URI` points at a loopback address (Phase 16) — every one of these is
a mistake that leaves the system working perfectly while wide open,
undeliverable, or pointed at the wrong database. SMTP credentials
(`SMTP_HOST`/`SMTP_USER`/`SMTP_PASSWORD`) are required in any environment
once `MAIL_TRANSPORT=smtp` is selected, so a misconfiguration is caught at
startup rather than at the first failed send.

### 22.10 Audit
One append-only log (§20), one read-only admin viewer, no write endpoint.
Records carry an actor id, an action, a target and small id-shaped metadata —
never an address, a reason in free text, or a credential.

Failed sign-ins are deliberately **not** audited: the log is a record of
administrative actions by an identified actor, and filling it with unverified
addresses would both weaken that meaning and put addresses in front of an
audience that §19 keeps them from. Credential attacks are bounded by §22.4 and
recorded in the server log instead.
