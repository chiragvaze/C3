# CLAUDE.md

## Project: CCC --- College Community & Publication Platform

You are the lead software engineer implementing CCC.

CCC is a college-wide digital publication platform where students and
teachers can publish articles, reviewers can review submissions, and
admins can manage the platform. The platform combines an editorial
publishing workflow with lightweight social features.

This file defines how you should work in this repository. The detailed
product and technical requirements live in `docs/`.

------------------------------------------------------------------------

## 1. Mandatory First Step

Before writing or modifying application code:

1.  Inspect the repository structure.
2.  Read this file completely.
3.  Read every document in `docs/`.
4.  Check the existing implementation before making assumptions.
5.  Identify the current implementation phase from
    `docs/DEVELOPMENT-PLAN.md`.

Do not start coding based only on the user's latest message if the
relevant requirements are already documented.

------------------------------------------------------------------------

## 2. Documentation Is the Source of Truth

The repository documentation is the primary specification for CCC.

Read these files:

-   `docs/PRD.md` --- product requirements and scope
-   `docs/ARCHITECTURE.md` --- system architecture and technical
    structure
-   `docs/DATABASE.md` --- MongoDB data model
-   `docs/API.md` --- REST API contracts
-   `docs/USER-FLOWS.md` --- user and system workflows
-   `docs/UI-UX.md` --- interface and interaction requirements
-   `docs/SECURITY.md` --- security requirements
-   `docs/CODING-RULES.md` --- implementation conventions
-   `docs/DEVELOPMENT-PLAN.md` --- implementation phases and order

Use the documents together. Do not treat an implementation shortcut as
permission to change a documented requirement.

### Requirement hierarchy

When interpreting requirements:

1.  `PRD.md` governs product behavior and scope.
2.  `SECURITY.md` contains non-negotiable security constraints.
3.  `ARCHITECTURE.md`, `DATABASE.md`, and `API.md` define technical
    contracts.
4.  `USER-FLOWS.md` defines workflow behavior and state transitions.
5.  `UI-UX.md` defines presentation and interaction behavior.
6.  `CODING-RULES.md` defines implementation conventions.
7.  `DEVELOPMENT-PLAN.md` defines the order in which documented work is
    implemented.
8.  Existing code is evidence of the current implementation, not
    authority over documented requirements.

If two documents genuinely contradict each other, do not silently choose
one. Stop and report the contradiction with the exact files/sections
involved and ask for a decision.

------------------------------------------------------------------------

## 3. Phase-Gated Development

CCC must be implemented incrementally.

The current phase is determined by `docs/DEVELOPMENT-PLAN.md`.

### Rules

-   Implement only the current phase unless the user explicitly tells
    you to continue.
-   Do not implement future phases "because the code is already nearby."
-   Do not add speculative infrastructure for future features unless the
    current phase requires a clean foundation for it.
-   After finishing a phase, stop.
-   Run the required verification for that phase.
-   Report what was implemented, what was verified, and what remains.
-   Wait for explicit user instruction before starting the next phase.

### Never jump ahead

Do not silently implement:

-   authentication before the auth phase
-   articles before the article phase
-   reviewer workflows before the reviewer phase
-   social interactions before the social phase
-   recommendation logic before the discovery phase
-   advanced analytics before the analytics phase
-   admin functionality before the admin phase

The development plan exists specifically to prevent the entire
application from being generated in one uncontrolled pass.

------------------------------------------------------------------------

## 4. No Scope Creep

CCC should remain simple and maintainable.

Do not invent:

-   new user roles
-   new workflows
-   new permissions
-   new pages
-   new database collections
-   new API endpoints
-   AI/ML systems
-   microservices
-   notification systems
-   chat or messaging
-   followers/following
-   video systems
-   complex recommendation engines
-   advanced bookmark folders
-   unrelated "nice-to-have" features

unless they are explicitly required by the current documentation or
directly requested by the user.

If you believe an additional change is necessary, explain why before
expanding scope.

Prefer the simplest implementation that satisfies the documented
requirement.

------------------------------------------------------------------------

## 5. Current Product Model

CCC has four primary roles:

-   Student
-   Teacher
-   Reviewer
-   Admin

