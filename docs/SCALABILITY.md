# CCC — Scalability

Status of horizontal scaling for the CCC API, what was verified, and what
still limits it. "Implemented" in this document means the code is in the
repository and was tested; anything in §8 is a plan, not a feature.

## 1. Current architecture

```
React / Vite (Vercel)
      │  same-origin /api rewrite
      ▼
Express API (Render, Docker image server/Dockerfile)   ← one or more identical instances
      │  one Mongoose connection pool per instance
      ▼
MongoDB Atlas
```

The production deployment today runs **one** API instance (Render free tier).
Phase 1 makes running several identical instances behind a load balancer
safe; it does not change the current deployment.

## 2. What makes an instance stateless

Audited across `server/src` (in-memory collections, timers, filesystem
writes, module-level variables, singletons):

| Concern | Where state lives | Multi-instance safe |
|---|---|---|
| Authentication | HS256 JWT in an HttpOnly cookie, secret from `JWT_SECRET`; the user is reloaded from MongoDB on every request (`middleware/authenticate.ts`). No server-side session. | Yes — any instance verifies any cookie (verified live: login on one instance, `/api/auth/me` on another) |
| Verification / reset tokens | Hashed in MongoDB (`auth_tokens`) | Yes (verified live: token issued by one instance, redeemed on another) |
| Article views / dedup | Unique index `(articleId, identityKey, bucketStart)` in `article_view_events`; counter via `$inc` | Yes — the index, not process memory, decides |
| Engagement toggles, reviewer claims, teacher approval, publishing | Atomic conditional updates / unique indexes | Yes |
| Scheduled publishing | `setInterval` poll in every instance; each article published by a conditional update | Yes — concurrent ticks cannot double-publish (see §6) |
| Startup category seed | Upserts guarded by unique indexes | Yes, **after the fix in this phase** (§5.1) |
| Email | SMTP in production (`MAIL_TRANSPORT=file` is refused in production) | Yes |
| Uploads, WebSockets, SSE | Not implemented | — |
| Module-level state | Email transport instance, a dummy password hash, the scheduler timer, the HTTP server handle — all per-process plumbing, none holds application data | Yes |
| **Rate-limit counters** | **Process memory** (express-rate-limit MemoryStore) | **Partially** — see §4 |

## 3. Health, readiness and liveness

| Endpoint | Purpose | 200 when | Otherwise |
|---|---|---|---|
| `GET /api/health`, `GET /health` | Existing health check (unchanged contract; Render and the Docker `HEALTHCHECK` use it) | Mongoose reports connected | 503 |
| `GET /health/live`, `GET /api/health/live` | Liveness — "should this process be restarted?" | Always, while the process can answer (including while draining or while MongoDB is down) | — |
| `GET /ready`, `GET /health/ready`, `GET /api/health/ready` | Readiness — "should this instance receive traffic?" | MongoDB answers a `ping` (2 s timeout) and no shutdown is in progress | 503 with `fields.reason` = `shutting_down` or `database_unavailable` |

The readiness ping result is cached for one second and concurrent probes
share one ping, so probes — or someone hammering the endpoint — cost at most
about one database round-trip per second per instance.

## 4. Rate limiting across instances

**Limitation (still present):** counters are per process. Without
adjustment, N instances behind a load balancer would each allow the full
ceiling, i.e. N × the documented limit.

**What Phase 1 does instead of adding Redis:** `RATE_LIMIT_INSTANCE_COUNT`
(default 1). Every limiter enforces `max(1, floor(limit / N))` per instance,
so all instances together admit **at most** the documented limit — never
more. Verified live with two instances: the login limiter (10 per 15 min)
admitted 5 on each, 10 in total.

Trade-offs to be aware of:

- **Stricter, never looser.** If one client's requests land unevenly
  (e.g. all on one instance), that client hits the ceiling earlier than the
  documented value. For the tightest limits (5 per hour on registration and
  password reset) with 2 instances, a client is guaranteed 2 and gets up to 4.
- **It must match reality.** Forgetting to set it after scaling out reverts
  to N × the limit. The value is logged at startup on every instance.
- **Proxy keying is unchanged.** IP-keyed limiters still key on `req.ip`
  with `trust proxy: 1` in production (docs/DEPLOYMENT.md §10.1); adding a
  load balancer **in front of** the existing platform proxy would add a hop
  and must be re-evaluated before deploying such a topology.

