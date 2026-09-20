# CCC — REST API Specification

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
GET  /api/reviews/:articleId
POST /api/reviews/:articleId
```

Only the assigned reviewer can normally submit the review. Admin can override.

## 5. Publishing
```text
POST  /api/articles/:id/schedule          body: { scheduledAt }
POST  /api/articles/:id/schedule/cancel
POST  /api/articles/:id/publish
POST  /api/articles/:id/unpublish
PATCH /api/articles/:id/featured          body: { featured }
```
Only approved articles can be scheduled/published.

`schedule`, `schedule/cancel`, `publish` and `unpublish` are Admin-only.
`scheduledAt` must be in the future and within `PUBLISH_MAX_SCHEDULE_DAYS`.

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
GET   /api/admin/reports
PATCH /api/admin/reports/:id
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

The admin queue and resolution endpoints belong to the moderation phase.

## 12. Removal Requests
```text
POST  /api/articles/:id/removal-request
GET   /api/admin/removal-requests
PATCH /api/admin/removal-requests/:id
```

## 13. Admin
```text
GET   /api/admin/users
PATCH /api/admin/users/:id/teacher-approval
PATCH /api/admin/users/:id/reviewer
PATCH /api/admin/users/:id/status
POST  /api/admin/reviews/:articleId/reassign
GET   /api/admin/analytics/overview
GET   /api/admin/analytics/articles
```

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

## 15. API Rules
- Authenticate private endpoints.
- Authorize every sensitive operation.
- Validate body/params/query.
- Rate-limit sensitive endpoints.
- Never trust frontend role/status.
- Never return secrets.
- Paginate large lists.
- Use stable error codes.
