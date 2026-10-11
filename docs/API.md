# Core Coding Club (C3) — REST API Specification

**Base:** `/api`  
**Format:** JSON  
**Auth:** secure HTTP-only cookie

## 1. Response Format
Success:
```json
{"success":true,"data":{}}
```
Error:
```json
{"success":false,"error":{"code":"VALIDATION_ERROR","message":"Invalid request.","fields":{}}}
```

## 2. Auth
```text
POST /api/auth/register
POST /api/auth/verify-email
POST /api/auth/login
POST /api/auth/logout
POST /api/auth/forgot-password
POST /api/auth/reset-password
GET  /api/auth/me
```

Registration must validate the college domain and must not allow a client to assign ADMIN/REVIEWER.

### 2.1 Admin bootstrap (production only)
```text
POST /api/bootstrap/admin        body: { "token": string }
```

Promotes the **signed-in caller** to `ADMIN`, once, so a fresh production
deployment can acquire its first administrator (`SECURITY.md` §6.1). The
operator procedure is `DEPLOYMENT.md` §4.1.

- **Closed by default.** Unless `NODE_ENV=production` and both
  `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_TOKEN` are set, every request —
  signed in or not — gets the standard unknown-route `404`.
- **Open:** requires a session (`401` otherwise), which only a verified,
  active account can hold. The body carries only the token (`400` for anything
  else, including an email, id or role). The caller must be exactly the
  configured address **and** present the configured token; either mismatch is
  the same `403 FORBIDDEN`.
- `409 CONFLICT` once any `ADMIN` exists — the bootstrap is then closed for good.
- `200` → `{ user, alreadyAdmin }`. Repeating it as the bootstrapped
  administrator returns `alreadyAdmin: true` and changes nothing.
- Never creates an account. Rate limited per account (5/hour) and audited as
  `ADMIN_BOOTSTRAPPED`.

## 3. Articles
```text
GET    /api/articles                ?page&limit   — public, published only
GET    /api/articles/:slug
GET    /api/me/articles
POST   /api/articles
PATCH  /api/articles/:id
DELETE /api/articles/:id
POST   /api/articles/:id/submit
POST   /api/articles/:id/withdraw
GET    /api/articles/:id/versions
POST   /api/articles/:id/versions
```

Only published articles are public.

`GET /api/articles` accepts pagination and nothing else; search, filtering and
sorting belong to Explore.

`GET /api/articles/:slug` returns `{ article, editorial }`. `article` is the
public shape. `editorial` — status, version and publication/featured state — is
present only when the caller is the author or an Admin, and is `null` on a
public read. A non-published article resolves only for its author or an Admin;
everyone else receives 404, not 403, so unpublished slugs are not enumerable.

Public article payloads carry `engagement` (`likeCount`, `commentCount`,
`repostCount`) and `viewer` (`liked`, `bookmarked`, `reposted`). `viewer` is
`null` for an anonymous caller. `shareCount`, any bookmark count and `viewStats`
are never exposed.

`GET /api/articles` and `GET /api/users/:username` use optional authentication:
they are public, and a signed-in caller additionally receives their own
`viewer` state.

## 4. Reviews
```text
GET  /api/reviews/available
POST /api/reviews/:articleId/claim
POST /api/reviews/:articleId/release
GET  /api/reviews/my
GET  /api/reviews/publishable   ?status=APPROVED|SCHEDULED&page&limit
GET  /api/reviews/:articleId
POST /api/reviews/:articleId
```

Only the assigned reviewer can normally submit the review. Admin can override.

### 4.1 Inline comments (annotations)

`POST /api/reviews/:articleId` accepts `inlineComments[]`, each
`{ from, to, selectedText, comment, errorType }` (at most 200; `comment` and
`selectedText` ≤ 2000 characters, plain text). `from`/`to` are ProseMirror
positions in the version under review.

The server validates every comment against that stored version before the
decision is applied: the range must be non-empty and inside the document,
and the text it encloses must equal `selectedText` (compared with whitespace
collapsed). Any mismatch is `400 VALIDATION_ERROR` with
`fields["inlineComments.<n>"]`, and nothing changes — the article stays
`UNDER_REVIEW` and locked to the reviewer. The server then stores
`quotePrefix` / `quoteSuffix` — up to 32 characters of text either side of
the passage, derived from the version, never accepted from the client — so a
later version can re-find the passage (`DATABASE.md` §5).

