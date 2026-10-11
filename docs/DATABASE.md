# Core Coding Club (C3) — MongoDB Database Design

## 1. Principles
- MongoDB + Mongoose.
- Use ObjectId references for major relationships.
- Do not embed unbounded comments/likes inside articles.
- Preserve article versions as immutable records.
- Enforce uniqueness with indexes.
- Use soft deletion/archive where publication history matters.

## 2. users
```text
_id
email
passwordHash
role
accountStatus
teacherApprovalStatus
emailVerified
publishing:
  canPublish
  grantedBy
  grantedAt
profile:
  fullName
  username
  usernameHistory[]
  profilePhoto
  collegeId
  department
  year
  bio
  socialLinks
followedCategories[]
lastLoginAt
createdAt
updatedAt
archivedAt
```
Email and current username are unique. Email is private. Password hash is never returned.

`publishing` is a reviewer's publishing permission (`SECURITY.md` §6.3):
`canPublish` (default `false`), the administrator who granted it
(`grantedBy`) and when (`grantedAt`). It is meaningful only while `role` is
`REVIEWER` — authorization ignores it on any other role, and revoking the
reviewer role clears it in the same write. Documents created before the field
existed have no `publishing` subdocument, which reads as "not granted"; no
migration is needed.

## 3. articles
```text
_id
authorId
title
slug
currentVersionId
categoryId
tagIds[]
status
review:
  reviewerId
  claimedAt
  lockExpiresAt
  lastReviewId
publication:
  scheduledAt
  publishedAt
  unpublishedAt
  scheduledBy
featured:
  isFeatured
  featuredAt
  featuredBy
  nominationStatus
  nominatedBy
  nominatedAt
engagement:
  likeCount
  commentCount
  repostCount
  shareCount
viewStats:
  totalViews
removal:
  removalRequested
  removalRequestId
createdAt
updatedAt
```

