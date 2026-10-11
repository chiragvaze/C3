# Core Coding Club (C3) — Scalability

Status of horizontal scaling for the C3 API, what was verified, and what
still limits it. "Implemented" in this document means the code is in the
repository and was tested; anything in §12 is a plan, not a feature.

## 1. Architecture

```
Users
  │
React / Vite (Vercel) ── same-origin /api rewrite
  │
Load balancer (platform proxy; nginx in docker-compose.scale.yml)
  │
┌──────────────────┬──────────────────┐
│  API instance 1  │  API instance 2  │   identical, stateless Express processes
└────────┬─────────┴─────────┬────────┘
         └─────────┬─────────┘
                   ▼
                 Redis      rate-limit counters · short-lived cache · job queues
                   │
          ┌────────┴────────┐
        queues            cache
          │
          ▼
   Background worker        emails · scheduled publishing · reconciliation
          │
          ▼
    MongoDB Atlas / SMTP    MongoDB is the source of truth
```

**Redis is an optimisation and a coordination layer, never a source of
truth.** Counters and cache can be deleted at any moment and rebuilt from
MongoDB. Queued jobs carry only identifiers (§8.2) — the data they act on
lives in MongoDB — but a queued email exists nowhere else until it is sent,
which is why the rehearsal Redis persists to disk (§10).

The production deployment today runs **one** API instance (Render free tier)
without Redis or a worker. All three phases are opt-in: with one instance,
no `REDIS_URL` and `JOB_QUEUE_ENABLED=false` the application behaves exactly
as before.

## 2. Phase 1 — horizontal API scaling (implemented)

| Capability | Where |
|---|---|
| Stateless instances (JWT cookie, user reloaded from MongoDB per request; no server session) | `middleware/authenticate.ts` |
| Liveness / readiness probes | §4 |
| Graceful shutdown | §9 |
| Request ids and instance-tagged logs | §9 |
| MongoDB pool configuration | §7 |
| Scheduler safe on every instance | §8 |
| Concurrent first-boot category seed fixed | §7.1 |
| Two-replica Docker rehearsal | §10 |

## 3. Phase 2 — Redis (implemented)

| Capability | Where |
|---|---|
| One Redis client per process, fail-fast, auto-reconnect, never fatal | `server/src/config/redis.ts` |
| Shared rate limiting for all 19 limiters, with a safe fallback | §5, `middleware/rateLimitStore.ts` |
| Read-through cache for trending, featured, explore and categories | §6, `utils/cache.ts`, `discovery/discovery.cache.ts` |
| Explicit invalidation on every write that changes those lists | §6.3 |
| Redis in readiness (reported, never decisive) and in shutdown | §4, §9 |
| Redis service in `docker-compose.scale.yml` | §10 |

Configuration: `REDIS_URL` (optional; `redis://` or `rediss://`; may embed a
password and is never logged), `REDIS_KEY_PREFIX` (default `ccc:`),
`REDIS_CONNECT_TIMEOUT_MS` (default 5000). Every command has a 500 ms
timeout and commands are rejected immediately — not queued — while
disconnected, so an outage costs a request milliseconds, never a hang.

## 4. Health, readiness and liveness

| Endpoint | Purpose | 200 when | Otherwise |
|---|---|---|---|
| `GET /api/health`, `GET /health` | Existing health check (unchanged contract; Render and the Docker `HEALTHCHECK` use it) | Mongoose reports connected | 503 |
| `GET /health/live`, `GET /api/health/live` | Liveness — "should this process be restarted?" | Always, while the process can answer | — |
| `GET /ready`, `GET /health/ready`, `GET /api/health/ready` | Readiness — "should this instance receive traffic?" | MongoDB answers a `ping` (2 s timeout) and no shutdown is in progress | 503 with `fields.reason` = `shutting_down` or `database_unavailable` |

Readiness also reports `redis`: `disabled` (not configured), `connected` or
`unavailable`. **Redis never makes an instance unready.** Every instance
shares the same Redis, so failing readiness on a Redis outage would take
*every* instance out of rotation and turn a degraded service into a full
outage — while each instance can in fact still serve every request
correctly (§5.2, §6.4). Redis is likewise not required at startup: an
unreachable Redis is logged and the client keeps reconnecting in the
background.

