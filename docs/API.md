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
GET    /api/articles/:id/comments
POST   /api/articles/:id/comments
PATCH  /api/comments/:id
DELETE /api/comments/:id
POST   /api/comments/:id/like
POST   /api/comments/:id/report
```

## 7. Article Interactions
```text
POST /api/articles/:id/like
POST /api/articles/:id/repost
POST /api/articles/:id/bookmark
POST /api/articles/:id/view
```
Use idempotent/unique database records for likes/bookmarks/reposts.

## 8. Profiles
```text
GET   /api/users/:username
GET   /api/users/search
PATCH /api/me/profile
PATCH /api/me/username
GET   /api/me/saved
GET   /api/me/analytics
POST  /api/me/account-deletion
```

Private email must never be returned from public profile endpoints.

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
POST  /api/articles/:id/report
GET   /api/admin/reports
PATCH /api/admin/reports/:id
```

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