Statuses:
`DRAFT`, `SUBMITTED`, `UNDER_REVIEW`, `CHANGES_REQUESTED`, `RESUBMITTED`, `REJECTED`, `APPROVED`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED`

### Publication fields

`scheduledAt` is the requested publication instant; `publishedAt` is the
instant publication actually happened, which for a scheduled article is when
the scheduler ran and may be later than `scheduledAt`. Both are retained after
publication. `unpublishedAt` is set when an Admin unpublishes; `publishedAt`
and `slug` are preserved so the archive record and shared links stay intact.

`scheduledBy` records the account — an Admin, or a Reviewer with publishing
permission — that scheduled the publication. The scheduler publishes with no
human present, and audit records require a real actor, so the publication is
attributed to the person whose decision the job carried out rather than to a
synthetic system account. It is also the account whose authority the
scheduler re-checks at publication time: a Reviewer's schedule is carried out
only while they still hold publishing permission, and is withdrawn (article
back to `APPROVED`, `scheduledAt`/`scheduledBy` cleared) when an Admin ends
that permission (`API.md` §5).

### View statistics

`viewStats.totalViews` is written from Phase 10 onwards by
`POST /api/articles/:id/view`, by atomic `$inc` and only when a deduplicated
event was genuinely created (§13). It is a **lifetime** figure: expiring raw
events never decrements it, and unpublishing an article does not reset the
views it already earned. It is visible to the article's author and to an
Admin, and to nobody else — no public payload has ever carried it
(`PRD.md` §4, §10, §28).

### Featured fields

Featured is a two-step editorial decision: a Reviewer nominates and an Admin
approves (see `PRD.md` §21). `isFeatured`, `featuredAt` and `featuredBy` record
the Admin's decision and are writable only by an Admin.

`nominationStatus` tracks the Reviewer's step, independently of `isFeatured`:

`NONE` — never nominated, or a previous nomination was cleared
`PENDING` — a Reviewer has nominated it; awaiting an Admin
`APPROVED` — an Admin accepted it; the article is featured
`DECLINED` — an Admin rejected the nomination

`nominatedBy` and `nominatedAt` record who nominated the article and when. A
nomination never sets `isFeatured`.

## 4. article_versions
```text
_id
articleId
versionNumber
title
content
categoryId
tagIds[]
createdBy
createdAt
```
Store TipTap JSON. Versions are immutable. Unique `(articleId, versionNumber)`.

## 5. reviews
```text
_id
articleId
articleVersionId
reviewerId
decision
overallFeedback
inlineComments[]
createdAt
updatedAt
```
Inline comment fields:
`from`, `to`, `selectedText`, `quotePrefix`, `quoteSuffix`, `comment`, `errorType`.

`from`/`to` are ProseMirror positions in the reviewed version (`articleVersionId`).
On submission the server checks that the range encloses exactly
`selectedText` in that stored version, then derives `quotePrefix` /
`quoteSuffix` — up to 32 characters of normalised text before and after the
passage (`server/src/modules/reviews/inlineAnchor.ts`). The reviewed version
is immutable, so on it the offsets are authoritative. On a later version the
client re-locates the passage by its text and that context; if it cannot be
found, or is ambiguous, the comment is shown as "passage changed" / "not
located" and nothing is highlighted — a comment is never attached to
different text. Comments written before the context fields existed have them
empty.

Error types:
`GRAMMAR`, `FACTUAL`, `FORMATTING`, `CONTENT`, `CLARITY`, `OTHER`

Decisions:
`REQUEST_CHANGES`, `REJECT`, `APPROVE`

## 6. comments
```text
_id
articleId
authorId
parentCommentId
content
edited
editedAt
likeCount
deleted
deletedAt
createdAt
updatedAt
```
Use `parentCommentId` for replies.

Threads are two levels deep: a top-level comment and one level of reply. A
reply to a reply is attached to the same top-level comment, so
`parentCommentId` always points at a top-level comment or is null and no third
level can exist.

Deletion is soft. The record survives as a tombstone — `deleted` is set,
`content` is cleared, and the author is withheld from the API — so a thread
keeps its shape without republishing withdrawn text. Soft-deleting decrements
`articles.engagement.commentCount` exactly once.

Comments are plain text; rich text applies to articles only.

## 7. Interaction collections
`article_likes`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

`comment_likes`: `commentId`, `userId`, `createdAt` — unique `(commentId,userId)`

`reposts`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

`bookmarks`: `articleId`, `userId`, `createdAt` — unique `(articleId,userId)`

### Toggle semantics

All four are toggles: one POST creates the record when absent and removes it
when present. The unique pair is the authority, not application code — a
duplicate request loses on the index and must leave the counter untouched.

The matching counter (`articles.engagement.*`, `comments.likeCount`) moves by
atomic `$inc` **only** when the interaction record actually changed, so a
repeated or concurrent request cannot count twice. Counters are never
recomputed from the collections during this phase; reconciliation and
aggregation belong to the analytics phase.

Phase 10 adds that reconciliation without changing any of the write paths
above: `analytics/reconciliation.service.ts` measures `engagement.likeCount`,
`commentCount` and `repostCount` against the interaction records they
summarise (live comments only — a tombstone is already decremented on
deletion) and reports the drift. Correcting the drift is opt-in and writes the
measured values; nothing runs it automatically, and no scheduled job exists.
`shareCount` has no records to measure against and is left alone.

Bookmarks are private: there is no public bookmark endpoint and deliberately no
bookmark counter anywhere in the model.

## 8. categories
```text
_id
name
slug
description
displayOrder
isActive
createdAt
updatedAt
```
Unique name and slug.

## 9. tags
```text
_id
name
normalizedName
slug
usageCount
createdBy
createdAt
updatedAt
```
Normalize case/whitespace to reduce duplicates.

## 10. category_follows
```text
_id
userId
categoryId
createdAt
```
Unique `(userId,categoryId)`.

Implemented in Phase 9 as the **single source of truth** for category
following (`API.md` §10). `users.followedCategories[]` (§2) is intentionally
left unwritten and unused — it exists only so the `users` document shape does
not need to change later. Reading the personalized feed (`GET /api/me/feed`)
and `GET /api/me/followed-categories` both read exclusively from this
collection.

## 11. reports
```text
_id
reporterId
targetType
targetId
reason
status
adminAction
resolvedBy
resolvedAt
createdAt
updatedAt
```
Target types: `ARTICLE`, `COMMENT`

Reasons: `SPAM`, `INAPPROPRIATE`, `COPYRIGHT`, `FALSE_INFORMATION`, `OTHER`

Statuses: `OPEN`, `DISMISSED`, `ACTION_TAKEN`

A report carries a reason and no free text. `adminAction`, `resolvedBy` and
`resolvedAt` are written only when a report is resolved (Phase 11,
`GET`/`PATCH /api/admin/reports`, `API.md` §11). `adminAction` stores the
resolution action taken (`DISMISS`, `DELETE_CONTENT`, `WARN`) — `WARN` and
`DELETE_CONTENT` are refused for an `ARTICLE` report, so an article's report
is only ever dismissed or acted on outside this collection (unpublish, a
removal request).

There is deliberately **no unique index**: once a report has been resolved the
same reporter must be able to report the same target again. "At most one `OPEN`
report per reporter per target" is enforced in the service instead, and a
repeat submission is idempotent rather than an error.

Without a unique index, a single `findOneAndUpdate` upsert cannot by itself
rule out two *concurrent* submissions each inserting their own document. The
service therefore follows every upsert with a convergence step: find all
`OPEN` reports for that reporter/target, keep the oldest, and delete the rest.
Whichever of two racing requests commits its insert second is guaranteed to
run this step after both documents exist, so the pair always collapses to one
survivor — never zero, never more than one.

Users cannot report their own article or comment. Reporting a comment also
requires its article to still be `PUBLISHED`, the same precondition as every
other engagement action on that article.

## 12. removal_requests
```text
_id
articleId
requesterId
reason
status
adminId
adminComment
createdAt
updatedAt
resolvedAt
```
Statuses: `PENDING`, `APPROVED`, `REJECTED`

Implemented in Phase 11 (`API.md` §12). An author cannot delete a published
article directly; this is the request an Admin decides on. `reason` is free
text, 1–500 characters — unlike `reports` (§11), there is no fixed enum here,
because the author is explaining their own request rather than picking from a
list of complaints about someone else's content.

**Concurrency.** A unique **partial** index on `articleId` — scoped to
`status: 'PENDING'` — is what makes "at most one pending request per article"
correct: two concurrent submissions for the same article can only ever insert
one document between them, the same pattern as the view-dedup and
category-follow uniqueness guarantees elsewhere in this schema. A second
submission while one is already pending is idempotent: it returns the
existing request rather than erroring. Once a request is resolved
(`APPROVED`/`REJECTED`), a new one may be filed and gets its own row.

**Resolution.** Approving unpublishes the article (reusing the existing
`PUBLISHED → UNPUBLISHED` transition, `ARCHITECTURE.md` §8); rejecting leaves
it published. Both clear `articles.removal.removalRequested`. Resolution is
audited under `REMOVAL_REQUEST_APPROVED`/`REMOVAL_REQUEST_REJECTED` (§14).

## 13. article_view_events
```text
_id
articleId
viewerUserId
anonymousVisitorKey
sessionKey
identityKey            (Phase 10 — deduplication)
bucketStart            (Phase 10 — deduplication)
timestamp
```
Use aggregation/retention strategy so raw events do not grow without bound.

Implemented in Phase 10. The stream is written by `POST /api/articles/:id/view`
and read by nothing: every analytics figure is served from counters on
`articles`, so no endpoint can expose an event or the identity inside it
(`SECURITY.md` §19).

**Deduplication.** At most one view per article per identity per rolling 24
hours (`PRD.md` §28 — "rather than counting every browser refresh blindly").
`identityKey` is `u:<userId>` for a signed-in reader and `a:<visitorKey>` for
an anonymous one, so a single unique index covers both; `bucketStart`
quantises time so two simultaneous requests compute the same value. The unique
`(articleId, identityKey, bucketStart)` index is the guarantee — a concurrent
duplicate loses on the index and counts nothing. A rolling pre-check enforces
the 24-hour rule across bucket boundaries. These two fields are the only
addition to the documented shape.

**Identity.** A signed-in reader is their user id. An anonymous reader is an
opaque random value in an HttpOnly, analytics-only cookie that is never an
authentication credential. No IP address and no user-agent fingerprint is
derived, stored or logged. `sessionKey` is declared for shape stability and
is not written: deduplication is by identity and window, so a per-session key
would add nothing.

**Retention.** A TTL index on `timestamp` expires events after 90 days. This
never decrements `articles.viewStats.totalViews`, which is the lifetime total
and outlives the events it was built from — so pruning costs historical
granularity, never correctness of "Total views".

## 14. audit_logs
```text
_id
actorId
action
targetType
targetId
metadata
createdAt
```
Never store secrets.

Append-only: the repository exposes only a create, and `GET /api/admin/audit-logs`
(Phase 11, `API.md` §13) is the sole read path — there is no update or delete
endpoint anywhere. `targetType` is one of `ARTICLE`, `USER`, `REVIEW`
(Phases 5–7), plus `REPORT`, `COMMENT`, `REMOVAL_REQUEST` (Phase 11).
Phase 11 adds these actions: `REPORT_DISMISSED`, `REPORT_ACTION_TAKEN`
(targeting the `REPORT`, with the reported content's type/id in `metadata`),
`REMOVAL_REQUEST_APPROVED`, `REMOVAL_REQUEST_REJECTED` (targeting the
`REMOVAL_REQUEST`), and `USER_WARNED` (targeting the warned comment author).
`ADMIN_BOOTSTRAPPED` records the one-time production Admin bootstrap
(`SECURITY.md` §6.1): actor and target are the same `USER`, and `metadata`
holds only `previousRole`. Admin user management (`API.md` §13.1) adds
`TEACHER_APPROVED`, `TEACHER_REJECTED` (`metadata.previousStatus`),
`REVIEWER_GRANTED`, `REVIEWER_REVOKED` (`metadata.previousRole`/`newRole`),
`USER_ARCHIVED` and `USER_RESTORED` (`metadata.previousStatus`), each with the
administrator as actor and the `USER` as target. Archiving also sets the
existing `users.archivedAt`; restoring clears it.
Reviewer publishing permission adds `PUBLISHING_PERMISSION_GRANTED` and
`PUBLISHING_PERMISSION_REVOKED` (`metadata.previousValue`/`newValue`/`role`),
administrator as actor, the reviewer's `USER` as target. Publishing audit
entries record who acted: `ARTICLE_PUBLISHED.metadata.publishedBy` is
`ADMIN`, `REVIEWER` or `SCHEDULER`; `ARTICLE_SCHEDULED` and
`ARTICLE_SCHEDULE_CANCELLED` carry `scheduledByRole` / `cancelledByRole`.
A schedule withdrawn because publishing authority ended is an
`ARTICLE_SCHEDULE_CANCELLED` with `cancelledByRole` `ADMIN` (on revocation) or
`SCHEDULER` (refused at publication time), plus `reason`
(`PUBLISHING_PERMISSION_REVOKED`, `REVIEWER_ROLE_REVOKED`, `ACCOUNT_ARCHIVED`,
`PUBLISHING_PERMISSION_NOT_HELD`), `scheduledBy` and `cancelledScheduledAt`.
`PUBLISHING_PERMISSION_REVOKED`, `REVIEWER_REVOKED` and `USER_ARCHIVED` list
the affected article ids in `metadata.withdrawnSchedules`.

## 15. auth_tokens
Optional persistent-token collection:
```text
_id
userId
type
tokenHash
expiresAt
usedAt
createdAt
```
Types: `EMAIL_VERIFICATION`, `PASSWORD_RESET`, `REFRESH_SESSION`

## 16. Key indexes
```text
users: unique email, unique username, role, accountStatus
articles: unique slug, authorId+status, status+createdAt,
          status+publication.scheduledAt, status+publication.publishedAt desc,
          categoryId+status+createdAt, review.reviewerId+status,
          status+updatedAt (Phase 15 — reviewer queue),
          status+engagement.likeCount desc, status+engagement.commentCount desc,
          tagIds+status+publication.publishedAt desc, text index on title
