# CCC — System Architecture

## 1. Architecture Goal
CCC uses a modular MERN + TypeScript architecture:
- React + TypeScript frontend
- Node.js + Express + TypeScript backend
- MongoDB + Mongoose
- REST API
- JWT authentication with secure HTTP-only cookies
- TipTap for rich article editing
- Cloudinary for images
- Transactional email for verification/password reset

## 2. High-Level Architecture
```text
Browser
  ↓
React + TypeScript
  ↓ HTTPS / REST JSON
Express + TypeScript API
  ├─ Auth
  ├─ Users
  ├─ Articles / Versions
  ├─ Reviews
  ├─ Comments / Likes / Reposts / Bookmarks
  ├─ Reports
  ├─ Analytics
  ├─ Publishing
  ├─ Trending / Featured
  └─ Admin
  ↓
Mongoose → MongoDB

External:
Cloudinary → images
Email provider → verification/reset emails
```

## 3. Repository
```text
ccc/
├── client/
├── server/
├── docs/
├── README.md
└── .gitignore
```

Suggested frontend:
```text
client/src/
├── components/
├── features/
├── layouts/
├── pages/
├── hooks/
├── services/
├── store/
├── types/
└── utils/
```

Suggested backend:
```text
server/src/
├── config/
├── middleware/
├── modules/
├── jobs/
├── types/
├── utils/
├── app.ts
└── server.ts
```

Backend modules:
```text
auth users articles reviews comments likes reposts bookmarks
categories tags reports analytics publishing featured trending admin
```

## 4. Backend Module Pattern
Each major module should normally contain:
```text
module.controller.ts
module.service.ts
module.repository.ts
module.routes.ts
module.validation.ts
module.model.ts
module.types.ts
```
Controllers handle HTTP. Services contain business rules. Repositories handle persistence where useful.

## 5. Request Lifecycle
```text
Request
 ↓ security middleware
 ↓ authentication
 ↓ authorization
 ↓ validation
 ↓ controller
 ↓ service
 ↓ repository/Mongoose
 ↓ MongoDB
 ↓ response
```

## 6. Authentication
- Passwords: Argon2id preferred, bcrypt acceptable.
- JWT access authentication.
- Secure HTTP-only cookies.
- Refresh-session strategy for persistent login if needed.
- Never store auth tokens in localStorage.

## 7. Authorization
Roles:
`STUDENT`, `TEACHER`, `REVIEWER`, `ADMIN`

Account status:
`ACTIVE`, `ARCHIVED`

Teacher approval:
`NOT_APPLICABLE`, `PENDING`, `APPROVED`, `REJECTED`

Backend must enforce role and ownership checks.

## 8. Article State Machine
```text
DRAFT
 ↓
SUBMITTED
 ↓
UNDER_REVIEW
 ├─ CHANGES_REQUESTED → RESUBMITTED → UNDER_REVIEW
 ├─ REJECTED
 └─ APPROVED → SCHEDULED → PUBLISHED
```
Only valid transitions are allowed.

## 9. Reviewer Claim
Claiming must be atomic. Use a conditional MongoDB update so two reviewers cannot claim the same article. Store reviewer ID, claim time, and lock expiry. Admin can release/reassign.

## 10. Scheduled Publishing
A backend scheduler finds scheduled articles whose publication time has arrived and changes them to `PUBLISHED`. Frontend timers must never be the source of truth.

## 11. Images
Use Cloudinary or equivalent. Do not store binary image data in MongoDB.

## 12. Analytics
Record meaningful article views with reasonable deduplication. Public view counts remain hidden.

## 13. Trending
Calculate from recent views, likes, comments, reposts, shares, and recency. Start with a deterministic formula.

## 14. Frontend State
Separate server state, authentication state, UI state, and editor state. TanStack Query is recommended for server state.

## 15. Error Handling
Use a consistent response format:
```json
{
  "success": false,
  "error": {
    "code": "ARTICLE_NOT_FOUND",
    "message": "Article not found."
  }
}
```

## 16. Scalability
Use a modular monolith for MVP. Do not introduce microservices prematurely.

## 17. Principles
1. TypeScript everywhere.
2. Backend owns business rules.
3. Never trust client role/status.
4. Validate all external input.
5. Use indexes for common queries.
6. Keep controllers thin.
7. Keep UI components reusable.
8. Avoid premature abstraction.
9. Keep deployment simple.