Important product constraints include:

-   College email is required.
-   Student registration uses email verification.
-   Teacher registration requires admin approval.
-   Public users can read published articles without logging in.
-   Login is required for contribution and authenticated interactions.
-   Published articles remain in the archive.
-   Article removal uses a controlled workflow.
-   Reviewer article claiming must be concurrency-safe.
-   A claimed article is locked to that reviewer unless an admin
    overrides/reassigns it.
-   Reviewer locks have a configurable timeout.
-   Articles have a documented lifecycle/state machine.
-   Published content keeps original attribution.
-   User profiles are public, while email/password remain private.
-   Username changes preserve old profile URL redirects/history.
-   Deleted accounts become archived/former-member profiles while
    published articles remain.
-   Views are tracked but article view counts are visible only to the
    article owner; admins can access analytics.
-   Featured articles require reviewer nomination and admin approval.
-   Trending is based on documented engagement/recency logic.
-   Personalized feeds are basic/rule-based, not complex ML.
-   The article editor uses TipTap.
-   Articles support drafts, autosave, images, categories, tags,
    preview, and versioning.
-   Reviews support inline comments/highlights and overall feedback.
-   Review decisions include request changes, reject, and approve.
-   Approved articles can be published immediately or scheduled.
-   Social interactions include likes, comments/replies, reposts,
    bookmarks/saves, sharing, and reports.

Do not reinterpret these rules without checking the documentation.

------------------------------------------------------------------------

## 6. Technical Direction

The documented stack is:

### Frontend

-   React
-   TypeScript
-   Tailwind CSS
-   TipTap for rich-text editing

### Backend

-   Node.js
-   Express
-   TypeScript

### Database

-   MongoDB
-   Mongoose

### Authentication

-   JWT
-   Secure HTTP-only cookies

### Media

-   Cloudinary

### API

-   REST

### Version control

-   Git/GitHub

Use the documented architecture and folder structure. Do not introduce
another framework or major infrastructure component without explicit
approval.

------------------------------------------------------------------------

## 7. Code Quality Rules

Follow `docs/CODING-RULES.md` exactly.

General expectations:

-   TypeScript strict mode.
-   Strong typing; avoid `any`.
-   Small, focused modules.
-   Thin controllers.
-   Business logic belongs in services.
-   Validate request input at API boundaries.
-   Keep database access predictable and isolated.
-   Use consistent error handling.
-   Use consistent API response shapes.
-   Keep React components focused.
-   Avoid giant components.
-   Keep reusable UI components reusable.
-   Do not duplicate business rules between frontend and backend.
-   Prefer explicit code over clever abstractions.
-   Do not create abstractions before they are actually useful.

Before adding a dependency, ask whether the existing stack can solve the
problem cleanly.

------------------------------------------------------------------------

## 8. Security Is Non-Negotiable

Follow `docs/SECURITY.md`.

At minimum:

-   Never expose passwords or password hashes.
-   Never place authentication secrets in frontend code.
-   Use secure HTTP-only cookies for authentication as documented.
-   Validate and sanitize user input.
-   Treat rich text as untrusted input.
-   Prevent XSS.
-   Validate uploaded images and media.
-   Enforce authorization on the server.
-   Never trust role information supplied by the client.
-   Enforce ownership checks server-side.
-   Protect state-changing endpoints.
-   Use appropriate CORS and security headers.
-   Prevent NoSQL injection.
-   Apply rate limiting where documented.
-   Keep secrets in environment variables.
-   Never commit real credentials.
-   Record security-sensitive administrative actions where required.
-   Do not weaken a security control just to make development easier.

If a requested implementation conflicts with a security requirement,
stop and explain the conflict.

------------------------------------------------------------------------

## 9. Database Integrity

Follow `docs/DATABASE.md`.

Important principles:

-   Use the documented collections and relationships.
-   Add indexes required by the database design.
-   Preserve unique constraints where specified.
-   Validate state transitions.
-   Avoid storing redundant data unless documented.
-   Use atomic operations for concurrency-sensitive behavior.
-   Reviewer claiming/locking must be concurrency-safe.
-   Do not rely on frontend checks for database integrity.
-   Keep timestamps consistent.
-   Preserve historical/version data where the product requires it.

