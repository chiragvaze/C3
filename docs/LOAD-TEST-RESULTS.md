# Core Coding Club (C3) — Production Load Test Results

Controlled load tests run against the live production deployment with k6.
This document records **only measured values**. Anything that was not recorded
is marked *n/r* (not recorded) rather than estimated — in particular, no p99
values were captured, and the generic tests' durations and p50 values were not
recorded.

Context for interpreting these numbers: `docs/PRODUCTION-READINESS.md` §10–§11
and §13.

| | |
|---|---|
| Tool | k6 v2.2.0 |
| Test date | On or before 2026-09-26 (the date of this report); exact run timestamps n/r |
| Frontend | https://corecodingcommittee.vercel.app |
| Backend (origin) | https://c3-backend-m1vk.onrender.com |
| Database | MongoDB Atlas, database `ccc_prod` |
| Infrastructure | Render (Docker) and MongoDB Atlas on free-tier plans — see §8–§9 |
| Maximum load applied | 100 VUs. No 200+ VU test was run. |

---

## Summary

| # | Test | Endpoint(s) | VUs | Duration | Requests | Req/s | p50 | p90 | p95 | Max | HTTP failures |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Generic smoke | mixed (below) | 10 | n/r | 1,568 | 25.57 | n/r | n/r | 364 ms | n/r | 5.54% |
| 2 | Diagnostic | mixed | 10 | n/r | 752 | 24.18 | n/r | n/r | 419 ms | n/r | 0% |
| 3 | Generic | mixed | 25 | n/r | 3,528 | 57.56 | n/r | n/r | 665 ms | n/r | 14.79% |
| 4 | Corrected diagnostic | mixed | 25 | n/r | n/r | n/r | n/r | n/r | n/r | n/r | 429 `RATE_LIMITED` on `GET /api/articles?limit=10` |
| 5 | Controlled capacity | `GET /api/categories` | 25 | 60 s | 1,290 | 21.1 | 140 ms | 212 ms | 362 ms | 1.28 s | 0% |
| 6 | Controlled capacity | `GET /api/categories` | 50 | 60 s | 2,443 | 39.97 | 151 ms | 529 ms | 595 ms | 899 ms | 0% |
| 7 | Controlled capacity | `GET /api/categories` | 100 | 60 s | 3,099 | 50.54 | 784 ms | 1.69 s | **2.58 s** | 4.88 s | 0% |

Test 7 exceeded the `p95 < 2 s` threshold; every request still returned HTTP 200.

---

## 1. Generic smoke test (10 VUs)

Mixed workload over four paths: `/`, `/api/health`, `/api/articles?limit=10`,
`/api/categories`.

- 1,568 requests, 25.57 req/s, p95 364 ms, **5.54% failures**.

The failing requests were not broken down in this run, so their cause is not
established from this test alone (see §2 and §4).

## 2. Diagnostic 10-VU test

Run immediately after test 1 with the same kind of workload.

- 752 requests, 24.18 req/s, p95 419 ms, **0% failures**.

Because an equivalent load immediately produced no failures, the 5.54% in test
1 was **not treated as a confirmed capacity failure**.

## 3. Generic 25-VU test

- 3,528 requests, 57.56 req/s, p95 665 ms, **14.79% failures**.

## 4. Corrected 25-VU diagnostic

A corrected diagnostic run established that the failures were

```text
HTTP 429  RATE_LIMITED  on  GET /api/articles?limit=10
```

— the application's own public-read rate limiter (120 requests per minute
per key), not an overloaded backend. `GET /api/articles` is IP-keyed, and in
this deployment IP keys resolve to a small number of **shared proxy buckets**
(`docs/PRODUCTION-READINESS.md` §9), so a single load generator quickly exhausts
them.

The generic 25-VU result is therefore **dominated by rate limiting** and is not
a measurement of backend capacity. A side effect worth knowing: because those
buckets are shared by every caller, a test like this also returns `429` to
real users' article reads for the rest of the one-minute window.

## 5. Controlled capacity test — `GET /api/categories`, 25 VUs

Why this endpoint: public, **no rate limiter**, one indexed MongoDB read
(`categories.find({ isActive: true })`, about 15 active categories), a small
stable response (~1.7 KB), no writes, no authentication, no user-specific data.
Tests ran against the Render origin directly
(`https://c3-backend-m1vk.onrender.com/api/categories`), not through Vercel.

- 1,290 requests · 21.1 req/s · 0% failures
- p50 140 ms · p90 212 ms · p95 362 ms · max 1.28 s

**Healthy.**

## 6. Controlled capacity test — 50 VUs

- 2,443 requests · 39.97 req/s · 0% failures
- p50 151 ms · p90 529 ms · p95 595 ms · max 899 ms

**Healthy.**

## 7. Controlled capacity test — 100 VUs

- 3,099 requests · 50.54 req/s · 0% failures
- p50 784 ms · p90 1.69 s · **p95 2.58 s** · max 4.88 s

**Functional but significantly degraded latency.** Throughput rose only from
~40 to ~50 req/s while median latency rose about fivefold and p95 exceeded the
2-second threshold.

## 8. Render observations

From Render dashboard screenshots taken during/around the 100-VU test:

- Memory roughly 20–25%.
- CPU showed a short spike to roughly 55–60%.
- No obvious sustained memory saturation.

## 9. MongoDB Atlas observations

From Atlas screenshots:

- Connections peaked around 35.
- Operations peaked around 40–45 ops/sec.
- No obvious operation-throttling spike was visible.
- Network traffic remained relatively small.

These observations **do not identify the bottleneck**. They show only that no
obvious memory, connection or operation-throttling saturation was visible in
the screenshots, while CPU showed short spikes. The screenshots are coarse
(dashboard granularity), and no per-request server-side profiling was done.

## 10. Interpreting VUs

- A k6 **VU is not a human user**. A VU issues requests in a loop; a person
  reads, types and pauses for seconds or minutes between requests, and loads
  many different endpoints.
- This was **one lightweight, read-only, database-backed endpoint**. It says
  nothing directly about writes, authenticated pages, search, the editor,
  review or publishing.
- It is **not a full-user-behaviour capacity model**, and no maximum
  number of supported users can be derived from it.
- Results apply to the **current production infrastructure and
  configuration** (free-tier Render and Atlas at the time of testing) and
  would change with any plan or configuration change.

The accurate statement of what was measured:

> C3 sustained approximately 40 requests/sec with 50 k6 VUs on the controlled
> categories workload with 0% HTTP failures and 595 ms p95 latency. At 100
> VUs, requests remained successful but p95 latency increased to 2.58 seconds.
