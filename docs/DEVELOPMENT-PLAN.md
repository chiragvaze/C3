# Core Coding Club (C3) — Development Plan

## 1. Strategy
Build incrementally in vertical slices. Complete and test each phase before moving to the next.

```text
Foundation
→ Authentication
→ Profiles
→ Articles/Editor
→ Submission
→ Reviews
→ Publishing
→ Social
→ Discovery
→ Admin/Analytics
→ Security/Testing
→ Deployment
```

## Phase 0 — Foundation
- Repository
- client/server
- TypeScript
- ESLint/formatting
- env config
- MongoDB
- health endpoint
- CORS
- error handling
- frontend routing

Acceptance: frontend/backend start, DB connects, `/health` works.

## Phase 1 — Authentication
- User model
- college domain validation
- registration
- email verification
- student activation
- teacher pending approval
- login/logout
- secure cookies
- Remember Me
- password reset
- `/auth/me`

Test invalid domain, duplicates, verification, teacher pending, invalid credentials, reset expiry.

## Phase 2 — Profiles/Roles
- RBAC
- profile
- reviewer authorization
- Admin user management
- public profiles
- username suggestion/uniqueness/change/history
- account deletion/archive

## Phase 3 — Article Core
- articles
- versions
- categories
- tags
- TipTap
- drafts
- autosave
- image uploads
- preview
- author dashboard

## Phase 4 — Submission
- submit
- state machine
- withdraw
- version creation
- status UI
- invalid transition tests

## Phase 5 — Reviewer
- reviewer dashboard
- available queue
- atomic claim
- timeout
- Admin reassignment
- inline feedback
- overall feedback
- approve/request changes/reject
- review history

Critical test: two reviewers claim simultaneously; exactly one succeeds.

## Phase 6 — Revisions
- changes requested
- new version
- resubmission
- version comparison
- preserve old versions

## Phase 7 — Publishing
- Admin publishing UI
- publish now
- scheduling
- scheduler job
- public article pages
- unpublish
- featured nomination/approval

## Phase 8 — Social
Implement sequentially:
1. likes
2. comments
3. replies
4. comment likes
5. comment editing
6. comment reports
7. reposts
8. bookmarks
9. article reports
10. sharing

## Phase 9 — Discovery
- Explore
- search
- filters
- sorting
- featured
- trending
- category following
- basic personalized feed

Start with deterministic ranking.

## Phase 10 — Analytics
- meaningful view events
- deduplication
- owner analytics
- Admin analytics
- engagement aggregation
- trending data

## Phase 11 — Admin
- dashboard
- teacher approvals
- reviewer assignment
- article management
- categories/tags
- lock management
- reports
- removal requests
- moderation
- warnings
- featured
- audit logs

## Phase 12 — UI Polish
- landing page
- navigation
- dark mode
- design tokens
- skeletons
- empty/error states
- accessibility
- subtle animations

## Phase 13 — Security
- secure cookies
- CORS
- CSRF/origin protection
- rate limits
- validation
- XSS sanitization
- upload validation
- NoSQL injection protection
- security headers
- secrets management
- audit logging
- permission tests

## Phase 14 — Testing
Unit, integration, API, and end-to-end tests for:
registration, teacher approval, login, article creation, review, resubmission, approval, scheduling, publication, interactions, reporting, removal requests, and deletion/archive.

## Phase 15 — Performance
- indexes
- pagination
- image optimization
- lazy loading
- avoid N+1
- cache derived data where useful
- concurrent reviewer-claim testing

## Phase 16 — Deployment
Hosting is undecided. Before production configure:
HTTPS, domain, MongoDB, image storage, email, scheduler, backups, logs, monitoring.

## Milestones
1. Foundation
2. Accounts
3. Authoring
4. Editorial workflow
5. Publication
6. Community
7. Discovery
8. Administration
9. Production readiness
