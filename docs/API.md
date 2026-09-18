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
GET    /api/articles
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
POST  /api/articles/:id/schedule
POST  /api/articles/:id/publish
POST  /api/articles/:id/unpublish
PATCH /api/articles/:id/featured
```
Only approved articles can be scheduled/published.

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
