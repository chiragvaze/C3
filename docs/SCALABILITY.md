# CCC — Scalability

Status of horizontal scaling for the CCC API, what was verified, and what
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
                 Redis      shared rate-limit counters + short-lived cache (optional)
                   │
                   ▼
             MongoDB Atlas  the source of truth
```

**Redis is an optimisation and a coordination layer, never a source of
truth.** Everything it holds can be deleted at any moment and rebuilt from
MongoDB; nothing writes data to Redis that MongoDB does not already have.

The production deployment today runs **one** API instance (Render free tier)
without Redis. Both phases below are opt-in: with one instance and no
`REDIS_URL` the application behaves exactly as before.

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

Published content is immutable in CCC (only `DRAFT` / `CHANGES_REQUESTED`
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

## 8. Background work

| Job | Runs | Multi-instance behaviour |
|---|---|---|
| Scheduled publishing | Every instance, every `PUBLISH_SCHEDULER_INTERVAL_SECONDS` | Correct: a per-article conditional update means exactly one instance publishes each article. Cost: N due-queries per interval. Now also invalidates the discovery cache |
| Startup category seed | Every instance at boot | Correct (§7.1); invalidates the category cache when it inserts |
| Engagement reconciliation | Operator-invoked diagnostic, never scheduled | — |
| Verification / reset email | Inline in the request | Correct, but SMTP latency is on the request path |

No cron library, queue or worker exists.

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

Verified with a real `docker stop` (SIGTERM to PID 1) on both replicas:
the logs show draining, `HTTP server closed.`, `MongoDB connection closed.`,
`Redis connection closed.`, `Shutdown complete.` in that order, exit code 0.

Every log line carries the instance (`host:pid`); request-scoped errors and
rate-limit warnings carry the request id, also returned as `X-Request-Id`.
Redis connection state is logged on transitions only (connected / degraded),
never per retry, and never with the URL.

## 10. Running two replicas with Redis locally

`docker-compose.scale.yml` runs `redis` (internal only, no persistence,
128 MB with `volatile-lru` eviction — every cache and rate-limit key has a
TTL), two identical `api` replicas with `REDIS_URL=redis://redis:6379` and
`RATE_LIMIT_INSTANCE_COUNT=2` (the outage fallback), and `lb` (nginx).
`docker-compose.yml` and `npm run dev` are unchanged.

```bash
docker compose -f docker-compose.scale.yml up --build
curl -i http://localhost:5000/ready
docker compose -f docker-compose.scale.yml logs lb      # upstream= shows which replica served each request
docker compose -f docker-compose.scale.yml stop redis   # degraded mode; /ready stays 200 with "redis":"unavailable"
docker compose -f docker-compose.scale.yml stop api     # graceful drain
```

`MONGODB_URI` in `server/.env` must be reachable from inside a container and
must point at a development database, not production.

## 11. Current scalability level and remaining limitations

**Ready for a small number of identical API instances behind a load
balancer**, with shared rate limits and cached public reads, **once Redis is
provisioned** in the target environment (not yet done for production).

Remaining limitations:

- **Production has no Redis yet.** Running more than one instance there
  requires provisioning a Redis (with TLS — `rediss://`) and setting
  `REDIS_URL`; until then the Phase 1 per-process division applies.
- During a Redis outage rate limits fall back to per-process counting, which
  relies on `RATE_LIMIT_INSTANCE_COUNT` being correct and is uneven per
  client (stricter, never looser).
- Redis itself is a single node in the rehearsal; a managed Redis with
  failover is a deployment decision.
- Cached pages show engagement counts up to 30 s old (§6.3).
- Email is sent inline in the request; the scheduler's due-query runs on
  every instance.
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
| 3 | Background queue / workers | Verification and password-reset email off the request path with retries; scheduled publishing on a single worker; scheduled engagement reconciliation |
| 4 | CDN / WAF / load balancing | Edge rate limiting and bot protection; revisit `trust proxy` hop count for the final topology |
| 5 | Advanced observability | Structured JSON logs, metrics (request rate, latency, 429s, cache hit rate, pool usage), tracing keyed on the request id |