Reviews remain append-only: there is no endpoint to edit or delete a review
or one of its comments. Until submission, a reviewer's comments exist only in
their browser tab. `GET /api/reviews/:articleId` returns each comment with
`quotePrefix` and `quoteSuffix` (empty for comments written before they
existed).

## 5. Publishing
```text
POST  /api/articles/:id/schedule          body: { scheduledAt }
POST  /api/articles/:id/schedule/cancel
POST  /api/articles/:id/publish
POST  /api/articles/:id/unpublish
PATCH /api/articles/:id/featured          body: { featured }
```
Only approved articles can be scheduled/published.

`schedule`, `schedule/cancel` and `publish` are open to **Admin** and to a
**Reviewer an administrator has granted publishing permission**
(`SECURITY.md` §6.3) — everyone else receives `403`. A reviewer can never
act on an article they wrote (`403`). `unpublish` stays **Admin-only**.
Permission is read from the database on every request, so a revocation
applies to the reviewer's very next call. Audit entries record the actor's
role: `ARTICLE_PUBLISHED.metadata.publishedBy` (`ADMIN` | `REVIEWER`;
`SCHEDULER` for scheduled publication), `ARTICLE_SCHEDULED.metadata.scheduledByRole`,
`ARTICLE_SCHEDULE_CANCELLED.metadata.cancelledByRole`.
`scheduledAt` must be in the future and within `PUBLISH_MAX_SCHEDULE_DAYS`.

**Schedules and revoked authority** (`SECURITY.md` §6.3). A schedule created
by a reviewer is carried out only while that reviewer still holds publishing
permission; administrator schedules are unaffected.

- When an administrator revokes the permission, revokes the reviewer role or
  archives the account (§13.1), every `SCHEDULED` article whose schedule that
  account created returns to `APPROVED` with the schedule cleared, each with an
  `ARTICLE_SCHEDULE_CANCELLED` entry: actor = the administrator,
  `metadata { cancelledByRole: 'ADMIN', reason, scheduledBy,
  cancelledScheduledAt }`, `reason` ∈ `PUBLISHING_PERMISSION_REVOKED`,
  `REVIEWER_ROLE_REVOKED`, `ACCOUNT_ARCHIVED`. A schedule an administrator has
  since rescheduled (and so now owns) is not touched.
- The scheduler re-checks the scheduling account immediately before
  publishing. If it is no longer authorized the schedule is cancelled instead
  (article back to `APPROVED`; actor = the scheduling account,
  `metadata { cancelledByRole: 'SCHEDULER', reason:
  'PUBLISHING_PERMISSION_NOT_HELD', scheduledBy, cancelledScheduledAt }`).

Nothing is deleted and nothing already published changes; the article can be
scheduled again by anyone allowed to.

`featured` is open to Reviewer and Admin, and its meaning depends on the
caller's role (`PRD.md` §21):

- Reviewer + `featured: true` → nominate; `isFeatured` is not changed
- Reviewer + `featured: false` → refused
- Admin + `featured: true` → feature, approving any pending nomination
- Admin + `featured: false` → unfeature

Supporting lists:
```text
GET /api/admin/articles      ?status&page&limit   — Admin publishing queue
GET /api/reviews/nominations ?page&limit          — pending featured nominations
GET /api/reviews/publishable  ?status&page&limit  — APPROVED (default) or SCHEDULED
                                                    rows, for a reviewer with
                                                    publishing permission or Admin
```

Publishing error codes: `ARTICLE_NOT_APPROVED`, `ARTICLE_ALREADY_PUBLISHED`,
`ARTICLE_NOT_PUBLISHED`, `ARTICLE_NOT_SCHEDULED`, `SCHEDULE_TIME_INVALID`.

## 6. Comments
```text
GET    /api/articles/:id/comments   ?page&limit   — public
POST   /api/articles/:id/comments   body: { content, parentCommentId? }
PATCH  /api/comments/:id            body: { content }
DELETE /api/comments/:id
POST   /api/comments/:id/like
POST   /api/comments/:id/report     body: { reason }
```