All limiters are created through one function (`createLimiter` in
`server/src/middleware/rateLimit.ts`) and now carry a `name`. Moving to a
shared store later is a change in that one function: pass a `store` (key
prefix = the limiter's name) and drop the division.

## 5. MongoDB

- One `mongoose.connect` per process at startup, reused by every request;
  no per-request connections. Initial connection failure exits the process
  (fail fast, so the platform restarts it); later disconnects are retried by
  the driver and reported by `/api/health` and `/ready`.
- `MONGODB_MAX_POOL_SIZE` (optional; driver default 100) caps connections
  per instance. **Keep instances × pool size below the cluster's connection
  limit** — check the limit for your Atlas tier.
- Graceful shutdown closes the connection after HTTP has drained.
- Credentials come only from `MONGODB_URI`; nothing is hardcoded, and the URI
  is never logged.
- Indexes: the existing indexes cover the hot paths (feeds, trending,
  scheduler due-query, view dedup, interactions, admin lists). No index was
  added in this phase.

### 5.1 Fixed: duplicate categories on a brand-new database

Found while testing two instances: `ensureInitialCategories` ran before
Mongoose had built the categories' unique indexes. When several instances
started together against an **empty** database, their upserts raced, inserted
duplicate categories, and the duplicates then made the unique-index build
fail — leaving the collection without its uniqueness constraint.
Reproduced in 5 of 6 rounds with three instances; after the fix
(`await CategoryModel.init()` before seeding) 0 of 10 rounds. Existing
databases, including production, were never affected: their categories and
indexes already exist and the seed inserts nothing.

## 6. Background work

| Job | Runs | Multi-instance behaviour |
|---|---|---|
| Scheduled publishing (`server/src/jobs/scheduler.ts`) | Every instance, every `PUBLISH_SCHEDULER_INTERVAL_SECONDS` | Correct: per-article conditional update means exactly one instance publishes each article and writes its audit record. Cost: N instances run N due-queries per interval (indexed, small). `PUBLISH_SCHEDULER_ENABLED=false` can turn it off on extra instances where the platform allows per-instance configuration |
| Startup category seed | Every instance at boot | Correct after §5.1 |
| Engagement reconciliation | Never scheduled — operator-invoked diagnostic | — |
| Verification / reset email | Inline in the request (`sendQuietly`) | Correct, but SMTP latency is on the request path |

No cron library, queue or worker exists.

## 7. Graceful shutdown and logging

On SIGTERM/SIGINT (`server/src/utils/gracefulShutdown.ts`):

1. readiness turns 503 immediately;
2. the HTTP server stops accepting connections; keep-alive connections are
   closed as soon as they fall idle (rather than after Node's 5 s keep-alive
   timeout), and a request still arriving on one is answered with
   `Connection: close`;
3. in-flight requests and the scheduler's current tick are allowed to finish
   for up to `SHUTDOWN_TIMEOUT_SECONDS` (default 8), after which remaining
   connections are closed;
4. MongoDB closes, then the process exits; a hard exit 2 s after the drain
   deadline guards against a step that never settles.

The Docker image already runs Node as PID 1 in exec form, so `docker stop`
delivers SIGTERM to this handler. Keep `SHUTDOWN_TIMEOUT_SECONDS + 2` below
the platform's kill timeout (Docker's default is 10 s).

Logging stays the existing dependency-free logger. Every line now carries
the instance (`host:pid`; in a container the host is the container id), and
request-scoped errors and rate-limit warnings carry a request id. The id is
taken from a well-formed incoming `X-Request-Id` (so a proxy's access log and
the API log match) or generated, and is returned in the `X-Request-Id`
response header.

## 8. Running two replicas locally

`docker-compose.scale.yml` runs two identical API containers behind nginx
(`docker/api-loadbalancer.nginx.conf`) with `RATE_LIMIT_INSTANCE_COUNT=2`.
`docker-compose.yml` and the normal `npm run dev` workflow are unchanged.

```bash
docker compose -f docker-compose.scale.yml up --build
curl -i http://localhost:5000/ready
docker compose -f docker-compose.scale.yml logs lb      # upstream= shows which replica served each request
docker compose -f docker-compose.scale.yml stop api     # graceful drain; watch "Shutdown complete." in the api logs
```

`MONGODB_URI` in `server/.env` must be reachable from inside a container and
must point at a development database, not production.

## 9. Current scalability level

**Mostly ready for a small number of identical API instances** (2–4) behind
a load balancer, provided `RATE_LIMIT_INSTANCE_COUNT` matches the instance
count. Not "fully scalable": rate limiting is a per-process approximation,
nothing is cached, and email is sent inline.

## 10. Future architecture (planned — not implemented)

| Phase | Change | Components |
|---|---|---|
| 1 (this phase) | Horizontal API scaling | Stateless instances, readiness/liveness, graceful drain, rate-limit division, instance/request ids |
| 2 | Redis | Shared rate-limit store for all 19 limiters (removes the division and its unevenness); optional short-TTL cache for public read-heavy endpoints (`/api/trending`, `/api/featured`, `/api/explore`, category list) |
| 3 | Background queue / workers | Verification and password-reset email delivery (off the request path, with retries); scheduled publishing on a single worker instead of every API instance; engagement reconciliation on a schedule; Admin bootstrap and future bulk operations |
| 4 | CDN / WAF / load-balancing | Edge rate limiting and bot protection in front of the API; CDN caching for the static client (already on Vercel); revisit `trust proxy` hop count for the final topology |
| 5 | Advanced observability | Structured JSON logs, metrics (request rate, latency, 429s, pool usage), tracing keyed on the existing request id |