The readiness ping result is cached for one second and concurrent probes
share one ping.

## 5. Rate limiting

### 5.1 Shared counters

All 19 limiters (`server/src/middleware/rateLimit.ts`) are unchanged in
their windows, ceilings, keys and 429 response. They now store their
counters through `SharedRateLimitStore`:

- one fixed-window counter per (limiter, client) in Redis, created with its
  expiry and incremented in one `MULTI` (`SET NX PX` + `INCR` + `PTTL`), so
  the window is atomic and identical on every instance;
- key: `ccc:rl:<limiter name>:<sha256(client key), 32 hex>` — the name keeps
  each limiter in its own namespace, and hashing keeps email addresses (the
  `login-account` key) out of Redis in readable form;
- the ceiling is the documented one **for the whole deployment**: with 2 or
  more instances a client gets exactly `limit` requests per window, wherever
  they land. `RATE_LIMIT_INSTANCE_COUNT` plays no part while Redis is
  reachable;
- `RateLimit`, `RateLimit-Policy` and `Retry-After` headers are computed from
  the shared counter's real expiry.

Verified: unit tests (two and three "instances" sharing one in-memory Redis),
an opt-in test against a real Redis 7, and the Docker stack (§10) — 14 login
attempts through the load balancer were spread over both replicas and
exactly 10 were admitted; the register limit used on replica A was already
used on replica B, and the token-submission limit used on B was used on A.

### 5.2 When Redis is unavailable

| Class | Limiters |
|---|---|
| Security-critical | `login`, `login-account`, `register`, `password-reset`, `token-submission`, `admin-bootstrap`, `admin-user-management`, `publishing-action`, `moderation-action`, `review-action` |
| Abuse prevention | `comment`, `report`, `engagement`, `view`, `search`, `article-write`, `profile-update`, `username-change` |
| General API protection | `public-read` |

**Decision: every limiter degrades the same way — to per-process counting
with the ceiling divided by `RATE_LIMIT_INSTANCE_COUNT` (the Phase 1
behaviour).** It never fails open (an outage must not switch off login
throttling) and never fails closed (an outage must not become a sign-in
outage). Per-process counting still holds the deployment-wide total at or
below the documented ceiling, provided `RATE_LIMIT_INSTANCE_COUNT` matches
the instance count — so keep it set even with Redis configured; it is the
safety net. Each request tries Redis first, so shared counting resumes the
moment Redis is back. A failed shared increment is never retried locally as
a second count.

Verified in the Docker stack: with Redis stopped, replica A admitted 2 of the
5 password-reset attempts (its share) and returned 429 after; both replicas
stayed ready and reconnected on their own when Redis returned.

## 6. Caching

### 6.1 What is cached

| Data | Endpoint | Key | TTL |
|---|---|---|---|
| Trending page | `GET /api/trending` | `ccc:cache:discovery:g<gen>:trending:limit=…&page=…` | 30 s |
| Featured page | `GET /api/featured` | `ccc:cache:discovery:g<gen>:featured:limit=…&page=…` | 30 s |
| Explore page (browsing) | `GET /api/explore` | `ccc:cache:discovery:g<gen>:explore:category=…&limit=…&page=…&sort=…&tag=…` | 30 s |
| Active categories | `GET /api/categories` | `ccc:cache:categories` | 300 s |

Keys contain every parameter that shapes the response (values URL-encoded,
names sorted), so one query is never answered with another's page. Only
pages 1–5 are cached — they carry almost all traffic, and the bound stops a
caller paging to 1,000,000 from filling Redis with one-off entries.