Reading is public; everything else requires a session. Only a comment's author
may edit or delete it.

Comments are plain text, at most 2000 characters (`COMMENT_MAX_LENGTH`).
Deletion is soft: the comment is returned as a tombstone with `deleted: true`,
empty content and no author.

`parentCommentId` creates a reply. Threads are two levels deep — replying to a
reply attaches the new comment to the same top-level comment rather than
nesting further. A parent must belong to the same article and must not be
deleted.

Each comment carries `viewerHasLiked` (`null` for an anonymous reader) and
`viewerIsAuthor`.

`GET /api/articles/:id/comments` returns two different counts, and callers
must not conflate them:

- `total` — the number of top-level comment *threads*. This is what pagination
  (`page`/`limit`) applies to.
- `totalComments` — every non-deleted comment on the article, top-level
  comments and replies together. This is the number a reader means by "how
  many comments", matches `articles.engagement.commentCount`, and is what a UI
  should display next to "Discussion".

Reporting a comment (`POST /api/comments/:id/report`) additionally requires
that the comment's article still be `PUBLISHED` — the same precondition as
every other engagement action — not merely that the comment itself is not
deleted. Reporting a comment whose article has been unpublished returns
`ARTICLE_NOT_INTERACTABLE`.

## 7. Article Interactions
```text
POST /api/articles/:id/like
POST /api/articles/:id/repost
POST /api/articles/:id/bookmark
POST /api/articles/:id/report       body: { reason }
POST /api/articles/:id/view
```
Use idempotent/unique database records for likes/bookmarks/reposts.

The three interaction endpoints are toggles and take no body: one POST creates
the interaction when absent and removes it when present. `like` and `repost`
return `{ active, count }`; `bookmark` returns `{ active }` only, because
bookmarks are private and have no public count. All four require a session and
a `PUBLISHED` article.

There is no share endpoint: sharing is client-side, and `engagement.shareCount`
is not incremented or exposed.

`POST /api/articles/:id/view` records a read (Phase 10). It takes no body,
uses optional authentication — anonymous views count, because published
articles are public — and returns `{ recorded }` and nothing else. It never
returns the article's view count, which is not public (`PRD.md` §4, §28).

`recorded` is `false`, with no error, when the view was not counted:

- the same identity already viewed that article inside the last 24 hours
  (`DATABASE.md` §13); or
- the viewer is the article's own author — a self-view never inflates the
  number its author is shown.

A signed-in reader is identified by their user id; an anonymous reader by an
opaque, HttpOnly, analytics-only cookie that is never used for authentication
and never returned by any endpoint. No IP address or user-agent fingerprint is
recorded (`SECURITY.md` §19). The endpoint is rate-limited (`SECURITY.md` §11),
though deduplication — not the limiter — is the documented anti-inflation
mechanism. A non-`PUBLISHED` article returns `ARTICLE_NOT_INTERACTABLE`, the
same refusal every other interaction gives.

Engagement error codes: `ARTICLE_NOT_INTERACTABLE`, `COMMENT_NOT_FOUND`,
`COMMENT_DELETED`.

## 8. Profiles
```text
GET   /api/users/:username
GET   /api/users/search
PATCH /api/me/profile
PATCH /api/me/username
GET   /api/me/saved              ?page&limit   — private
GET   /api/me/analytics
POST  /api/me/account-deletion
```

Private email must never be returned from public profile endpoints.

`GET /api/me/saved` returns only the calling user's saved articles, resolved
from the session. Articles that are no longer `PUBLISHED` are excluded even
though the bookmark itself survives.

`GET /api/users/:username` additionally returns `reposts` and `repostTotal` —
the articles that user has reposted, each keeping its original author's
attribution.

`GET /api/me/analytics` (Phase 10) returns the signed-in author's own
readership. The owner comes from the session, so no request shape asks for
another author's figures. It covers **published** articles only (`PRD.md`
§6.1) and returns:

```jsonc
{ "success": true, "data": {
    "totals": { "totalViews", "totalLikes", "totalComments", "totalReposts",
                "publishedArticles" },
    "articles": [ { "id", "title", "slug", "publishedAt",
                    "views", "likes", "comments", "reposts" } ],
    "total": 3, "page": 1, "limit": 20 } }
```