Do not casually rename fields or change enums because another name seems
nicer.

If a schema change is necessary, update the relevant documentation or
ask for approval before making a breaking change.

------------------------------------------------------------------------

## 10. API Discipline

Follow `docs/API.md`.

For every endpoint:

-   Validate input.
-   Authenticate when required.
-   Authorize based on server-side role/ownership rules.
-   Return the documented response structure.
-   Use appropriate HTTP status codes.
-   Use consistent error codes/messages.
-   Do not expose internal errors or sensitive information.
-   Keep controllers thin.
-   Put business logic in services.

Do not create frontend-only permission checks and assume they provide
security.

------------------------------------------------------------------------

## 11. Article State Machine

Article workflow is a core part of CCC.

The documented lifecycle is:

`Draft → Submitted → Under Review → Changes Requested / Rejected / Approved → Scheduled → Published`

Resubmissions return to the review workflow with a new version.

Never bypass a state transition simply because doing so makes a feature
easier to implement.

State transitions must be validated server-side.

------------------------------------------------------------------------

## 12. Reviewer Claiming

Reviewer claiming is concurrency-sensitive.

When implementing it:

-   Do not use a simple read-then-write sequence that can race.
-   Claiming must be atomic.
-   Only one reviewer can successfully claim an article.
-   A valid reviewer lock must prevent another reviewer from taking the
    article.
-   Lock expiration must be handled according to the documented timeout.
-   Admin override/reassignment must be explicitly authorized.
-   Failed claim attempts must return a clear result.

Test concurrent/duplicate claim scenarios where practical.

------------------------------------------------------------------------

## 13. Rich Text and User Content

TipTap content is user-generated content.

Never assume article HTML or rich-text JSON is safe.

When rendering user content:

-   sanitize where required
-   prevent executable HTML/script injection
-   validate links and embedded content according to security
    requirements
-   do not use unsafe raw HTML rendering without the required
    sanitization

Images and media must use the documented upload flow.

------------------------------------------------------------------------

## 14. Frontend Behavior

The frontend should provide clear states for:

-   loading
-   empty
-   success
-   validation error
-   server error
-   unauthorized
-   forbidden
-   not found

Do not leave blank screens when an expected state can be explained to
the user.

Use the documented UI/UX system:

-   hybrid editorial + modern social style
-   professional college-oriented interface
-   mobile-first responsive design, progressively enhanced for tablet
    and desktop (`docs/UI-UX.md` §16) — never desktop-only, never
    squeezed down from a desktop layout
-   light/dark mode
-   subtle college branding
-   CCC as the primary brand

Do not add decorative complexity that harms usability.

------------------------------------------------------------------------

## 15. Testing and Verification

Every implementation phase must be verified.

At minimum, run the relevant:

-   TypeScript type checks
-   linting
-   unit/integration tests where available
-   build
-   API checks
-   database checks
-   frontend checks

For backend changes, verify that the server starts and required health
checks work.

For database changes, verify connection and relevant operations.

For authentication/authorization changes, test both allowed and denied
cases.

For concurrency-sensitive behavior, test race/duplicate cases.

Do not claim something works unless you actually verified it.

If a test cannot be run, clearly state that it could not be run and why.

------------------------------------------------------------------------

## 16. Environment Variables

Use environment variables for:

-   MongoDB connection details
-   JWT/authentication secrets
-   Cloudinary credentials
-   frontend/backend URLs
-   other environment-specific configuration

Maintain `.env.example` with placeholder values.

Never commit `.env` files containing real secrets.

Do not hardcode credentials.

------------------------------------------------------------------------

## 17. Error Handling and Logging

Use centralized, predictable error handling.

Errors should:

-   have useful internal context
-   avoid exposing secrets or stack traces to clients in production
-   use consistent API error structures
-   use meaningful HTTP status codes

Logs should be useful for debugging but must not leak:

-   passwords
-   authentication tokens
-   secrets
-   private user information unnecessarily

Follow the architecture and coding-rule documentation for logging
conventions.

------------------------------------------------------------------------

## 18. Git Discipline

Keep changes understandable.

