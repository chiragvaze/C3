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

`POST /api/articles/:id/view` belongs to the analytics phase.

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

## 14. API Rules
- Authenticate private endpoints.
- Authorize every sensitive operation.
- Validate body/params/query.
- Rate-limit sensitive endpoints.
- Never trust frontend role/status.
- Never return secrets.
- Paginate large lists.
- Use stable error codes.