**Not cached:** Explore text searches (`?q=`; every distinct string would be
its own rarely reused entry), the personalized feed (`/api/me/feed`), the
public article list and article pages, anything authenticated or admin, and
any authorization decision. Errors (e.g. an unknown category's 404) are
never cached.

### 6.2 Personal state and authorization

Discovery responses carry a per-reader `viewer` object (liked / bookmarked /
reposted). The cache stores only the **anonymous** page (`viewer: null` on
every article). A signed-in caller receives that shared page with their own
`viewer` state read fresh from MongoDB on every request, so no reader's state
is ever stored under a shared key or shown to anyone else. The cached
endpoints are public; authentication still runs on every request exactly as
before. Verified by tests that warm the cache both anonymously and as a
signed-in reader.

### 6.3 Invalidation

| Cache | Invalidated by |
|---|---|
| Trending, featured, explore | Publish (`POST /api/articles/:id/publish`), scheduled publication (scheduler), unpublish (`POST /api/articles/:id/unpublish`), approved removal request, feature / unfeature (`PATCH /api/articles/:id/featured`), author archived or restored (`PATCH /api/admin/users/:id/status` — summaries show former members) |
| Categories | The category seed, whenever it inserts a category |

Published content is immutable in C3 (only `DRAFT` / `CHANGES_REQUESTED`
versions are editable, and `PUBLISHED → UNPUBLISHED` is the only exit), so
the list above covers every change to *which* articles appear and *how*.

Discovery invalidation bumps a generation number (`ccc:cache:discovery:gen`)
that is part of every discovery key, instead of deleting keys: one atomic
`INCR`, no keyspace scan, and race-free — a request that read stale data just
before the bump writes it under the old generation, which nothing reads any
more. Old entries expire through their TTL.

**Bounded staleness, by design:** engagement counts (likes, comments,
reposts, views) inside a cached page are not invalidated — they change
constantly — and may lag by up to 30 s. Author name / username / avatar
changes may also lag by up to 30 s. A category changed directly in the
database (there is no category admin API) shows after at most 300 s. If an
invalidation cannot reach Redis, Redis is unreachable and nothing cached is
being served; should it recover within the TTL, the old entries can be
served until they expire (≤ 30 s).

### 6.4 Stampede and failure behaviour

- Concurrent misses for one key inside a process share a single MongoDB load
  (verified: 20 simultaneous cold requests cost the same queries as one).
  Across N instances at most N loads run at once; no distributed lock is
  needed at this scale.
- A cache hit for an anonymous caller issues **zero** MongoDB queries
  (verified with the query counter).
- Redis absent, unreachable, slow (500 ms timeout) or returning unparseable
  data: the request is served from MongoDB exactly as before Phase 2. A
  MongoDB write is never affected by a failed cache operation.

## 7. MongoDB

- One `mongoose.connect` per process at startup, reused by every request.
  Initial connection failure exits the process (fail fast); later disconnects
  are retried by the driver and reported by `/api/health` and `/ready`.
- `MONGODB_MAX_POOL_SIZE` (optional; driver default 100) caps connections
  per instance. Keep instances × pool size below the cluster's limit.
- Credentials come only from `MONGODB_URI`; the URI is never logged.
- The existing indexes cover the hot paths; none was added.

### 7.1 Fixed in Phase 1: duplicate categories on a brand-new database

Several instances seeding an **empty** database at once raced before the
unique indexes existed, inserted duplicates, and the duplicates then blocked
the index build. Fixed by `await CategoryModel.init()` before seeding
(reproduced 5/6 rounds before, 0/10 after). Existing databases were never
affected.

## 8. Phase 3 — background worker (implemented)

### 8.1 Responsibilities

| | API process (`server.ts`, any number) | Worker process (`worker.ts`, `npm run worker`) |
|---|---|---|
| HTTP requests | Yes | No (loopback health endpoint only) |
| Verification / reset email | Queues `{ userId, kind }` and returns | Issues the token, renders, sends via SMTP |
| Scheduled publishing | — | Repeating `publish-due` job |
| Engagement reconciliation | — | Repeating `reconcile-engagement` job |
| Starts a BullMQ `Worker` | **Never** (enforced by `jobs/apiBoundary.test.ts`) | Yes |

Switched by `JOB_QUEUE_ENABLED` (requires `REDIS_URL`; the server refuses to
start otherwise), set the same on API and worker. Off — the default and
today's production setting — keeps the pre-Phase-3 behaviour: emails inline,
scheduler in every API process, no worker needed. **On means a worker must be
running**, or emails and scheduled publications wait in the queue.

Queue library: **BullMQ 5** on the existing Redis — Redis-native (no new
infrastructure), pinned to the same `ioredis` the API already uses, with the
needed primitives built in: retries with backoff, deduplication, repeating
job schedulers, stalled-job recovery. No other queue system exists.

### 8.2 Jobs

| Queue | Job | Payload | Created by | Concurrency |
|---|---|---|---|---|
| `email` | `auth-email` | `{ userId, kind: 'verification' \| 'password-reset' }` | API: registration, forgot-password | 2 |
| `publishing` | `publish-due` | `{}` | Worker job scheduler `publish-due-articles`, every `PUBLISH_SCHEDULER_INTERVAL_SECONDS` (60 s) | 1 |
| `analytics` | `reconcile-engagement` | `{}` | Worker job scheduler `reconcile-engagement-counters`, every `ENGAGEMENT_RECONCILE_INTERVAL_MINUTES` (60 min) | 1 |

Keys: `ccc:bull:<queue>:…`. Payloads hold no email address, token, password
or secret — validated by a strict schema; anything else fails as
unrecoverable. Failure reasons stored with a job are reduced to the error
class and SMTP codes, because SMTP server replies often quote the recipient
address.

**Email.** The raw verification/reset token can't travel through Redis (it
would then hold live links), so the request no longer issues it. The worker
loads the user, re-checks eligibility (still `ACTIVE`; for verification,
still unverified — otherwise the job completes as `skipped`), invalidates
older unused tokens of that kind, issues a fresh one with the **full**
lifetime, and sends. The API's responses never claimed delivery and still
don't: registration says "check your college email"; forgot-password now
says "we will email it a password reset link" (it used to say "has been
sent", which was not guaranteed even before Phase 3). If the job cannot be
queued — Redis unreachable — the API issues and sends inline exactly as
before, so no email is lost.

**Publishing.** The worker runs the unchanged `publishScheduledArticles`
(same query, same per-article conditional `SCHEDULED → PUBLISHED` update,
same audit record, same discovery-cache invalidation). API replicas no
longer poll at all. Times are stored and compared as UTC instants; nothing
about timezones changed.

**Reconciliation.** Walks every published article (200 ids per page) through
the unchanged `reconcileArticleCounters`. It always measures and logs drift;
it writes only with `ENGAGEMENT_RECONCILE_APPLY=true` — the opt-in the
service was designed with (Phase 10 BD-9). Before Phase 3 it was never
scheduled at all.

### 8.3 Retry, backoff, time limits, retention

| Queue | Attempts | Backoff | Per-attempt limit | Kept when done | Kept when failed |
|---|---|---|---|---|---|
| `email` | 5 | exponential: 30 s, 1 min, 2 min, 4 min (~7.5 min) | 60 s (SMTP itself: connect 10 s, greeting 10 s, socket 30 s) | 24 h / 1,000 jobs | 7 days / 5,000 |
| `publishing` | 3 | exponential: 5 s, 10 s | 2 min | last 100 | 7 days / 1,000 |
| `analytics` | 3 | exponential: 60 s, 2 min | 15 min | last 50 | 7 days / 500 |

Not retried (failed at once as `UnrecoverableError`): an invalid payload or
unknown job name, and permanent SMTP rejections (5xx, invalid envelope).
Retried: connection errors, timeouts, SMTP 4xx, MongoDB errors. After the
last attempt the job stays in the failed set — the record of the final
failure — and the worker logs `failed permanently`.

### 8.4 Idempotency and duplicates

- **Email:** every attempt invalidates the user's earlier unused tokens of
  that kind before issuing its own, so after any number of retries,
  duplicates or a crash-and-redeliver, exactly one link works — the newest.
  Requests are also deduplicated per (kind, user) while a job is pending, so
  repeated clicks queue one email. A redelivered job can send a second email;
  only its link works.
- **Publishing:** an article is published only by the conditional update that
  requires it to still be `SCHEDULED` and due, so two ticks (two workers, a
  retry, a duplicate job) publish it exactly once with one audit record
  (verified, including concurrently).
- **Reconciliation:** measuring writes nothing; correcting `$set`s the
  measured values (never `$inc`), so a second run or a retry after a partial
  run changes nothing further.

### 8.5 Failure behaviour

| Failure | Effect |
|---|---|
| Redis unreachable (API) | Emails are sent inline instead of queued; rate limits and cache degrade as in §5–§6 |
| Redis unreachable (worker) | Worker stays up, logs once, health → 503; BullMQ reconnects and resumes; nothing is lost from a persisted Redis |
| MongoDB unreachable | The attempt fails and is retried with backoff; counters are never half-written |
| SMTP unreachable | Retried 5 times over ~7.5 min; a permanent 5xx fails at once |
| Worker crashes mid-job | Its job lock expires; another worker (or the restarted one) re-runs it as a stalled job within ~30–60 s |
| API crashes after queuing | The job is already in Redis; the worker processes it |
| Worker missing while `JOB_QUEUE_ENABLED=true` | Emails and scheduled publications wait in the queue — a deployment error. The worker itself refuses to start without `REDIS_URL` and `JOB_QUEUE_ENABLED=true` |

### 8.6 Worker scaling

**Several workers are safe.** BullMQ hands each job to one worker at a time
under a lock; schedules are upserted by fixed id, so N workers keep one
schedule each (verified with two); and every job is idempotent (§8.4). One
worker is enough for this workload; a second adds availability.

### 8.7 Observability

Worker logs: startup, MongoDB and Redis connection state (transitions only),
schedule registration, every job's completion, each retry (`attempt n/N
failed; will retry`), final failures, stalled jobs, and shutdown — job ids,
never payload contents. `GET http://127.0.0.1:5001/health` (loopback only,
`WORKER_HEALTH_PORT`) returns 200 while Redis, MongoDB and all three workers
are up, else 503, with per-queue completed / retried / failed counts.