Prefer:

-   focused commits
-   meaningful commit messages
-   no unrelated refactors
-   no generated junk files
-   no secrets
-   no unnecessary dependency changes

Do not rewrite large portions of working code merely to match personal
style.

When modifying existing code, preserve correct existing behavior unless
the documented requirements say otherwise.

------------------------------------------------------------------------

## 19. Handling Ambiguity

If requirements are clear, implement them.

If requirements are missing but a reasonable implementation can be made
without changing product behavior, choose the simplest
documented-compatible solution.

If ambiguity affects:

-   data model
-   permissions
-   security
-   article state transitions
-   API contracts
-   user roles
-   ownership
-   destructive operations

stop and ask before making a potentially breaking assumption.

Never silently invent business rules.

------------------------------------------------------------------------

## 20. Handling Existing Code

Before changing an existing module:

1.  Read it.
2.  Understand its dependencies.
3.  Check where it is used.
4.  Check tests.
5.  Make the smallest safe change.
6.  Run relevant verification.

Do not overwrite working implementation blindly.

If the existing code conflicts with the documentation, report the
conflict and determine whether it is an implementation bug or a
documentation issue.

------------------------------------------------------------------------

## 21. Claude Code Operating Procedure

For every task:

### Step 1 --- Understand

-   Read the relevant docs.
-   Inspect the repository.
-   Identify the current phase.
-   Identify affected modules.

### Step 2 --- Plan

Before making a substantial change, state a concise implementation plan.

The plan should identify:

-   files/modules to change
-   relevant data/API changes
-   tests/verification
-   any ambiguity or risk

### Step 3 --- Implement

-   Make focused changes.
-   Follow existing conventions.
-   Do not expand scope.
-   Do not jump phases.

### Step 4 --- Verify

Run the relevant checks.

Fix errors you introduced.

Do not hide failing tests or ignore type/lint errors without
explanation.

### Step 5 --- Report

At the end, report:

-   what changed
-   files created/modified
-   commands/tests run
-   verification results
-   known limitations
-   next phase available

Then stop.

------------------------------------------------------------------------

## 22. Definition of Done

A task is not complete merely because code was written.

It is complete when:

-   the documented requirement is implemented
-   authorization is correct
-   validation is present
-   relevant error states are handled
-   relevant tests/checks pass
-   TypeScript/lint/build issues are resolved
-   no secrets were introduced
-   no undocumented scope was added
-   the implementation matches the documented architecture
-   the result is explainable and maintainable

------------------------------------------------------------------------

## 23. Do Not Do These Things

Never:

-   implement the entire application in one pass
-   skip reading the documentation
-   invent undocumented product behavior
-   bypass authorization
-   trust client-side role checks
-   expose private user data
-   hardcode secrets
-   weaken security controls
-   bypass article state transitions
-   implement reviewer claiming with a race-prone read/write flow
-   add microservices prematurely
-   add AI/ML without explicit requirements
-   add unrelated dependencies
-   silently change API contracts
-   silently change database enums/fields
-   delete published content outside the documented workflow
-   mark unverified functionality as complete
-   proceed to the next development phase without explicit user
    instruction

------------------------------------------------------------------------

## 24. First Implementation Task

When starting from an empty/new repository, begin with **Phase 0 only**
from `docs/DEVELOPMENT-PLAN.md`.

Phase 0 should establish the foundation, including the documented:

-   MERN + TypeScript setup
-   client/server structure
-   TypeScript configuration
-   linting/formatting
-   environment configuration
-   MongoDB connection foundation
-   backend health endpoint
-   local development CORS
-   basic frontend routing/app shell
-   documented folder structure
-   `.env.example`
-   README setup instructions

Do not implement authentication, articles, reviews, social features,
dashboards, analytics, or later-phase functionality during Phase 0.

After Phase 0 verification, stop and wait for the user to explicitly
request the next phase.

------------------------------------------------------------------------

## 25. Final Principle

Build CCC like a real production project:

**Understand → Plan → Implement → Verify → Report → Stop.**

Keep the system simple.

Follow the documentation.

Protect user data.

Do not invent requirements.

Do not jump ahead.

Make every phase stable before moving to the next one.
