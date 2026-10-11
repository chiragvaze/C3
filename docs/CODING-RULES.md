# Core Coding Club (C3) — Coding Rules for Claude Code

Follow this document with all other C3 docs. Do not invent requirements that conflict with them.

## 1. General
- TypeScript for frontend/backend.
- Keep MVP scope controlled.
- Inspect existing code before changing it.
- Do not rewrite unrelated files.
- Prefer simple implementations.

## 2. TypeScript
Use strict TypeScript. Avoid `any`. Prefer explicit types and `unknown` plus validation when appropriate.

## 3. Naming
- camelCase: variables/functions
- PascalCase: components/classes/types
- UPPER_SNAKE_CASE: constants
- Use descriptive names.

## 4. React
Use functional components. Keep components focused. Use feature-based organization.

## 5. API
Do not scatter raw fetch calls through components. Use typed service/query layers.

## 6. Controllers
Keep controllers thin. Business logic belongs in services.

## 7. Validation
Validate all external inputs with a schema validator such as Zod.

## 8. Mongoose
Do not return raw documents. Map to DTOs. Never expose password hashes/tokens/private fields.

## 9. Article Workflow
Use explicit service methods:
```text
submitArticle
requestChanges
rejectArticle
approveArticle
scheduleArticle
publishArticle
unpublishArticle
```
Validate state transitions server-side.

## 10. Reviewer Claims
Use an atomic database condition. Never perform an unsafe check-then-set race.

## 11. Permissions
Check authentication → role/permission → ownership → resource state.

## 12. Errors
Use stable codes such as:
```text
AUTH_INVALID_CREDENTIALS
AUTH_EMAIL_NOT_VERIFIED
FORBIDDEN
ARTICLE_NOT_FOUND
ARTICLE_INVALID_STATE
ARTICLE_ALREADY_CLAIMED
REVIEW_LOCK_EXPIRED
VALIDATION_ERROR
```

## 13. UI
Every async action handles loading, success, error, and empty states where applicable.

## 14. Rich Text
Store structured TipTap JSON. Sanitize before rendering.

## 15. Counters
Use atomic `$inc`. Do not load every interaction to calculate counts.

## 16. Auth
Use secure HTTP-only cookies. Never localStorage for auth tokens.

## 17. Environment
Provide `.env.example`. Never commit secrets.

## 18. Logging
Never log passwords, JWTs, reset tokens, verification tokens, cookies, or secrets.

## 19. Testing
Critical tests must cover registration, teacher approval, login/reset, article states, reviewer race conditions, permissions, publishing, comments, ownership, and Admin actions.

## 20. Git
Use small logical commits such as:
```text
feat(auth): add college email registration
feat(reviews): add atomic article claiming
fix(auth): prevent unverified login
```
Never commit `.env`.

## 21. Dependencies
Check whether an existing dependency solves the need before adding another. Prefer maintained packages.

## 22. Architecture
Use a modular monolith. Do not add microservices/Kubernetes/etc. without a demonstrated need.

## 23. Scope
Do not add followers, chat, notifications, video, documents, mobile app, or bookmark folders unless explicitly requested.

## 24. Claude Code Procedure
Before changes:
1. Read relevant docs.
2. Inspect code.
3. Identify affected modules.
4. State intended change.
5. Implement smallest coherent change.
6. Run typecheck.
7. Run lint.
8. Run relevant tests.
9. Fix failures.
10. Summarize changed files.

## 25. Definition of Done
A feature needs implementation, validation, authorization, error/loading states, tests for critical behavior, typecheck, lint, and updated docs/contracts when necessary.
