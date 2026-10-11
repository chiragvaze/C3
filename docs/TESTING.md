# Core Coding Club (C3) — Testing Strategy

Phase 14 (docs/DEVELOPMENT-PLAN.md) audited the existing suite, filled the
gaps a layered pyramid revealed, and set up the tooling to keep it honest.
This document is what a reader should check before assuming a feature is
covered, or before adding a new one.

## 1. Layers

**Unit** — pure functions, no database, no HTTP. `server/src/**/*.test.ts`
files with no `supertest`/`buildTestApp` import: the article state machine
(`articleState.test.ts`), slug generation, token/password primitives, the
TipTap content allow-list, username rules, the regex-injection guard, JWT
signing/verification, anonymous-viewer identity resolution. On the client:
`safeUrl.test.ts`, `apiClient.test.ts` (fetch mocked at the boundary),
`ThemeProvider.test.tsx` (a real render, `matchMedia`/`localStorage` mocked).

**Integration** — service + real MongoDB (`mongodb-memory-server`), no HTTP
layer. Most module suites exercise this indirectly through the API layer
below rather than calling services directly, because the service and its
authorization/validation wrapping are what actually ships; a handful of files
(`publishScheduled.job.test.ts`) test the job/repository boundary directly
because that is the seam that needed a mocked failure to prove batch
resilience.

**API** — the bulk of the suite. Real Express app (`buildTestApp()`), real
middleware (auth, CSRF/origin, rate limiting, validation), real database.
One file per feature area; `httpSecurity.test.ts`, `permissionMatrix.test.ts`
and `injectionSecurity.test.ts` (Phase 13) cut across features instead,
proving the transport-level and authorization boundaries once rather than
per-endpoint.

**Journeys** — `server/src/test/journeys.test.ts` (Phase 14). Narrative,
multi-step tests that read the way a person's session would: register →
verify → login; write → submit → claim → review → approve → publish → read →
engage; changes requested → revise → resubmit → approve, checking the old
version survives; report → moderate → tombstone → audit; removal request →
approve → article leaves public view; publish → discover → trend. Every
feature-level suite already proves its own corner; this layer proves the
seams between them still connect end to end.

**E2E (browser)** — see §2.

## 2. Why no browser automation framework was added

The Phase 14 brief asks: if none exists, decide whether adding one is
justified, and document the decision rather than defaulting either way.

Decision: **not added this phase.**

Reasoning:

- There is no CI pipeline in this repository yet. A Playwright suite with
  nothing to run it on every change is a maintenance cost (browser binary
  management, flake triage) without the benefit that makes e2e worthwhile —
  catching a regression before it merges. Phases 12 and 13 already relied on
  live, interactive browser verification (via the project's browser tool) for
  exactly this kind of check, and it worked: it caught a real CSRF-middleware
  regression in Phase 13 that 33 passing HTTP-level tests had missed, because
  only a real browser sends the `Sec-Fetch-Site` header the way the fix needed
  to handle.
- The 12 journeys the brief lists as e2e candidates are covered today by
  `journeys.test.ts` at the HTTP boundary — the same boundary
  `client/src/services/apiClient.ts` calls through, so a break in what the UI
  actually depends on is still caught. What that layer cannot catch is a
  purely front-end bug (a form that never calls the right endpoint, a
  responsive layout that hides a control) — which is precisely the gap the
  interactive browser tool filled during Phases 12–13, and can again on
  request.
- Adding Playwright now, unused by any CI, would be the "no test cheating"
  rule's mirror image: infrastructure that looks like coverage without being
  exercised.

**Revisit this when:** a CI pipeline exists to run it on every push, or a bug
ships that only a real browser session would have caught and the interactive
verification pass did not (i.e., a repeatable regression, not a one-off).

## 3. Coverage tooling

Both packages: `npm run test:coverage` (`@vitest/coverage-v8`, `text-summary`
+ `html` reporters, output in `coverage/`, git-ignored).

No threshold is enforced. Per the Phase 14 brief: "do not chase an arbitrary
percentage" — coverage here is a map for finding an untested critical path,
not a gate that blocks on an untested `console.log` branch.

## 4. A gap this audit found that is not a test gap

`docs/API.md` §8 documents `POST /api/me/account-deletion`. No route,
controller or service implements it — confirmed by a repository-wide search,
not an assumption. This is different from the three `PATCH /api/admin/users/…`
endpoints Phase 11 also left unbuilt: those carry an explicit note in API.md
recording that decision. Account deletion carries no such note, which makes
it read as an oversight rather than a deliberate scope cut.

Phase 14 is a testing phase — implementing a missing endpoint is out of its
scope, and doing so would touch permissions, the data model and an API
contract without the sign-off `CLAUDE.md` §19 requires for exactly that kind
of change. It is flagged here instead of silently built or silently ignored.
What **is** tested is the archival *state*'s effect, which is real,
implemented behaviour: an archived account's live session stops being
honoured immediately, and its cookie is cleared
(`permissionMatrix.test.ts`, "account state").

## 5. Test matrix

✅ = covered at that layer · — = not applicable/not covered · 🟡 = partial

| Feature | Unit | Integ. | API | Journey | Notes / critical cases |
|---|---|---|---|---|---|
| Registration | — | — | ✅ | ✅ | domain allow-list, duplicate email/username, malformed input, unknown fields |
| Email verification | — | — | ✅ | ✅ | expiry, reuse, invalid token |
| Teacher approval | — | — | ✅ | ✅ | pending blocks login; **no approval endpoint exists** — promotion tested via direct DB write, matching `grant:role` |
| Login | ✅ (jwt, password) | — | ✅ | ✅ | wrong password, unknown account, archived account, Remember Me, per-IP *and* per-account rate limit |
| Password reset | ✅ (tokens) | — | ✅ | — | unknown-email non-disclosure, expiry, reuse |
| Logout / `auth/me` | — | — | ✅ | ✅ | cookie cleared, session honoured immediately after role/status change |
| Cookies / CSRF / CORS / headers | ✅ | — | ✅ (Phase 13) | — | forged JWT, `alg:none`, sibling-origin, malformed body |
| Public profile / RBAC | ✅ (username rules) | — | ✅ | — | reserved names, case-folding, horizontal access denied |
| Username change/history | — | — | ✅ | — | redirect, canonical name, no-op detection |
| Account archive | — | — | ✅ | — | **deletion endpoint documented, not implemented — see §4** |
| Article create/edit/draft | ✅ (slug, tiptap) | — | ✅ | ✅ | ownership across users, content allow-list exhaustively |
| Versions/autosave | — | — | ✅ | ✅ | old version frozen, immutable outside editable states |
| Submission / state machine | ✅ (exhaustive graph) | — | ✅ | ✅ | every valid + invalid transition, both directions |
| Reviewer claim | — | — | ✅ | ✅ | **concurrent claim, real DB, exactly one winner** |
| Review decisions | — | — | ✅ | ✅ | approve/reject/request-changes, concurrent decision race |
| Revision / resubmission | — | — | ✅ | ✅ | old version preserved, RESUBMITTED vs SUBMITTED |
| Publishing / scheduling | — | — | ✅ | ✅ | deterministic time via stored timestamps, concurrent publish, catch-up after downtime, cancel race |
| Featured | — | — | ✅ | — | nomination vs. approval, role-split enforced server-side |
| Reviewer publishing permission | — | — | ✅ (`reviewerPublishing.test.ts`) | — | grant/revoke/idempotency/concurrent grants, self-grant refused, own article refused, unpublish admin-only, immediate revocation; **schedules withdrawn on revocation / role revoke / archive, admin schedules untouched, scheduler-time re-check, revoke-vs-tick race (deterministic and concurrent)** |
| Inline annotations | ✅ (`anchoring`, `annotationHighlights`, `useReviewDraft` — client) | — | ✅ (`inlineAnnotations.test.ts`) | — | offsets must match the reviewed text, server-derived context, re-anchoring on a revised version, ambiguity → "Passage changed"; server position model cross-checked against ProseMirror |
| Image upload / storage | ✅ (inspection, metadata stripping, Cloudinary signing, signed delivery URLs, sanitized refusal logging) | — | ✅ (`media.test.ts`) | — | forged/mismatched types, SVG/GIF refused, size/dimension caps, auth/origin/limit order; Cloudinary upload/destroy against a **mocked** HTTP layer — the real account refused uploads (key lacks `create`), see `npm run media:verify` |
| Image access and content rule | ✅ (`articleImage.test.ts` — client paste filter) | — | ✅ (`media.test.ts`) | — | public once published, private to uploader/author/reviewers/admin otherwise, 404 for everyone else, `no-store` when private; saves may add only own or already-public uploads; existing external images grandfathered; references re-synced on publication |
| Media cleanup | — | — | ✅ (`media.test.ts`) | — | unused vs. draft vs. published vs. shared images, deleted draft, grace period, retries, provider failure keeps the record, DB failure mid-delete, save racing cleanup, missing file, idempotent re-run, failed upload record |
| Article page metadata (client) | ✅ (`articleMetadata.test.ts`) | — | — | — | published vs. every unpublished status, no draft text in tags, defaults restored on unmount |
| Image insertion (client) | ✅ (`ImageInsert.test.tsx`) | — | — | — | dialog validation, alt text required, progress, insertion at the cursor |
| Likes/comments/replies | — | — | ✅ | ✅ | concurrency, soft delete, counter consistency |
| Reports | — | — | ✅ | ✅ | self-report refused, article-action refused, WARN vs DELETE_CONTENT |
| Reposts/bookmarks | — | — | ✅ | ✅ | concurrent duplicate, private list |
| Removal requests | — | — | ✅ | ✅ | idempotent pending, concurrent creation, approval removes from public view |
| Explore/search | ✅ (regex escaping) | — | ✅ | ✅ | operator injection, metacharacter escaping, email never searchable |
| Trending | — | — | ✅ | ✅ | scoring formula, 14-day window, tie-break — journey only smoke-tests visibility |
| Category follow / feed | — | — | ✅ | — | duplicate follow race, fallback to Latest |
| View tracking | ✅ (identity resolution) | — | ✅ | — | 24h dedup, cookie forgery resistance, anonymous vs signed-in |
| Analytics (author/admin) | — | — | ✅ | ✅ | ownership isolation, published-only rows |
| Audit log | — | — | ✅ | ✅ | admin-only, no write path, no PII leak |
| Moderation | — | — | ✅ | ✅ | tombstone + counter update + audit, in one narrative |
| Theme (client) | ✅ | — | — | — | persistence, corrupted value, live system-preference tracking, storage failure |
| API client (client) | ✅ | — | — | — | error envelope normalisation, credential inclusion |
| Security regression | ✅ | — | ✅ (Phase 13, preserved) | — | 96 tests unchanged; new journeys route through the same middleware, not around it |
| Performance (Phase 15) | — | ✅ | — | — | `queryCount.test.ts` guards the three fixed N+1s (bounded query count as the row count grows); `indexPlan.test.ts` guards the reviewer-queue index (`explain()`-based: no blocking in-memory sort, docs examined stays near the page size) |

**Client test grouping.** `client/vitest.config.ts` defines two projects:
`unit` (everything else, parallel) and `editor` (`WriteArticlePage.test.tsx`,
`ImageInsert.test.tsx`, `ReviewPages.olderApi.test.tsx`), which runs
afterwards, one file at a time. The
editor tests build real ProseMirror editors in jsdom and are CPU-bound; under
full parallel load the heaviest crossed the 5 s per-test limit and its
leftover input broke the next test. Grouping removes the contention without
raising any timeout. Even alone, the *first* test in `WriteArticlePage.test.tsx`
carried ~1.5 s of one-time warm-up (first ProseMirror editor, first render) and
once still reached 5.06 s on an otherwise idle machine; the file's `beforeAll`
now mounts and discards the page once, so tests time only their own work
(first test 2.3–2.7 s → 1.7–2.0 s).

## 6. Deferred

- Automated browser e2e (§2).
- CI pipeline to run any of this on push — no CI existed before this phase
  and none was added; it is what would change the e2e calculus in §2.
- Client component coverage beyond the three files above — the client had
  zero test infrastructure before this phase; broad component coverage is a
  larger, separate effort now that the harness exists.