article_versions: articleId+versionNumber unique
reviews: articleId+createdAt, reviewerId+createdAt
comments: articleId+createdAt, articleId+parentCommentId+createdAt
interactions: relevant user/content unique pairs —
          article_likes: unique articleId+userId
          comment_likes: unique commentId+userId
          reposts:       unique articleId+userId, userId+createdAt desc
          bookmarks:     unique articleId+userId, userId+createdAt desc
reports: status+createdAt desc, reporterId+targetType+targetId+status
category_follows: unique userId+categoryId, userId+createdAt desc
article_view_events: unique articleId+identityKey+bucketStart,
          articleId+timestamp desc, TTL on timestamp (90 days)
articles (analytics): viewStats.totalViews desc
removal_requests: unique articleId (partial: status='PENDING'), status+createdAt desc
audit_logs: targetType+targetId+createdAt desc, actorId+createdAt desc
media: unique url, ownerId+createdAt desc, storage+createdAt
```

The Phase 10 additions serve view tracking (`API.md` §7): the unique triple is
the deduplication guarantee, `articleId+timestamp` reads one article's stream,
the TTL index is the documented retention strategy (§13), and
`viewStats.totalViews desc` orders the Admin analytics table (`API.md` §13).

The Phase 9 additions on `articles` serve Explore/Discovery (`API.md` §14):
the `engagement.*` indexes back `sort=popular`/`sort=discussed`, the
`tagIds` compound index backs the `?tag=` filter, and the text index on
`title` backs search (Phase 9 decision BD-3). No `trendingScore` field or
index exists — Trending is computed on read (`ARCHITECTURE.md` §13).

The `userId+createdAt` indexes on `reposts` and `bookmarks` serve the
newest-first reads those collections are queried by: Saved Articles and the
reposts shown on a profile.

The `reporterId+targetType+targetId+status` index supports the "one open report
per reporter per target" check; it is not unique, for the reason given in §11.

The Phase 11 additions serve moderation (`API.md` §11–§13): the unique
partial index on `removal_requests` is the "at most one pending request per
article" guarantee (§12), `removal_requests.status+createdAt` and
`audit_logs.targetType+targetId+createdAt` back their respective admin
queues, and `audit_logs.actorId+createdAt` supports filtering the audit log
by actor.

The Phase 15 addition, `articles.status+updatedAt`, serves the reviewer queue
(`PRD.md` §43 — "efficient reviewer queue queries"). `findClaimableArticles`
filters on `status` and sorts by `updatedAt` ascending; the existing
`status+createdAt` index cannot serve that sort (different field, and the
query needs when an article was last touched, not first drafted). Measured
against a 1,000-article claimable backlog: without this index, a blocking
in-memory `SORT` stage examined all 1,000 matching documents to return a
100-row page; with it, the index itself returns rows in order and the scan
stops once 100 are found (`server/src/test/indexPlan.test.ts` is the
permanent regression guard; full plans are in the Phase 15 report).

## 17. Data Rules
- Public articles remain attributable to their author.
- Archived users preserve published articles.
- Comments can be soft-deleted.
- Public APIs must use explicit DTOs.
- Never expose password hashes, tokens, or private email.

## 18. media
```text
_id
ownerId
storage        local | cloudinary
key            provider-side id (file name or Cloudinary public id)
url
mimeType       image/jpeg | image/png | image/webp
bytes
width
height
deliveryUrl          provider delivery URL (signed for authenticated); null for local files
deliveryType         upload | authenticated (Cloudinary; default upload = pre-protected-delivery records)
articleIds           articles whose saved content has contained the image — decides who may see it
lastReferencedAt     last time a saved article version contained the url
deletingAt           set while cleanup removes the file; cleared if that fails
deleteAttempts
lastDeleteAttemptAt
lastDeleteError      short provider-agnostic reason (≤ 300 chars)
createdAt
```
One record per uploaded article image (`API.md` §15). The image bytes are never
stored in MongoDB (`PRD.md` §15.3) — only this reference, and the `url` inside
the article's TipTap content.

`url` is what article content contains: `<MEDIA_PUBLIC_BASE_URL>/images/<_id>`
(older records: the provider URL). Every save adds the article to
`articleIds` (failing the save if it cannot), and publication re-syncs it, so
a published article's images are always visible to readers.

There is no foreign key from article content to `media`: a version's TipTap
JSON contains the image URL. Whether an image is in use is therefore decided by
the cleanup command (`npm run media:cleanup`, `node dist/scripts/cleanupMedia.js`
in a build) from the stored `article_versions` themselves. An upload is removed
only when all hold:

1. it is older than `MEDIA_ABANDONED_UPLOAD_HOURS` (grace period, default 48);
2. `lastReferencedAt` is unset or older than that period — every article save
   that contains the URL refreshes it;
3. no stored version of any article (any status, any author) contains its URL.

Deletion never loses track of a file: the record is claimed (`deletingAt`,
conditionally on 2 still holding, so a save that lands mid-run wins), the
stored file is removed (three attempts; an already-missing file counts as
removed), and only then is the record deleted. If removal fails the claim is
released and `lastDeleteError`/`deleteAttempts` are kept for the next run; a
claim left by a crashed run is retried after an hour. Repeated runs are
idempotent. Deleting a draft deletes its versions, so its images become
eligible once the grace period has passed since their last save; images shared
with any other article are kept.