`totals` describe the whole account; `articles` are paginated. Raw view
events and viewer identities are never included.

`GET /api/users/search` (Phase 9) matches by full name or username only.
`q` is required, 2–100 characters (`SEARCH_QUERY_INVALID` outside that range).
Archived accounts are included, marked `isFormerMember: true`. Email is never
a search target and never appears in a result — a result carries only `id`,
`fullName`, `username`, `profilePhoto`, `isFormerMember`.

## 9. Categories/Tags
```text
GET    /api/categories
POST   /api/admin/categories
PATCH  /api/admin/categories/:id
DELETE /api/admin/categories/:id

GET    /api/tags
POST   /api/tags
PATCH  /api/admin/tags/:id
```

## 10. Category Following
```text
POST   /api/categories/:id/follow
DELETE /api/categories/:id/follow
GET    /api/me/followed-categories
```

Implemented in Phase 9. `category_follows` (`DATABASE.md` §10) is the single
source of truth — `users.followedCategories[]` is never written and is kept
only for document-shape stability. `POST` and `DELETE` are each idempotent:
following twice, or unfollowing something never followed, both settle on the
same end state without error, and a concurrent double-follow leaves exactly
one record (the unique `(userId, categoryId)` index is the actual guarantee).
An unknown category returns `CATEGORY_NOT_FOUND`; both routes require a
session. Follow state is private — it never appears on a public profile
payload.

## 11. Reports
```text
POST  /api/articles/:id/report    body: { reason }
POST  /api/comments/:id/report    body: { reason }
```

`reason` is one of `SPAM`, `INAPPROPRIATE`, `COPYRIGHT`, `FALSE_INFORMATION`,
`OTHER`. A report carries no free text.

Reports are created with status `OPEN`. Reporting your own content is refused
with 403. A reporter may hold at most one `OPEN` report per target; a repeat
submission succeeds without creating a second report (`created: false`). Once a
report is resolved the same target may be reported again.

There is no unique database index enforcing this (`DATABASE.md` §11): the
server uses an atomic upsert plus a convergence step that collapses any
concurrent duplicate down to the single oldest `OPEN` report, so two
simultaneous submissions from the same reporter against the same target always
settle at exactly one record.

### Admin queue and resolution (Phase 11)

```text
GET   /api/admin/reports    ?status&targetType&page&limit
PATCH /api/admin/reports/:id   body: { action }
```

Both are **ADMIN only**. `GET` lists reports newest-first, with optional
`status` (`OPEN`/`DISMISSED`/`ACTION_TAKEN`) and `targetType`
(`ARTICLE`/`COMMENT`) filters; each row carries the reporter's public identity
(never their email) and a summary of the reported content — an article's
`title`/`slug`/`status`, or a comment's `content`/`deleted`/`articleId`.

