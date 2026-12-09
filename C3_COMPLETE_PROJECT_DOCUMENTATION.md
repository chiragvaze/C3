# Core Coding Club (C3) — Complete Technical Audit and Project Documentation

| | |
|---|---|
| **Project** | Core Coding Club (C3) — college publication platform |
| **Repository** | `https://github.com/chiragvaze/C3` (`origin`, branch `main`) |
| **Commit audited** | `81dcb4a` (2026-10-08, "feat: complete C3 premium frontend redesign") **plus the uncommitted working tree** described in §33 |
| **Audit date** | 2026-10-09; **updated 2026-10-11** (twice — the second update, §34, covers real-account Cloudinary checks, protected image delivery and server-side image rules) |
| **Audit type** | Source/configuration review plus safe local checks. **Not** a penetration test and **not** a production load test. The 2026-10-09 audit sent no request to the deployed system; the 2026-10-11 update sent a handful of **read-only, unauthenticated** requests (public pages, public article API, health) to establish what production runs and where its images live (§33.2). |
| **Files changed** | 2026-10-09: only this file. 2026-10-11: this file plus the application changes listed in §33.1 — **none of them committed, pushed or deployed**. |

---

## How to read this document — evidence labels

Every important claim carries one of these labels.

| Label | Meaning |
|---|---|
| **[VERIFIED-RUN]** | Re-executed during this audit on 2026-10-09 (command and output recorded in §32). |
| **[CODE]** | Established by reading the implementation at the cited `file:line`. The code exists and is wired in; it was not executed by the auditor unless also marked VERIFIED-RUN. |
| **[TESTED]** | Covered by an automated test in the repository that passed in this audit's run. |
| **[REPO-REPORT]** | Recorded in a document committed to this repository (e.g. `docs/LOAD-TEST-RESULTS.md`). Historical; not re-run. |
| **[PREV-REPORTED]** | Supplied in the audit request (from earlier conversations) and **not** found in any repository artifact. Not independently verified. |
| **[NOT FOUND]** | Searched for and absent from the repository. |
| **[UNKNOWN]** | Cannot be determined from available evidence. |
| **[PROPOSED]** | A recommendation. Not implemented. |
| **[PROD-OBSERVED]** | Observed on 2026-10-11 through read-only, unauthenticated requests to the deployed frontend/API (§33.2). Shows what production serves, not why. |
| **[WORKING-TREE]** | Implemented in the uncommitted working tree on 2026-10-11 and verified locally (tests and/or a local browser run); **not deployed**. |