### 8.8 Other background work

| Work | Runs | Notes |
|---|---|---|
| Startup category seed | Every API instance at boot | Concurrent-safe (§7.1); invalidates the category cache |
| In-process scheduler (`jobs/scheduler.ts`) | API, only when `JOB_QUEUE_ENABLED=false` | The unchanged pre-Phase-3 path |

## 9. Graceful shutdown and logging

On SIGTERM/SIGINT (`server/src/utils/gracefulShutdown.ts`):

1. readiness turns 503 immediately;
2. the HTTP server stops accepting connections; keep-alive connections are
   closed as soon as they fall idle, and a request still arriving on one is
   answered with `Connection: close`;
3. in-flight requests and the scheduler's current tick finish, for up to
   `SHUTDOWN_TIMEOUT_SECONDS` (default 8), after which remaining connections
   are closed;
4. MongoDB closes, then Redis, then the process exits; a hard exit 2 s after
   the drain deadline guards against a step that never settles.

The worker uses the same sequence: its BullMQ workers stop taking jobs and
active jobs finish (up to `SHUTDOWN_TIMEOUT_SECONDS`; 45 in the compose file,
above the SMTP timeouts), then MongoDB, the queue connection and Redis close.
A job still running at the deadline is re-run later as a stalled job.
Verified with `docker stop` on two workers: `Workers stopped.`, `MongoDB
connection closed.`, `Queue connection closed.`, `Redis connection closed.`,
`Shutdown complete.`, exit code 0.