`action` is one of `DISMISS`, `DELETE_CONTENT`, `WARN` (`PRD.md` §25 — "Dismiss
a report. Delete a reported comment. Warn the user."). `DISMISS` is valid for
either target type. `DELETE_CONTENT` and `WARN` are valid **only** for a
`COMMENT` report — an `ARTICLE` report is instead handled through the existing
`POST /api/articles/:id/unpublish` or a removal request, and resolving one
with either action returns `REPORT_ACTION_UNSUPPORTED` (400).
`DELETE_CONTENT` soft-deletes the comment (the same tombstone Phase 8 uses)
and decrements `articles.engagement.commentCount`; `WARN` writes an audit
record naming the comment's author and changes nothing else. `DISMISS` sets
`status: DISMISSED`; the other two set `status: ACTION_TAKEN`. Resolving an
already-resolved report returns `REPORT_ALREADY_RESOLVED` (409); an unknown
id returns `REPORT_NOT_FOUND` (404).

## 12. Removal Requests
```text
POST  /api/articles/:id/removal-request   body: { reason }
GET   /api/admin/removal-requests         ?status&page&limit
PATCH /api/admin/removal-requests/:id     body: { status, adminComment? }
```

`POST` is the author-only half (`PRD.md` §27: a published article cannot be
deleted directly). It requires a session, requires the caller to be the
article's author (403 `FORBIDDEN` otherwise), and requires the article to be
`PUBLISHED` (`ARTICLE_NOT_INTERACTABLE` otherwise, the same precondition every
other interaction carries). `reason` is free text, 1–500 characters. Filing a
second request while one is already `PENDING` is idempotent — it returns the
existing request (`200`) rather than creating a second one; a genuinely new
request after the previous one is resolved returns `201`. A unique partial
index (`DATABASE.md` §12) is what actually enforces "at most one `PENDING`
request per article" under concurrency.

`GET`/`PATCH` are **ADMIN only**. `GET` lists requests newest-first with an
optional `status` filter (`PENDING`/`APPROVED`/`REJECTED`), each row carrying
the article's `id`/`title`/`slug`/`status` and the requester's public identity
(never their email). `PATCH` accepts `status: APPROVED` or `REJECTED` plus an
optional `adminComment`. `APPROVED` unpublishes the article (a no-op if it was
already moved off `PUBLISHED` by some other action); `REJECTED` leaves it
published either way. Both clear the article's pending-removal flag. Resolving
an already-resolved request returns `REMOVAL_REQUEST_ALREADY_RESOLVED` (409);
an unknown id returns `REMOVAL_REQUEST_NOT_FOUND` (404).

## 13. Admin
```text
GET   /api/admin/users   ?q&role&accountStatus&teacherApprovalStatus&page&limit
PATCH /api/admin/users/:id/teacher-approval   body: { "status": "APPROVED" | "REJECTED" }
PATCH /api/admin/users/:id/reviewer           body: { "reviewer": true | false }
PATCH /api/admin/users/:id/publishing         body: { "canPublish": true | false }
PATCH /api/admin/users/:id/status             body: { "status": "ACTIVE" | "ARCHIVED" }
POST  /api/admin/reviews/:articleId/reassign
GET   /api/admin/analytics/overview
GET   /api/admin/analytics/articles
GET   /api/admin/audit-logs   ?action&targetType&actorId&page&limit
```

`POST /api/admin/reviews/:articleId/reassign` (lock override and
reassignment) and the two analytics endpoints were implemented in their
respective earlier phases and are unchanged here.

### 13.1 User management

Scoped out of Phase 11, implemented afterwards to close the production
Teacher-onboarding gap (`docs/PRODUCTION-READINESS.md` §4). Security model:
`SECURITY.md` §6.2.

- **ADMIN only**, every route: `401` without a session, `403` for any other
  role. Rate limited per administrator account (120 per 15 minutes).
- **`GET /api/admin/users`** — newest accounts first. `q` (1–100 characters,
  matched as literal text against full name, username **and email**),
  optional `role`, `accountStatus`, `teacherApprovalStatus` filters, `page`,
  `limit` (≤ 50). Unknown or invalid parameters are a `400`. Returns
  `{ users, total, page, limit }`; each user is `id`, `email`, `role`,
  `accountStatus`, `teacherApprovalStatus`, `emailVerified`,
  `profile { fullName, username, collegeId, department, year }`, `createdAt`,
  `lastLoginAt`, `archivedAt`, and `publishing { canPublish, grantedAt,
  grantedBy { id, fullName, username } | null }` — never a password hash or
  any token.
- **Actions** return `{ user, changed }`. `changed: false` means the account
  was already in the requested state (a no-op, not an error, and not audited).
  Each body accepts exactly its one field (`400` otherwise); no body ever names
  a role.
- **Refused targets:** the caller's own account and **any ADMIN account** →
  `403 FORBIDDEN`. Unknown or malformed id → `404 NOT_FOUND`.
- **`teacher-approval`** — for an email-verified, `ACTIVE` teacher
  registration (`USER-FLOWS.md` §3). Allowed: `PENDING` → `APPROVED` or
  `REJECTED`, and `REJECTED` → `APPROVED` (reconsideration, audited as
  `TEACHER_APPROVED` with `metadata.previousStatus: "REJECTED"`).
  `APPROVED` → `REJECTED` is `409 CONFLICT` — remove an approved teacher by
  archiving. Also `409` for a non-teacher, an unverified email, or an
  archived account. The update applies only if the status is still the one the
  decision was made against, so an approval of a `PENDING` registration never
  overrides a rejection that landed first. Approval lets the teacher sign in;
  rejection makes sign-in fail with `AUTH_TEACHER_REJECTED`.
- **`reviewer`** — `true` grants `REVIEWER` to an `ACTIVE`, verified STUDENT
  or APPROVED TEACHER (`409` otherwise). `false` returns a REVIEWER to the
  identity they registered with (STUDENT, or TEACHER with their approval
  intact). Revoking also ends any publishing permission, in the same write
  (audit metadata `publishingPermissionRevoked`), and withdraws the pending
  schedules the reviewer created (§5; metadata `withdrawnSchedules`: article
  ids).
- **`publishing`** — `true` grants publishing permission to an `ACTIVE`,
  verified `REVIEWER` (`409` for any other role or state); `false` revokes it.
  The account's role does not change. Audited as
  `PUBLISHING_PERMISSION_GRANTED` / `PUBLISHING_PERMISSION_REVOKED` with
  `metadata { previousValue, newValue, role }`; a revocation also withdraws
  the reviewer's pending schedules (§5) and lists them in
  `metadata.withdrawnSchedules`.
- **`status`** — `ARCHIVED` signs the account out everywhere on its next
  request and blocks sign-in (`AUTH_ACCOUNT_ARCHIVED`); its published work
  stays attributed to a Former Member profile, and pending schedules it
  created are withdrawn (`USER_ARCHIVED.metadata.withdrawnSchedules`).
  `ACTIVE` restores it.
- Every change is one atomic conditional update; concurrent duplicates
  produce one change and one audit record (`TEACHER_APPROVED`,
  `TEACHER_REJECTED`, `REVIEWER_GRANTED`, `REVIEWER_REVOKED`,
  `USER_ARCHIVED`, `USER_RESTORED`). A concurrent change to a different state
  is `409`.

`GET /api/admin/audit-logs` (Phase 11) is **ADMIN only** and **read-only** —
there is no corresponding write endpoint anywhere, matching
`audit.service.ts`'s append-only design. Not named in this document until now;
`PRD.md` §45 requires audit logs to be "restricted to authorized
administrative users," which has no meaning without a way to read them.
Returns `{ logs, total, page, limit }` newest-first; each row carries the
actor's public identity (never their email), `action`, `targetType`,
`targetId`, `metadata`, and `createdAt`. Optional filters: `action`,
`targetType`, `actorId`.

Both analytics endpoints are implemented in Phase 10 and are **ADMIN only** —
`PRD.md` §6.4 grants platform analytics to Admin, and §6.3 grants a Reviewer
none, so a Reviewer receives 403 like any other non-Admin.

`GET /api/admin/analytics/overview` → `{ overview: { totalUsers,
totalPublishedArticles, totalViews, totalLikes, totalComments, totalReposts } }`.

`GET /api/admin/analytics/articles` → `{ articles, total, page, limit }`,
ordered by lifetime views. Each row carries the author-analytics fields plus
`status` and the article's public `author` identity. Unpublished articles are
included, labelled with their status: an article keeps the views it earned
while it was public.

Deliberately absent from both: report counts, removal requests, moderation
figures and audit data. Those belong to the admin/moderation phase. Neither
endpoint exposes a viewer identity or a raw view event.

## 14. Discovery (Phase 9)
```text
GET /api/explore   ?q&category&tag&sort&page&limit   — public
GET /api/trending  ?page&limit                       — public
GET /api/featured  ?page&limit                       — public
GET /api/me/feed   ?page&limit                        — session
```

`GET /api/articles` is unchanged — it still accepts pagination and nothing
else (§3). Every discovery endpoint returns the same envelope as `GET
/api/articles`: `{ articles, total, page, limit }`, with `PublicArticleSummary`
objects carrying the same `engagement`/`viewer` fields and no `shareCount`,
bookmark count, `viewStats`, `review` or `removal` data. `optionalAuth` on the
first three: public, with a signed-in caller's own `viewer` state attached.

**Explore** — `q` (search), `category`/`tag` (slugs, combined with AND),
`sort` (`latest` default, `popular`, `discussed`). `sort=trending` is rejected
— Trending is its own endpoint, not an Explore sort. `q` is optional; when
present it must be 2–100 characters (`SEARCH_QUERY_INVALID` outside that
range); empty/whitespace is treated as no search. Search targets: article
title (via a text index), author full name, username, category name, tag
name — never email. All regex-based matching escapes its input. An unknown
`category` slug returns `CATEGORY_NOT_FOUND`; an unknown `tag` slug returns an
empty result set. Browsing a single category's articles reuses this endpoint
(`GET /api/explore?category=<slug>`) — there is no separate per-category
listing endpoint.

**Trending** — deterministic, computed on read from `articles.engagement.*`
and `publication.publishedAt`; no stored score (`ARCHITECTURE.md` §13). No
query parameters beyond pagination.

**Featured** — published articles with `featured.isFeatured: true`, newest
featured first.

**`GET /api/me/feed`** — the caller's followed categories, newest first;
falls back to Latest when they follow nothing. Requires a session. `HomePage`
(`/`) is unaffected by this phase.

Every query object is `strictObject` — an unknown parameter is rejected with
400. `publicReadRateLimiter` applies to all three public endpoints;
`searchRateLimiter` additionally applies to a request that carries `q`.

New error codes: `SEARCH_QUERY_INVALID`, `CATEGORY_NOT_FOUND`.

## 15. Media (article images)
```text
POST /api/media/images?ext=png     body: the image bytes; Content-Type: image/jpeg | image/png | image/webp
GET  /api/media/images/:id         the image, for viewers allowed to see it
```

`POST /api/media/images` — any signed-in account (`401` otherwise); origin-
checked like every state-changing request; rate limited per account (40 per
hour). The body is the file itself (no multipart, no filename); `ext`, when
sent, must match the content. The server identifies the image from its bytes,
accepts only JPEG, PNG and WebP (never SVG or GIF), enforces
`MEDIA_MAX_IMAGE_BYTES` (default 4 MiB), `MEDIA_MAX_IMAGE_DIMENSION` and
`MEDIA_MAX_IMAGE_PIXELS`, removes embedded metadata (EXIF/GPS, XMP, IPTC, text
chunks — a JPEG's orientation is kept), and stores it under a random name.
Returns `201 { image: { id, url, mimeType, width, height, bytes } }`, where
`url` is `<MEDIA_PUBLIC_BASE_URL>/images/<id>` — this API, never the storage
provider. The article references `url` in an `image` node (`alt`, optional
`title` as the caption).

Errors: `415 MEDIA_UNSUPPORTED_TYPE` (content, declared type or extension),
`413 MEDIA_TOO_LARGE`, `503 MEDIA_UPLOADS_DISABLED` (no storage configured),
`502 MEDIA_STORAGE_FAILED` (provider error; nothing recorded).

`GET /api/media/images/:id` — optional session; `media-read` limiter
(600/min). Anyone may load an image while a published article shows it in its
**current** version; an image used only in an earlier version stays private.
Otherwise only the uploader, the author of an article that has contained it,
that article's assigned reviewer, a reviewer who has reviewed it, or an Admin
— everyone else (and any unknown or malformed id) gets the same `404`.
Cloudinary images answer `302` to the asset's delivery URL (signed for
`authenticated` assets); development files are streamed. `Cache-Control`:
`public, max-age=300` for public images, `private, no-store` otherwise. The
short public lifetime limits how long an unpublished image keeps being handed
out; it does not recall copies already made (a browser's cached image,
Cloudinary's CDN copy until invalidated, or a signed URL someone already has).

There is no delete endpoint. Uploads that no stored article version uses are
removed by the cleanup command (`DEPLOYMENT.md` §5, `DATABASE.md` §18) after
`MEDIA_ABANDONED_UPLOAD_HOURS`.

**Image URLs in article content** (`POST`/`PATCH /api/articles`). An image a
save *adds* must be the `url` of a recorded upload that belongs to the author
or already appears in a published article; anything else — an external URL,
another member's unpublished upload — is `400 VALIDATION_ERROR` with
`fields.content`. Images already in the stored version are kept, so older
articles that hotlink external images still save (`SECURITY.md` §22.7,
`DEPLOYMENT.md` §5.3).

## 16. API Rules
- Authenticate private endpoints.
- Authorize every sensitive operation.
- Validate body/params/query.
- Rate-limit sensitive endpoints.
- Never trust frontend role/status.
- Never return secrets.
- Paginate large lists.
- Use stable error codes.