All paths are repository-relative. Line numbers in sections written on 2026-10-09 refer to commit `81dcb4a`; sections marked **[WORKING-TREE]** describe the current working tree and cite files without line numbers.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Project Overview](#2-project-overview)
3. [Technology Stack](#3-technology-stack)
4. [Complete Feature Inventory](#4-complete-feature-inventory)
5. [System Architecture](#5-system-architecture)
6. [API and Request Lifecycle](#6-api-and-request-lifecycle)
7. [Authentication and Authorization](#7-authentication-and-authorization)
8. [Database Architecture](#8-database-architecture)
9. [Scalability Architecture](#9-scalability-architecture)
10. [Redis and Caching](#10-redis-and-caching)
11. [Rate Limiting](#11-rate-limiting)
12. [Background Jobs and Scheduling](#12-background-jobs-and-scheduling)
13. [Performance Engineering](#13-performance-engineering)
14. [Deployment Architecture](#14-deployment-architecture)
15. [Docker and Containerization](#15-docker-and-containerization)
16. [CI/CD](#16-cicd)
17. [Environment Variables](#17-environment-variables)
18. [Testing Strategy](#18-testing-strategy)
19. [Unit and Integration Test Results](#19-unit-and-integration-test-results)
20. [End-to-End and Browser Test Results](#20-end-to-end-and-browser-test-results)
21. [k6 Load Testing and Results](#21-k6-load-testing-and-results)
22. [Security Audit](#22-security-audit)
23. [Monitoring and Observability](#23-monitoring-and-observability)
24. [Failure Handling and Recovery](#24-failure-handling-and-recovery)
25. [Implemented vs. Planned Features](#25-implemented-vs-planned-features)
26. [Architectural Limitations and Technical Debt](#26-architectural-limitations-and-technical-debt)
27. [Improvement Roadmap](#27-improvement-roadmap)
28. [Development Timeline](#28-development-timeline)
29. [Local Setup and Operational Commands](#29-local-setup-and-operational-commands)
30. [Production Deployment Runbook](#30-production-deployment-runbook)
31. [Final Technical Assessment](#31-final-technical-assessment)
32. [Evidence and Verification Appendix](#32-evidence-and-verification-appendix)
33. [2026-10-11 Update: Working-Tree Changes and Production Image Storage](#33-2026-10-11-update-working-tree-changes-and-production-image-storage)
34. [2026-10-11 Second Update: Cloudinary Verification and Protected Image Delivery](#34-2026-10-11-second-update-cloudinary-verification-and-protected-image-delivery)

---

## 1. Executive Summary

### 1.1 What C3 is

**Core Coding Club (C3)** is a full-stack **college publication platform**. Students and teachers with a college email address write rich-text articles; reviewers claim and review submissions; administrators publish (immediately or on a schedule), moderate and analyse. Published articles are publicly readable without an account, and signed-in members can like, comment, reply, repost, bookmark, share and report.

> **Naming note (updated 2026-10-11).** The product is **Core Coding Club**; its short name is **C3**. Earlier names — "Core Coding Committee" and the short form "CCC" — appear only in commit `81dcb4a` and in technical identifiers that were deliberately kept (the `ccc_session`/`ccc_vid` cookies, the `ccc` JWT issuer, the `ccc:` Redis prefix, the `ccc_dev`/`ccc_prod` database names, `ccc-server`/`ccc-client` package and image names, `--c3-*` CSS variables, `C3Mark`, `c3-*.svg`, and the deployment URLs). Renaming those would sign every user out or orphan data for no user-visible gain (§33.1.1). The deployed site still shows the old name until the working tree is deployed (§33.2).

### 1.2 Problem it solves and users

It replaces ad-hoc publishing (shared documents, chat groups) with an editorial pipeline that has an enforced state machine (draft → review → approval → publication), attribution that survives account changes, and community features — restricted to verified members of the college (`COLLEGE_EMAIL_DOMAINS`, `server/src/config/env.ts:24-37`).

Roles: `STUDENT`, `TEACHER`, `REVIEWER`, `ADMIN` (`server/src/modules/users/user.types.ts:9`), plus anonymous public readers.

### 1.3 Architecture in one paragraph

A **React 19 + Vite single-page app** calls a **REST API** (Express 5, TypeScript, ESM) under `/api`. The API is a modular monolith (`server/src/modules/*`: controller → service → repository → Mongoose model) backed by **MongoDB** (Mongoose 8). Sessions are **HS256 JWTs in an HttpOnly cookie**; the user is reloaded from MongoDB on every authenticated request. **Redis** (ioredis) and a **BullMQ worker** are optional, opt-in layers added on 2026-10-05/06; with `REDIS_URL` unset and `JOB_QUEUE_ENABLED=false` (the defaults) the API runs exactly as a single process with an in-process publication scheduler.

### 1.4 Deployment model

According to `docs/PRODUCTION-READINESS.md` (report date 2026-09-26) **[REPO-REPORT]**: frontend on **Vercel** (`https://corecodingcommittee.vercel.app`), API as a **Docker web service on Render free tier** (`https://c3-backend-m1vk.onrender.com`), **MongoDB Atlas free tier** (database `ccc_prod`), **Brevo SMTP**. The browser reaches the API same-origin through a Vercel rewrite (`client/vercel.json:3-9`). **One API instance, no Redis, no worker** in production (`docs/SCALABILITY.md:39-42`).

Whether the commits made *after* 2026-09-27 (admin user management, horizontal-scaling prep, Redis, worker, two UI redesigns) are deployed is **[UNKNOWN]** — no deployment log or record after 2026-09-26 exists in the repository.

### 1.5 Status table

| Area | Current status | Evidence | Limitations |
|---|---|---|---|
| Frontend | Implemented; typecheck, lint, format, tests and production build pass (2026-10-11 counts in §19.1) | **[VERIFIED-RUN]** §32 | No browser E2E automation (a manual local browser walkthrough was run, §20) |
| Backend | Implemented; typecheck, lint, format and build pass (2026-10-11 counts in §19.1) | **[VERIFIED-RUN]** | Account deletion absent. Image upload exists in the working tree only (§33) |
| Image upload / storage | Working tree: upload API, content validation, Cloudinary (prod) / local disk (dev) storage, cleanup job. **Production: no upload code deployed; the two article images in production are hotlinked from third-party sites** | **[WORKING-TREE]**, **[PROD-OBSERVED]** §33.2 | Cloudinary tested against a mocked HTTP layer only; not configured in production |
| Reviewer publishing permission, inline annotations, policy pages, article metadata | Implemented in the working tree | **[WORKING-TREE]** §33.1 | Not deployed |
| Authentication | Argon2id, JWT cookie, email verification, reset, teacher approval | **[CODE]** `utils/password.ts`, `utils/jwt.ts`, `modules/auth/*`; **[TESTED]** | No server-side session revocation; 15-min default session with no renewal |
| Database | 15 collections, declared indexes, TTL retention, atomic conditional updates | **[CODE]** `modules/*/*.model.ts` | No multi-document transactions; offset pagination; regex user search not index-backed |
| Caching | Redis read-through cache for 4 public endpoints | **[CODE]**, **[TESTED]** (mock + opt-in live) | **Not enabled in production** (no Redis) |
| Background jobs | BullMQ worker (email, scheduled publish, reconciliation) **or** in-process scheduler | **[CODE]**, **[TESTED]** | Production uses the in-process scheduler; worker never deployed |
| Performance | Route code-splitting, N+1 fixes, index-plan tests | **[CODE]**, **[VERIFIED-RUN]** build sizes | No runtime/Core-Web-Vitals measurement |
| Security | Helmet CSP/HSTS, single-origin CORS, origin-check CSRF, Zod strict validation, TipTap allow-list, 19 rate limiters, startup guards | **[CODE]**, **[TESTED]**; production checks **[REPO-REPORT]** | Shared proxy rate-limit buckets in production; no pen-test |
| Testing | Server: 61 files, 1,091 passed / 15 skipped (Vitest + in-memory MongoDB); client: 11 files, 78/78 | **[VERIFIED-RUN]** | No CI; no browser E2E |
| Load testing | 7 k6 runs, max 100 VUs, mostly one endpoint | **[REPO-REPORT]** `docs/LOAD-TEST-RESULTS.md` | **No k6 scripts in repo**; not reproducible; run before Redis existed |
| Docker | Multi-stage `node:22-alpine` API image, nginx client image, two Compose stacks | **[CODE]**; production use of API image **[REPO-REPORT]** | Docker daemon not available during audit; images not rebuilt |
| Deployment | Vercel + Render + Atlas + Brevo | **[REPO-REPORT]** (2026-09-26) | Free tier; cold starts; current deployed commit unknown |
| Horizontal scaling | Code compatible (A); compose rehearsal configured (B) | **[CODE]**; rehearsal results **[REPO-REPORT]** `docs/SCALABILITY.md` | **Not deployed** with >1 instance (C is false) |
| Monitoring | Health/readiness/liveness endpoints, leveled text logs with instance + request id | **[CODE]** | No metrics, alerting, error tracking, uptime checks, or request access logs |

### 1.6 Five most important technical findings

1. **Production runs a single instance without Redis or the worker.** Horizontal scaling, shared rate limits, response caching and the job queue are implemented and tested locally, but their benefits do not exist in production yet (`docs/SCALABILITY.md:39-42`, `server/src/config/env.ts:100-126`).
2. **Load-test evidence is thin and not reproducible.** Only 100 k6 VUs against one lightweight endpoint (`GET /api/categories`) were measured, on free-tier infrastructure, before the Redis cache existed; p95 reached **2.58 s** at 100 VUs. No k6 script is committed. The 150–500 VU figures in the audit request have **no supporting artifact** in this repository (§21.6).
3. **IP rate-limit keys collapse into 2–3 shared buckets in production** because of the Vercel → Cloudflare → Render proxy chain and `trust proxy = 1` (`server/src/app.ts:35`; `docs/PRODUCTION-READINESS.md:304-372`). One busy client can cause `429`s for everyone.
4. **Image upload is not deployed** (2026-10-11): the deployed bundle and API contain no upload path (§33.2). It is implemented in the uncommitted working tree with Cloudinary as the production store, but Cloudinary is not configured anywhere yet. The two images in production articles are **hotlinked third-party URLs**, one of which (an Instagram CDN link) carries an expiry parameter for 2026-10-13. Account self-deletion is documented but not implemented, and a **likely editor defect** exists: TipTap's StarterKit enables Underline (Ctrl+U), but the server's content allow-list rejects the `underline` mark (`server/src/modules/articles/tiptapContent.ts:62-113`), so an underlined draft would fail to save (§22, finding S-1).
5. **Operational maturity lags code quality.** There is no CI pipeline (`.github/` absent), no browser E2E suite, no metrics/alerting/error tracking, no request access log, and no configured database backups (`docs/PRODUCTION-READINESS.md:500-501`). The code itself is strictly typed, lint-clean, and has an unusually thorough server test suite.

---

## 2. Project Overview

### 2.1 Repository layout (verified with `git ls-files`, 485 tracked files)

```text
C3/
├── client/                    React + Vite SPA
│   ├── src/
│   │   ├── components/ui/     shared design-system components (22 files) + toast
│   │   ├── features/          feature modules (articles, auth, comments, discovery, …)
│   │   ├── layouts/           MainLayout, AdminLayout, header, mobile menu/tab bar
│   │   ├── pages/             route-level pages
│   │   ├── routes/            AppRoutes, ProtectedRoute, error boundary, fallback
│   │   ├── services/          apiClient.ts (fetch wrapper), health.service.ts
│   │   └── store/             (empty — React context is used instead)
│   ├── Dockerfile, docker/nginx.conf, vercel.json, public/_redirects
├── server/                    Express API
│   ├── src/
│   │   ├── app.ts             Express app factory (middleware order)
│   │   ├── server.ts          API process entry point
│   │   ├── worker.ts          BullMQ worker entry point
│   │   ├── config/            env (Zod), database, redis
│   │   ├── middleware/        auth, RBAC, CSRF, headers, rate limiting, validation, errors
│   │   ├── modules/           17 feature modules
│   │   ├── jobs/              scheduler, queues, processors, worker runtime
│   │   ├── utils/             jwt, password, cookies, cache, logger, shutdown
│   │   ├── scripts/           seedCategories.ts, grantRole.ts, cleanupMedia.ts (working tree)
│   │   └── test/              shared helpers, journeys, query-count and index-plan tests
│   └── Dockerfile
├── docker/api-loadbalancer.nginx.conf
├── docker-compose.yml          single API + client
├── docker-compose.scale.yml    2 API replicas + worker + Redis + nginx LB
└── docs/                       14 specification and report documents
```

Not present: `.github/` (no CI), any `k6/` directory or load-test script, any E2E framework config (Playwright/Cypress), any infrastructure-as-code (Terraform, `render.yaml`). **[NOT FOUND]**

### 2.2 Documentation set

`docs/PRD.md` (1,968 lines), `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `USER-FLOWS.md`, `UI-UX.md`, `SECURITY.md`, `CODING-RULES.md`, `DEVELOPMENT-PLAN.md` (specification), plus reports `DEPLOYMENT.md`, `TESTING.md`, `SCALABILITY.md`, `PRODUCTION-READINESS.md`, `LOAD-TEST-RESULTS.md`. Where these reports make claims, this audit checked them against code and labels them **[REPO-REPORT]** when they could not be re-run.

### 2.3 Size

| Package | Tracked `.ts`/`.tsx` files in `src/` (excl. `*.test.*`) | Test files | Largest modules |
|---|---|---|---|
| server | 168 | 61 | `article.repository.ts` (853 lines), `article.service.ts` (717), `publishing.service.ts` (523), `review.service.ts` (505) |
| client | 185 | 11 | `ArticlePage.tsx` (52.6 kB built chunk), `WriteArticlePage.tsx`, `index.css` (924 lines) |

Total server TypeScript, including tests: 35,918 lines (`wc -l`).

---

## 3. Technology Stack

Versions are the ranges in `package.json`; the build used the lock-file versions (e.g. Vite 7.3.6, TipTap 3.31.3).

### 3.1 Technology table

| Technology | What it is | Where used | Why useful | Status |
|---|---|---|---|---|
| **TypeScript 5.9** (strict, `noUncheckedIndexedAccess`) | Typed JavaScript | Both packages (`server/tsconfig.json:9-15`) | Compile-time safety | Active; typecheck passes **[VERIFIED-RUN]** |
| **React 19.2** | UI library | `client/src/**` | Component UI | Active |
| **React Router 7.9** | Client routing | `client/src/routes/AppRoutes.tsx` | Routes, guards, lazy routes | Active |
| **Vite 7** + `@vitejs/plugin-react` | Bundler/dev server | `client/vite.config.ts` | Fast dev, code splitting | Active |
| **Tailwind CSS 4.1** (`@tailwindcss/vite`) | Utility CSS | `client/src/index.css` (design tokens, dark mode) | Consistent styling | Active |
| **TipTap 3.31** (StarterKit, Link, Image, Placeholder, Suggestion) | ProseMirror rich-text editor | `client/src/features/articles/editor/*` | Structured JSON content | Active. Commit `81dcb4a`: Image extension render-only. Working tree: `ArticleImage` (image + caption) with an upload dialog, and review-annotation decorations |
| **@fontsource-variable** Inter, JetBrains Mono | Self-hosted fonts | `client/src` | No third-party font CDN | Active |
| **React Context** | State management | `features/auth/AuthProvider.tsx`, `features/theme/ThemeProvider.tsx`, toast, command palette | Shared state without a library | Active; **no Redux/Zustand/React Query** (`client/src/store/` empty) |
| **Node.js** ≥ 20.19 (22 in Docker) | Runtime | Server; `server/Dockerfile:15` | — | Local audit used v22.20.0 |
| **Express 5.1** | HTTP framework | `server/src/app.ts` | Routing/middleware | Active |
| **MongoDB** + **Mongoose 8.19** | Document DB + ODM | `server/src/config/database.ts`, all `*.model.ts` | Schemas, indexes, validation | Active |
| **Zod 4** | Schema validation | `config/env.ts`, every `*.validation.ts`, job payloads | Strict input/env validation | Active |
| **jsonwebtoken 9** | JWT signing | `server/src/utils/jwt.ts` | Stateless sessions (HS256) | Active |
| **@node-rs/argon2** | Password hashing | `server/src/utils/password.ts:15-20` | Argon2id, memory-hard | Active |
| **cookie-parser**, **cors**, **helmet 8** | HTTP plumbing/security | `server/src/app.ts:41-85`, `middleware/securityHeaders.ts` | Cookies, CORS, security headers | Active |
| **express-rate-limit 8.7** | Rate limiting | `server/src/middleware/rateLimit.ts` | 19 named limiters | Active |
| **ioredis 5.11** | Redis client | `server/src/config/redis.ts` | Shared counters, cache, queue connection | Implemented; **optional**, not in production |
| **BullMQ 5.81** | Redis-based job queue | `server/src/jobs/*` | Retries, dedup, repeatable jobs | Implemented; **opt-in**, not in production |
| **nodemailer 10** | SMTP client | `modules/email/transports/smtpTransport.ts` | Verification/reset email | Active (Brevo in production **[REPO-REPORT]**) |
| **dotenv 17** | `.env` loader | `config/env.ts:5` | Local configuration | Active |
| **Vitest 5** | Test runner | both packages | Unit/API tests | Active |
| **supertest**, **mongodb-memory-server 11**, **ioredis-mock** | Test infrastructure | server tests | Real Express + real (in-memory) MongoDB + fake Redis | Active |
| **@testing-library/react**, **jsdom** | Component testing | client tests | DOM rendering in tests | Active |
| **ESLint 9 + typescript-eslint**, **Prettier 3** | Static analysis/formatting | both packages | Code quality | Active; clean **[VERIFIED-RUN]** |
| **rollup-plugin-visualizer** | Bundle analysis | `client/vite.config.ts:19-21` (`ANALYZE=1`) | Find heavy dependencies | Dev-only, on demand |
| **Docker** (`node:22-alpine`, `nginx:alpine`, `redis:7-alpine`) | Containers | Dockerfiles, Compose files | Reproducible runtime | Configured; API image used on Render **[REPO-REPORT]** |
| **nginx** | Static server / load balancer | `client/docker/nginx.conf`, `docker/api-loadbalancer.nginx.conf` | SPA serving; local LB rehearsal | Configured; **not** used in production |
| **Vercel** | Static hosting + rewrite proxy | `client/vercel.json` | Same-origin `/api` | Production **[REPO-REPORT]** |
| **Render** | Container hosting | `docs/DEPLOYMENT.md` §12 | API host | Production **[REPO-REPORT]**; no `render.yaml` in repo |
| **MongoDB Atlas**, **Brevo SMTP** | Managed DB, email | Environment only | — | Production **[REPO-REPORT]** |
| **Cloudinary** (signed REST API, no SDK) | Image storage + CDN | `server/src/modules/media/storage.ts` | Persistent, shared storage for uploads | **[WORKING-TREE]**; tested against a mocked HTTP layer; **not configured in production** |
| **k6 v2.2.0** | Load testing | **No script in repo** | — | Used externally **[REPO-REPORT]** |

### 3.2 Technologies explicitly *not* used **[NOT FOUND]**

(2026-10-09, commit `81dcb4a`) Cloudinary or any object storage; multer or any upload middleware. (Still true in the working tree: no multer — uploads use `express.raw`; no image-processing library — format checks and metadata stripping are hand-written container parsers in `server/src/modules/media/imageInspection.ts`.) Also not used: image processing (sharp etc.); Elasticsearch/Atlas Search (MongoDB `$text` and regex only); maps (no MapLibre/Leaflet — see §13.4); WebSockets/push notifications; Redux/Zustand/React Query; Playwright/Cypress; GitHub Actions or any CI; Sentry/Datadog/Prometheus/OpenTelemetry; structured JSON logging; HTTP access-log middleware (morgan/pino-http); MongoDB transactions.

---

## 4. Complete Feature Inventory

### 4.1 Authentication and user management

| Feature | User workflow | Backend | Frontend | Tests | Status |
|---|---|---|---|---|---|
| **Registration** | Form → "check your college email" | `POST /api/auth/register` (`auth.routes.ts:26-31`): `registerRateLimiter` (5/h) → Zod `registerSchema` → `registerUser` (`auth.service.ts:34`). Duplicate email/username → 409. Role limited to `STUDENT`/`TEACHER` (`user.types.ts:29`). College domain enforced. | `pages/auth/RegisterPage` | `auth.test.ts` | Implemented **[CODE][TESTED]**; verified in production **[REPO-REPORT]** |
| **Email verification** | Click emailed link → `/verify-email?token=` | `POST /api/auth/verify-email`; token stored as SHA-256 hash, single-use, TTL index (`authToken.model.ts:34-38`) | `VerifyEmailPage` | `auth.test.ts`, `authEmail.test.ts` | Implemented; production **[REPO-REPORT]** |
| **Login / Remember me** | Email+password; optional persistent cookie | `POST /api/auth/login`: per-IP (10/15 min) **and** per-account (10/15 min) limiters (`auth.routes.ts:45-51`); unknown email and wrong password give the same error with equalised timing (`password.ts` `simulatePasswordVerification`); then checks verified → ACTIVE → teacher APPROVED (`auth.service.ts:146-185`) | `LoginPage`, `AuthProvider` confirms with `GET /api/auth/me` | `auth.test.ts`, `jwt.test.ts`, `password.test.ts` | Implemented |
| **Logout** | Menu → sign out | `POST /api/auth/logout` clears cookie | `UserMenu` | `auth.test.ts` | Implemented; JWT not revoked server-side |
| **Forgot / reset password** | Request link; set new password | `POST /api/auth/forgot-password` (5/h, identical response for unknown email), `POST /api/auth/reset-password` (10/h) | `ForgotPasswordPage`, `ResetPasswordPage` | `auth.test.ts`, `tokens.test.ts` | Implemented; **existing sessions survive a reset** |
| **Current user** | — | `GET /api/auth/me` (`auth.routes.ts:69`) | `AuthProvider` | ✔ | Implemented |
| **Teacher approval** | Teacher registers → PENDING → admin approves/rejects; rejected can be reconsidered | `PATCH /api/admin/users/:id/teacher-approval` (`userAdmin.service.ts:116-160`); APPROVED→REJECTED refused | `pages/admin/UsersPage` | `userAdmin.test.ts`, `UsersPage.test.tsx` | Implemented **[TESTED]**; **not verified in production** |
| **Reviewer grant/revoke** | Admin action | `PATCH /api/admin/users/:id/reviewer` | `UsersPage` | `userAdmin.test.ts` | Implemented; not verified in production. Working tree: revoking also ends publishing permission and withdraws the reviewer's pending schedules (§33.1.3) |
| **Reviewer publishing permission** | Admin grants/revokes in **Reviewer permissions** | `PATCH /api/admin/users/:id/publishing` | `UsersPage` (`PublishingPermission`) | `reviewerPublishing.test.ts`, `UsersPage.test.tsx` | **[WORKING-TREE]** (§33.1.2) |
| **Archive/restore account** | Admin action; archived user's session stops working at once | `PATCH /api/admin/users/:id/status`; `authenticate.ts:43` | `UsersPage` | `permissionMatrix.test.ts` | Implemented |
| **Self-service account deletion** | Documented in `docs/API.md` §8 | **No route** (`git grep account-deletion` → nothing) | — | — | **[NOT FOUND]** (flagged in `docs/TESTING.md` §4) |
| **Public profile** | `/u/:username` | `GET /api/users/:username` (`user.routes.ts:28`); old usernames resolve through `profile.usernameHistory` (`user.repository.ts:154`) | `ProfilePage`, `ContributionGraph` | `users.test.ts` | Implemented; **no rate limiter** on this route |
| **Profile edit / username change** | Settings page | `PATCH /api/me/profile` (20/15 min), `PATCH /api/me/username` (5/h) | `ProfileSettingsPage`, `suggestUsername.ts` | `users.test.ts`, `username.validation.test.ts` | Implemented |
| **User search** | Command palette / Explore | `GET /api/users/search` (public-read + search limiters) | `CommandPalette`, `UserResultCard` | `userSearch.test.ts` | Implemented; email never searchable |
| **Admin bootstrap** | One-time first-admin promotion | `POST /api/bootstrap/admin` — 404 unless production + both env vars; constant-time token compare; 5/h | — | `bootstrap.test.ts` (24 tests per docs) | Implemented; closed in production **[REPO-REPORT]** |
| **Dev role grant** | `npm run grant:role` | `server/src/scripts/grantRole.ts` (refuses production) | — | — | Implemented |

### 4.2 Article creation and editing

| Capability | Status | Evidence |
|---|---|---|
| Create / update / delete own draft | Implemented | `POST/PATCH/DELETE /api/articles[/:id]` (`article.routes.ts:51-58, 225-240`), `article-write` limiter 120/5 min; ownership enforced in service |
| Rich text (TipTap JSON) | Implemented | `ArticleEditor.tsx:32` sends `editor.getJSON()`; server re-validates against an allow-list (`tiptapContent.ts:45-68`; max 10,000 nodes, depth 30, 50,000 chars of text per node set) |
| Headings H1–H6, paragraphs, bullet/ordered lists, blockquote, horizontal rule, hard break | Implemented | Allow-list `tiptapContent.ts:45-60`; toolbar `EditorToolbar.tsx`; slash menu `slashCommands.ts` (H1–H3, paragraph, lists, quote, code block, divider) |
| Bold, italic, strike, inline code | Implemented (bold/italic in toolbar; others via keyboard/markdown shortcuts) | `ALLOWED_MARKS` `tiptapContent.ts:62-68` |
| **Underline** | **Defect (suspected)** — editor enables it (StarterKit v3 default, `Mod-u`), server rejects it | §22 finding S-1 |
| Code blocks | Implemented (plain `codeBlock` with optional `language` attr; **no syntax highlighting** library) | `tiptapContent.ts:54` |
| Links | Implemented; `http(s)` only, `rel="noopener noreferrer nofollow"` forced server-side | `tiptapContent.ts:115-126`, `EditorToolbar.tsx:95-114`, `editorExtensions.ts:26-31` |
| **Image upload** | `81dcb4a`: **not implemented**. Working tree: `POST /api/media/images` (§33.1.4) | `server/src/modules/media/*` **[WORKING-TREE]** |
| Image insertion | `81dcb4a`: no toolbar command — **but pasting or dropping HTML that contains `<img src="https://…">` creates an image node**, and the server accepts any `http(s)` `src`. That is how the two production images got there (§33.2). Working tree: toolbar **Insert image**, drag-and-drop and paste of image *files* upload first; pasted HTML images are still accepted (open decision, §33.3) | `editorExtensions.ts`, `articleImage.ts`, `tiptapContent.ts` |
| Image display | `image` nodes with `http(s)` `src` render (`allowBase64: false`); working tree adds a visible caption (`<figcaption>` from the `title` attribute); a lightbox exists (`reading/ImageLightbox.tsx`) | `tiptapContent.ts`, `articleImage.ts` |
| Tables, video, embeds, file attachments | **[NOT FOUND]** — not in the allow-list and no extensions installed | `client/package.json:23-31` |
| Categories | Implemented (seeded list; no admin CRUD API) | `category.seed.ts:16`, `GET /api/categories` |
| Tags | Implemented; users can create tags | `POST /api/tags` (`tag.routes.ts:17-22`), `usageCount` |
| Autosave | Implemented, debounced 1.5 s | `client/src/features/articles/useAutosave.ts:9` |
| Preview | Implemented (read-only `ArticleContent` rendering) | `features/articles/editor/ArticleContent.tsx` |
| Versioning | Implemented — `article_versions` collection, unique `(articleId, versionNumber)`; only `DRAFT`/`CHANGES_REQUESTED` versions are mutable | `articleVersion.model.ts:35`, `articleState.ts` `VERSION_EDITABLE_STATUSES` |
| Version comparison | Implemented (block diff) | `client/src/features/articles/VersionComparison.tsx`, `diffBlocks.ts` |
| Author dashboard | Implemented | `GET /api/me/articles`, `MyArticlesPage` |

**XSS posture of article rendering.** Content is never converted to an HTML string and injected: there is no `dangerouslySetInnerHTML`/`innerHTML` anywhere in `client/src` (verified by `grep`; comments in `ArticleContent.tsx:8`, `ArticlePage.tsx:63` state this intentionally). TipTap renders the validated JSON through ProseMirror's DOM serializer. **[CODE]**

### 4.3 Submission and review workflow

The server-side transition table is `server/src/modules/articles/articleState.ts:31-42`:

| From | Allowed to |
|---|---|
| `DRAFT` | `SUBMITTED` |
| `SUBMITTED` | `UNDER_REVIEW`, `DRAFT` (withdraw) |
| `UNDER_REVIEW` | `CHANGES_REQUESTED`, `REJECTED`, `APPROVED`, `DRAFT` (withdraw) |
| `CHANGES_REQUESTED` | `RESUBMITTED` |
| `RESUBMITTED` | `UNDER_REVIEW` |
| `REJECTED` | — (terminal) |
| `APPROVED` | `SCHEDULED`, `PUBLISHED` |
| `SCHEDULED` | `PUBLISHED`, `APPROVED` (cancel) |
| `PUBLISHED` | `UNPUBLISHED` |
| `UNPUBLISHED` | — (terminal) |

`assertTransition()` throws `409 ARTICLE_INVALID_STATE` for anything else. Each repository write also re-asserts the precondition **inside the update filter** (e.g. `claimArticle` `article.repository.ts:230-262`, `publishDueScheduled` `:459-485`, `cancelSchedule` `:517-539`), so a stale read cannot cause an invalid transition.

| Step | Actor | Endpoint | Guard |
|---|---|---|---|
| Submit | Author | `POST /api/articles/:id/submit` | `requireAuth`, ownership in service, status `DRAFT` or `CHANGES_REQUESTED` |
| Withdraw | Author | `POST /api/articles/:id/withdraw` | status `SUBMITTED`/`UNDER_REVIEW` |
| Queue | Reviewer/Admin | `GET /api/reviews/available`, `GET /api/reviews/my` | `requireRole('REVIEWER','ADMIN')` (`review.routes.ts:26-30`) |
| **Claim** | Reviewer/Admin | `POST /api/reviews/:articleId/claim` | One atomic `findOneAndUpdate`: claimable status **and** lock absent/expired **and** `authorId ≠ reviewer` (`article.repository.ts:230-262`). Lock = `REVIEW_LOCK_TIMEOUT_MINUTES` (default 30) |
| Release | Lock holder | `POST /api/reviews/:articleId/release` | scoped to reviewer |
| Decide | Lock holder | `POST /api/reviews/:articleId` (`submitReviewSchema`: decision, overall feedback, inline comments with `from/to/selectedText/errorType`) | `review-action` limiter 60/5 min. Working tree: each inline comment is checked against the exact text of the reviewed version and stored with surrounding context (§33.1.5) |
| Reassign / override | Admin | `POST /api/admin/reviews/:articleId/reassign` | audited (`REVIEW_CLAIM_REASSIGNED`, `REVIEW_LOCK_OVERRIDDEN`) |
| Revise | Author | `POST /api/articles/:id/versions` then submit → `RESUBMITTED` | old versions preserved |

Concurrency: "two reviewers claim simultaneously; exactly one succeeds" is tested against a real (in-memory) MongoDB (`reviews.test.ts`; `docs/TESTING.md` matrix). **[TESTED]**

### 4.4 Publishing

| Action | Endpoint | Role | Notes |
|---|---|---|---|
| Publish now | `POST /api/articles/:id/publish` | ADMIN (`81dcb4a`); working tree: ADMIN **or a REVIEWER with publishing permission**, never on their own article | `APPROVED`/`SCHEDULED` → `PUBLISHED`; audited (`publishedBy: ADMIN|REVIEWER`); invalidates discovery cache |
| Schedule | `POST /api/articles/:id/schedule` | as above | future time ≤ `PUBLISH_MAX_SCHEDULE_DAYS` (365) |
| Cancel schedule | `POST /api/articles/:id/schedule/cancel` | as above | conditional on `SCHEDULED` |
| Unpublish | `POST /api/articles/:id/unpublish` | ADMIN (or approved removal request) | `PUBLISHED` → `UNPUBLISHED`, slug and `publishedAt` retained |
| Feature nominate / decide | `PATCH /api/articles/:id/featured` | REVIEWER nominates; ADMIN decides | role-split resolved in service |
| Admin queue | `GET /api/admin/articles` | ADMIN | |
| Reviewer publishing queue | `GET /api/reviews/publishable` | ADMIN or permitted REVIEWER | **[WORKING-TREE]**; approved/scheduled rows only, no article bodies |

**Scheduler implementation.** Two mutually exclusive modes, chosen by `JOB_QUEUE_ENABLED` (`server/src/server.ts:96-100`):

- **Default (production today):** `startScheduler()` (`server/src/jobs/scheduler.ts`) — `setInterval` every `PUBLISH_SCHEDULER_INTERVAL_SECONDS` (60) **inside every API process**, with a per-process `running` guard against overlapping ticks.
- **Queue mode:** the worker registers a BullMQ job scheduler `publish-due-articles` (`server/src/jobs/workerRuntime.ts:155`); API processes do not poll.

Each tick calls `publishScheduledArticles()` (`server/src/jobs/publishScheduled.job.ts`): fetch ≤ 50 due articles (`BATCH_LIMIT`, line 24), then for each run the conditional update `{status: 'SCHEDULED', 'publication.scheduledAt' ≤ now} → PUBLISHED` (`article.repository.ts:459-485`).

**Working tree — authority re-check (§33.1.3).** Before that update the scheduler now re-reads the account in `publication.scheduledBy`: an administrator's schedule proceeds as before; a reviewer's proceeds only while they still hold publishing permission. Otherwise the schedule is cancelled (article back to `APPROVED`, audited with `cancelledByRole: SCHEDULER`), and the tick reports it as `cancelled`. The publish update also matches on `scheduledBy`, binding the check to the exact schedule.

**Can multiple instances execute the same job?** Yes, in default mode every replica polls. **Consequence:** none for correctness — the conditional update matches for exactly one caller, the others match nothing and count it as `skipped`; the audit record is written only by the winner (`publishing.service.ts:146-182`). This is idempotency through optimistic concurrency, not distributed locking. Cost: N replicas issue N identical queries per minute. Tested "including concurrently" per `docs/SCALABILITY.md` §8.4 and `articlePublishing.test.ts` (1,527 lines). **[CODE][TESTED]**

**Failure recovery.** A failing article stays `SCHEDULED` and is retried on the next tick; publication after downtime "catches up" (tested). Not atomic: if the process dies between the publish update and `recordAudit`, the article is published without an audit entry (`publishing.service.ts:150-170`) — low impact, documented here as debt.

**Free-tier caveat:** Render free instances sleep; scheduled publications due during sleep are delayed until the next wake (`docs/DEPLOYMENT.md` §12). Scheduled publishing has **not** been verified in production (`docs/PRODUCTION-READINESS.md:482`).

### 4.5 Social features

| Feature | Request → database → response | Concurrency safety | Status |
|---|---|---|---|
| Article like | `POST /api/articles/:id/like` (no body) → `requireAuth` → `engagement` limiter (600/5 min) → `toggleArticleLike` (`interaction.service.ts:53-66`): insert/delete in `article_likes` (unique `(articleId,userId)`) → if changed, `$inc engagement.likeCount ±1` → `{active, count}` | Unique index prevents duplicates; counter and interaction are two separate writes (no transaction) | Implemented |
| Repost | `POST /api/articles/:id/repost`, same pattern, `reposts` | same | Implemented |
| Bookmark / Saved | `POST /api/articles/:id/bookmark`; `GET /api/me/saved` (private) | unique index | Implemented |
| Comments, replies | `GET/POST /api/articles/:id/comments` (30/5 min), `parentCommentId` for replies | — | Implemented |
| Comment edit/delete | `PATCH/DELETE /api/comments/:id` — soft delete (`deleted`, `deletedAt`) | owner check in service | Implemented |
| Comment like | `POST /api/comments/:id/like`, `comment_likes` | unique index | Implemented |
| Report article/comment | `POST /api/articles/:id/report`, `POST /api/comments/:id/report` (20/h) | — | Implemented |
| Share | Client-only: copy link / Web Share API (`features/engagement/ShareMenu.tsx`, tested) | — | Implemented client-side; `engagement.shareCount` exists but **nothing increments it** (`article.repository.ts:752` comment) |
| Quote sharing | Select text in an article → share quote (`features/articles/reading/QuoteShare.tsx`, `useQuoteShare.ts`) | — | Implemented (client-only, tested) |
| Notifications | **[NOT FOUND]** (only UI toasts) | — | Absent (out of scope per `CLAUDE.md` §4) |
| Followers / activity feed | **[NOT FOUND]**; category following + personalized feed exist instead | — | Absent by design |

Counter drift (e.g. a crash between the two writes) is detectable by `reconcile-engagement` (worker only; measure-only unless `ENGAGEMENT_RECONCILE_APPLY=true`, `env.ts:131-137`).

### 4.6 Discovery and search

| Mechanism | Implementation | Status |
|---|---|---|
| Public article list | `GET /api/articles` — offset pagination, `limit ≤ 50`, sort `publishedAt` desc, index `{status, publication.publishedAt}` (`article.model.ts:123`) | Implemented |
| Explore + filters/sort | `GET /api/explore?category&tag&sort=latest|popular|discussed&page&limit` (`discovery.repository.ts` `exploreArticles`) | Implemented |
| Search | `GET /api/explore?q=` — `$text` on title (`article.model.ts:135`) + case-insensitive **unanchored regex** on user full name/username, category name, tag name (`discovery.repository.ts:68-88`); regex input escaped (`utils/searchQuery.ts`); `search` limiter 30/min | Implemented; regex parts cannot use B-tree indexes efficiently |
| Trending | Aggregation: `score = (views + likes + 2·comments + 3·reposts) / (1 + ageDays)` over a 14-day window, `$facet` for page + total (`discovery.repository.ts:190-270`) | Implemented; computed per request (or cached 30 s with Redis) |
| Featured | `GET /api/featured` (reviewer nomination + admin approval) | Implemented |
| Categories / category pages | `GET /api/categories`, `/categories/:slug` page | Implemented |
| Category following + personalized feed | `POST/DELETE /api/categories/:id/follow`, `GET /api/me/feed` (falls back to Latest) | Implemented (rule-based, no ML) |
| Related articles | `client/src/features/articles/RelatedArticles.tsx` | Implemented (client composition of existing endpoints) |
| Command palette (Ctrl/⌘+K) | `features/search/CommandPaletteProvider.tsx:33` | Implemented |
| Dedicated search engine | **[NOT FOUND]** | Absent |

### 4.7 Administration and analytics

| Feature | Endpoint(s) | Notes |
|---|---|---|
| User management | `GET /api/admin/users`, `PATCH …/teacher-approval`, `…/reviewer`, `…/status` | Admin accounts can never be changed there; ADMIN never assignable; audited; 120/15 min |
| Publishing queue | `GET /api/admin/articles` | |
| Review lock override | `POST /api/admin/reviews/:id/reassign` | audited |
| Reports moderation | `GET/PATCH /api/admin/reports[/:id]` — actions `DISMISS`, `DELETE_CONTENT` (comment tombstone), `WARN` (audited as `USER_WARNED`) | WARN/DELETE refused for article reports (`report.service.ts:236`) |
| Removal requests | Author `POST /api/articles/:id/removal-request`; admin `GET/PATCH /api/admin/removal-requests` | Unique partial index: one PENDING per article (`removalRequest.model.ts:53-56`) |
| Audit log | `GET /api/admin/audit-logs` (read-only; no write API) | `audit_logs` collection |
| Platform analytics | `GET /api/admin/analytics/overview`, `/articles` | aggregation over `articles` |
| Author analytics | `GET /api/me/analytics` | Only the owner sees view counts; DTOs never expose `viewStats` publicly (`article.dto.ts:191-224`) |
| View tracking | `POST /api/articles/:id/view` (120/min), dedup per identity per 24 h via unique `(articleId, identityKey, bucketStart)`; raw events expire after 90 days (TTL index, `articleViewEvent.model.ts:51-63`) | anonymous identity cookie `ccc_vid` (`analytics.constants.ts:46`; `docs/PRODUCTION-READINESS.md:287` calls it `ccc_view` — a documentation slip) |

Every `/api/admin/*` router mounts `requireAuth, requireRole('ADMIN')` at router level (`audit.routes.ts:19`, `report.routes.ts:18`, `removalRequest.routes.ts:17`, `userAdmin.routes.ts:22`, `publishing.routes.ts:16`, `review.routes.ts:73`) or per route (`analytics.routes.ts:24-36`). Permission enforcement is tested across roles in `permissionMatrix.test.ts`. **[TESTED]**

### 4.8 User interface and accessibility

| Capability | Evidence | Verified by |
|---|---|---|
| Responsive, mobile-first layout; mobile menu and bottom tab bar | `layouts/MobileMenu.tsx`, `MobileTabBar.tsx` | Code inspection only |
| Light / dark / system theme, persisted, no flash | `features/theme/ThemeProvider.tsx`, `public/theme-init.js` | `ThemeProvider.test.tsx` **[TESTED]** |
| Design tokens | `client/src/index.css` (`@theme`, 924 lines) | Code |
| Skeletons, empty, error, 403, 404 states | `components/ui/*`, `ForbiddenPage`, `NotFoundPage`, `RouteErrorBoundary` | Code |
| Skip link | `layouts/MainLayout.tsx:12` | Code |
| Reduced motion | `index.css:679` `@media (prefers-reduced-motion: reduce)` | Code |
| Keyboard shortcut search | Ctrl/⌘+K | Code |
| Reading tools: progress bar, reading preferences, table of contents, lightbox | `features/articles/reading/*` | `ReadingControls.test.tsx` |
| Toasts with dismiss labels | `components/ui/toast/ToastProvider.tsx` | Code |
| Route-level lazy loading with error boundary | `routes/AppRoutes.tsx:49-74`, `RouteErrorBoundary.tsx` | Build output **[VERIFIED-RUN]** |

The "23 routes checked at 320 px and 768 px" result in the audit request has **no script or report in the repository** — **[PREV-REPORTED]**. No automated accessibility tooling (axe, Lighthouse CI) is present.

### 4.9 Consolidated feature inventory

| Feature | Frontend location | Backend/API | Data model | Tests | Status |
|---|---|---|---|---|---|
| Registration/verification/login/logout/reset | `pages/auth/*`, `features/auth/*` | `/api/auth/*` | `users`, `auth_tokens` | `auth.test.ts`, `authEmail.test.ts`, `AuthProvider.test.tsx` | Implemented |
| Teacher approval / reviewer / archive | `pages/admin/UsersPage.tsx` | `/api/admin/users/*` | `users`, `audit_logs` | `userAdmin.test.ts`, `UsersPage.test.tsx` | Implemented, not prod-verified |
| Profiles, username history | `ProfilePage`, `pages/settings/*` | `/api/users/:username`, `/api/me/profile|username` | `users` | `users.test.ts` | Implemented |
| Account deletion | — | — | — | — | **Not implemented** |
| Article editor, drafts, autosave, versions | `pages/articles/WriteArticlePage.tsx`, `features/articles/*` | `/api/articles/*` | `articles`, `article_versions`, `tags` | `articles.test.ts`, `articleRevision.test.ts`, `tiptapContent.test.ts`, `WriteArticlePage.test.tsx` | Implemented |
| Image upload, insertion, cleanup | `features/media/*`, `editor/ImageInsertDialog.tsx`, `editor/articleImage.ts` | `/api/media/images` | `media` | `media.test.ts`, `ImageInsert.test.tsx` | **[WORKING-TREE]**; not deployed |
| Reviewer publishing permission | `UsersPage`, `ReviewerPublishingQueue.tsx` | `/api/admin/users/:id/publishing`, `/api/reviews/publishable`, publish/schedule routes | `users.publishing`, `audit_logs` | `reviewerPublishing.test.ts`, `UsersPage.test.tsx` | **[WORKING-TREE]** |
| Inline review annotations | `features/reviews/annotations/*`, `ReviewArticlePage`, `WriteArticlePage` | `POST /api/reviews/:articleId` | `reviews.inlineComments` | `inlineAnnotations.test.ts`, `anchoring.test.ts`, `annotationHighlights.test.ts`, `useReviewDraft.test.ts` | **[WORKING-TREE]** |
| Policy pages | `pages/policies/*` | — | — | build + browser check | **[WORKING-TREE]**; drafts pending legal review |
| Article page metadata | `hooks/usePageMetadata.ts`, `reading/articleMetadata.ts` | — | — | `articleMetadata.test.ts` | **[WORKING-TREE]**; client-side only (§33.1.7) |
| Submission/withdraw | `MyArticlesPage` | `/api/articles/:id/submit|withdraw` | `articles` | `articleWorkflow.test.ts`, `articleState.test.ts` | Implemented |
| Review queue/claim/decision/reassign | `pages/reviews/*`, `features/reviews/*` | `/api/reviews/*`, `/api/admin/reviews/*` | `articles.review`, `reviews` | `reviews.test.ts`, `indexPlan.test.ts` | Implemented |
| Publish/schedule/unpublish/featured | `pages/admin/PublishingPage.tsx`, `ScheduleDialog` | `/api/articles/:id/publish|schedule|unpublish|featured` | `articles.publication`, `articles.featured` | `articlePublishing.test.ts`, `publishScheduled.job.test.ts` | Implemented |
| Likes/reposts/bookmarks | `features/engagement/*` | `/api/articles/:id/like|repost|bookmark` | 4 interaction collections | `interactions.test.ts` | Implemented |
| Comments/replies/comment likes | `features/comments/*` | `/api/articles/:id/comments`, `/api/comments/*` | `comments`, `comment_likes` | `comments.test.ts` | Implemented |
| Reports/moderation/removal requests | `features/moderation/*`, `ReportDialog` | `/api/admin/reports|removal-requests` | `reports`, `removal_requests` | `reports.test.ts`, `reportModeration.test.ts`, `removalRequests.test.ts` | Implemented |
| Share, quote share | `ShareMenu.tsx`, `QuoteShare.tsx` | — | — | `ShareMenu.test.tsx`, `useQuoteShare.test.tsx` | Implemented (client) |
| Explore/search/trending/featured/feed | `pages/discovery/*`, `features/discovery/*` | `/api/explore|trending|featured`, `/api/me/feed` | `articles`, `category_follows` | `discovery.test.ts`, `search.test.ts`, `trending.test.ts`, `feed.test.ts`, `discovery.cache.test.ts` | Implemented |
| View tracking/analytics | `features/analytics/*`, `pages/analytics/*`, `pages/admin/AnalyticsPage` | `/api/articles/:id/view`, `/api/me/analytics`, `/api/admin/analytics/*` | `article_view_events`, `articles.viewStats` | `view.test.ts`, `authorAnalytics.test.ts`, `adminAnalytics.test.ts`, `analyticsPrivacy.test.ts`, `retention.test.ts` | Implemented |
| Audit log | `features/moderation/AuditLogTab.tsx` | `/api/admin/audit-logs` | `audit_logs` | `auditLog.test.ts` | Implemented |
| Health/readiness/liveness | `hooks/useApiHealth.ts` | `/api/health`, `/health/live`, `/ready` | — | `health` tests, `gracefulShutdown.test.ts` | Implemented |
| Theme, command palette, reading tools | `features/theme`, `features/search`, `features/articles/reading` | — | — | client tests | Implemented |

---

## 5. System Architecture

### 5.1 High-level architecture (components that exist)

```mermaid
flowchart LR
  subgraph Browser
    SPA["React 19 SPA<br/>(Vite build)"]
  end
  subgraph Vercel["Vercel (production)"]
    Static["Static assets<br/>client/dist"]
    Rewrite["/api/* rewrite<br/>client/vercel.json"]
  end
  subgraph Render["Render free tier (production)"]
    API["Express 5 API<br/>server/src/server.ts<br/>+ in-process scheduler"]
  end
  Atlas[("MongoDB Atlas<br/>ccc_prod<br/>(media: references only)")]
  SMTP["Brevo SMTP"]
  Redis[("Redis 7<br/>OPTIONAL — not in production")]
  Worker["BullMQ worker<br/>server/src/worker.ts<br/>OPTIONAL — not in production"]
  Cloud[("Cloudinary<br/>image bytes + CDN<br/>WORKING TREE — not configured")]
  Hotlink[("Third-party image hosts<br/>(hotlinked by pasted HTML)")]

  SPA -->|HTTPS| Static
  SPA -->|"fetch /api (credentials: include)"| Rewrite
  Rewrite -->|HTTPS| API
  API -->|Mongoose| Atlas
  API -->|"nodemailer (inline email)"| SMTP
  API -.->|"rate limits, cache, enqueue"| Redis
  Worker -.-> Redis
  Worker -.-> Atlas
  Worker -.-> SMTP
  API -.->|"signed upload / destroy"| Cloud
  SPA -.->|"&lt;img src=/api/media/images/:id&gt;"| Rewrite
  API -.->|"302 to signed CDN URL (permitted viewers)"| Cloud
  SPA -->|"&lt;img&gt; in two published articles today"| Hotlink
```

Dashed edges are implemented in code but disabled in (or absent from) the production configuration. The solid edge to third-party image hosts is what production does today (§33.2).

### 5.2 Request lifecycle

Middleware order is fixed in `server/src/app.ts:16-101`:

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (React)
  participant V as Vercel rewrite
  participant E as Express app
  participant M as Route middleware
  participant S as Controller → Service
  participant R as Repository (Mongoose)
  participant C as Redis (optional)
  participant D as MongoDB

  B->>V: fetch('/api/articles/:id/like', {credentials:'include'})
  V->>E: proxied request (cookie forwarded)
  Note over E: requestId → helmet headers → CORS (single origin)<br/>→ express.json (1 MB) → cookieParser → verifyOrigin (non-GET)<br/>→ apiResponsePolicy (no-store)
  E->>M: /api router → requireAuth
  M->>D: findById(jwt.sub) — every authenticated request
  D-->>M: user (ACTIVE + emailVerified?)
  M->>C: rate-limit INCR (falls back to in-memory)
  M->>S: validateBody (Zod) → controller
  S->>R: business rules, ownership, state checks
  R->>D: atomic conditional update / query
  D-->>R: document
  S->>C: cache invalidate (writes that change lists)
  S-->>B: success envelope with data, or error envelope with code, message, fields
  Note over E: errors → errorHandler → standard envelope,<br/>generic INTERNAL_ERROR for unknown errors
```

### 5.3 Authentication flow

```mermaid
sequenceDiagram
  autonumber
  participant U as User
  participant FE as SPA
  participant API as API
  participant DB as MongoDB
  participant MAIL as SMTP / worker

  U->>FE: Register (college email, role STUDENT|TEACHER)
  FE->>API: POST /api/auth/register
  API->>API: rate limit 5/h, Zod strict schema, domain allow-list
  API->>DB: insert user (argon2id hash, emailVerified=false,<br/>teacherApprovalStatus=PENDING for teachers)
  alt JOB_QUEUE_ENABLED=false (production)
    API->>DB: store SHA-256(token), TTL 24 h
    API->>MAIL: send verification link inline
  else queue enabled
    API->>MAIL: enqueue {userId, kind} (worker issues token)
  end
  API-->>FE: 201 "check your college email"
  U->>FE: open /verify-email?token=…
  FE->>API: POST /api/auth/verify-email
  API->>DB: atomic consume token, emailVerified=true
  U->>FE: Login
  FE->>API: POST /api/auth/login
  API->>DB: find by email, then argon2 verify (dummy verify if unknown)
  API->>API: verified? ACTIVE? teacher APPROVED?
  API-->>FE: Set-Cookie ccc_session=JWT(HS256, sub=userId)<br/>HttpOnly, SameSite=Lax, Secure in prod
  FE->>API: GET /api/auth/me
  API->>DB: reload user (role/status always fresh)
  API-->>FE: user DTO (no email hash/password)
  FE->>API: protected request
  API->>API: requireAuth → requireRole(...) → service ownership checks
```

### 5.4 Content lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT: author creates
  DRAFT --> SUBMITTED: submit (author)
  SUBMITTED --> UNDER_REVIEW: atomic claim (reviewer)
  SUBMITTED --> DRAFT: withdraw (author)
  UNDER_REVIEW --> DRAFT: withdraw (author)
  UNDER_REVIEW --> CHANGES_REQUESTED: REQUEST_CHANGES
  UNDER_REVIEW --> REJECTED: REJECT
  UNDER_REVIEW --> APPROVED: APPROVE
  CHANGES_REQUESTED --> RESUBMITTED: new version + resubmit
  RESUBMITTED --> UNDER_REVIEW: claim
  APPROVED --> PUBLISHED: publish now (admin, or reviewer with permission)
  APPROVED --> SCHEDULED: schedule (admin, or reviewer with permission)
  SCHEDULED --> APPROVED: cancel (same) / scheduler or revocation withdraws a reviewer's schedule
  SCHEDULED --> PUBLISHED: scheduler tick when due and the scheduling account is still authorized
  PUBLISHED --> UNPUBLISHED: unpublish (admin) / approved removal request
  REJECTED --> [*]
  UNPUBLISHED --> [*]
```

Note: an `UNDER_REVIEW` article whose lock expired or was released stays `UNDER_REVIEW` and re-enters the queue (`article.repository.ts:201-207`). The "reviewer with permission" edges and the withdrawal edge exist in the working tree only (§33.1.2–3); the state set and transition table are unchanged.

### 5.5 Deployment architecture (as documented on 2026-09-26)

```mermaid
flowchart TB
  User["Browser"] -->|HTTPS| VE["Vercel edge<br/>corecodingcommittee.vercel.app"]
  VE -->|"static SPA"| User
  VE -->|"/api/* rewrite (no caching)"| CF["Cloudflare (Render edge)"]
  CF --> RR["Render routing layer"]
  RR --> C1["ONE Docker container<br/>node:22-alpine, USER node<br/>Express API + in-process scheduler<br/>trust proxy = 1"]
  C1 --> AT[("MongoDB Atlas free tier<br/>ccc_prod")]
  C1 -->|"SMTP :2525"| BR["Brevo"]
```

No Redis, worker, load balancer, replica, CDN cache for API responses, custom domain, or database replica is part of the documented production deployment.

### 5.6 Local scale rehearsal (configured, not production)

```mermaid
flowchart LR
  Client["curl / browser :5000"] --> LB["nginx lb<br/>docker/api-loadbalancer.nginx.conf"]
  LB --> A1["api replica 1"]
  LB --> A2["api replica 2"]
  A1 --> RD[("redis:7-alpine<br/>AOF, 128 MB, noeviction")]
  A2 --> RD
  W["worker<br/>node dist/worker.js"] --> RD
  A1 --> MDB[("MongoDB from server/.env")]
  A2 --> MDB
  W --> MDB
```

Defined in `docker-compose.scale.yml:89-210` (`deploy.replicas: 2`, line 108-109).

### 5.7 Proposed Future Architecture **[PROPOSED — not implemented]**

```mermaid
flowchart LR
  U["Users"] --> CDN["CDN / WAF<br/>(edge rate limits)"]
  CDN --> FE["Static SPA"]
  CDN --> LB["Platform load balancer"]
  LB --> API1["API 1"]
  LB --> API2["API 2..N<br/>(autoscaled)"]
  API1 & API2 --> MR[("Managed Redis<br/>TLS, persistence, failover")]
  API1 & API2 --> ATL[("Atlas dedicated tier<br/>replica set + backups")]
  WK["Worker service ×2"] --> MR
  WK --> ATL
  API1 & API2 & WK --> OBS["Logs + metrics + alerts<br/>(e.g. OpenTelemetry)"]
  API1 & API2 --> OBJ["Object storage + image CDN<br/>(Cloudinary — implemented in the working tree, §33)"]
```

### 5.8 Image upload and delivery **[WORKING-TREE]**

```mermaid
sequenceDiagram
  autonumber
  participant A as Author (editor)
  participant FE as SPA — ImageInsertDialog
  participant API as POST /api/media/images
  participant ST as Storage (Cloudinary in prod / local disk in dev)
  participant DB as MongoDB (media)
  participant R as Reader

  A->>FE: Insert image (button, drop or paste a file)
  FE->>FE: preview, alt text (or "decorative"), caption
  FE->>API: raw body, Content-Type image/jpeg|png|webp, ?ext=
  Note over API: verifyOrigin → requireAuth → media-upload limiter (40/h per user)<br/>→ express.raw (type + size cap) → controller
  API->>API: bytes decide the type (magic + container parse), dimensions/pixels capped,<br/>EXIF/XMP/IPTC/text stripped (JPEG orientation kept), random UUID key
  API->>ST: put (Cloudinary: signed REST upload, overwrite=false)
  ST-->>API: public id + signed delivery URL (authenticated asset)
  API->>DB: insert media {ownerId, storage, key, url=<base>/images/<id>, deliveryUrl, deliveryType, type, size, dimensions}
  alt record insert fails
    API->>ST: remove the just-stored file
  end
  API-->>FE: 201 {image: {id, url, mimeType, width, height, bytes}}
  FE->>FE: insert image node at the cursor (src, alt, title=caption)
  FE->>DB: autosave via PATCH /api/articles/:id (version content holds only <base>/images/<id>)
  Note over DB: assertImageSourcesAllowed (own or already-public uploads only),<br/>then markImagesReferenced → media.articleIds += article, lastReferencedAt = now
  R->>API: GET /api/media/images/:id (cookie if signed in)
  API->>DB: media + its articles' status/author/reviewer
  alt published, or viewer may see the draft
    API-->>R: 302 → signed res.cloudinary.com URL (dev: streamed file)
    R->>ST: fetch from the CDN
  else
    API-->>R: 404
  end
```

Storage selection (`server/src/config/env.ts` `mediaStorageMode()`): `MEDIA_STORAGE` if set, else `local` outside production and `none` in production. Production refuses to start with `local`; `cloudinary` refuses to start without its three credentials; `none` answers uploads with `503 MEDIA_UPLOADS_DISABLED`.

### 5.9 Publishing authorization **[WORKING-TREE]**

```mermaid
flowchart TD
  Req["POST /api/articles/:id/publish | schedule | schedule/cancel"] --> Auth{"requireAuth<br/>(user re-read from DB)"}
  Auth -- no session --> R401["401"]
  Auth --> Perm{"requirePublishingPermission<br/>ADMIN, or REVIEWER with publishing.canPublish<br/>(account ACTIVE + verified)"}
  Perm -- no --> R403["403"]
  Perm --> Svc{"service: assertMayPublish<br/>(re-check) and not the actor's own article<br/>(admins exempt)"}
  Svc -- own article --> R403b["403"]
  Svc --> State{"article state allows it?<br/>publish: APPROVED/SCHEDULED<br/>schedule: APPROVED/SCHEDULED<br/>cancel: SCHEDULED"}
  State -- no --> R409["409"]
  State --> Write["single conditional update<br/>(status precondition in the filter)"] --> Audit["audit entry with actor role"]
  Unpub["POST /api/articles/:id/unpublish"] --> AdminOnly{"requireRole ADMIN"} -- reviewer --> R403c["403"]
```

Granting, revoking and scheduler behaviour on revocation are described in §33.1.2–3.


---

## 6. API and Request Lifecycle

### 6.1 API style and envelope

REST over JSON under `/api` (`server/src/app.ts:88`, `server/src/routes/index.ts`). Every response uses one envelope (`server/src/utils/apiResponse.ts`):

```json
{ "success": true,  "data": {} }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "fields": { "email": "…" } } }
```

The client's `request()` (`client/src/services/apiClient.ts:29-80`) always sends `credentials: 'include'` (line 44), JSON-encodes bodies, converts network failures into `NETWORK_ERROR`, and throws `ApiRequestError(code, message, status, fields)` so pages can render field errors and 401/403/404 states. **There is no client-side request timeout or retry** — a hung request waits for the browser's default.

### 6.2 Global middleware chain (`server/src/app.ts`)

| # | Middleware | Line | Purpose | Failure result |
|---|---|---|---|---|
| 0 | `x-powered-by` off, `query parser: simple`, `trust proxy 1` (production only) | 20, 31, 35 | No framework fingerprint; `?a[$ne]=x` stays a string (anti-NoSQL-injection) | — |
| 1 | `requestId` | 39 | Accept a safe incoming `X-Request-Id` (8–128 chars) or generate a UUID; echo it | — |
| 2 | `securityHeaders` (helmet) | 41 | CSP `default-src 'none'`, `frame-ancestors 'none'`, HSTS 2 years (prod), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CORP `same-site` | — |
| 3 | `cors` | 57-71 | Exactly one origin (`CLIENT_URL`), credentials, only `Content-Type`/`Accept` headers, preflight cache 600 s | No CORS headers for other origins |
| 4 | `express.json({ limit: '1mb' })` | 79 | JSON only (no urlencoded parser on purpose). Working tree: `POST /api/media/images` adds a route-level `express.raw` for the three image types, after authentication and its limiter, capped at `MEDIA_MAX_IMAGE_BYTES` | 413 / 400 via `errorHandler`; 413 `MEDIA_TOO_LARGE` for images |
| 5 | `cookieParser` | 82 | Read `ccc_session` | — |
| 6 | `verifyOrigin` | 85 | CSRF check on non-GET/HEAD/OPTIONS: `Origin` (or `Referer`) must equal `CLIENT_URL`; otherwise `Sec-Fetch-Site` must be `same-origin`/`none` | 403 |
| 7 | `apiResponsePolicy` | 88 | `Cache-Control: no-store`, `Permissions-Policy` | — |
| 8 | Feature routers | 88 | Per route: limiter → auth → role → `validateBody` → controller | 401/403/429/400/404/409 |
| 9 | `/health`, `/ready` aliases | 92-96 | Probes | 503 when unhealthy |
| 10 | `notFound`, `errorHandler` | 98-99 | Standard 404; `ApiError` → its status; unknown → 500 `INTERNAL_ERROR`, stack logged only outside production | — |

Requests with **no** `Origin`, `Referer` or `Sec-Fetch-Site` (curl, server-to-server) pass `verifyOrigin` (`server/src/middleware/verifyOrigin.ts:93-100`). That is deliberate — such clients cannot ride a victim's cookie — but CSRF protection therefore relies on browsers sending these headers, plus `SameSite=Lax`.

There is **no HTTP access-log middleware**: successful requests are not logged at all; only errors (≥ 500 at `error`, others at `debug`), rate-limit hits and CSRF blocks produce log lines.

### 6.3 Endpoint inventory (verified from the route files)

| Area | Method + path | Auth | Rate limiter |
|---|---|---|---|
| Health | `GET /api/health`, `/api/health/live`, `/api/health/ready`, `/health`, `/health/live`, `/health/ready`, `/ready` | public | none |
| Auth | `POST /api/auth/register`, `/verify-email`, `/login`, `/logout`, `/forgot-password`, `/reset-password`; `GET /api/auth/me` | mixed | register 5/h; token 10/h; login 10/15 min per IP **and** per account; reset 5/h; logout/me none |
| Bootstrap | `POST /api/bootstrap/admin` | session + token, production only | 5/h per account |
| Users | `GET /api/users/search`; `GET /api/users/:username` | public | search: public-read + search; **profile: none** |
| Me | `PATCH /api/me/profile`, `/api/me/username`; `GET /api/me/articles`, `/saved`, `/followed-categories`, `/feed`, `/analytics` | required | profile 20/15 min; username 5/h; GETs none |
| Articles (read) | `GET /api/articles`, `GET /api/articles/:slug` | optional | public-read 120/min |
| Articles (write) | `POST /api/articles`; `PATCH`/`DELETE /api/articles/:id`; `POST /api/articles/:id/versions`, `/submit`, `/withdraw`; `GET /api/articles/:id/versions` | required (owner) | article-write 120/5 min (GET versions: none) |
| Publishing | `POST /api/articles/:id/publish`, `/schedule`, `/schedule/cancel`, `/unpublish` | ADMIN (`81dcb4a`). Working tree: publish/schedule/cancel also a REVIEWER with publishing permission (not own article); unpublish ADMIN only | publishing-action 60/15 min |
| Media **[WORKING-TREE]** | `POST /api/media/images`; `GET /api/media/images/:id` (access-checked; 302 to the CDN or streamed in development) | upload: required; image: optional (public once published) | media-upload 40/h per account; media-read 600/min |
| Featured | `PATCH /api/articles/:id/featured` | REVIEWER or ADMIN | publishing-action |
| Engagement | `POST /api/articles/:id/like`, `/repost`, `/bookmark`; `POST /api/comments/:id/like` | required | engagement 600/5 min |
| Comments | `GET`/`POST /api/articles/:id/comments`; `PATCH`/`DELETE /api/comments/:id` | GET optional | public-read / comment 30/5 min |
| Reports, removal | `POST /api/articles/:id/report`, `/removal-request`; `POST /api/comments/:id/report` | required | report 20/h |
| Views | `POST /api/articles/:id/view` | optional | view 120/min |
| Categories, tags | `GET /api/categories`, `GET /api/tags`; `POST`/`DELETE /api/categories/:id/follow`; `POST /api/tags` | GET public | **GETs: none**; follow: none; tag create: article-write |
| Discovery | `GET /api/explore`, `/api/trending`, `/api/featured` | optional | public-read (+ search when `q` is present) |
| Reviews | `GET /api/reviews/available`, `/my`, `/nominations`, `/publishable` (working tree: ADMIN or permitted REVIEWER), `/:articleId`; `POST /api/reviews/:articleId/claim`, `/release`, `/:articleId` | REVIEWER/ADMIN (`GET /:articleId`: any signed-in user reaches it, but the service allows only the author, the assigned reviewer or an admin — `review.service.ts:328-345`) | review-action 60/5 min on writes |
| Admin | `/api/admin/reviews/:articleId/reassign`, `/admin/articles`, `/admin/analytics/overview|articles`, `/admin/reports[/:id]`, `/admin/removal-requests[/:id]`, `/admin/audit-logs`, `/admin/users[/:id/…]` (working tree adds `PATCH /admin/users/:id/publishing`) | ADMIN | moderation-action 60/15 min; admin-user-management 120/15 min; review-action on reassign; public-read on analytics; `/admin/articles` none |

---

## 7. Authentication and Authorization

### 7.1 Mechanism

| Element | Implementation | Evidence |
|---|---|---|
| Password hashing | Argon2id, memory 19 MiB, t=2, p=1 (OWASP minimum) | `server/src/utils/password.ts:15-20` |
| Enumeration resistance at login | Dummy-hash verification when the email is unknown; identical `invalidCredentials()` error | `password.ts` `simulatePasswordVerification`; `auth.service.ts:146-158` |
| Session token | JWT HS256, issuer `ccc`, `sub` = user id, `kind` = `session`/`remember`; `algorithms: ['HS256']` pinned on verify (rejects `alg: none`) | `server/src/utils/jwt.ts:13-56` |
| Session lifetime | 15 min (`ACCESS_TOKEN_TTL_MINUTES`) browser-session cookie, or 30 days (`REMEMBER_ME_TTL_DAYS`) persistent cookie; **no refresh/renewal** | `env.ts:152-153`, `utils/cookies.ts` |
| Cookie | `ccc_session`, `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/` | `server/src/utils/cookies.ts:12-22` |
| Per-request user load | `requireAuth`/`optionalAuth` verify the JWT, `findById`, require `ACTIVE` and `emailVerified`; clears a stale cookie | `server/src/middleware/authenticate.ts:32-62` |
| Role checks | `requireRole(...roles)` → 403 without naming the required role | `server/src/middleware/authorize.ts:16-31` |
| Capability checks **[WORKING-TREE]** | `requirePublishingPermission` → `hasPublishingPermission(user)`: ADMIN, or REVIEWER with `publishing.canPublish`, account ACTIVE and verified; the flag is ignored on any other role | `server/src/middleware/authorize.ts`, `server/src/modules/users/permissions.ts` |
| Ownership | In services (author-only editing/withdrawal/removal requests; reviewer cannot claim own article) | `article.service.ts`; `article.repository.ts:243` |
| Email/reset tokens | Random, stored as SHA-256 hash, single-use (atomic consume), TTL-indexed | `authToken.model.ts:34-38`, `utils/tokens.ts` |
| Production guards | Placeholder `JWT_SECRET` refused; `CLIENT_URL` must be `https`; `MAIL_TRANSPORT=file` refused; loopback `MONGODB_URI` refused | `server/src/config/env.ts:251-332` |

### 7.2 Why "stateless" still hits the database

The JWT only proves identity. Role and status are **re-read on every authenticated request** (`authenticate.ts:39`). Benefit: role changes and archival take effect immediately and there is no session store, which is what makes API instances interchangeable behind a load balancer. Cost: one indexed `_id` lookup per authenticated request (not cached).

### 7.3 Role matrix (server-enforced)

| Action | Public | Student/Teacher | Reviewer | Admin |
|---|---|---|---|---|
| Read published articles, profiles, discovery | ✔ | ✔ | ✔ | ✔ |
| Write/submit own articles, comment, like, report | — | ✔ | ✔ | ✔ |
| Review queue, claim, decide, nominate featured | — | — | ✔ (not own article) | ✔ |
| Publish, schedule, cancel schedule | — | — | Working tree: only with an admin's grant, never own article | ✔ |
| Unpublish, approve featured, grant/revoke publishing permission | — | — | — | ✔ |
| Moderation, analytics, audit log, user management | — | — | — | ✔ |

Teachers can only sign in after approval (`auth.service.ts:172-185`). Reviewer is never self-registrable; ADMIN is never assignable through the API.

### 7.4 Known limitations

- Logout clears the cookie but cannot revoke a copied JWT before expiry (up to 30 days for Remember Me).
- Password reset does not invalidate existing sessions (no token-version field) — acknowledged in `docs/PRODUCTION-READINESS.md:548`.
- 15-minute non-renewing sessions can expire during a long editing session (autosave would then receive 401).
- Registration answers 409 for an existing email (`auth.service.ts:40`) — a common but real enumeration signal, rate-limited to 5/h per (shared) IP bucket.

---

## 8. Database Architecture

### 8.1 Collection inventory (from `server/src/modules/*/*.model.ts`)

| Collection | Key fields (type/default) | Enums | Indexes | Notes |
|---|---|---|---|---|
| `users` | `email` (unique), `passwordHash` (`select: false`), `role`, `accountStatus`=ACTIVE, `teacherApprovalStatus`=NOT_APPLICABLE, `emailVerified`=false, `profile{fullName, username, usernameHistory[], collegeId, department, year, bio ≤ 500, socialLinks (Map), profilePhoto}`, `followedCategories[]`, `lastLoginAt`, `archivedAt`, timestamps; working tree: `publishing{canPublish=false, grantedBy, grantedAt}` | role `STUDENT/TEACHER/REVIEWER/ADMIN`; status `ACTIVE/ARCHIVED`; teacher `NOT_APPLICABLE/PENDING/APPROVED/REJECTED` | `{email}` unique, `{profile.username}` unique, `{role}`, `{accountStatus}` (`user.model.ts:95-98`) | Archival is a soft state; content retained |
| `auth_tokens` | `userId`, `type`, `tokenHash`, `expiresAt`, `usedAt` | verification / password reset | `{tokenHash, type}`, `{userId, type}`, TTL `{expiresAt}` | Auto-expiry |
| `articles` | `authorId`, `title ≤ 200`, `slug` (unique), `currentVersionId`, `categoryId`, `tagIds[]`, `status`=DRAFT, `review{reviewerId, claimedAt, lockExpiresAt, lastReviewId}`, `publication{scheduledAt, publishedAt, unpublishedAt, scheduledBy}`, `featured{isFeatured, featuredAt, featuredBy, nominationStatus, nominatedBy, nominatedAt}`, `engagement{likeCount, commentCount, repostCount, shareCount}` (min 0), `viewStats{totalViews}`, `removal{removalRequested, removalRequestId}`, timestamps | 10 statuses; nomination `NONE/PENDING/APPROVED/DECLINED` | 15 indexes incl. text index on `title` (`article.model.ts:98-141`) | Denormalised counters |
| `article_versions` | `articleId`, `versionNumber ≥ 1`, `title`, `content` (Mixed — TipTap JSON), `categoryId`, `tagIds`, `createdBy` | — | `{articleId, versionNumber}` unique | Full history preserved |
| `reviews` | `articleId`, `articleVersionId`, `reviewerId`, `decision`, `overallFeedback ≤ 10,000`, `inlineComments[{from, to, selectedText ≤ 2000, comment ≤ 2000, errorType}]`; working tree adds `quotePrefix`/`quoteSuffix` (≤ 64, server-derived) per inline comment | `REQUEST_CHANGES/REJECT/APPROVE`; `GRAMMAR/FACTUAL/FORMATTING/CONTENT/CLARITY/OTHER` | `{articleId, createdAt:-1}`, `{reviewerId, createdAt:-1}` | |
| `comments` | `articleId`, `authorId`, `parentCommentId`, `content ≤ 2000`, `edited`, `editedAt`, `likeCount`, `deleted`, `deletedAt` | — | `{articleId, createdAt}`, `{articleId, parentCommentId, createdAt}` | Soft delete (tombstone) |
| `article_likes`, `comment_likes`, `reposts`, `bookmarks` | `<target>Id`, `userId`, `createdAt` | — | unique `{target, userId}`; reposts and bookmarks also `{userId, createdAt:-1}` | Uniqueness is the concurrency guarantee |
| `categories` | `name` (unique), `slug` (unique), `description`, `displayOrder`, `isActive` | — | + `{isActive, displayOrder}` | Seeded at boot (`category.seed.ts`); no admin CRUD API |
| `category_follows` | `userId`, `categoryId` | — | unique pair; `{userId, createdAt:-1}` | |
| `tags` | `name`, `normalizedName` (unique), `slug` (unique), `usageCount`, `createdBy` | — | + `{usageCount:-1}` | |
| `reports` | `reporterId`, `targetType`, `targetId`, `reason`, `status`=OPEN, `adminAction`, `resolvedBy`, `resolvedAt` | target `ARTICLE/COMMENT`; reason `SPAM/INAPPROPRIATE/COPYRIGHT/FALSE_INFORMATION/OTHER`; status `OPEN/DISMISSED/ACTION_TAKEN` | `{status, createdAt:-1}`, `{reporterId, targetType, targetId, status}` | No unique index by design |
| `removal_requests` | `articleId`, `requesterId`, `reason`, `status`=PENDING, `adminId`, `adminComment`, `resolvedAt` | `PENDING/APPROVED/REJECTED` | unique partial `{articleId}` where `status: PENDING`; `{status, createdAt:-1}` | |
| `audit_logs` | `actorId`, `action`, `targetType`, `targetId`, `metadata` (Mixed), `createdAt` | ~20 actions (`auditLog.model.ts:20-58`) | `{targetType, targetId, createdAt:-1}`, `{actorId, createdAt:-1}` | Append-only (no write/delete API) |
| `article_view_events` | `articleId`, `viewerUserId`, `anonymousVisitorKey`, `sessionKey`, `identityKey`, `bucketStart`, `timestamp` | — | unique `{articleId, identityKey, bucketStart}`; `{articleId, timestamp:-1}`; **TTL 90 days** (`articleViewEvent.model.ts:51-63`) | Data-retention mechanism |
| `media` **[WORKING-TREE]** | `ownerId`, `storage`, `key` (provider id), `url`, `mimeType`, `bytes`, `width`, `height`, `lastReferencedAt`, `deletingAt`, `deleteAttempts`, `lastDeleteAttemptAt`, `lastDeleteError`, `createdAt` | storage `local/cloudinary`; type `image/jpeg/png/webp` | `{url}` unique, `{ownerId, createdAt:-1}`, `{storage, createdAt}` | References only — never image bytes. Empty in production (no upload code deployed) |

### 8.2 Relationships

```mermaid
erDiagram
  USERS ||--o{ ARTICLES : authors
  USERS ||--o{ AUTH_TOKENS : has
  ARTICLES ||--|{ ARTICLE_VERSIONS : versions
  CATEGORIES ||--o{ ARTICLES : classifies
  TAGS }o--o{ ARTICLES : tags
  ARTICLES ||--o{ REVIEWS : receives
  ARTICLE_VERSIONS ||--o{ REVIEWS : reviewed_version
  USERS ||--o{ REVIEWS : writes
  ARTICLES ||--o{ COMMENTS : has
  COMMENTS ||--o{ COMMENTS : replies
  USERS ||--o{ ARTICLE_LIKES : gives
  ARTICLES ||--o{ ARTICLE_LIKES : receives
  COMMENTS ||--o{ COMMENT_LIKES : receives
  ARTICLES ||--o{ REPOSTS : receives
  ARTICLES ||--o{ BOOKMARKS : receives
  USERS ||--o{ CATEGORY_FOLLOWS : follows
  CATEGORIES ||--o{ CATEGORY_FOLLOWS : followed_by
  USERS ||--o{ REPORTS : files
  ARTICLES ||--o{ REMOVAL_REQUESTS : requested_for
  ARTICLES ||--o{ ARTICLE_VIEW_EVENTS : viewed
  USERS ||--o{ AUDIT_LOGS : acts
  USERS ||--o{ MEDIA : uploads
  ARTICLE_VERSIONS }o--o{ MEDIA : "content references URL"
```

- **Attribution survives account changes:** articles reference `authorId`; archived authors are shown as former members, never deleted.
- **Published content is immutable:** only `DRAFT`/`CHANGES_REQUESTED` versions are editable (`articleState.ts`, `VERSION_EDITABLE_STATUSES`).
- **Denormalisation:** engagement counters and `viewStats.totalViews` live on the article document so reads never count; correctness relies on unique interaction indexes plus the optional reconciliation job.
- **Media references (working tree):** there is no foreign key from a version to `media`; a version's TipTap JSON contains the image URL. Whether an image is in use is decided by scanning `article_versions` (§33.1.6).
- **Transactions:** none (`grep startSession|withTransaction` → no matches). Consistency comes from single-document atomic updates with preconditions in the filter. Multi-document sequences (interaction + counter; publish + audit) are not atomic.
- **Aggregations:** two pipelines — trending (`discovery.repository.ts:214-270`) and analytics totals (`analytics.repository.ts:138`). No `$lookup`/`populate`; related documents are batch-fetched by id lists (the N+1 fixes guarded by `server/src/test/queryCount.test.ts`).

### 8.3 Database performance

| Topic | Finding | Basis |
|---|---|---|
| Index coverage | Hot paths have matching compound indexes: public list `{status, publication.publishedAt}`; author dashboard `{authorId, status}`; reviewer queue `{status, updatedAt}` (guarded by `indexPlan.test.ts` using `explain()`); scheduler `{status, publication.scheduledAt}`; tag pages `{tagIds, status, publication.publishedAt}`; popular/discussed sorts `{status, engagement.*}` | **[CODE][TESTED]** |
| Gaps | Featured list filters `featured.isFeatured` and sorts `featured.featuredAt` — no index contains those fields. Explore sorts add `_id` tie-breakers not in the indexes. `{viewStats.totalViews:-1}` does not help trending, which sorts on a computed score. Impact at current data size is negligible but **unmeasured**. | Inferred from code |
| Regex search | Unanchored, case-insensitive regex on `profile.fullName`/`profile.username`, category and tag names → scans of those collections on every search (bounded by the 30/min search limiter) | **[CODE]** |
| Unbounded intermediate results | `findTitleMatches` (`discovery.repository.ts:55`) returns every matching article id (no limit); author/tag/category matches are unbounded id lists fed into `$in` | **[CODE]** |
| Pagination | Offset (`skip/limit`) everywhere with `limit ≤ 50`, but `page` has **no upper bound** (`min(1)` only, e.g. `article.validation.ts:42`). Deep pages cost O(skip); `countDocuments` runs on every list request | **[CODE]** |
| Trending | Aggregation over all articles published in the last 14 days (`TRENDING_WINDOW_DAYS`, `discovery.constants.ts:14`), computed per request; cached 30 s only when Redis exists | **[CODE]** |
| Connection pool | One Mongoose connection per process; `maxPoolSize` = `MONGODB_MAX_POOL_SIZE` or driver default 100; `serverSelectionTimeoutMS` 10 s (`database.ts:69-73`). No `maxTimeMS` on queries | **[CODE]** |
| Replication/sharding/failover | Atlas clusters are replica sets by default, but the tier/topology is recorded only as "free tier"; no read preference or sharding in code | **[UNKNOWN]** |
| Backups | "Not configured or verified" (`docs/PRODUCTION-READINESS.md:500`) | **[REPO-REPORT]** |

---

## 9. Scalability Architecture

### 9.1 Vertical vs horizontal scaling

- **Vertical scaling** — a bigger machine (more CPU/RAM) for the one API process. On Render this is a larger or paid instance type; no code change. Node executes JavaScript on one thread, so extra cores mostly help argon2 hashing (native threads) and I/O, unless more processes run.
- **Horizontal scaling** — several identical API processes behind a load balancer. This requires that no correctness-relevant state lives inside one process.

### 9.2 Is C3 horizontally scalable? Three different questions

| Question | Answer | Evidence |
|---|---|---|
| **A. Is the code compatible with multiple replicas?** | **Yes, with conditions.** Sessions are JWT cookies plus a DB lookup (no sticky sessions); no runtime local file storage (no uploads; the dev mail outbox is refused in production, `env.ts:313-320`); the scheduler is idempotent across instances; readiness, liveness and graceful shutdown exist; the first-boot category seed is concurrency-safe. **Conditions:** rate limits are exact only with Redis (otherwise each instance enforces ceiling ÷ `RATE_LIMIT_INSTANCE_COUNT`); cache stampede protection is per process. | **[CODE][TESTED]** |
| **B. Is a deployment configured to run multiple replicas?** | **Only the local rehearsal**: `docker-compose.scale.yml:108-109` (`replicas: 2`) with nginx LB, Redis and worker. The production (Render) configuration is not stored in the repository; `docs/SCALABILITY.md:39` says production runs **one** instance. | **[CODE][REPO-REPORT]** |
| **C. Have multiple replicas actually been deployed and tested?** | **Locally only, per the repository's own report**: 14 logins across two replicas with exactly 10 admitted; limiter state shared across replicas; Redis stop/start degradation; `docker stop` graceful-shutdown sequence (`docs/SCALABILITY.md:115-142, 377-383`). No raw logs are committed, and this audit could not re-run it (Docker daemon not running). **Never in production.** | **[REPO-REPORT]** |

**Conclusion:** C3 is *horizontally scalable by design* but *deployed as a single instance*. Any claim of multi-instance operation must be limited to the local Docker rehearsal.

### 9.3 Process-local state inventory

| State | Location | Multi-instance impact |
|---|---|---|
| Rate-limit counters (fallback) | `MemoryStore` inside `SharedRateLimitStore` (`rateLimitStore.ts:78`) | Per process when Redis is absent/down; ceiling divided by `RATE_LIMIT_INSTANCE_COUNT` |
| In-flight cache-miss de-duplication | `utils/cache.ts` `readThrough` | Per process (N instances → ≤ N concurrent DB loads per key) |
| Scheduler timer and `running` flag | `jobs/scheduler.ts:18-22` | Each replica polls; correctness preserved by the conditional update |
| Readiness ping cache (1 s) | `health.service.ts:41` | Harmless |
| Dummy argon2 hash, email transport singleton | `password.ts`, `email.service.ts:19` | Harmless |

### 9.4 Health, readiness, liveness and graceful shutdown

| Probe | Paths | Healthy when | Code |
|---|---|---|---|
| Health | `/api/health`, `/health` | Mongoose `readyState` = connected; else 503 | `health.controller.ts:12` |
| Liveness | `/health/live`, `/api/health/live` | Process can answer | `health.controller.ts:31` |
| Readiness | `/ready`, `/health/ready`, `/api/health/ready` | MongoDB `ping` answers within 2 s (cached 1 s) and no shutdown in progress; Redis status is reported but **never** makes an instance unready | `health.controller.ts:42`; `health.service.ts:32-41` |

Graceful shutdown (`server/src/utils/gracefulShutdown.ts`): SIGTERM/SIGINT → readiness 503 → stop accepting connections and close idle keep-alives → wait for in-flight requests and the current scheduler tick up to `SHUTDOWN_TIMEOUT_SECONDS` (default 8) → close MongoDB → close queues and Redis → exit; hard exit 2 s after the deadline (`HARD_EXIT_MARGIN_MS`, line 37). The exec-form `CMD` in `server/Dockerfile` makes Node PID 1 so it receives SIGTERM. Unhandled rejections and uncaught exceptions also trigger shutdown with exit code 1 (`server.ts:39-50`), relying on the platform to restart the process. **[CODE][TESTED]**

### 9.5 Database connection arithmetic

`MONGODB_MAX_POOL_SIZE` is unset in `.env.example`, so the MongoDB Node driver default of **100 per process** applies (`database.ts:72`, `env.ts:85`). Each pool also opens a few monitoring connections.

| Scenario | Processes | Potential pooled connections |
|---|---|---|
| Production today (1 API) | 1 | up to ~100 |
| Local rehearsal (2 API + 1 worker) | 3 | up to ~300 |
| *Illustrative:* 4 API + 2 workers, default pool | 6 | up to ~600 |
| *Illustrative:* 4 API + 2 workers, `MONGODB_MAX_POOL_SIZE=20` | 6 | up to ~120 |

Formula: **total potential connections ≈ processes × maxPoolSize**. Pools grow only on demand — the 100-VU test peaked at ~35 Atlas connections (`docs/LOAD-TEST-RESULTS.md` §9). Free/shared Atlas tiers cap concurrent connections (the cap for this cluster is not recorded — **[UNKNOWN]**). Every connection consumes server memory and a thread/handle; exceeding the cap causes connection refusals and timeouts across all replicas at once. Set `MONGODB_MAX_POOL_SIZE` so `replicas × pool` stays comfortably below the limit.

### 9.6 File and media scalability

Commit `81dcb4a` has **no upload path** and no runtime file storage. The working tree adds uploads, and stores them in **Cloudinary** in production — shared object storage, so any instance can serve an upload made through another. Local-disk storage (`MEDIA_STORAGE=local`) exists for development and is **refused at startup in production**, precisely because Render containers are ephemeral and per-instance. The other filesystem writer, the development mail outbox, is likewise refused in production. Static frontend assets are served by Vercel's CDN; `/api` responses are `no-store` by design.

### 9.7 Scalability readiness matrix

| Mechanism | Implemented? | Configured? | Tested? | Current limitation | Next step |
|---|---|---|---|---|---|
| Stateless application design | Yes | Yes | Yes | One DB lookup per authenticated request | Optional short-lived user cache, only if measured |
| Horizontal API scaling | Yes (code) | Local compose only | Local rehearsal (report) | Production is 1 instance | Provision Redis, then run 2 instances |
| Load balancing | nginx config (rehearsal) | Local only | Report | Platform LB unused | Host LB; re-evaluate `trust proxy` |
| Redis | Yes | Local only | Mock + opt-in live tests (skipped in this run) | Absent in production | Managed Redis with TLS and `noeviction` |
| Distributed rate limiting | Yes | Local only | Yes | Production per-process, and IP keys collapse into shared proxy buckets | Redis + account-based keys |
| Database indexing | Yes | Yes | `indexPlan.test.ts` | Featured and regex search not index-backed | Measure first |
| Connection pooling | Driver pool, configurable | Default 100 | No | No `maxTimeMS` | Size pool per environment |
| Pagination | Offset, limit ≤ 50 | Yes | Yes | Unbounded `page`; count per request | Cap page; keyset for feeds |
| Background workers | Yes | Local only | Yes | Not deployed | Render Background Worker |
| Job queues | BullMQ | Local only | Yes | Not deployed | — |
| Scheduler coordination | Conditional update; BullMQ scheduler in queue mode | Yes | Yes (concurrent) | Every replica polls in default mode | Use queue mode when scaled |
| Shared file storage | Cloudinary (working tree) | **No** — not configured in production | Mocked HTTP only | Uploads off in production until configured | Create Cloudinary credentials; set `MEDIA_STORAGE=cloudinary` (§33.4) |
| CDN | Vercel for static assets | Yes | No | API uncached by design | — |
| Database replicas | Atlas default | Unknown | No | Tier unrecorded | Record cluster tier |
| Database sharding | No | No | No | Not needed at this scale | — |
| Autoscaling | No | No | No | — | Only after metrics exist |
| Health checks | Yes | Render `/api/health`, Docker HEALTHCHECK | Yes | No external uptime monitor | Add uptime check |
| Monitoring | No | No | No | Platform dashboards only | Metrics + alerts |
| Centralized logs | No | — | — | Plain text logs on platform console | Log drain |
| Distributed tracing | No (request id only) | — | — | — | OpenTelemetry later |
| Graceful shutdown | Yes | Yes | Unit tests; `docker stop` per report | — | — |

---

## 10. Redis and Caching

### 10.1 Client behaviour (`server/src/config/redis.ts`)

One ioredis client per process; `lazyConnect`; `enableOfflineQueue: false` (commands fail at once while disconnected instead of queuing, line 91); `commandTimeout` **500 ms** (line 27); `maxRetriesPerRequest: 1`; reconnect backoff `min(attempt × 200 ms, max)`. A failed connection at startup is logged and **never fatal** (`server.ts:69`). Keys are prefixed with `REDIS_KEY_PREFIX` (default `ccc:`). The URL may contain a password and is never logged.

### 10.2 What Redis is actually used for

| Use | Implemented | Keys / structure | TTL | Evidence |
|---|---|---|---|---|
| Shared rate-limit counters | Yes | `ccc:rl:<limiter>:<sha256(clientKey) first 32 hex>`; `MULTI: SET NX PX` + `INCR` + `PTTL` (fixed window) | = window | `middleware/rateLimitStore.ts:29-45` |
| Response / query-result cache | Yes, 4 endpoints | JSON strings | 30 s / 300 s | `utils/cache.ts`, `discovery/discovery.cache.ts`, `categories/category.service.ts:14-25` |
| Job queues (BullMQ) | Yes, when `JOB_QUEUE_ENABLED=true` | `ccc:bull:<queue>:…` | per-queue retention | `jobs/queues.ts` |
| Session storage | **No** (JWT cookies) | — | — | — |
| Custom distributed locks | **No** (BullMQ uses its own job locks) | — | — | — |
| Pub/sub | **No** | — | — | — |

### 10.3 Cached endpoints

| Endpoint | Key | TTL | Invalidation |
|---|---|---|---|
| `GET /api/trending` | `ccc:cache:discovery:g<gen>:trending:limit=…&page=…` | 30 s | generation bump |
| `GET /api/featured` | `ccc:cache:discovery:g<gen>:featured:…` | 30 s | generation bump |
| `GET /api/explore` (no `q`) | `ccc:cache:discovery:g<gen>:explore:category=…&limit=…&page=…&sort=…&tag=…` | 30 s | generation bump |
| `GET /api/categories` | `ccc:cache:categories` | 300 s | category seed |

Only pages 1–5 are cached (`MAX_CACHED_PAGE`, `discovery.cache.ts:34`). The cache stores the **anonymous** page; a signed-in reader gets that page plus their own `viewer` state read fresh from MongoDB, so personal state is never stored under a shared key. Invalidation increments `ccc:cache:discovery:gen` with one atomic `INCR` (`utils/cache.ts:91`) on publish, scheduled publish, unpublish, approved removal, feature/unfeature and author archive/restore; old generations simply expire.

- **Not cached:** `GET /api/articles` (main list), article pages, comments, search queries, personalized feed, profiles, anything authenticated or admin.
- **Consistency:** engagement counts in cached pages may lag up to 30 s; direct database category edits up to 300 s.
- **Miss behaviour:** read through to MongoDB; concurrent misses for one key in one process share a single load.
- **Failure behaviour:** any Redis error/timeout → served from MongoDB as if no cache existed; writes never depend on Redis.
- **Memory:** small (≤ 50 summaries × 5 pages × parameter combinations, 30 s TTL). The rehearsal caps Redis at 128 MB with `noeviction` (required by BullMQ); if the cap is hit, writes fail and the API falls back to uncached behaviour.
- **Across instances:** all replicas share the same entries and the same generation counter, so invalidation by one replica is seen by all.

### 10.4 "Redis is available" versus "the application benefits"

A log line "Redis connected" proves only that a connection handshake succeeded. A benefit requires that traffic hits the cached endpoints, that hit rates are meaningful, and that Redis answers faster than MongoDB would. **None of this has been measured** — there is no hit-rate metric, and every recorded load test predates the Redis layer (tests on or before 2026-09-26; Redis commit `77daa0a` on 2026-10-06). The "Redis connected" deployment message mentioned in the audit request is not in any repository log; since `docs/SCALABILITY.md:39-42` states production has no Redis, that message (if accurate) came from a local or later environment — **[PREV-REPORTED]**, unverified.

---

## 11. Rate Limiting

### 11.1 Limiters (`server/src/middleware/rateLimit.ts:78-300`)

| Name | Window | Limit | Key | Applied to |
|---|---|---|---|---|
| `register` | 1 h | 5 | IP | `POST /auth/register` |
| `login` | 15 min | 10 | IP | `POST /auth/login` |
| `login-account` | 15 min | 10 | normalised email (`loginAccountKey`, line 111) | `POST /auth/login` |
| `password-reset` | 1 h | 5 | IP | forgot-password |
| `token-submission` | 1 h | 10 | IP | verify-email, reset-password |
| `admin-bootstrap` | 1 h | 5 | account | bootstrap |
| `admin-user-management` | 15 min | 120 | IP | `/admin/users/*` |
| `profile-update` | 15 min | 20 | IP | `PATCH /me/profile` |
| `username-change` | 1 h | 5 | IP | `PATCH /me/username` |
| `article-write` | 5 min | 120 | IP | article create/update/delete/version/submit/withdraw, tag create |
| `review-action` | 5 min | 60 | IP | claim, release, decision, reassign |
| `publishing-action` | 15 min | 60 | IP | publish, schedule, cancel, unpublish, featured |
| `public-read` | 1 min | 120 | IP | article list/page, comment list, explore/trending/featured, user search, admin analytics |
| `comment` | 5 min | 30 | IP | comment create/edit/delete |
| `report` | 1 h | 20 | IP | reports, removal requests |
| `engagement` | 5 min | 600 | IP | like, repost, bookmark, comment like |
| `view` | 1 min | 120 | IP | view events |
| `search` | 1 min | 30 | IP | explore with `q`, user search |
| `moderation-action` | 15 min | 60 | IP | admin reports, removals, audit logs |
| `media-upload` **[WORKING-TREE]** | 1 h | 40 | account (IP if somehow anonymous) | `POST /api/media/images` |

**Unlimited routes:** health probes, `GET /api/categories`, `GET /api/tags`, `GET /api/users/:username`, all `GET /api/me/*`, `GET /api/articles/:id/versions`, `GET /api/admin/articles`, category follow/unfollow, `POST /api/auth/logout`. Body size is still capped at 1 MB for all.

**On violation:** HTTP 429 with the standard `RATE_LIMITED` envelope, draft-7 `RateLimit`/`RateLimit-Policy` headers and `Retry-After`, plus a warning log with the request id. Under `NODE_ENV=test` limits are raised to 10,000 unless a test opts in with `enforceInTest`.

### 11.2 Storage and multi-instance behaviour

`SharedRateLimitStore` (`rateLimitStore.ts:73-156`) increments in Redis when available, giving a deployment-wide ceiling. On Redis absence or failure it falls back to an in-memory counter with ceiling `max(1, floor(limit / RATE_LIMIT_INSTANCE_COUNT))` (line 70) — never fail-open, never fail-closed.

**Production today (no Redis, one instance):** every limiter is a per-process in-memory counter. That is correct only because exactly one process exists, and all counters reset on every restart, deploy or free-tier cold start. If a second instance were added without Redis and without setting `RATE_LIMIT_INSTANCE_COUNT=2`, every documented ceiling would silently double.

### 11.3 The production keying problem

With `trust proxy = 1` (`app.ts:35`) behind Vercel → Cloudflare → Render, `req.ip` is a rotating Render-side proxy address, not the user's IP. The project measured requests from one client spreading over ~2–3 counters, and forged `X-Forwarded-For`, `X-Real-IP`, `True-Client-IP` and `Forwarded` headers having no effect (`docs/PRODUCTION-READINESS.md` §9; pinned by `server/src/middleware/clientIp.test.ts`). Consequences: all users share ~2–3 buckets per IP-keyed limiter; one heavy client (or a load test) pushes everyone into 429; nominal per-IP ceilings (e.g. registration 5/h) are effectively site-wide. Account-keyed limiters are unaffected. **Unresolved.** **[REPO-REPORT][CODE]**

---

## 12. Background Jobs and Scheduling

### 12.1 What runs where

| Work | Default mode (production) | Queue mode (`JOB_QUEUE_ENABLED=true`) |
|---|---|---|
| Verification / reset email | Inline inside the HTTP request (SMTP timeouts 10/10/30 s, `smtpTransport.ts:33-35`) | Enqueued `{userId, kind}`; the worker issues a fresh token and sends; inline fallback if enqueueing fails |
| Scheduled publishing | `setInterval` (60 s) in every API process | BullMQ repeat job `publish-due-articles` in the worker |
| Engagement reconciliation | **Not run** | BullMQ repeat job every 60 min (measure-only unless `ENGAGEMENT_RECONCILE_APPLY=true`) |
| Category seed | Every API boot | Same |
| View-event retention | MongoDB TTL index (no job) | Same |
| Auth-token expiry | MongoDB TTL index | Same |
| Unused-media cleanup **[WORKING-TREE]** | **Not scheduled anywhere yet** — a separate command, `node dist/scripts/cleanupMedia.js`, to be run daily (e.g. Render Cron Job) | Same (not a BullMQ job) |

### 12.2 Queue configuration (`server/src/jobs/queues.ts:64-100`, `workerRuntime.ts`)

| Queue | Attempts | Backoff | Concurrency | Retention |
|---|---|---|---|---|
| `email` | 5 | exponential from 30 s | 2 | completed 24 h / 1,000; failed 7 d / 5,000 |
| `publishing` | 3 | exponential from 5 s | 1 | completed 100; failed 7 d / 1,000 |
| `analytics` | 3 | exponential from 60 s | 1 | completed 50; failed 7 d / 500 |

Email jobs are de-duplicated per `(kind, userId)` while pending (`queues.ts:160`). Invalid payloads and permanent SMTP 5xx responses fail at once as unrecoverable. Schedules are upserted by fixed id (`workerRuntime.ts:155, 169`), so N workers keep a single schedule. The worker exposes `GET http://127.0.0.1:5001/health` (`WORKER_HEALTH_PORT`). The API process never starts a BullMQ `Worker` (enforced by `jobs/apiBoundary.test.ts`).

### 12.3 Idempotency

| Job | Duplicate-execution outcome |
|---|---|
| Publish due | Conditional `SCHEDULED → PUBLISHED` update; exactly one winner; one audit record. Working tree: an unauthorized schedule is cancelled instead, by an equally conditional update — one winner, one audit record |
| Media cleanup | Claim (`deletingAt`) → remove (missing file = success) → delete record; a repeated run finds nothing; a crashed run's claim is retried after an hour |
| Email | Each attempt invalidates older unused tokens of that kind; a duplicate may send a second email, but only the newest link works (at-least-once delivery) |
| Reconciliation | `$set` of measured values; repeated runs converge |

### 12.4 Is a separate worker deployed?

**No.** `docs/SCALABILITY.md:39-42, 431-436` states production has no Redis and no worker; `JOB_QUEUE_ENABLED` defaults to `false` (`env.ts:126`) and is `false` in `server/.env.example`. The local `server/.env` does not define it (only variable *names* were inspected).

The "publication scheduler started" message mentioned in the audit request corresponds to `server/src/jobs/scheduler.ts:69-71` ("Publication scheduler started (every 60s)."). It proves only that `startScheduler()` ran with the scheduler enabled — not that any scheduled article has been published in production, which remains unverified (`docs/PRODUCTION-READINESS.md:482`). Likewise "MongoDB connected (database: ccc_prod)" (`server/src/config/database.ts:25`) proves the connection and database name only. No deployment logs are stored in the repository, so the date and relevance of those messages cannot be checked — **[PREV-REPORTED]**.

---

## 13. Performance Engineering

### 13.1 Optimizations that exist

| Optimization | Before | After | Evidence | Measured benefit | Remaining risk |
|---|---|---|---|---|---|
| Route-level code splitting (8 lazy routes; TipTap only on article/editor/review pages) | 897.6 kB initial JS (272.2 kB gzip) | 372.9 kB (112.1 kB gzip) | `docs/ARCHITECTURE.md:301-334` **[REPO-REPORT]**, `client/src/routes/AppRoutes.tsx:49-74` **[CODE]** | Build-size only (−58%) | Initial chunk has since grown (see 13.2) |
| Chunk-load failure handling | — | `RouteErrorBoundary` + shared `RouteFallback` | `client/src/routes/*` | Resilience, not speed | — |
| N+1 query elimination (batch fetches by id) | Query count grew with row count (per report) | Bounded query count | `server/src/test/queryCount.test.ts` **[TESTED]** | Query count only, not latency | — |
| Reviewer-queue index | Blocking in-memory sort (per report) | Index-backed (`{status, updatedAt}`) | `article.model.ts:117`, `indexPlan.test.ts` **[TESTED]** | `explain()` plan shape only | — |
| Compound indexes on hot paths | — | 15 article indexes | `article.model.ts:98-141` | Not measured | Write amplification (15 indexes per article write) |
| Pagination limits | — | `limit ≤ 50` everywhere | `*.validation.ts` | — | Unbounded `page` |
| Redis read-through cache | — | Trending/featured/explore 30 s, categories 300 s | `utils/cache.ts` **[TESTED]** ("cache hit issues zero MongoDB queries") | **None measured in any environment with traffic** | Not enabled in production |
| Stampede protection | — | Shared in-flight promise per key per process | `utils/cache.ts` (`docs/SCALABILITY.md` §6.4: 20 cold requests = 1 load) | Query count only | Per process |
| Projection of id-only queries | — | `.select('_id').lean()` in search | `discovery.repository.ts:55-88` | Not measured | — |
| Static asset caching | — | Vite hashed filenames; nginx `immutable` for `/assets/` | `client/docker/nginx.conf` (container only) | — | Vercel caching behaviour not configured in repo (platform defaults) |
| Self-hosted variable fonts | — | `@fontsource-variable/*` | `client/package.json:23-24` | — | 13 woff2 files, ~300 kB total (loaded by unicode range) |
| Gzip | — | nginx `gzip on` (client container) | `client/docker/nginx.conf` | — | **API has no compression middleware**; relies on edge (Vercel/Cloudflare) — not verified |
| Debounced autosave | — | 1.5 s debounce | `useAutosave.ts:9` | Fewer writes | — |

### 13.2 Current bundle (re-measured in this audit) **[VERIFIED-RUN]**

`npm run build` in `client/` on 2026-10-09 (Vite 7.3.6, 281 modules):

| Asset | Size | Gzip | Loaded |
|---|---:|---:|---|
| `index-*.js` (entry) | 440.51 kB | 130.55 kB | Every page |
| `index-*.css` | 109.11 kB | 20.74 kB | Every page |
| `editorExtensions-*.js` (TipTap/ProseMirror) | 434.11 kB | 138.72 kB | Lazily — article, editor, review pages |
| `ArticlePage-*.js` | 52.60 kB | 15.63 kB | Lazy |
| `WriteArticlePage-*.js` | 18.25 kB | 6.17 kB | Lazy |
| `ModerationPage`, `MyAnalyticsPage`, `CommandPalette`, `UsersPage`, `PublishingPage`, `ReviewQueuePage`, `ReviewArticlePage`, `VersionComparison`, `AnalyticsPage` | 6.4–14.2 kB each | 1.9–4.2 kB | Lazy |

**Interpretation.** The first-load JavaScript is now 440.5 kB (130.6 kB gzip), up from the 372.9 kB recorded after the Phase 15 split — growth attributable to the two later UI redesign commits (`e4972aa`, `81dcb4a`; inferred from timing, not bisected). The split itself still works: TipTap stays out of the entry chunk. These are **build-size** figures; no runtime metric (LCP, INP, TTI, Lighthouse) has been recorded anywhere in the repository.

### 13.3 Build size versus runtime metrics

| Metric | What it measures | Measured for C3? |
|---|---|---|
| Bundle size | Bytes the browser must download/parse | Yes (build output) |
| Response time / latency | Time from request to response | Yes, for 1 endpoint (k6, §21) |
| p95 latency | 95% of requests were at least this fast | Yes (k6) |
| Throughput | Requests completed per second | Yes (k6) |
| Error rate | Share of failed requests | Yes (k6, HTTP-level only) |
| CPU / memory utilisation | Server resource use | Coarse dashboard screenshots only (§21.4) |
| Database latency | Time spent in MongoDB | **No** |
| Core Web Vitals | User-perceived load/interaction | **No** |

### 13.4 The 2,071 KB → 1,019 KB and MapLibre figures **[PREV-REPORTED — not supported]**

The audit request mentions first-load JS falling from ~2,071 KB to ~1,019 KB (gzip ~574 → ~290 KB) and a ~946 KB MapLibre chunk. **No evidence for either exists in this repository:** MapLibre (or any map library) is not a dependency (`client/package.json`), `git grep -i maplibre` finds nothing, and the only recorded bundle measurement is 897.6 → 372.9 kB. Those figures almost certainly describe a different project and **must not be presented as C3 results**.

---

## 14. Deployment Architecture

### 14.1 Production (as recorded on 2026-09-26) **[REPO-REPORT]**

| Component | Platform | Configuration evidence in repo | Notes |
|---|---|---|---|
| Frontend | Vercel, project root `client/`, Vite build, `VITE_API_BASE_URL=/api` | `client/vercel.json` | SPA fallback; `/api/:path*` rewrite to Render; rewrite caching disabled |
| Backend | Render web service from `server/Dockerfile` (Root Directory `server`), health path `/api/health` | Dockerfile only; **no `render.yaml`** | Free tier: spins down when idle (~50 s cold start) |
| Database | MongoDB Atlas, `ccc_prod` | `MONGODB_URI` in Render env (not in repo) | Free tier; no backups |
| Email | Brevo SMTP on port 2525 | `MAIL_TRANSPORT=smtp` (env) | |
| Domains/TLS | `*.vercel.app`, `*.onrender.com`; TLS by platforms | — | No custom domain |
| CORS | `CLIENT_URL` = Vercel origin | `app.ts:55-71` | Same-origin via rewrite, so `SameSite=Lax` cookies work |
| Logs | Render/Vercel consoles | — | Plain text |
| Restart | Platform restarts crashed containers (not configured in repo) | — | **[UNKNOWN]** policy details |
| Resources / scaling | Free plan, 1 instance | — | No autoscaling |

### 14.2 Which code is deployed?

The production report predates 13 later commits, including admin user management (2026-09-27), horizontal-scaling prep, Redis, workers (2026-10-05/06) and two frontend redesigns (2026-10-07/08). `docs/PRODUCTION-READINESS.md:41-43` explicitly says admin user management was "not yet deployed". Whether Render/Vercel auto-deploy from `main` is **[UNKNOWN]** (dashboard settings are not in the repo).

**2026-10-11 observation [PROD-OBSERVED].** The deployed frontend's `index.html` (served with `Last-Modified: Thu, 08 Oct 2026 03:18:24 GMT`) is titled "C3 — Core Coding Committee", and its bundles contain no image-upload, reviewer-publishing or policy-page code. The API answers `GET /api/media/files/<key>` with the generic `Route … not found` (the router does not exist), while `/api/health` reports `environment: production`, `database: connected`. Production therefore runs code from no later than commit `81dcb4a` (the latest pushed commit, the same as local `main`), **not** the working tree. Which exact commit is still not provable without the dashboards.

### 14.3 What the previously reported log messages prove

| Log message | Source line | Proves | Does not prove |
|---|---|---|---|
| `MongoDB connected (database: ccc_prod).` | `server/src/config/database.ts:25` | The driver connected and the URI selects `ccc_prod` | Least-privilege user, backups, performance, which commit is running |
| `Redis connected.` | `server/src/config/redis.ts:104` | A Redis handshake succeeded | That caching or shared rate limiting is used effectively; that production has Redis (contradicted by `docs/SCALABILITY.md:39`) |
| `Publication scheduler started (every 60s).` | `server/src/jobs/scheduler.ts:69-71` | `startScheduler()` ran, `JOB_QUEUE_ENABLED=false`, scheduler enabled | That a scheduled article was ever published; that the free instance is awake when one is due |

These messages are not stored in the repository, so their date and environment **cannot be verified** — **[PREV-REPORTED]**.

---

## 15. Docker and Containerization

### 15.1 `server/Dockerfile` (3 stages)

| Stage | Base | Purpose |
|---|---|---|
| `deps` | `node:22-alpine` | `npm ci` full dependency tree (cached layer when only source changes) |
| `build` | `node:22-alpine` | Copy deps + `src`, `npm run build` (tsc → `dist/`) |
| `runtime` | `node:22-alpine` | `NODE_ENV=production`; fresh `npm ci --omit=dev` + cache clean; copy `dist/`; `USER node` (uid 1000); `EXPOSE 5000`; `HEALTHCHECK` every 30 s calling `/api/health` with `fetch`; exec-form `CMD ["node","dist/server.js"]` |

`.dockerignore` excludes `.env*` (except `.env.example`), `.mail`, tests, `node_modules`, `dist`, `.git` — no secret can enter the build context. No secret is read at build time. Image size has **not** been recorded. The same image runs the worker with `command: node dist/worker.js` (compose).

### 15.2 `client/Dockerfile` (2 stages)

`node:22-alpine` build (`VITE_API_BASE_URL` as a **build arg**, inlined into the bundle) → `nginx:alpine` runtime on port 8080 as user `nginx`, custom `nginx.conf` (SPA `try_files`, immutable `/assets/`, `no-cache` for `index.html`, gzip, `server_tokens off`), `HEALTHCHECK` via `wget`. **Not used in production** (Vercel builds from source).

### 15.3 Compose files

| File | Services | Notes |
|---|---|---|
| `docker-compose.yml` | `server` (5000, `env_file: ./server/.env`, healthcheck, `restart: unless-stopped`), `client` (8080, waits for `server` healthy) | No MongoDB container — uses whatever `server/.env` points at |
| `docker-compose.scale.yml` | `api` ×2 (`deploy.replicas: 2`, `REDIS_URL`, `JOB_QUEUE_ENABLED=true`, `RATE_LIMIT_INSTANCE_COUNT=2`, readiness healthcheck, 15 s stop grace), `worker` (45 s shutdown timeout, 60 s stop grace), `redis` (`redis:7-alpine`, AOF, 128 MB, `noeviction`, volume `redis-data`), `lb` (nginx on host port 5000 → container 8080) | Rehearsal only. **Caution:** both stacks load `./server/.env`; in this workspace that file points at a `mongodb+srv` Atlas URI (value not inspected). `docs/SCALABILITY.md:419-420` requires a development database — verify before running |

### 15.4 Was anything built or run in this audit?

No. `docker --version` reports 29.6.2, but the Docker daemon was not running (`failed to connect to the docker API`). The repository reports successful builds/runs on 2026-09-24 (`docs/DEPLOYMENT.md:613-653`) and the scale rehearsal in `docs/SCALABILITY.md` — **[REPO-REPORT]**, not re-verified.

### 15.5 Security notes

Non-root users in both images; production-only dependencies; no build-time secrets; exec-form CMD. Not present: image vulnerability scanning, pinned image digests (tags `22-alpine`, `nginx:alpine`, `redis:7-alpine` float), read-only root filesystem, resource limits in compose.

---

## 16. CI/CD

| Item | Status |
|---|---|
| GitHub Actions / any CI config | **[NOT FOUND]** — no `.github/` directory, no other CI file |
| Automatic checks on push/PR | **None** in the repository |
| Lint/format/typecheck/test/build | Exist only as npm scripts, run manually |
| Security scanning (npm audit, CodeQL, Dependabot) | **[NOT FOUND]** in repo (this audit ran `npm audit` manually: 0 vulnerabilities in production dependencies of both packages) |
| Docker image build/push | **[NOT FOUND]** |
| Deployment | Platform-side (Render/Vercel Git integration, per docs); not configured in the repository |

`docs/TESTING.md:521-542` and `docs/DEPLOYMENT.md` §14 both acknowledge the absence of CI. **Consequence:** nothing prevents a commit that breaks tests from being deployed if the platforms auto-deploy `main`.

---

## 17. Environment Variables

### 17.1 Server (read by `server/src/config/env.ts` — validated with Zod at startup; the process exits on any invalid value without echoing it)

| Variable | Purpose | Required? | Default | Example format | Secret? |
|---|---|---|---|---|---|
| `NODE_ENV` | Runtime mode | No | `development` | `production` | No |
| `PORT` | HTTP port | No | `5000` | `5000` | No |
| `MONGODB_URI` | Database connection | **Yes** | — | `mongodb+srv://<user>:<password>@<cluster>/<db>` | **Yes** |
| `CLIENT_URL` | CORS origin, CSRF origin, email link base | **Yes** | — | `https://<frontend-host>` | No |
| `LOG_LEVEL` | Log verbosity | No | `info` | `error`/`warn`/`info`/`debug` | No |
| `MONGODB_MAX_POOL_SIZE` | Pool cap per process | No | driver 100 | `20` | No |
| `RATE_LIMIT_INSTANCE_COUNT` | Divisor for per-process limits | No | `1` | `2` | No |
| `REDIS_URL` | Enables Redis | No | unset | `rediss://:<password>@<host>:6379` | **Yes** (may embed password) |
| `REDIS_KEY_PREFIX` | Key namespace | No | `ccc:` | `ccc:` | No |
| `REDIS_CONNECT_TIMEOUT_MS` | Connect timeout | No | `5000` | `5000` | No |
| `JOB_QUEUE_ENABLED` | Queue mode (requires `REDIS_URL`) | No | `false` | `true` | No |
| `WORKER_HEALTH_PORT` | Worker loopback health port | No | `5001` | `5001` | No |
| `ENGAGEMENT_RECONCILE_ENABLED` / `_INTERVAL_MINUTES` / `_APPLY` | Worker reconciliation | No | `true` / `60` / `false` | — | No |
| `SHUTDOWN_TIMEOUT_SECONDS` | Drain timeout | No | `8` | `8` | No |
| `JWT_SECRET` | Session signing key (≥ 32 chars; placeholder refused in prod) | **Yes** | — | 48 random bytes, base64url | **Yes** |
| `ACCESS_TOKEN_TTL_MINUTES` | Normal session length | No | `15` | `15` | No |
| `REMEMBER_ME_TTL_DAYS` | Remember-me length | No | `30` | `30` | No |
| `COLLEGE_EMAIL_DOMAINS` | Registration allow-list | **Yes** | — | `college.edu.in,dept.college.edu.in` | No |
| `EMAIL_VERIFICATION_TTL_HOURS` | Token lifetime | No | `24` | — | No |
| `PASSWORD_RESET_TTL_MINUTES` | Token lifetime | No | `30` | — | No |
| `MAIL_TRANSPORT` | `file` (dev) / `smtp` (required in prod) | No | `file` | `smtp` | No |
| `MAIL_OUTBOX_DIR` | Dev outbox directory | No | `.mail` | — | No |
| `EMAIL_FROM` | Sender | No | `Core Coding Club <no-reply@localhost>` (working tree; `CCC <…>` at `81dcb4a`) | `Core Coding Club <no-reply@college.edu.in>` | No |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | SMTP server | When smtp | — / `587` / `false` | `smtp.example.com` | No |
| `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials | When smtp | — | provider-issued | **Yes** |
| `REVIEW_LOCK_TIMEOUT_MINUTES` | Reviewer lock | No | `30` | — | No |
| `PUBLISH_SCHEDULER_ENABLED` / `_INTERVAL_SECONDS` | In-process scheduler | No | `true` / `60` | — | No |
| `PUBLISH_MAX_SCHEDULE_DAYS` | Scheduling horizon | No | `365` | — | No |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_TOKEN` | One-time admin bootstrap (set together; token ≥ 32) | No (temporary) | unset | — | **Token: yes** |
| `MEDIA_STORAGE` **[WORKING-TREE]** | `none` / `local` / `cloudinary` | No | `local` outside production, `none` in production; `local` refused in production | `cloudinary` | No |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Cloudinary account | When `cloudinary` (startup refuses otherwise) | unset | from the Cloudinary dashboard | **API secret: yes** |
| `CLOUDINARY_FOLDER` | Upload folder | No | `c3/articles` | — | No |
| `MEDIA_MAX_IMAGE_BYTES` / `MEDIA_MAX_IMAGE_DIMENSION` / `MEDIA_MAX_IMAGE_PIXELS` | Upload limits | No | 4 MiB / 8000 px / 40 MP | — | No |
| `MEDIA_ABANDONED_UPLOAD_HOURS` | Cleanup grace period (≥ 1) | No | `48` | — | No |
| `MEDIA_LOCAL_DIR` | Development storage | No | `.uploads` | — | No |
| `CLOUDINARY_DELIVERY_TYPE` | `authenticated` (signed URLs only) or `upload` (public) for new uploads | No | `authenticated` | — | No |
| `MEDIA_PUBLIC_BASE_URL` | Base of image URLs stored in articles | No | `<CLIENT_URL origin>/api/media` (production) / `http://localhost:<PORT>/api/media` | `https://<frontend>/api/media` | No |

`CLOUDINARY_URL` is **not** read by the application (§34.1).

Read outside `env.ts`: `REDIS_TEST_URL` (opt-in live tests only); `LOG_LEVEL` is also read directly by `utils/logger.ts`.

### 17.2 Client

| Variable | Purpose | Required? | Example | Secret? |
|---|---|---|---|---|
| `VITE_API_BASE_URL` | API base, inlined at build time (`apiClient.ts:5`) | No (defaults to `http://localhost:5000/api`) | `/api` (production, via Vercel rewrite) | **Never** — ships to browsers |

`ANALYZE=1` (build-time) enables the bundle visualizer.

### 17.3 Documented but not read

At commit `81dcb4a`, `CLOUDINARY_*` were mentioned only as "not currently required" in `server/.env.example` and no code read them; the working tree reads and validates them (§17.1). The local `server/.env` also defines `MAIL_TRANSPORT` twice (names inspected only); dotenv keeps the last value — worth tidying.

---

## 18. Testing Strategy

The repository documents a layered strategy in `docs/TESTING.md`:

| Layer | Tooling | What it covers | Isolation |
|---|---|---|---|
| Unit (server) | Vitest | State machine (exhaustive), slugs, tokens, argon2, JWT (incl. `alg:none`), TipTap allow-list, username rules, regex escaping, view identity, rate-limit store, cache, graceful shutdown, env guards | No DB |
| API/integration (server) | Vitest + supertest + **mongodb-memory-server** + ioredis-mock | Real Express app (`buildTestApp`), real middleware (auth, CSRF, rate limiting, validation), real (in-memory) MongoDB with unique indexes built up front (`server/src/test/setup.ts`) | Fresh in-memory MongoDB per file; files run sequentially (`fileParallelism: false`) |
| Cross-cutting security | `httpSecurity.test.ts`, `permissionMatrix.test.ts`, `injectionSecurity.test.ts`, `clientIp.test.ts`, `envSecurity.test.ts`, `bootstrap.test.ts` | Headers, CORS, CSRF, role matrix, NoSQL operator injection, proxy keying, production guards | — |
| Performance guards | `queryCount.test.ts`, `indexPlan.test.ts` | Bounded query counts; `explain()` plan shape | — |
| Concurrency | `reviews.test.ts`, `interactions.test.ts`, `articlePublishing.test.ts`, `removalRequests.test.ts`, `categoryFollow.test.ts` | Parallel claims, duplicate likes, concurrent publish/cancel, duplicate pending requests | Real DB unique indexes |
| Journeys | `server/src/test/journeys.test.ts` | Multi-step flows over HTTP (register → … → engage; revise → resubmit; moderate; removal; discover) | — |
| Live Redis (opt-in) | `redis.live.test.ts`, `queue.live.test.ts` | Real Redis 7 behaviour | Skipped unless `REDIS_TEST_URL` set |
| Client unit/component | Vitest + Testing Library + jsdom | API client, safe URLs, theme, auth provider, share menu, quote share, reading controls, contributions graph, users admin page, write page | Fetch mocked |
| Browser E2E | **None** (deliberately deferred, `docs/TESTING.md:512-544`) | — | — |

**Test safety.** `server/src/test/setup.ts` sets `NODE_ENV=test`, a test-only JWT secret and connects Mongoose to `MongoMemoryServer` — not to `MONGODB_URI` from `.env`. Every test that registers users installs a `CapturingEmailTransport` (142 call sites), so no real email is sent. Note: `env.ts` still loads `server/.env` via dotenv during tests, so real values are present in `process.env` even though nothing connects with them — a defence-in-depth gap (§26).

Coverage tooling: `npm run test:coverage` (V8, text + HTML, no threshold). Coverage HTML exists locally under `server/coverage/` and `client/coverage/` (git-ignored); this audit did not re-run coverage and does not quote percentages.

---

## 19. Unit and Integration Test Results

### 19.1 Results

**2026-10-11 update (working tree) [VERIFIED-RUN]**

| Package | Command | Result |
|---|---|---|
| server | `npx vitest run` | **62 files passed, 2 skipped (64); 1,213 tests passed, 15 skipped (1,228); 0 failed** (baseline before this update's changes, same day: 1,186 passed / 15 skipped) |
| client | `npx vitest run` | **16 files, 128 tests.** 1 of 5 full runs passed 128/128; the other 4 failed 1–2 tests, all in `WriteArticlePage.test.tsx` — a **pre-existing** timeout that also fails at `81dcb4a` (§19.4). Every other client test passed in every run |

New or changed suites since `81dcb4a`: `reviewerPublishing.test.ts` (reviewer permission and scheduled-publication revocation), `inlineAnnotations.test.ts`, `media.test.ts` (validation, storage, Cloudinary signing/deletion, cleanup), `envSecurity.test.ts` (media startup guards), `userAdmin.test.ts` (audit shapes); client `anchoring`, `annotationHighlights`, `useReviewDraft`, `ImageInsert`, `articleMetadata`, `UsersPage`. The 2 skipped server files are still the opt-in live-Redis suites.

**2026-10-09 audit (commit `81dcb4a`) [VERIFIED-RUN]**

| Package | Command | Result | Duration |
|---|---|---|---|
| server | `npx vitest run` | **59 files passed, 2 skipped (61); 1,091 tests passed, 15 skipped (1,106); 0 failed** | 1,176 s (~19.6 min) |
| client | `npx vitest run` | **11 files passed; 78/78 tests passed** | 75.7 s |

The 2 skipped server files are the opt-in live-Redis suites (`redis.live.test.ts`, `queue.live.test.ts`) — `REDIS_TEST_URL` was not set, so **Redis behaviour was verified only against `ioredis-mock` in this run**. Two `MaxListenersExceededWarning` messages were printed during the server run (test-harness listeners; not a failure, but worth investigating).

Environment: Windows 11, Node v22.20.0, npm 11.11.1, MongoDB memory-server binary 8.2.6.

### 19.2 Historical figures

| Source | Server | Client |
|---|---|---|
| `docs/DEPLOYMENT.md:648` (Phase 16, 2026-09-24) | 914/914 | — |
| `docs/PRODUCTION-READINESS.md:607-608` (2026-09-26/27) | 954 at audit → 993 | 42 → 60 |
| Audit request ("78/78, 14 new tests") **[PREV-REPORTED]** | — | **Consistent with this run** (78/78 client tests). Not recorded in any repository file, and the "14 newly added" detail cannot be checked |
| 2026-10-09 audit | **1,091 passed / 15 skipped** | **78/78** |
| 2026-10-11 update (working tree) | **1,213 passed / 15 skipped / 0 failed** | **128 tests; 128/128 in 1 of 5 full runs** (§19.4) |

### 19.3 Static analysis **[VERIFIED-RUN]**

| Check | Server | Client |
|---|---|---|
| `npm run typecheck` | Pass | Pass |
| `npm run lint` (ESLint 9) | Pass, no output (0 warnings) | Pass, no output |
| `npm run format:check` (Prettier) | Pass | Pass |
| `npm run build` | Pass (tsc) | Pass (tsc -b + vite build) |
| `npm audit --omit=dev` | 0 vulnerabilities | 0 vulnerabilities |

This reproduces the previously reported "typecheck passed, ESLint zero warnings, Prettier passed, production build passed" on the current commit. The 2026-10-11 re-run on the working tree is recorded in §32.5. A full `npm audit` (including dev dependencies) on 2026-10-11 reports advisories only in development tooling: `source-map-js` (high; both packages, build tooling) and `sprintf-js` via `ioredis-mock` (moderate; server tests). Neither ships in a production image or bundle.

---

### 19.4 The intermittent client failure (investigated 2026-10-11; fixed — §34.5)

`WriteArticlePage.test.tsx › Preview → Back to editing › keeps the title, body, category and tags` intermittently exceeds Vitest's 5 s default timeout **in full-suite runs only**.

| Run | `81dcb4a` (temporary worktree, same `node_modules`) | Working tree |
|---|---|---|
| File alone | 1.80–1.93 s (3 runs) | 2.0–2.5 s (3 runs); 2.7–3.0 s while the server suite loaded the CPU (5 runs) |
| Full client suite | 1 of 2 runs failed (5.45 s) | 4 of 5 runs failed (5.08–5.18 s) |

- **Cause:** CPU cost, not a race. The test renders the full editor page in jsdom, types ~40 characters, and renders a second (preview) editor; with Vitest's parallel workers it runs ~2.5× slower than alone and crosses 5 s. Removing `user-event`'s inter-keystroke delay or replacing typing with paste saved ≤ 0.3 s, so neither is the fix; both experiments were reverted.
- **Second failure:** when the first test times out, its still-running simulated input bleeds into the next test (`keeps an existing draft's edits…`), which then fails an assertion at 3.5–4.2 s — a cascade, not an independent defect.
- **This update's share:** the editor's added extensions (image node, annotation layer) cost ~10–25% in this test, which is why it now fails more often. It is **pre-existing** (fails at `81dcb4a`).
- **Not done:** raising the timeout (would hide it). Options: give editor-integration tests their own Vitest project with fewer workers, limit `maxWorkers` for the client suite, or reduce jsdom rendering in that test. Needs a decision.

## 20. End-to-End and Browser Test Results

| Claim | Evidence | Status |
|---|---|---|
| Full workflow over HTTP (register → verify → login → write → submit → claim → review → approve → publish → read → engage; revise/resubmit; moderation; removal; discovery) | `server/src/test/journeys.test.ts` against real Express + in-memory MongoDB | **[TESTED]** in this run (HTTP level, not browser) |
| "Complete workflow test using a temporary local MongoDB instance and a local API" | Matches the journey tests' design, but no separate script or report exists | **[PREV-REPORTED]** |
| Browser automation (Playwright/Cypress/Puppeteer) | None in repository | **[NOT FOUND]** |
| Interactive browser verification during Phases 12–13 (caught a real CSRF `Sec-Fetch-Site` regression) | `docs/TESTING.md:525-529` | **[REPO-REPORT]** — no artifacts |
| Container → container browser check (SPA fetched `/api/*` from server container) | `docs/DEPLOYMENT.md:637-642` | **[REPO-REPORT]** |
| "23 routes at 320 px and 768 px" | No script, report or screenshot in repository; `docs/UI-UX.md:166` only *requires* 320 px support | **[PREV-REPORTED]** — unverified |
| Production smoke (registration, verification, login, article creation, reviewer workflow, admin publishing) | `docs/PRODUCTION-READINESS.md:458-499` | **[REPO-REPORT]** (owner-verified, 2026-09-26) |
| Keyboard accessibility, console/network errors, theme, mobile navigation in a browser | No recorded results | **Not verified** (2026-10-09) |
| 2026-10-11 re-test on a throwaway stack (local MongoDB `c3_e2e` on 127.0.0.1, API from a temp directory without `server/.env`, Vite): HTTP-level journey **29/29 checks** (create → upload image (anonymous and disguised-SVG uploads refused) → autosave marks the upload referenced → submit → reviewer annotates (mismatched anchor refused) → author sees annotation with context → revision → re-review → approve → unpermitted reviewer and author get 403 → grant → permitted reviewer schedules → revoke returns it to Approved with the audit trail → re-grant → reviewer publishes, cannot unpublish → published image served with metadata stripped and caption kept); the real cleanup command removed only the unused upload and kept the published image (a second run did nothing); browser: C3 branding desktop/mobile, article metadata (published vs. draft `noindex`, defaults restored on navigation), policy pages and footer links, admin revoke dialog wording and withdrawal shown on the Publishing page, image dialog focus/Escape | `C:\…\Temp\c3e2e` (deleted afterwards) | **[WORKING-TREE]** — manual run, results recorded here |
| Manual local browser walkthrough of the working tree (2026-10-10/11): author writes and inserts an image → reviewer without permission annotates and requests changes → author sees highlights, revises → permitted reviewer re-reviews, approves and publishes → 403s for unpermitted actors → revocation → public page shows image and caption; policy pages at 375 px; light/dark | Throwaway local MongoDB, API started from a temporary directory without `server/.env`, Vite dev server, in-app browser | **[WORKING-TREE]** — manual, no recorded artifacts beyond this note and §32.5 |

Limitation of the current approach: purely front-end defects (a form wired to the wrong endpoint, a layout hiding a control, the underline save failure in §22) are invisible to HTTP-level journeys.

---

## 21. k6 Load Testing and Results

### 21.1 Scripts

**No k6 script exists in the repository** (no `*.js` load scripts, no `k6/` folder; `git grep k6` matches only documentation). The scripts used to produce the recorded results — and their stages, thresholds and check definitions — are therefore unavailable. The tests are **not reproducible from the repository**.

### 21.2 Recorded results **[REPO-REPORT]** (`docs/LOAD-TEST-RESULTS.md`, k6 v2.2.0, "on or before 2026-09-26")

Target: production Render origin (`https://c3-backend-m1vk.onrender.com`), free tier, single instance, **no Redis** (pre-dates the cache).

| Test | Configured VUs | Duration | Requests | Throughput | Average | p50 | p90 | p95 | p99 | Max | Failure rate | Status |
|---|---:|---:|---:|---:|---|---:|---:|---:|---|---:|---:|---|
| 1. Generic smoke (`/`, `/api/health`, `/api/articles?limit=10`, `/api/categories`) | 10 | n/r | 1,568 | 25.57/s | n/r | n/r | n/r | 364 ms | n/r | n/r | 5.54% | Failures not explained in this run |
| 2. Diagnostic (same mix) | 10 | n/r | 752 | 24.18/s | n/r | n/r | n/r | 419 ms | n/r | n/r | 0% | Completed |
| 3. Generic (same mix) | 25 | n/r | 3,528 | 57.56/s | n/r | n/r | n/r | 665 ms | n/r | n/r | 14.79% | Dominated by 429s |
| 4. Corrected diagnostic | 25 | n/r | n/r | n/r | n/r | n/r | n/r | n/r | n/r | n/r | 429 `RATE_LIMITED` on `GET /api/articles?limit=10` | Diagnostic |
| 5. `GET /api/categories` | 25 | 60 s | 1,290 | 21.1/s | n/r | 140 ms | 212 ms | 362 ms | n/r | 1.28 s | 0% | Healthy |
| 6. `GET /api/categories` | 50 | 60 s | 2,443 | 39.97/s | n/r | 151 ms | 529 ms | 595 ms | n/r | 899 ms | 0% | Healthy |
| 7. `GET /api/categories` | 100 | 60 s | 3,099 | 50.54/s | n/r | 784 ms | 1.69 s | **2.58 s** | n/r | 4.88 s | 0% | Exceeded `p95 < 2 s` threshold |

*n/r = not recorded.* Not recorded anywhere: averages, minimums, p99, iteration counts, status-code breakdowns, check pass/fail counts, ramp stages, load-generator hardware and network.

Infrastructure observations during test 7 (dashboard screenshots, not committed): Render memory ~20–25%, CPU short spike ~55–60%; Atlas connections ≤ ~35, ~40–45 ops/s, no visible throttling. **These do not identify the bottleneck.**

### 21.3 What was actually tested

| Aspect | Tested? |
|---|---|
| Categories endpoint (one indexed read of ~15 docs, ~1.7 KB, no auth) | Yes — the only controlled capacity workload |
| Article list, health, SPA root | Only in the generic mix, contaminated by rate limiting |
| Authentication, writes, article creation, search, publishing, comments | **No** |
| Redis caching | **No** (did not exist yet) |
| Concurrent realistic user workflows with think time | **No** |
| Multiple API instances | **No** |

**These results do not establish the capacity of the complete application.**

### 21.4 Interpreting the numbers

- **Virtual user (VU):** a k6 loop that sends a request, waits for the response, and immediately repeats (unless the script adds `sleep`). A human reads, scrolls and types, issuing perhaps a request every few seconds to minutes, across many endpoints. 100 VUs therefore represents far more request pressure than 100 humans on one endpoint, and far less variety. There is no defensible conversion from these VUs to "supported users".
- **p95 latency:** 95% of requests finished at or below this time; 1 in 20 was slower. At 100 VUs, 1 in 20 requests took more than 2.58 s.
- **Why averages hide slow requests:** a few multi-second responses barely move the mean when most are ~150 ms, but they are exactly what users notice. Test 7's max (4.88 s) is ~6× its median.
- **HTTP failure rate:** the share of responses k6 classified as failed (by default status ≥ 400 or transport errors). 0% means every response was 2xx/3xx — not that it was fast, correct, or that the server logged no errors.
- **Load vs latency here:** from 50 to 100 VUs throughput rose only 26% (40 → 50.5 req/s) while median latency rose ~5× (151 → 784 ms). That pattern — throughput plateauing as latency climbs — indicates a saturated resource (queueing). Candidates include the single free-tier CPU, the Node event loop, Render's proxy, or Atlas M0 latency; none was profiled.
- **Rate limiting contaminated the generic tests:** shared proxy buckets (§11.3) meant one load generator exhausted `public-read` (120/min) for everyone, so tests 1 and 3 measured the limiter, not capacity — and caused real users' reads to be throttled during the test window.

### 21.5 Non-monotonic results and reproducibility

The recorded series is monotonic (p95 362 ms → 595 ms → 2.58 s). The previously reported series in §21.6 is not (e.g. 200 VUs faster than 150; 300 VUs faster than 200). Non-monotonic p95 across separate runs is common on shared free-tier infrastructure: cold vs warm instances (the free instance sleeps), JIT/connection-pool warm-up, noisy neighbours, Atlas M0 shared resources, network path variation from the generator, background traffic, and different ramp profiles. A single run per load level cannot separate these effects, so **one faster run at a higher VU count does not indicate a safe maximum**. Reproducibility requires the committed script, a fixed ramp, repeated runs, warm-up, and server-side metrics.

### 21.6 Previously Reported Results — Not Independently Verified **[PREV-REPORTED]**

| Script | Reported p95 | Reported HTTP failure rate |
|---|---:|---:|
| `categories-100.js` | 1.29 s | 0.66% |
| `categories-150.js` | 2.45 s | 2.96% |
| `categories-200.js` | 1.61 s | 0.00% |
| `categories-300.js` | 1.10 s | 0.00% |
| `categories-450.js` | 2.49 s | 0.00% |
| `categories-500.js` | 2.72–2.79 s | 0.00% |

**Verification result:** none of these script files exists in the repository; no log, report or commit mentions them; and they **conflict** with the repository's own record, which states "Maximum load applied: 100 VUs. No 200+ VU test was run." (`docs/LOAD-TEST-RESULTS.md:16`) and reports p95 2.58 s / 0% failures at 100 VUs (vs 1.29 s / 0.66% here). They may come from a later test campaign or another project. **They must not be cited as C3 results** unless the original k6 output and scripts are produced and committed.

### 21.7 Limitations of all load evidence

Generator hardware and location unrecorded; application resources = Render free tier (CPU/RAM allocation unrecorded); database = Atlas free tier; 60-second runs (too short for soak behaviour); tiny dataset (~15 categories; article count unrecorded); single runs per level; run against **production**, shared with real users; exact timestamps unrecorded; scripts absent.

### 21.8 Recommended future performance tests **[PROPOSED]**

Run against a staging copy (not production — shared rate-limit buckets would throttle real users), with the scripts committed under e.g. `loadtest/`.

| # | Test | Objective | Key metrics |
|---|---|---|---|
| 1 | Baseline | 1–5 VUs, establish unloaded latency per endpoint | p50/p95/p99 per endpoint, error rate |
| 2 | Load | Expected peak (from real analytics) for 15–30 min | p95/p99, throughput, CPU, event-loop lag |
| 3 | Stress | Ramp until SLO breach to find the knee | VU/throughput at which p95 > target, first errors |
| 4 | Spike | 0 → peak in seconds (e.g. results announcement) | Recovery time, 5xx, cold-start effect |
| 5 | Soak | Moderate load 2–8 h | Memory growth, pool exhaustion, latency drift |
| 6 | Database-heavy | Explore/search/trending/admin analytics | Atlas query latency, docs examined, CPU |
| 7 | Authentication | Login burst (argon2 CPU cost) with per-account keys | Login p95, CPU, 429 behaviour |
| 8 | Mixed read/write | Realistic journey mix with think time | Per-endpoint SLOs, error rate |
| 9 | Multi-instance | 1 vs 2 vs 4 replicas behind LB | Scaling efficiency, shared limits, pool totals |
| 10 | Cache warm vs cold | Same workload with and without Redis | Hit rate, MongoDB ops/s, p95 delta |
| 11 | Redis failure | Stop Redis mid-test | Error rate, fallback latency, limiter behaviour |
| 12 | Connection saturation | Small `MONGODB_MAX_POOL_SIZE`, high concurrency | Pool wait time, timeouts |
| 13 | Background-job contention | Bulk scheduled publications + emails during load | Queue lag, publish delay, API p95 |

---

## 22. Security Audit

**Scope and method:** defensive source-code and configuration review of commit `81dcb4a`, plus `npm audit` and the repository's own security tests (all passing in this run). **This is not a penetration test**; no request was sent to the deployed system. Production-side checks quoted below come from `docs/PRODUCTION-READINESS.md` (2026-09-26) **[REPO-REPORT]**.

### 22.1 Controls verified in code

| Area | Control | Evidence |
|---|---|---|
| Password storage | Argon2id; hash `select: false`; never in DTOs | `utils/password.ts`, `user.model.ts:63` |
| Token handling | JWT only in HttpOnly cookie; HS256 pinned; reset/verification tokens hashed, single-use, TTL | `utils/jwt.ts`, `utils/cookies.ts`, `auth_tokens` |
| Authorization | Server-side `requireAuth`/`requireRole`; role/status re-read per request; ownership in services; reviewers cannot claim own articles; ADMIN not assignable | `middleware/*`, services; `permissionMatrix.test.ts` |
| Input validation | Zod schemas at every body boundary (strict objects per docs), Zod-validated query parameters, Zod env | `middleware/validate.ts`, `*.validation.ts` |
| NoSQL injection | `query parser: simple`; `strictQuery`; regex input escaped | `app.ts:31`, `database.ts:64`, `utils/searchQuery.ts`; `injectionSecurity.test.ts` |
| XSS | TipTap JSON allow-list (nodes, marks, attrs), `http(s)`-only URLs, link `rel` forced; no `dangerouslySetInnerHTML` in client | `tiptapContent.ts`; `grep` of `client/src` |
| CSRF | `SameSite=Lax` + origin/referer/`Sec-Fetch-Site` check on unsafe methods; JSON-only bodies | `verifyOrigin.ts`, `app.ts:79` |
| CORS | Single exact origin, credentials, no wildcard, minimal headers | `app.ts:55-71` |
| Headers (API) | CSP `default-src 'none'`, HSTS (prod), DENY framing, no-referrer, CORP, Permissions-Policy, `no-store` | `securityHeaders.ts` |
| Request size | JSON 1 MB; TipTap node/depth/text caps | `app.ts:14`, `tiptapContent.ts:35-38` |
| Rate limiting | 19 endpoint-specific limiters (20 in the working tree with `media-upload`) | `rateLimit.ts` |
| Uploads **[WORKING-TREE]** | Auth + origin check + per-account limiter before the body is read; JPEG/PNG/WebP only, decided from the bytes (SVG, GIF, HTML refused); size, dimension and pixel caps; metadata stripped; server-generated UUID keys; local storage refused in production; Cloudinary secret used only to sign server-side requests | `modules/media/*`, `config/env.ts`; `media.test.ts` |
| Publishing permission **[WORKING-TREE]** | Capability re-read from the DB on every request; route + service checks; own-article refusal; unpublish admin-only; schedules withdrawn when authority ends | `permissions.ts`, `publishing.service.ts`, `userAdmin.service.ts`; `reviewerPublishing.test.ts` |
| Secrets | Env only; `.env` git-ignored; placeholders refused in production; env errors never echo values | `env.ts:338-356`, `.gitignore` |
| Error leakage | Generic `INTERNAL_ERROR`; stacks only logged outside production | `errorHandler.ts:80` |
| Admin bootstrap | Closed by default, two proofs, constant-time compare, one-time, audited | `modules/bootstrap/*` |
| Audit trail | Security-sensitive admin/reviewer actions recorded in `audit_logs` | `auditLog.model.ts:20-58` |
| Dependencies | `npm audit --omit=dev`: 0 vulnerabilities (both packages, 2026-10-09) | **[VERIFIED-RUN]** |
| Secret scan of this audit | No secret value was read or reproduced; `.env` inspected for variable names only | — |

### 22.2 Findings

| ID | Finding | Severity | Evidence | Potential impact | Recommended remediation | Verification status |
|---|---|---|---|---|---|---|
| S-1 | **Editor/server content mismatch: Underline.** TipTap StarterKit v3 enables the Underline extension (`Mod-u`) unless disabled; C3 configures StarterKit with only `link: false`. The server allow-list has no `underline` mark and throws `Unsupported text style: underline.` | Medium (correctness/availability of authoring) | `client/src/features/articles/editor/editorExtensions.ts:20-24`; `client/node_modules/@tiptap/starter-kit/dist/index.js:54-56`; `server/src/modules/articles/tiptapContent.ts:62-113` | A user who presses Ctrl+U (or pastes underlined text) gets autosave/save errors (400) for that draft until the underline is removed | Either `StarterKit.configure({ underline: false })` or add `underline` to `ALLOWED_MARKS`; add a test that every client extension's output passes server validation | Code-derived; **not reproduced in a browser** |
| S-2 | **Shared proxy rate-limit buckets.** IP keys resolve to 2–3 Render-side addresses | Medium | `app.ts:35`; `docs/PRODUCTION-READINESS.md` §9; `clientIp.test.ts` | One client can throttle everyone (observed under load); effective site-wide ceilings (e.g. search 30/min, register 5/h per bucket); IP-based brute-force limits are global, not per attacker | Account-keyed limits for authenticated routes; custom domains on one site; or establish the real client-IP header chain | Measured in production by owner **[REPO-REPORT]** |
| S-3 | **No server-side session revocation.** Logout and password reset do not invalidate existing JWTs; Remember-me tokens live 30 days | Medium | `utils/jwt.ts`, `auth.service.ts:227-260` | A stolen cookie remains valid after the victim resets their password | Add a `tokenVersion`/`sessionsValidAfter` on users, checked in `resolveUser` (already one DB read per request) | Code; acknowledged in docs |
| S-4 | **SMTP without `requireTLS`** when `SMTP_SECURE=false` | Low–Medium | `smtpTransport.ts:25-36` (no `requireTLS`) | A network attacker stripping STARTTLS could capture SMTP credentials / reset links | Set `requireTLS: true` when not using implicit TLS | Code; acknowledged (`PRODUCTION-READINESS.md:538`) |
| S-5 | **No CSP or framing protection on the SPA host.** `client/vercel.json` sets headers only for `/api/:path*` | Low | `client/vercel.json:10-15`; no CSP meta in `client/index.html` | Clickjacking of authenticated pages; no defence-in-depth if an XSS bug appears | Add `Content-Security-Policy` (`script-src 'self'`), `frame-ancestors 'none'`, `X-Content-Type-Options` for `/(.*)` in `vercel.json` | Code; production headers not re-checked |
| S-6 | **Unlimited public reads** (`/api/categories`, `/api/tags`, `/api/users/:username`, `GET /api/articles/:id/versions`, `GET /api/me/*`) | Low | §11.1 | Scraping / cheap request floods hitting MongoDB (categories is cached only with Redis) | Apply `public-read` to profiles/tags; cap in edge/WAF | Code |
| S-7 | **Unbounded `page` parameter** on offset pagination | Low | e.g. `article.validation.ts:42`, `discovery.validation.ts:38` | `?page=10000000` forces large `skip` scans — a cheap amplification request | `.max(…)` on page (e.g. 500) or keyset pagination | Code |
| S-8 | **Registration discloses existing emails** (409) | Low | `auth.service.ts:40` | Account enumeration of college addresses (rate-limited) | Accept the trade-off or return a uniform "check your email" response | Code |
| S-9 | **Unindexed regex search** on users/categories/tags | Low | `discovery.repository.ts:68-88` | CPU cost per search grows with collection size | Prefix-anchored search or Atlas Search when data grows | Code |
| S-10 | **Real environment loaded during tests and compose rehearsal.** `env.ts` calls `dotenv.config()`, so `server/.env` (here an Atlas `mongodb+srv` URI and SMTP credentials — names only inspected) is in `process.env` while tests run; both compose files use `env_file: ./server/.env` | Low (operational) | `env.ts:5`; `docker-compose*.yml`; `test/setup.ts` | A future test or a rehearsal could touch a real database or send real mail | Load `.env.test` in tests (or skip dotenv when `NODE_ENV=test`); separate `.env.compose` with a local Mongo container | Code; no actual leak observed |
| S-11 | **No backups configured** | Medium (operational) | `docs/PRODUCTION-READINESS.md:500` | Permanent data loss on accidental deletion or cluster loss | Atlas backup tier or scheduled `mongodump` | **[REPO-REPORT]** |
| S-12 | **No CI security gate / image scanning / pinned digests** | Low | §15.5, §16 | Vulnerable dependency or image could ship unnoticed | CI with `npm audit`, Dependabot, image scan | Code |
| S-13 | **Atlas least privilege and network rules unverified** | Unknown | `PRODUCTION-READINESS.md:296` | Over-privileged DB user broadens breach impact | Verify role (readWrite on `ccc_prod` only) and IP access list | **[UNKNOWN]** |
| S-14 | **PII in logs:** SMTP failure log includes the recipient address | Info | `PRODUCTION-READINESS.md:299` | Email addresses in platform logs | Log user id instead | **[REPO-REPORT]** |
| S-15 | **[Addressed in the working tree — §34.3]** **Hotlinked third-party images in articles.** The server accepts any `http(s)` image `src`; the editor turns `<img>` tags in pasted or dropped HTML into image nodes (still true in the working tree). Both images in production articles are hotlinked (Instagram CDN, img.etimg.com) | Medium (privacy/integrity) | `tiptapContent.ts` (`isSafeUrl`), `articleImage.ts` `parseHTML`; §33.2 | Every reader's IP and user agent go to the third-party host; images change or disappear at the host's discretion (the Instagram URL carries an expiry for 2026-10-13); copyright of copied images is unchecked | Decide between (a) server-side: accept only URLs of this deployment's own storage for new images, keeping existing ones; (b) client-side: drop pasted external images and ask for an upload; (c) accept and document. See §33.3 | **[PROD-OBSERVED]**, code |
| S-16 | **[Addressed in the working tree — §34.3]** **Draft images are public by URL.** Cloudinary `upload`-type assets (and local dev files) are reachable by anyone who has the URL, including images in unpublished drafts | Low | `storage.ts` | A leaked URL exposes an unpublished image (URLs are random UUIDs, not guessable) | Accept for now; signed/authenticated delivery if drafts ever hold sensitive images | **[WORKING-TREE]**, code |

**CSRF note.** Requests lacking all of `Origin`, `Referer` and `Sec-Fetch-Site` pass `verifyOrigin`. Browsers always send `Sec-Fetch-Site` (modern) or `Origin` on cross-site POSTs, and `SameSite=Lax` withholds the cookie on cross-site subresource POSTs, so this is acceptable; it is noted for completeness.

**Not found:** authentication bypass, privilege escalation path, NoSQL operator injection path, raw HTML rendering, or secrets in the repository. This statement is limited to a code review; it is not a certification that the application is secure.

---

## 23. Monitoring and Observability

| Capability | Status | Detail |
|---|---|---|
| Application logs | Implemented | `utils/logger.ts`: `[ISO time] LEVEL [host:pid] message` to stdout/stderr; level via `LOG_LEVEL` |
| Structured (JSON) logging | Absent | Deliberately deferred (`docs/DEPLOYMENT.md` §9) |
| Request/access logging | **Absent** | No per-request log; only errors, 429s, CSRF blocks |
| Request correlation | Implemented | `X-Request-Id` on every response; included in error and rate-limit logs |
| Error tracking (Sentry etc.) | Absent | — |
| Performance monitoring / metrics | Absent | No latency histograms, event-loop lag, pool usage, cache hit rate |
| Infrastructure metrics | Platform dashboards only (Render, Atlas) | Not configured from the repo |
| Health endpoints | Implemented | §9.4; Render health check on `/api/health` **[REPO-REPORT]** |
| Uptime checks / alerting | Absent | Recommended in docs, "not set up" (`PRODUCTION-READINESS.md:501`) |
| Centralized logs | Absent | Platform console only |
| Distributed tracing | Absent | Request id only |
| Database / Redis monitoring | Atlas dashboard; Redis none | Readiness reports `redis` status |
| Worker observability | Implemented (when used) | Job lifecycle logs; loopback `/health` with per-queue counts |
| Deployment notifications | Unknown | Platform settings not in repo |

**What an operator can see today:**

| Situation | Observable signal |
|---|---|
| API slow | Nothing automatic. Users notice; Render CPU/memory graphs; no latency metric |
| DB connections exhausted | Error logs on failing requests (`Unhandled error …`), `/api/health` or `/ready` 503 if the driver disconnects; Atlas connection graph |
| Redis unavailable | One `Redis unavailable …; running degraded.` warning per transition; readiness shows `redis: unavailable` (not in production) |
| Scheduled job fails | `Scheduler tick failed: …` / `Scheduled publication failed for article …` error logs; article stays `SCHEDULED` |
| HTTP error rate rises | 5xx are logged individually; 4xx only at debug; no rate/ratio |
| Memory grows | Render memory graph only |
| Deployment fails | Platform build logs; env validation prints every invalid variable and exits 1 |

**Recommended strategy [PROPOSED]:** (1) external uptime check on `/api/health` with alerting; (2) Render and Atlas alerts (CPU, memory, connections); (3) an error tracker on server and client; (4) a minimal access log line (method, route, status, duration, request id); (5) later, OpenTelemetry metrics/traces exported to a hosted backend.

---

## 24. Failure Handling and Recovery

| # | Scenario | Expected behaviour (from code) | Mechanism | Tested? | User impact | Recovery | Improvement |
|---|---|---|---|---|---|---|---|
| 1 | MongoDB unavailable at startup | Logs error, exits 1 | `server.ts:57-65` | Unit (env/startup partially) | API down | Platform restart once DB is back | — |
| 1b | MongoDB lost while running | Driver retries; requests fail → 500 envelope; `/api/health` and `/ready` → 503 | `database.ts` listeners, `health.service.ts` | Health tests | Errors for all DB-backed routes | Automatic on reconnect | Query `maxTimeMS`; alerting |
| 2 | Redis unavailable | Rate limits fall back to per-process; cache bypassed; email sent inline; readiness stays 200 | `rateLimitStore.ts`, `utils/cache.ts`, `queues.ts` | `redisDegraded.test.ts` (mock) | None/minor latency | Automatic reconnect | — |
| 3 | API process crash | `uncaughtException`/`unhandledRejection` → graceful shutdown → exit 1 | `server.ts:39-50` | `gracefulShutdown.test.ts` | Requests fail until restart (cold start on free tier) | Platform restart | Restart policy documented; >1 instance |
| 4 | Scheduled job fails | Error logged; article stays `SCHEDULED`; retried next tick (or BullMQ backoff) | `publishScheduled.job.ts` | `publishScheduled.job.test.ts` | Delayed publication | Automatic | Alert on repeated failure |
| 5 | Multiple instances run the same job | Conditional update — exactly one publishes, one audit record | `article.repository.ts:459-485` | Concurrent tests | None | — | Queue mode when scaled |
| 6 | External API (SMTP) times out | Inline mode: delivery failure logged, request still succeeds (link not delivered); queue mode: 5 retries over ~7.5 min | `smtpTransport.ts:33-35`; `queues.ts` | `smtpTransport.test.ts`, `processors.test.ts`; container test per report | User may not receive email; can request again | Resend | Enable queue mode in production |
| 7 | Slow database query | No per-query timeout; request waits | — | No | Slow pages | — | `maxTimeMS`, slow-query alerts |
| 8 | Memory limit exceeded | Platform kills container (OOM) | — | No | Outage until restart | Platform restart | Memory alerts; soak test |
| 9 | Regression deployed | No CI gate | — | — | Varies | Platform "redeploy previous" (`docs/DEPLOYMENT.md` §13) | CI + staging |
| 10 | Malformed data | 400 `VALIDATION_ERROR` with field messages; malformed JSON 400; > 1 MB → 413 | `validate.ts`, `errorHandler.ts:20-33` | Yes (many) | Clear error | — | — |
| 11 | Invalid uploaded file | Working tree: 415 `MEDIA_UNSUPPORTED_TYPE` (wrong/forged type, SVG, GIF), 413 `MEDIA_TOO_LARGE` (bytes, dimensions, pixels); nothing is stored | `media.service.ts`, `imageInspection.ts` | `media.test.ts` | Clear message in the upload dialog | — | — |
| 11b | Image storage (Cloudinary) unavailable | Upload → 502 `MEDIA_STORAGE_FAILED`, nothing recorded; cleanup → removal retried 3× then the record is kept with `lastDeleteError` for the next run; Cloudinary "not found" counts as deleted | `storage.ts`, `media.service.ts` | `media.test.ts` (mocked) | Author retries the upload | Automatic on next run | Alert on cleanup exit code 1 |
| 11c | Reviewer loses publishing permission with schedules pending | Revocation withdraws them (back to `APPROVED`, audited); the scheduler also refuses any schedule whose creator is no longer authorized | `publishing.service.ts`, `userAdmin.service.ts` | `reviewerPublishing.test.ts` incl. a race test | Article waits in Approved for an administrator | Admin reschedules | — |
| 12 | Rate limit exceeded | 429 `RATE_LIMITED` + `Retry-After`; warning log | `rateLimit.ts:36-48` | `httpSecurity.test.ts` | Must wait (possibly due to other users — S-2) | Window expiry | Per-account keys |

---

## 25. Implemented vs. Planned Features

### A. Implemented (code + passing tests)

Registration with college domain, email verification, login/logout/Remember me, password reset, teacher approval, reviewer grant/revoke, archive/restore, admin bootstrap; public profiles with username history; TipTap editor (headings, lists, quotes, code blocks, links, inline marks), drafts, autosave, versions, version comparison, categories, tags; submission/withdraw/state machine; atomic reviewer claim with timeout, release, admin reassign, inline + overall review feedback, three decisions; revisions and resubmission; publish now, schedule, cancel, unpublish, featured nomination/approval; likes, comments, replies, comment likes/edit/soft delete, reposts, bookmarks, share, quote share, reports, removal requests, warnings; explore, search, filters, sorts, trending, featured, category follow, personalized feed; view tracking with dedup and retention, author and admin analytics, audit log; theming, command palette, reading tools; security middleware and production guards; health/readiness/liveness, graceful shutdown; Redis shared rate limits and cache; BullMQ worker.

### B. Partially implemented or not fully verified

| Item | Gap |
|---|---|
| Redis layer, worker, multi-instance operation | Never deployed to production; live-Redis tests skipped in this run |
| Admin user management (teacher onboarding) | Implemented and tested; not verified in production |
| Scheduled publishing in production | Not verified; free-tier sleep delays it |
| Image upload, reviewer publishing permission, inline annotations, policy pages, article metadata | Implemented and tested in the **uncommitted working tree**; not deployed (§33) |
| Cloudinary storage | Implemented; verified only against a mocked HTTP layer; no credentials exist in any environment |
| Image display in production | Renders hotlinked third-party images created by pasting HTML (S-15) |
| Underline formatting | Editor allows it; server rejects it (S-1) |
| `shareCount` | Field exists; never incremented |
| Engagement reconciliation | Runs only in the worker; measure-only by default |
| Responsive/accessibility behaviour | Implemented in code; no automated browser/a11y verification |
| Load capacity | Measured on one endpoint up to 100 VUs only |
| Deployed revision | Unknown for commits after 2026-09-27 |

### C. Planned or not implemented

| Capability | Relevant now? |
|---|---|
| Deploying image upload with Cloudinary credentials | **Yes** — code exists in the working tree; needs commit, deploy and an account (§33.4) |
| Self-service account deletion (`POST /api/me/account-deletion`) | **Yes** — documented in API.md, missing |
| CI pipeline | **Yes** — cheapest high-value improvement |
| Backups, uptime monitoring, alerting | **Yes** — production hygiene |
| Session revocation | Yes (security) |
| Browser E2E (Playwright) | Yes once CI exists |
| Multiple API replicas / dedicated worker service | Only when traffic or availability needs justify paid hosting; code is ready |
| Distributed queue / scheduler coordination | Already implemented (BullMQ); deploy when scaling |
| Advanced caching, CDN for API | Not needed at college scale; measure first |
| Read replicas, sharding, autoscaling | Not justified for a single-college platform today |
| Distributed tracing, centralized monitoring | Later; start with uptime + error tracking |
| Search engine (Atlas Search/Elasticsearch) | Only if content volume makes regex/`$text` inadequate |
| Notifications, followers, chat, video | Explicitly out of scope (`CLAUDE.md` §4) |

---

## 26. Architectural Limitations and Technical Debt

| # | Issue | Evidence | Severity | Impact | Recommended fix | Effort | Priority |
|---|---|---|---|---|---|---|---|
| D-1 | Underline mark mismatch (S-1) | §22 | Medium | Draft save failures | Disable or allow underline; contract test | Small | P1 |
| D-2 | No CI | §16 | High (process) | Regressions can ship | GitHub Actions: typecheck, lint, format, test, build for both packages | Small | P1 |
| D-3 | Image upload not deployed; production hotlinks third-party images | §33 | Medium (product/privacy) | Images can disappear; readers' IPs go to third parties | Deploy the working tree with Cloudinary configured; decide S-15 | Small (config) | P1 |
| D-4 | Account deletion missing | `docs/TESTING.md` §4 | Medium | Documented contract unmet | Implement archive-on-delete flow | Medium | P2 |
| D-5 | Shared rate-limit buckets | §11.3 | Medium | Cross-user throttling | Account keys / topology change | Medium | P1 |
| D-6 | No session revocation | S-3 | Medium | Stolen cookies outlive reset | `tokenVersion` check | Small | P1 |
| D-7 | No backups/monitoring | §23 | Medium | Data loss, silent outages | Atlas backups, uptime + alerts | Small | P1 |
| D-8 | Non-atomic multi-document writes (interaction + counter; publish + audit) | `interaction.service.ts:53-66`; `publishing.service.ts:150-170` | Low | Counter drift; rare missing audit entry | Enable reconciliation apply in worker; or transactions (Atlas supports them) | Medium | P3 |
| D-9 | Offset pagination with unbounded `page`; `countDocuments` per request | §8.3 | Low | Cost grows with data | Cap page; keyset for feeds; cache counts | Medium | P3 |
| D-10 | Unindexed regex search | §8.3 | Low | Grows with users/tags | Anchored prefix search / Atlas Search | Medium | P4 |
| D-11 | Large modules | `article.repository.ts` 853 lines, `article.service.ts` 717 | Low | Maintainability | Split by concern (publishing/review queries) | Medium | P4 |
| D-12 | Tests load real `.env`; compose uses `server/.env` | S-10 | Low | Accidental real-resource use | `.env.test`, compose-specific env | Small | P2 |
| D-13 | Free-tier hosting | §14 | Medium (ops) | Cold starts, delayed schedules, unknown limits | Always-on instance before wider launch | Small (cost) | P2 |
| D-14 | Load tests not reproducible | §21.1 | Medium (evidence) | Capacity claims unverifiable | Commit k6 scripts and raw summaries | Small | P2 |
| D-15 | Initial bundle growth (372.9 → 440.5 kB) | §13.2 | Low | Slower first load on mobile | Inspect with `ANALYZE=1`; budget check in CI | Small | P3 |
| D-16 | 15-min sessions without renewal | §7.4 | Low (UX) | Lost editing sessions | Sliding renewal or longer default | Small | P3 |
| D-17 | No API compression middleware | §13.1 | Low | Larger payloads if the edge does not compress | Verify edge gzip/brotli; add `compression` only if needed | Small | P4 |
| D-18 | `MaxListenersExceededWarning` in test runs | §19.1 | Info | Possible listener leak in test harness | Investigate with `--trace-warnings` | Small | P4 |
| D-19 | Documentation drift (`ccc_view` vs `ccc_vid`; test counts) | §4.7, §19.2 | Info | Confusing reports | **Fixed 2026-10-11** in `docs/SECURITY.md` and `docs/PRODUCTION-READINESS.md` | Small | — |
| D-20 | Media cleanup not scheduled | §12.1 | Low | Unused uploads accumulate (storage cost only) | Daily Render Cron Job running `node dist/scripts/cleanupMedia.js` | Small | P2 |
| D-21 | Article metadata is client-side only | §33.1.7 | Low | Link-preview bots see the generic site card | Edge function or prerendering for `/articles/:slug` if previews matter | Medium | P3 |

No circular-dependency analysis tool is configured; none was run, so circular imports are **not assessed**.

---

## 27. Improvement Roadmap

Everything in this section is **[PROPOSED]** — none of it is implemented.

### Phase 1 — Essential correctness and security

| Recommendation | Why / current limitation | Change | Prerequisites | Complexity | Benefit | Risks | How to test | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| Fix underline mismatch | S-1 | `underline: false` in StarterKit (or allow mark) | — | Small | Authoring reliability | None | Contract test: every client extension's JSON validates on server | Ctrl+U either unavailable or saved successfully; test green |
| Add CI | D-2 | Workflow running typecheck, lint, format:check, test, build for both packages on push/PR | GitHub Actions | Small | Prevents regressions | Long server suite (~20 min) — cache MongoDB binary, consider `isolate: false` | Open a PR with a failing test | PR blocked on failure |
| Session revocation | S-3 | `sessionVersion` on user; include in JWT; bump on reset/logout-all | Migration default 0 | Small | Stolen-session containment | Logs out all devices on reset | API tests | Old cookie → 401 after reset |
| SMTP `requireTLS` | S-4 | Set when `SMTP_SECURE=false` | Provider supports STARTTLS | Small | Credential protection | Misconfigured provider fails | Unit test on transport options | Option present |
| Frontend security headers | S-5 | CSP, `frame-ancestors`, `nosniff` in `vercel.json` | Check inline styles/fonts | Small | Defence in depth | CSP breaking assets | Browser check of all routes | Headers present; no CSP violations |
| Bound `page` | S-7 | `.max()` on page schemas | — | Small | Removes amplification | Deep links beyond max | Validation tests | `page>max` → 400 |
| Backups + uptime alerts | S-11 | Atlas backups or scheduled `mongodump`; uptime monitor | Account access | Small | Recoverability, visibility | Cost | Restore drill | Successful restore documented |
| Implement account deletion | D-4 | Documented endpoint → archive flow | Product sign-off | Medium | Contract compliance | Data-retention rules | API + journey tests | Endpoint matches `docs/API.md` §8 |

### Phase 2 — Performance and reliability

| Recommendation | Why | Change | Complexity | How to test / acceptance |
|---|---|---|---|---|
| Reproducible load tests | D-14 | Commit k6 scripts (baseline, load, stress, mixed) and raw JSON summaries; run on staging | Small | Re-runs within ±15% p95 |
| Always-on hosting tier | D-13 | Paid Render instance; record CPU/RAM | Small | No cold start; scheduled publish within 60 s |
| Access logs + error tracking | §23 | One log line per request (status, duration, id); Sentry-like tracker | Small–Medium | Every 5xx visible with request id |
| Query timeouts | §24 #7 | `maxTimeMS` defaults; slow-query logging | Small | Slow query → bounded failure, logged |
| Enable queue mode in production | §12 | Managed Redis + Render Background Worker; `JOB_QUEUE_ENABLED=true` | Medium | Emails retried on SMTP failure; queue health 200 |
| Bundle budget | D-15 | Size check in CI | Small | Entry chunk ≤ agreed budget |

### Phase 3 — Horizontal scalability

| Recommendation | Prerequisites | Change | How to test / acceptance |
|---|---|---|---|
| Two API instances | Redis (Phase 2), paid plan | `RATE_LIMIT_INSTANCE_COUNT=2`, `MONGODB_MAX_POOL_SIZE` sized to the Atlas limit | Multi-instance k6 test: throughput scales ≥ 1.6×; shared limits exact |
| Fix client-IP keying | Topology decision | Custom domains (`app.`/`api.`) or verified header chain; account-keyed limits | Forged headers still ignored; per-client buckets observed |
| Shared object storage for uploads | Upload feature | Object storage + CDN, signed uploads | Upload on instance A visible on B |

### Phase 4 — Larger-scale operations (only if justified by measured demand)

Autoscaling on CPU/latency; OpenTelemetry metrics/traces; Atlas dedicated tier with read preference for analytics; Atlas Search for full-text; CDN/WAF with edge rate limiting. Acceptance for each: a measured bottleneck that the change removes in a repeat test.

---

## 28. Development Timeline

Reconstructed from `git log` (29 commits, 2026-09-18 → 2026-10-08) and the phase plan in `docs/DEVELOPMENT-PLAN.md`. Test counts per phase are recorded only where documents state them.

| Date | Commit | Phase / objective | Main changes | Tests / results recorded |
|---|---|---|---|---|
| 09-18 | `6f1e2a2`, `94905ba` | Initial commit; **Phase 0 Foundation** | client/server scaffold, TS, ESLint/Prettier, env, MongoDB, health, CORS, routing (63 files) | — |
| 09-18 | `f97c662` | **Phase 1 Authentication** | User model, registration, verification, login, cookies, reset (59 files) | auth tests |
| 09-18 | `ed2ade9` | **Phase 2 Profiles/roles** | RBAC, public profiles, username history (21 files) | — |
| 09-19 | `986584e` | **Phase 3 Article core** | TipTap editor, drafts, versions, categories, tags (42 files); image upload deferred | — |
| 09-19 | `cd6114a` | **Phase 4 Submission** | State machine, submit/withdraw | — |
| 09-19 | `893536a` | **Phase 5 Reviewer** | Queue, atomic claim, decisions | concurrent-claim test |
| 09-19 | `c10f88c` | **Phase 6 Revisions** | New versions, resubmission | — |
| 09-19 | `c2e3d8b` | **Phase 7 Publishing** | Publish/schedule/unpublish, scheduler, featured (51 files) | — |
| 09-20 | `6ee1ad7` | **Phase 8 Social** | Likes, comments, replies, reposts, bookmarks, reports, sharing (62 files) | — |
| 09-20 | `6049ab9` | **Phase 9 Discovery** | Explore, search, trending, featured, follows, feed | — |
| 09-20 | `f661c56` | **Phase 10 Analytics** | View events, dedup, owner/admin analytics | — |
| 09-20 | `ab3ae7c` | **Phase 11 Admin/moderation** | Reports, removal requests, warnings, audit log | — |
| 09-22 | `d97f704` | **Phase 12 UI polish** | Shared design system (97 files) | Browser checks per docs (no artifacts) |
| 09-22 | `c6ef41f` | **Phase 13 Security** | Headers, CORS callback, CSRF fixes, security tests | 96 security tests (per `TESTING.md`) |
| 09-23 | `6bb4208` | **Phase 14 Testing** | Unit layer, coverage tooling, journeys | — |
| 09-24 | `adbbd36` | **Phase 15 Performance + Phase 16 Deployment** | Code splitting (897.6 → 372.9 kB), N+1 fixes, index-plan tests; SMTP transport, startup guards, Dockerfiles | 914/914 server tests; Docker build/run locally |
| 09-25 | `2e951f3`, `d74b650` | Production fixes; admin bootstrap | Vercel `/api` proxy, session confirmation, category seeding, editor fixes; bootstrap endpoint | 24 bootstrap tests |
| 09-26 | `7eb8e04`, `aa17c9c` | Production audit | Proxy keying tests; readiness and load-test reports | 954 server / 42 client; k6 up to 100 VUs |
| 09-27 | `4423314`, `9642f34` | Admin user management | Teacher approval, reviewer grant, archive | 993 server / 60 client |
| 10-05 | `4977085` | Scalability phase 1 | Readiness/liveness, graceful drain, request ids, pool config, scheduler safety | rehearsal per `SCALABILITY.md` |
| 10-06 | `77daa0a` | Scalability phase 2 — Redis | Shared limits, cache, invalidation | — |
| 10-06 | `0a9f1e0` | Scalability phase 3 — workers | BullMQ queues, worker process | — |
| 10-07 | `e4972aa` | UI/UX redesign | 97 files | — |
| 10-08 | `81dcb4a` | Premium frontend redesign | 71 files | This audit: 1,091 server / 78 client tests passing |

Gaps: no changelog or per-phase report files are committed (`docs/ARCHITECTURE.md` refers to a "Phase 15 report" that is not in the repository); the scalability and redesign phases have no recorded test results apart from `docs/SCALABILITY.md`.

---

## 29. Local Setup and Operational Commands

All commands come from `package.json` scripts, `README.md`, `docs/DEPLOYMENT.md` and `docs/SCALABILITY.md`.

### 29.1 Prerequisites

Node.js ≥ 20.19 (22 recommended, matching Docker); npm; a **development** MongoDB (local `mongodb://127.0.0.1:27017/ccc_dev` or a separate Atlas database — never `ccc_prod`); optional Redis 7 for queue/cache testing; optional Docker Desktop.

### 29.2 Setup

```bash
git clone https://github.com/chiragvaze/C3.git
```

```bash
cd C3/server && npm install && cp .env.example .env
```

Edit `server/.env`: `MONGODB_URI`, a real random `JWT_SECRET`, `COLLEGE_EMAIL_DOMAINS`, `CLIENT_URL=http://localhost:5173`, `MAIL_TRANSPORT=file` (emails are written to `server/.mail/`).

```bash
cd C3/client && npm install && cp .env.example .env
```

### 29.3 Run

| Task | Directory | Command |
|---|---|---|
| API (watch mode) | `server/` | `npm run dev` |
| Worker (watch; needs `REDIS_URL` + `JOB_QUEUE_ENABLED=true`) | `server/` | `npm run dev:worker` |
| Frontend dev server (port 5173) | `client/` | `npm run dev` |
| Seed categories manually | `server/` | `npm run seed:categories` |
| Grant a role locally (refuses production) | `server/` | `npm run grant:role` (see `server/src/scripts/grantRole.ts` for arguments) |
| Production build | `server/` / `client/` | `npm run build` |
| Run built API / worker | `server/` | `npm start` / `npm run worker` |
| Preview built frontend | `client/` | `npm run preview` |
| Bundle analysis | `client/` | `ANALYZE=1 npm run build` (writes `dist/stats.html`) |
| Remove unused uploads (working tree) | `server/` | `npm run media:cleanup` (source) / `node dist/scripts/cleanupMedia.js` (build) |
| Stop dev servers | — | `Ctrl+C` in each terminal |

### 29.4 Quality checks

| Check | Command (in `server/` and `client/`) |
|---|---|
| Type check | `npm run typecheck` |
| Lint / autofix | `npm run lint` / `npm run lint:fix` |
| Format check / write | `npm run format:check` / `npm run format` |
| Tests | `npm test` (server ≈ 20 min on the audit machine; first run downloads a MongoDB binary) |
| Coverage | `npm run test:coverage` |
| Live Redis tests (opt-in) | `REDIS_TEST_URL=redis://127.0.0.1:6379 npx vitest run src/config/redis.live.test.ts` (server) |

### 29.5 Health

```bash
curl -i http://localhost:5000/api/health
```

```bash
curl -i http://localhost:5000/ready
```

### 29.6 Docker (requires Docker Desktop running; **check `server/.env` points at a development database first**)

```bash
docker compose up --build
```

```bash
docker compose -f docker-compose.scale.yml up --build
```

```bash
docker compose -f docker-compose.scale.yml logs -f worker
```

```bash
docker compose -f docker-compose.scale.yml down
```

Image-only builds are documented in `docs/DEPLOYMENT.md` §11 (`docker build` of `server/` and `client/` with `--build-arg VITE_API_BASE_URL=…`).

### 29.7 Browser tests and k6

No browser-test or k6 command exists in the repository. Do not run load tests against production: shared rate-limit buckets throttle real users (§11.3).

### 29.8 Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Server exits with "Invalid environment configuration" | A required variable is missing/invalid; the message lists each field |
| `Port 5000 is already in use` | Another process (or the compose LB) holds the port |
| Login works but session disappears | `CLIENT_URL` mismatch, or cross-site API without the `/api` proxy (SameSite) |
| 403 "Request origin is not allowed" | Frontend origin differs from `CLIENT_URL` |
| No verification email locally | Look in `server/.mail/` (file transport) |
| Tests hang on first run | MongoDB memory-server downloading its binary (hook timeout 300 s) |

---

## 30. Production Deployment Runbook

Steps marked **verified** were performed by the project owner per `docs/PRODUCTION-READINESS.md`; everything else is **proposed**.

### 30.1 Prerequisites

Render, Vercel, MongoDB Atlas and SMTP-provider accounts; `main` passing all checks locally (no CI exists); a generated `JWT_SECRET` (≥ 32 random characters).

### 30.2 Backend (Render) — verified configuration

1. Web Service from this repo, **Root Directory `server`**, Docker runtime (Dockerfile `./Dockerfile`, context `.`).
2. Environment: `NODE_ENV=production`, `MONGODB_URI`, `CLIENT_URL=https://<vercel-host>`, `JWT_SECRET`, `COLLEGE_EMAIL_DOMAINS`, `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` (+ optional tuning from §17).
3. Health Check Path: `/api/health`.
4. Deploy; logs should show `MongoDB connected (database: …)`, `Publication scheduler started (every 60s).`, `Core Coding Club API listening on port …` (working tree; `CCC API listening …` at `81dcb4a`).
5. Working tree only — image uploads: `MEDIA_STORAGE=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (startup refuses `cloudinary` without all three). Without them production starts normally with uploads off. Add a daily Render Cron Job from the same image and environment running `node dist/scripts/cleanupMedia.js` (§33.4).

### 30.3 Frontend (Vercel) — verified configuration

1. Project root `client/`; build `npm run build`; output `dist`.
2. `VITE_API_BASE_URL=/api` (build-time).
3. `client/vercel.json` rewrites `/api/*` to the Render origin (update the destination if the backend URL changes) and falls back to `index.html`.

### 30.4 Post-deployment verification (proposed checklist; read-only first)

1. `GET https://<frontend>/api/health` → 200, `database: connected`.
2. Response headers include HSTS, CSP, `no-store`.
3. SPA deep link (e.g. `/articles/<slug>`) loads.
4. Register a test student → email arrives → verify → login → `GET /api/auth/me` 200.
5. Unauthenticated `GET /api/admin/audit-logs` → 401.
6. `POST /api/bootstrap/admin` → 404 (bootstrap closed).
7. If testing scheduling, schedule a test article a few minutes ahead and confirm publication (instance must be awake).
8. Working tree: upload a small PNG in the editor; the inserted image's URL must start with `https://res.cloudinary.com/<cloud>/`, it must appear in the Cloudinary media library under `CLOUDINARY_FOLDER`, and it must still load after a Render restart and after a redeploy (persistence check, §33.2).

### 30.5 Optional Redis + worker (proposed — never done in production)

Provision managed Redis (TLS `rediss://`, persistence, `noeviction`); set `REDIS_URL` and `JOB_QUEUE_ENABLED=true` on the API **and** a new Background Worker service running `npm run worker` (or `node dist/worker.js`) from the same image; set `RATE_LIMIT_INSTANCE_COUNT` to the API instance count; verify `/ready` shows `redis: connected` and the worker logs schedule registration.

### 30.6 Logs, rollback, troubleshooting

- **Logs:** Render service logs (API), Vercel deployment/function logs (rewrite), Atlas metrics.
- **Rollback:** "redeploy previous" in Render/Vercel (`docs/DEPLOYMENT.md` §13). No schema migrations exist, so code rollback needs no DB step. Data rollback requires a backup — **none is configured**.
- **Troubleshooting:** startup exit → read the env-validation list; 403 on POST → `CLIENT_URL` mismatch; lost sessions → the API must be reached through the `/api` rewrite; widespread 429 → shared buckets (S-2); delayed scheduled posts → free instance asleep.

---

## 31. Final Technical Assessment

1. **What does C3 currently do?** A college publication platform: verified members write TipTap articles that pass a server-enforced review pipeline before admins publish them; the public reads; members engage socially; admins moderate and view analytics.
2. **Complete technology stack?** React 19, React Router 7, Vite 7, Tailwind 4, TipTap 3 · Node 22, Express 5, TypeScript 5.9, Zod 4, Mongoose 8/MongoDB, argon2, JWT, helmet, express-rate-limit · optional ioredis + BullMQ · nodemailer/SMTP · Vitest, supertest, mongodb-memory-server, Testing Library · Docker, nginx · Vercel, Render, Atlas, Brevo (§3).
3. **Main architectural components?** SPA; Express modular monolith (17 modules, controller/service/repository); MongoDB (15 collections); optional Redis; optional worker; in-process scheduler (§5).
4. **Request flow?** Browser → Vercel `/api` rewrite → Render → Express (request id → helmet → CORS → JSON → cookies → origin check → route limiter → auth (DB user load) → role → Zod → controller → service → repository) → MongoDB → standard envelope (§5.2, §6.2).
5. **Authentication?** Argon2id passwords; HS256 JWT in an HttpOnly SameSite=Lax cookie; user and role re-read per request; email verification and teacher approval gate login (§7).
6. **Submission and publication?** Ten-state machine enforced in `articleState.ts` and in every update filter; atomic reviewer claim with lock timeout; admin publish/schedule; idempotent scheduler (§4.3–4.4).
7. **Data storage and querying?** Mongoose models with declared indexes, TTL retention, unique indexes for concurrency, denormalised counters, offset pagination, two aggregation pipelines, no transactions (§8).
8. **Scalability mechanisms implemented?** Stateless instances, readiness/liveness, graceful shutdown, request ids, configurable pool, Redis-shared rate limits, read-through cache with generation invalidation, BullMQ worker, idempotent jobs (§9–12).
9. **Redis's contribution?** In code: shared rate-limit counters, a 30 s/300 s cache for four public endpoints, and the job queue. In production: **none**, because Redis is not deployed; its benefit has never been measured (§10.4).
10. **Horizontal scaling supported by the code?** Yes (§9.2 A).
11. **Configured in deployment?** Only in the local `docker-compose.scale.yml` rehearsal; production is one instance (§9.2 B).
12. **Multi-instance deployment tested?** Locally, per the repository's own report; never in production; not re-run by this audit (§9.2 C).
13. **DB or Redis unavailable?** MongoDB down at boot → process exits; while running → 500s and 503 health until the driver reconnects. Redis down → transparent fallback (per-process limits, no cache, inline email); readiness stays 200 (§24).
14. **Performance optimizations?** Route code splitting, N+1 fixes, index-plan guard, compound indexes, bounded limits, optional cache, debounced autosave (§13).
15. **Actual load-test results?** At `GET /api/categories`: 25 VUs p95 362 ms; 50 VUs p95 595 ms (~40 req/s); 100 VUs p95 2.58 s (~50 req/s); 0% HTTP failures. Mixed tests were dominated by 429s (§21.2). **[REPO-REPORT]**
16. **What do they establish?** That the free-tier single instance served one lightweight read at ~40 req/s with sub-second p95, and degraded sharply between 50 and 100 VUs without HTTP failures.
17. **What do they not establish?** Capacity for real users, writes, authenticated flows, search, the editor, multiple instances, or the Redis cache; any "supports N users" figure; reproducibility (no scripts). The 150–500 VU figures are unsupported (§21.6).
18. **Which tests have been performed?** Server unit, API/integration, security, concurrency, query-count/index-plan and journey tests; client unit/component tests; static checks; historical owner-run production smoke and k6 tests; no browser E2E (§18–20).
19. **Latest verified test results?** 2026-10-09: server 1,091 passed / 15 skipped / 0 failed (59 files + 2 skipped live-Redis files); client 78/78; typecheck, lint, format, build pass; `npm audit` 0 vulnerabilities (§19).
20. **Deployment and CI/CD mechanisms?** Dockerfiles and compose files; Render + Vercel platform builds; **no CI/CD in the repository** (§15–16).
21. **Most important security risks?** Shared rate-limit buckets; no session revocation; SMTP without `requireTLS`; no SPA CSP/anti-framing; no backups; unverified Atlas privileges (§22).
22. **Most important scalability limitations?** Single free-tier instance; Redis/worker not deployed; IP keying; offset pagination and per-request counts; trending computed per request without cache; no metrics to guide scaling (§9.7).
23. **What next?** Fix S-1, add CI, session revocation, backups + uptime alerts, SMTP TLS, SPA headers; then reproducible staging load tests and always-on hosting; then Redis + worker + second instance (§27).
24. **Evidence needed for production readiness?** CI green on every merge; restore-tested backups; uptime/error alerting; production verification of teacher onboarding, scheduling, moderation, logout/reset; committed, repeatable load tests on a mixed workload meeting agreed SLOs; resolved IP-keying; a documented deployed revision.
25. **What can confidently be claimed in a presentation?**
    - "C3 implements a complete, server-enforced editorial workflow with an atomic, concurrency-tested reviewer claim."
    - "The codebase is strict TypeScript, lint-clean, and has 1,091 passing server tests and 78 client tests (2026-10-09)."
    - "Security controls include Argon2id, HttpOnly SameSite cookies, CSRF origin checks, strict CORS, CSP/HSTS on the API, schema validation and a rich-text allow-list."
    - "The backend is designed for horizontal scaling with Redis-shared rate limits, caching and a BullMQ worker, rehearsed locally with two replicas."
    - "In production on free-tier hosting, a single instance sustained ~40 req/s with 595 ms p95 at 50 k6 VUs on a lightweight endpoint."
    - **Do not claim:** a supported user count, production multi-instance or Redis operation, **image uploads in production** (they exist only in the undeployed working tree), Cloudinary verified against a real account, CI/CD, monitoring, or the 150–500 VU results.

### Readiness scorecard (informal, descriptive — not a certification)

| Dimension | Rating | Basis |
|---|---|---|
| Functional completeness | **Moderate–Strong** | Nearly all PRD workflows implemented and tested; image upload and account deletion missing; underline defect |
| Code quality | **Strong** | Strict TS, zero lint/format issues, clear module layering, thorough inline rationale; a few large modules |
| Testing | **Strong (server) / Moderate (client) / Weak (E2E)** | 1,091 server tests incl. concurrency and security; 78 client tests over 11 files; no browser E2E; no CI to enforce |
| Security | **Moderate–Strong** | Strong code-level controls; open issues S-2–S-5, S-11; no pen-test |
| Performance | **Moderate** | Sensible indexes and splitting; only one endpoint measured; degradation at 100 VUs; no runtime front-end metrics |
| Scalability | **Moderate (design) / Weak (deployed)** | Code ready for replicas; production single free instance without Redis |
| Reliability | **Moderate** | Health probes, graceful shutdown, idempotent jobs, Redis fallbacks; no backups, free-tier sleep |
| Deployment maturity | **Moderate** | Working Docker-based deployment, startup guards; no IaC, no CI/CD, deployed revision unknown |
| Monitoring | **Weak** | Logs and health endpoints only; no metrics, alerting, error tracking |
| Production readiness | **Moderate — suitable for controlled college use** | Matches the project's own conclusion (`PRODUCTION-READINESS.md:588-592`); not ready for unsupervised scale |

---

## 32. Evidence and Verification Appendix

### 32.1 Commands executed in this audit (2026-10-09)

| Command | Directory | Result |
|---|---|---|
| `git ls-files`, `git log`, `git grep`, `git status --ignored` | root | 485 tracked files; 29 commits; no `.github/`, no k6 scripts, no MapLibre |
| `npm run typecheck` | client, server | Pass |
| `npm run lint` | client, server | Pass (no output) |
| `npm run format:check` | client, server | "All matched files use Prettier code style!" |
| `npx vitest run` | client | 11 files, 78/78 passed, 75.7 s |
| `npx vitest run` | server | 59 passed + 2 skipped files; 1,091 passed + 15 skipped tests; 0 failed; 1,176 s |
| `npm run build` | client | Pass; sizes in §13.2 |
| `npm run build` | server | Pass (writes git-ignored `dist/`) |
| `npm audit --omit=dev` | client, server | 0 vulnerabilities (queried the npm registry) |
| `docker --version`; `docker images` | root | Docker 29.6.2 installed; **daemon not running** — nothing built |
| `sed 's/=.*//' server/.env` | server | Variable **names** only; no values read or recorded |

Not executed (and why): any request to `corecodingcommittee.vercel.app` or `c3-backend-m1vk.onrender.com` (read-only audit; would wake the free instance and count against shared rate-limit buckets); k6 (no scripts; would affect production users); Docker builds (daemon unavailable); live-Redis tests (no Redis instance); coverage run (not needed for conclusions); starting the API locally (local `.env` points at a non-loopback Atlas database whose role could not be confirmed).

### 32.2 Evidence sources inspected

- **Server:** `app.ts`, `server.ts`, `worker.ts`, `routes/index.ts`, `config/{env,database,redis}.ts`, all `middleware/*.ts`, all 17 module route files and every `*.model.ts`, `articleState.ts`, `article.repository.ts` (claim, publish, schedule, list functions), `publishing.service.ts`, `interaction.service.ts`, `discovery.repository.ts`, `discovery.cache.ts`, `category.service.ts`, `tiptapContent.ts`, `userAdmin.service.ts`, `auth.service.ts`, `email/*`, `jobs/*`, `utils/{jwt,password,cookies,cache,logger,searchQuery,gracefulShutdown}.ts`, `test/setup.ts`, `test/helpers.ts`, `package.json`, `tsconfig.json`, `vitest.config.ts`, `Dockerfile`, `.dockerignore`, `.env.example`.
- **Client:** `package.json`, `vite.config.ts`, `vercel.json`, `Dockerfile`, `docker/nginx.conf`, `public/_redirects`, `index.html`, `routes/AppRoutes.tsx`, `routes/ProtectedRoute.tsx`, `services/apiClient.ts`, `features/articles/editor/*`, `useAutosave.ts`, `features/search/*`, `features/theme/ThemeProvider.tsx`, test file list, `node_modules/@tiptap/starter-kit/dist/index.js`.
- **Infrastructure:** `docker-compose.yml`, `docker-compose.scale.yml`, `docker/api-loadbalancer.nginx.conf`, `.gitignore`.
- **Documentation:** all 14 files in `docs/`, `README.md`, `CLAUDE.md`.

### 32.3 Claims from the audit request and their verification status

| Claim | Status |
|---|---|
| Production Dockerfile on `node:22-alpine` | **Confirmed** in code (`server/Dockerfile:15`); used by Render per report |
| MongoDB connected to `ccc_prod`, Redis connected, scheduler started (deployment logs) | Messages exist in code; `ccc_prod` confirmed by repo reports; **Redis-in-production contradicts `docs/SCALABILITY.md:39`**; logs themselves not available — **[PREV-REPORTED]** |
| Typecheck, ESLint 0 warnings, Prettier, build pass | **Reproduced** on `81dcb4a` |
| 78/78 tests (14 new) | **78/78 reproduced** for the client suite; "14 new" not verifiable |
| Complete workflow test with temporary MongoDB and local API | Consistent with `journeys.test.ts` (passing) — separate run **[PREV-REPORTED]** |
| 23 routes at 320/768 px | **No evidence** in repository — **[PREV-REPORTED]** |
| JS 2,071 → 1,019 KB, gzip 574 → 290 KB; MapLibre 946 KB | **Not supported**; no map dependency exists; repository records 897.6 → 372.9 kB |
| k6 categories-100…500 results | **Not supported**; scripts absent; conflicts with "maximum 100 VUs" (`docs/LOAD-TEST-RESULTS.md:16`) |

### 32.4 Confirmation checklist

- [x] All 32 required sections present.
- [x] No secret values included (variable names and placeholders only).
- [x] Unverified claims labelled; previously reported results kept separate (§21.6, §32.3).
- [x] Planned features not described as implemented (§25).
- [x] Scalability section distinguishes code compatibility, configuration, and deployment (§9.2).
- [x] Load-test results include source, environment and limitations (§21).
- [x] No application source, schema, configuration or environment file modified (2026-10-09 audit; the 2026-10-11 update accompanies the working-tree changes in §33.1).

### 32.5 Commands executed in the 2026-10-11 update

| Command | Directory | Result |
|---|---|---|
| `git status`, `git log origin/main`, `git diff --stat` | root | Branch `main`, level with `origin/main` at `81dcb4a`; all changes uncommitted (§33.1) |
| `curl https://corecodingcommittee.vercel.app/` and its JS chunks; `grep` for feature strings | temp dir | Title "C3 — Core Coding Committee"; no upload/policy/reviewer-publishing strings (§33.2) |
| `GET https://c3-backend-m1vk.onrender.com/api/health` | — | 200, `environment: production`, `database: connected` |
| `GET …/api/media/files/<uuid>.png`, `GET …/api/definitely-not-a-route` | — | Both `Route … not found` — the media router is absent |
| `GET …/api/articles?limit=50`, `GET …/api/articles/:slug` (public), then a `GET` of each image URL | temp dir | 3 published articles, 2 with one image each; hosts `instagram.fbom36-1.fna.fbcdn.net` and `img.etimg.com`; both returned 200 |
| `npx vitest run` | server / client | §19.1 |
| `npm run typecheck`, `lint`, `format:check`, `build` | server / client | All exit 0 (client `vite build` 10.8 s) |
| `npm audit --omit=dev` / `npm audit` | server / client | 0 production vulnerabilities; dev-only advisories (§19.3) |
| `git diff --check` | root | Exit 0 (no whitespace errors) |
| Local browser walkthrough (throwaway MongoDB, API from a temp directory without `server/.env`) | — | §20 |

Not done: any authenticated or state-changing request to production; any upload to production; reading Render/Vercel dashboards or environment settings (no access from this environment); restart or redeploy tests (would need your authorization and a deployed upload path).

---

## 33. 2026-10-11 Update: Working-Tree Changes and Production Image Storage

Everything in §33.1 is **uncommitted** on `main` (level with `origin/main` at `81dcb4a`) and **not deployed**.

### 33.1 What the working tree adds

#### 33.1.1 Branding

Public-facing text uses **Core Coding Club**, short name **C3** (header, compact mobile wordmark, lockup, footer, landing, auth pages, search, article breadcrumbs, browser metadata, `og-image.png`, `c3-lockup.svg`, email subjects/bodies and sender name, server log lines, policy pages, docs). Kept on purpose: `ccc_session` and `ccc_vid` cookies (renaming signs everyone out / resets view identity), JWT issuer `ccc` (renaming invalidates every session), `ccc:` Redis prefix, `ccc.theme` localStorage key, `ccc_dev`/`ccc_prod` database names, `ccc-server`/`ccc-client` package and image names, `--c3-*` CSS variables, `C3Mark`, `c3-*.svg`, deployment URLs (`corecodingcommittee.vercel.app`, `c3-backend-m1vk.onrender.com`). Two never-released identifiers were aligned instead: the review-draft sessionStorage key (`c3:review-draft:…`) and the default `CLOUDINARY_FOLDER` (`c3/articles`).

#### 33.1.2 Reviewer publishing permission

An administrator grants or revokes a single capability — publish, schedule and cancel the schedule of **approved** articles — to an active, verified REVIEWER (`PATCH /api/admin/users/:id/publishing`, `{canPublish: boolean}`). It is not a role: the reviewer gains no admin access, can never act on their own article, and cannot unpublish. The flag is ignored on any other role, cleared when the reviewer role is revoked, and re-read from the database on every request, so revocation applies to the very next request. Audit: `PUBLISHING_PERMISSION_GRANTED` / `_REVOKED`; publishing entries record `publishedBy`/`scheduledByRole`/`cancelledByRole`.

#### 33.1.3 Scheduled publications when publishing authority ends

*Before:* a schedule created by a reviewer still published after their permission was revoked.

*Policy now:* **a reviewer's schedule is carried out only while that reviewer still holds publishing permission.** Administrator schedules are unaffected.

| Moment | Behaviour |
|---|---|
| Admin revokes the permission, revokes the reviewer role, or archives the account | Every `SCHEDULED` article whose `publication.scheduledBy` is that account returns to `APPROVED` with the schedule cleared — nothing deleted, nothing published changes. One `ARTICLE_SCHEDULE_CANCELLED` audit entry per article (actor: the administrator; `reason`: `PUBLISHING_PERMISSION_REVOKED` / `REVIEWER_ROLE_REVOKED` / `ACCOUNT_ARCHIVED`; `scheduledBy`; `cancelledScheduledAt`). The revocation's own audit entry lists `withdrawnSchedules`. A schedule an administrator has since taken over (rescheduled) is left alone. |
| Scheduler tick | Re-reads the scheduling account just before publishing. Admin → publish. Reviewer still permitted → publish. Otherwise → cancel the schedule (back to `APPROVED`; audit actor = the scheduling account, `cancelledByRole: SCHEDULER`, `reason: PUBLISHING_PERMISSION_NOT_HELD`). Covers schedules left from before this rule and out-of-band changes. A schedule with no recorded owner (impossible through the API) keeps the previous behaviour. |
| Race | The withdrawal runs before and after the revocation write, and the scheduler's publish matches on `scheduledBy`, so a tick that checked authority a moment before the revocation finds the article already `APPROVED` and publishes nothing. Tested deterministically and with concurrent revoke + ticks. Residual: a reviewer who schedules a publication due within milliseconds, between the first sweep and the revocation write — not reachable in practice (schedules must be in the future and ticks run every 60 s). |

The article stays `APPROVED`, so an administrator (or another permitted reviewer) can reschedule it; the state machine is unchanged.

#### 33.1.4 Image upload

`POST /api/media/images` (raw body, §5.8). Formats: JPEG, PNG, WebP — decided from the bytes; SVG, GIF and anything else refused. Limits: `MEDIA_MAX_IMAGE_BYTES` (4 MiB), `MEDIA_MAX_IMAGE_DIMENSION` (8000 px), `MEDIA_MAX_IMAGE_PIXELS` (40 MP). Metadata (EXIF/XMP/IPTC/text chunks) removed; JPEG orientation kept; WebP orientation not. Storage key: random UUID + canonical extension; nothing client-supplied reaches storage. Response URL (superseded by §34.3): now `<MEDIA_PUBLIC_BASE_URL>/images/<media id>` in every environment; the Cloudinary URL (`https://res.cloudinary.com/<cloud>/image/authenticated/s--…--/v<version>/<folder>/<uuid>.<ext>`) is kept server-side. MongoDB stores only the `media` reference record and, in the article version, the URL.

#### 33.1.5 Inline annotations

Reviewers select a passage and comment; the passage is highlighted (overlaps supported), comments can be edited/deleted until submission, and unsent comments survive a reload in that tab. The server rejects a comment whose `selectedText` is not exactly the text at `[from, to)` of the reviewed version and stores 32 characters of context each side. On a later version the client re-locates a passage by exact offsets, then by text plus context; if it cannot be found unambiguously it is shown as **Passage changed** and never highlighted elsewhere. Reviews remain append-only.

#### 33.1.6 Media cleanup

`cleanupUnusedMedia` (`server/src/modules/media/media.service.ts`), run by `node dist/scripts/cleanupMedia.js`. An upload is removed only when it is older than `MEDIA_ABANDONED_UPLOAD_HOURS`, no save has referenced it within that period, and **no stored version of any article** (any status, any author) contains its URL — checked by scanning `article_versions`, so images of deleted drafts are found and images shared between articles are kept. Order: claim the record (`deletingAt`, conditional on no recent reference) → remove the file (3 attempts; "not found" = done; Cloudinary deletes with `invalidate=true` to purge CDN copies) → delete the record. Failure releases the claim and records `lastDeleteError`/`deleteAttempts`; a claim abandoned by a crash is retried after an hour. A record whose file is already gone is simply removed. A failed upload record insert removes the just-stored file. The command exits 1 if any removal failed. **Not scheduled anywhere yet.** Not handled: files in Cloudinary with no record at all (would need a listing reconciliation).

#### 33.1.7 Article metadata

`ArticlePage` sets, for a **published** article: tab title, `description` (excerpt, ≤ 160 chars), canonical URL, `og:title/description/type=article/url/image` and Twitter equivalents; the share image is the article's first `https` image, else `/og-image.png`. Unpublished articles (author/admin view) get a tab title with their status and `robots: noindex`, and none of their text goes into description or sharing tags. Missing/failed articles: `noindex`. **Limitation:** the frontend is a client-rendered SPA on Vercel, so these tags exist only after JavaScript runs. Google renders JavaScript; most link-preview bots (Slack, WhatsApp, X, LinkedIn, Facebook) read the raw `index.html` and will still show the generic Core Coding Club card. Fixing that needs an edge function or prerendering for `/articles/:slug` — not done (D-21).

#### 33.1.8 Policy pages

`/policies`, `/privacy-policy`, `/terms-of-service`, `/community-guidelines`, `/content-policy`, `/copyright-policy`, `/cookie-policy`, `/contact` — public, linked from the footer and registration. Drafts requiring legal review; organisation-specific facts (legal name, contacts, jurisdiction, retention periods, providers, effective date) are visible `[…]` placeholders.

### 33.2 Production image-storage result

| Item | Finding | Status |
|---|---|---|
| **Storage provider** | **None operated by C3.** The images shown in production are **hotlinked from third-party websites**. Cloudinary is not in use. | **Confirmed** for the 3 published articles; drafts not inspectable without credentials |
| Evidence from source code | Deployed code is from commit `81dcb4a` or earlier: `editorExtensions.ts` there says "Rendering only. There is no insertion path until image uploads exist"; no upload route exists; `tiptapContent.ts` accepts any `http(s)` image `src`; TipTap's Image extension parses `<img src>` from pasted/dropped HTML into image nodes. The working tree's upload path (Cloudinary/local) is not deployed. | **Confirmed** (code + deployed bundle) |
| Evidence from production configuration | No access to Render/Vercel settings from this environment. Indirect evidence: the deployed bundle contains no upload code and the API has no `/api/media` router (`Route … not found`), so `MEDIA_STORAGE`/`CLOUDINARY_*` cannot have any effect even if set. | **Partially verified** (settings unread) |
| Example image URL pattern | `https://instagram.fbom36-1.fna.fbcdn.net/v/t51.82787-15/…?…&oe=6ACE3ED0&…` and `https://img.etimg.com/thumb/msid-…/….jpg` (query parameters abbreviated) | **Confirmed** |
| Where the image bytes are stored | On Instagram's CDN and on The Economic Times' image server — outside C3's control. | **Confirmed** |
| What MongoDB stores | Only the external URL (plus alt text) inside the article version's TipTap JSON. No `media` records exist for them (the collection is introduced by the working tree). | **Confirmed** from the public article API; database not inspected |
| How published articles retrieve images | The reader's browser requests the third-party URL directly; the C3 API is not involved. | **Confirmed** |
| Survives application restarts | Yes — nothing is stored by the application. (`/api/health` showed `uptimeSeconds: 17` at the first request, i.e. a fresh cold start, and both images still loaded.) | **Confirmed** (by construction + observation) |
| Survives redeployments | Yes, for the same reason. | **Confirmed** by construction |
| Survives over time | **No guarantee.** The Instagram URL is a signed CDN link; its `oe` parameter decodes to **2026-10-13 14:23 UTC**, after which the image is very likely to stop loading. The ETimes image can be changed or removed by that site. | `oe` meaning is an inference from the URL format — **likely, unverified** |
| Cleanup deletes files from the provider | Not applicable to hotlinked images. In the working tree, cleanup removes Cloudinary files via the signed destroy API (verified against a mock only). | **Confirmed** (not applicable) / **Unverified** against real Cloudinary |
| Remaining uncertainty | Exact deployed commit; whether any **draft** contains other hotlinked or embedded images; Render/Vercel environment values. | — |
| Required action | (1) Decide S-15 (§33.3). (2) Re-host or replace the Instagram-hosted image before 2026-10-13 if it should stay — e.g. after deploying uploads, upload the original through the editor (only with the rights to use it). (3) To enable persistent uploads: create Cloudinary credentials, set them on Render, deploy, run the persistence check in §30.4 step 8. | — |

### 33.3 Open decision — hotlinked images (S-15) — **resolved: §34.3**

Options, from most to least protective:

1. **Server-side:** new image `src` values must be URLs of this deployment's own storage (a `media` record exists for the URL); `src` values already present in the article's stored content are grandfathered so existing articles keep saving. Changes the content-validation contract.
2. **Client-side only:** the editor drops `<img>` elements with external URLs from pasted/dropped HTML and tells the author to upload instead. Existing content untouched; the API still accepts external URLs from other clients.
3. **Accept and document** the privacy/longevity trade-off.

Not implemented pending your choice, because options 1–2 change what authors can do and option 1 changes an API contract (`CLAUDE.md` §19).

### 33.4 Manual actions

| Action | Where | Notes |
|---|---|---|
| Review, then commit and push the working tree | Git | Nothing is committed |
| Check the deployed revision and auto-deploy settings | Render and Vercel dashboards | Compare with `git log origin/main` |
| Create Cloudinary credentials | Cloudinary | A product environment for the college |
| Set `MEDIA_STORAGE=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optionally `CLOUDINARY_FOLDER`) | Render → API service → Environment | Never commit them; startup refuses `cloudinary` with any missing |
| Schedule the media cleanup | Render Cron Job (same image + environment), daily | Command `node dist/scripts/cleanupMedia.js`; non-zero exit = some removals failed |
| Persistence test after deploy | Production, with your authorization | Upload a test image to a test draft; restart the service; redeploy; confirm the image still loads and lives in Cloudinary |
| Decide S-15 and re-host the Instagram image if needed | — | Before 2026-10-13 14:23 UTC |
| Legal review of policy pages | — | Fill the `[…]` placeholders |

---

## 34. 2026-10-11 Second Update: Cloudinary Verification and Protected Image Delivery

Still uncommitted on `main` (level with `origin/main` at `81dcb4a`), not deployed.

### 34.1 Configuration actually read

`MEDIA_STORAGE`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, optional `CLOUDINARY_FOLDER` (default `c3/articles`), `CLOUDINARY_DELIVERY_TYPE` (default `authenticated`), `MEDIA_PUBLIC_BASE_URL` (`server/src/config/env.ts`). **`CLOUDINARY_URL` is not parsed.** Values are trimmed; with `MEDIA_STORAGE=cloudinary` a missing credential stops startup naming the variable, not its value; `MEDIA_PUBLIC_BASE_URL` must be https in production. No Cloudinary value reaches the client bundle (`grep` of `client/src`). **[CODE][TESTED]**

Local `server/.env` (names only inspected; shapes checked without printing): `MEDIA_STORAGE=cloudinary`, the three credentials present, cloud name `dg65hipuk`, no `CLOUDINARY_FOLDER` (→ `c3/articles`), no `CLOUDINARY_URL`. Its `MONGODB_URI` is not a loopback address, so the real-account checks below ran the API from a temporary directory against a throwaway local MongoDB, importing **only** the three Cloudinary variables, with `CLOUDINARY_FOLDER=c3/e2e-tests`. Render's settings could not be inspected.

### 34.2 Real Cloudinary results

| Check | Result |
|---|---|
| Credentials authenticate (Admin API `ping`) | **200 ok** [VERIFIED-RUN] |
| Signed upload (app path, and a minimal direct upload) | **403** — Cloudinary: "Request forbidden due to missing permissions (actions=["create"])". The API key's role does not allow creating assets. [VERIFIED-RUN] |
| Upload response / URL / presence in Cloudinary / retrieval / metadata stripping by real round trip / deletion | **Not possible** with this key — nothing was uploaded, so nothing exists to delete [NOT VERIFIED] |
| SVG, SVG labelled PNG, text named `.jpg` → 415; 5 MB file → 413; anonymous → 401 (real HTTP against the throwaway API) | **All as expected** [VERIFIED-RUN] |
| `npm run media:verify` (new) against the account | Fails at upload with the same, now logged, reason [VERIFIED-RUN] |

Required action: give the key create + delete permissions (or use a key with them) locally and on Render, then run `media:verify`.

### 34.3 Changes in this update

- **Protected delivery (S-16).** Articles store `<MEDIA_PUBLIC_BASE_URL>/images/<id>`; `GET /api/media/images/:id` decides per request (public once an article containing the image is published; otherwise uploader, author, assigned or past reviewer, admin; else 404) and redirects to the CDN. New Cloudinary uploads are `authenticated` assets (signed URLs only). Private responses are `no-store`. Fallback `CLOUDINARY_DELIVERY_TYPE=upload`. The unauthenticated `GET /api/media/files/:key` route is gone.
- **Server-side image rule (S-15).** A save may only add uploads the author owns or that are already public; external URLs and others' unpublished uploads → 400. Existing images are grandfathered. The editor drops external `<img>` from pasted/dropped HTML and shows a notice. `npm run media:audit-external` lists remaining external images (read-only; prints hosts, not URLs). Migration: `docs/DEPLOYMENT.md` §5.3.
- **References.** Saves record the article on each image (`media.articleIds`), failing the save if that write fails; publication re-syncs, so a published image cannot stay private.
- **Diagnostics.** Cloudinary refusals are logged with Cloudinary's reason (API key and long digit runs masked). `npm run media:verify` checks upload → fetch → unsigned-URL refusal → delete in `<folder>-verify`.
- **Cleanup** deletes each asset with its own delivery type.

### 34.4 Local verification (throwaway stack, browser + HTTP)

With local-disk storage (same route and access code, different final storage hop): image inserted through the real dialog **at the cursor between two paragraphs**, alt text and caption kept, autosaved, still present and loading after reload (320×200) for the author; the same URL without a session → 404 (curl); malformed/unknown ids → 404; pasting HTML with an external image kept the text, dropped the image and showed the notice; the real cleanup command on aged records removed only the unused upload ("2 examined, 1 removed, 1 still in use, 0 failed"); the audit command found a planted legacy article and printed only its host. **[VERIFIED-RUN, local]** None of this has been run in production.

### 34.5 Tests

| Suite | Result |
|---|---|
| Server | **62 files passed, 2 skipped; 1,232 tests passed, 15 skipped (opt-in live Redis), 0 failed**; scheduling/authorization suites run separately: 162/162 (incl. the 10 revocation tests) |
| Client | 140 tests in 17 files; **3 of 3 full runs passed while the server suite loaded the machine**, and 2 of 2 on an idle machine — **5/5 at 140/140**; the formerly failing test took 2.3–3.0 s |
| Media (server) | 80 tests (was 61): access matrix, source rule, signed delivery, delete-by-type, sanitized logging |

Client flakiness fix: `client/vitest.config.ts` runs the editor-integration files (`WriteArticlePage.test.tsx`, `ImageInsert.test.tsx`, `ReviewPages.olderApi.test.tsx`) as a separate project after the others (`sequence.groupOrder: 1`) with `fileParallelism: false`. The heaviest test now takes 2.6–3.0 s in full runs (5.1–5.5 s before, against a 5 s limit). No timeout was raised and no test removed.

### 34.6 Production state

Read-only checks (2026-10-11, after the Render variables were set): `/api/health` 200 (`uptimeSeconds: 16` — a recent restart), `GET /api/media/images/<id>` and `POST /api/media/images` → generic `Route … not found`, frontend title "C3 — Core Coding Committee". **Production still runs the old revision**; environment variables do not deploy code. Uploads need: this code deployed + an API key with create/delete permission.

### 34.7 Real-account end-to-end verification (after the key fix)

The project owner reported `media:verify` passing all four steps against cloud `dg65hipuk`, folder `c3/articles-verify`, authenticated delivery (upload; fetch 200; unsigned 401; delete). A local run then used the real account with a throwaway MongoDB (`127.0.0.1:27027/c3_verify`; production MongoDB never used), test folder `c3/e2e-tests`. **[VERIFIED-RUN, local + real Cloudinary]** Not run in production.

| Area | Result |
|---|---|
| Browser workflow (real UI, author) | Real JPEG uploaded through **Insert image** (~1.3 s), inserted **at the cursor between two paragraphs**, alt text and caption kept, autosaved; after a full reload title, order, alt, caption persist and the image loads (640×360) via `/api/media/images/<id>` → signed Cloudinary URL |
| Access control (HTTP, 40/40) | Author/admin/assigned reviewer/past reviewer → 302; anonymous, unrelated member, unassigned and other reviewers → 404 (no provider URL leaked); private responses `private, no-store`; signed URL 200, same asset unsigned 401; malformed/unknown ids 404 |
| Publish / unpublish | (Superseded by §34.8: an image used only in an earlier version now stays private.) Published: current-version image **and** an image used only in the earlier version → public (`public, max-age=3600`, CDN 200); public page renders it for a signed-out browser. Unpublished: fresh anonymous requests 404, article 404; author and a member whose own draft reuses the image keep access; a browser that viewed it while public still had a cached copy |
| Content rule | Reusing a published image allowed; another member's unpublished upload and an external URL → 400 |
| Failures (16/16) | SVG, SVG-as-PNG, text-as-JPEG, type/extension mismatches → 415; 5 MB and 9000×9000 → 413; anonymous → 401; foreign origin → 403; no record for any rejection; real JPEG/PNG metadata markers absent from delivered bytes; provider refusal (API instance with a wrong secret) → 502 with a generic message and no record; asset deleted outside the app → route 302, provider 404 (broken image); a signed URL issued while public still works after unpublishing |
| Cleanup (real deletion) | Fresh uploads untouched (grace); with a wrong secret every delete refused 3× per record, exit 1, records kept with `deleteAttempts=1` and `lastDeleteError`, files intact; normal run removed the 5 unused assets and kept the image only in an earlier version and the image shared by two articles; repeat run did nothing; teardown removed the rest; Cloudinary Admin API afterwards: **0 assets** under `c3/e2e-tests` and `c3/articles`. A deleted, previously fetched asset stayed in the CDN ~15 s |
| Fix made during the run | Cloudinary's "Invalid Signature" refusal echoes a request signature; the log sanitizer now masks long hex (`Invalid Signature <redacted>`) — unit-tested |
| External-image audit | Throwaway DB: found the planted published and draft articles, printed hosts only. Production was **not** queried (database off limits); its public API shows 2 of 3 published articles hotlinking `instagram.fbom36-1.fna.fbcdn.net` (signed link expiring 2026-10-13 14:23 UTC) and `img.etimg.com`; drafts unknown |

Tests after these changes: server **1,232 passed, 15 skipped (opt-in live Redis), 0 failed**; client: 2 of 3 full runs 140/140; the third (idle machine) failed one test — `WriteArticlePage` "keeps the title, body, category and tags" at 5,055 ms against the 5 s limit. Cause: ~1.5 s of one-time editor warm-up charged to the first test in the file (first test 2.3–2.7 s vs. 0.8–0.9 s for a comparable later one). Fix: the file's `beforeAll` mounts and discards the page once. After it: first test 1.7–2.0 s; **5 of 5 further full runs 140/140**. A badly stalled machine could still exceed 5 s; no timeout was raised; media suite 80/80; typecheck, lint, format and builds pass in both packages.

### 34.8 Pre-release fixes (2026-10-11)

| Fix | Change | Evidence |
|---|---|---|
| Frontend vs. older API | `permissions` / `publishing` are optional in the client types; every read is `?.canPublish === true`; the publishing control is hidden when the API does not report it. Removes the crash window when the frontend deploys before the backend | `UsersPage.test.tsx` (2 new), `ReviewPages.olderApi.test.tsx` (2 new); removing the guards makes 3 of them fail |
| Historical image visibility | An image is public only while a **published article's current version** shows it; images only in earlier versions stay private. The rule for reusing another member's upload is the same. Draft/author/admin/reviewer access unchanged | 5 new tests in `media.test.ts` (publish, unpublish, historical-only, shared between articles, reuse refused); the old rule fails 3 of them |
| Public image cache | `public, max-age=3600` → `public, max-age=300`; private stays `private, no-store`. Does not recall browser, CDN or already-shared signed-URL copies | `media.test.ts` asserts both headers |
| Log redaction | Masks every credential passed (key and secret), ignores empty/very short ones, catches hex tokens next to `_` or letters and in upper case; digit masking, whitespace collapsing (now also trimmed) and the 200-character cut unchanged | 9 new tests with made-up values; the old `\b` pattern fails 2 of them |