Verified with a real `docker stop` (SIGTERM to PID 1) on both replicas:
the logs show draining, `HTTP server closed.`, `MongoDB connection closed.`,
`Redis connection closed.`, `Shutdown complete.` in that order, exit code 0.

Every log line carries the instance (`host:pid`); request-scoped errors and
rate-limit warnings carry the request id, also returned as `X-Request-Id`.
Redis connection state is logged on transitions only (connected / degraded),
never per retry, and never with the URL.

## 10. Running the stack locally

`docker-compose.scale.yml` runs:

- `redis` — internal only, 128 MB. **Phase 3 changed two Phase 2 settings**,
  both for the queues: append-only persistence on a volume (queued emails
  must survive a Redis restart) and `noeviction`, which BullMQ requires
  (evicting a job's lock key would let a running job run twice). Cache and
  rate-limit keys still expire through their TTLs; if the cap is ever
  reached, writes fail and the API falls back as when Redis is down.
- two `api` replicas with `REDIS_URL`, `JOB_QUEUE_ENABLED=true` and
  `RATE_LIMIT_INSTANCE_COUNT=2` (the outage fallback);
- `worker` — the same image running `node dist/worker.js`,
  `SHUTDOWN_TIMEOUT_SECONDS=45`, health-checked on its loopback port;
- `lb` (nginx).

`docker-compose.yml` and `npm run dev` are unchanged; to try the queue
outside Docker, run `npm run dev:worker` next to `npm run dev` with
`REDIS_URL` and `JOB_QUEUE_ENABLED=true`.

```bash
docker compose -f docker-compose.scale.yml up --build
curl -i http://localhost:5000/ready
docker compose -f docker-compose.scale.yml logs -f worker           # job lifecycle
docker compose -f docker-compose.scale.yml up -d --scale worker=2   # a second worker
docker compose -f docker-compose.scale.yml stop redis               # degraded mode
docker compose -f docker-compose.scale.yml stop worker              # graceful drain
```

`MONGODB_URI` in `server/.env` must be reachable from inside a container and
must point at a development database, not production.

## 11. Current scalability level and remaining limitations

**Ready for a small number of identical API instances behind a load
balancer**, with shared rate limits, cached public reads and background work
off the request path, **once Redis and a worker are provisioned** in the
target environment (neither is done for production yet).

Remaining limitations:

- **Production has no Redis and no worker yet.** Enabling Phases 2–3 there
  means provisioning a persistent Redis with `noeviction` (TLS —
  `rediss://`), deploying the worker as its own service (e.g. a Render
  Background Worker running `npm run worker`), and setting `REDIS_URL` and
  `JOB_QUEUE_ENABLED=true` on both. Until then the pre-Phase-3 behaviour
  applies unchanged.
- During a Redis outage rate limits fall back to per-process counting, which
  relies on `RATE_LIMIT_INSTANCE_COUNT` being correct and is uneven per
  client (stricter, never looser).
- Redis itself is a single node in the rehearsal; a managed Redis with
  failover is a deployment decision.
- Cached pages show engagement counts up to 30 s old (§6.3).
- Email delivery is at-least-once: a job redelivered after a worker crash,
  or an SMTP reply lost after the server accepted the message, can send a
  second email (only its link works).
- Publication is still accurate to one tick (60 s): the schedule is a poll,
  not a per-article delayed job.
- With the queue enabled, a crashed job waits ~30–60 s for stalled-job
  recovery.
- Engagement reconciliation only measures unless
  `ENGAGEMENT_RECONCILE_APPLY=true`.
- Failed jobs are visible through the worker logs, its health counts and
  Redis; there is no queue dashboard.
- Adding a load balancer *in front of* the platform proxy adds a hop;
  `trust proxy: 1` must be re-evaluated for such a topology. In the local
  rehearsal (`NODE_ENV=development`, `trust proxy` off) every client shares
  the load balancer's address, and express-rate-limit logs an
  `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` warning saying so.

## 12. Future architecture (planned — not implemented)

| Phase | Change | Components |
|---|---|---|
| 1 (done) | Horizontal API scaling | Stateless instances, readiness/liveness, graceful drain, instance/request ids |
| 2 (done) | Redis | Shared rate limiting, cached discovery and categories, invalidation |
| 3 (done) | Background queue / workers | Email off the request path with retries; scheduled publishing and engagement reconciliation in the worker |
| 4 | CDN / WAF / load balancing | Edge rate limiting and bot protection; revisit `trust proxy` hop count for the final topology |
| 5 | Advanced observability | Structured JSON logs, metrics (request rate, latency, 429s, cache hit rate, pool usage), tracing keyed on the request id |
