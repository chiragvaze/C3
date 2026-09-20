# CCC — MongoDB Database Design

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

`scheduledBy` records the Admin who scheduled the publication. The scheduler
publishes with no human present, and audit records require a real actor, so the
publication is attributed to the person whose decision the job carried out
rather than to a synthetic system account.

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
`from`, `to`, `selectedText`, `comment`, `errorType`.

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
`resolvedAt` are written only when a report is resolved, which is a moderation
action and not part of the engagement phase.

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

## 13. article_view_events
```text
_id
articleId
viewerUserId
anonymousVisitorKey
sessionKey
timestamp
```
Use aggregation/retention strategy so raw events do not grow without bound.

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
```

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

## 17. Data Rules
- Public articles remain attributable to their author.
- Archived users preserve published articles.
- Comments can be soft-deleted.
- Public APIs must use explicit DTOs.
- Never expose password hashes, tokens, or private email.
