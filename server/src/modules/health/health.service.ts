import { env } from '../../config/env.js';
import { getDatabaseStatus, isDatabaseConnected, pingDatabase } from '../../config/database.js';
import { getRedisStatus } from '../../config/redis.js';
import type { HealthReport, LivenessReport, ReadinessReport } from './health.types.js';

/**
 * Build the current health report.
 *
 * The service reports state only; mapping that state onto an HTTP status is
 * the controller's job.
 */
export function getHealthReport(): HealthReport {
  return {
    status: isDatabaseConnected() ? 'ok' : 'degraded',
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: getDatabaseStatus(),
  };
}

/** Liveness never consults a dependency: a database outage is not a reason to restart the process. */
export function getLivenessReport(): LivenessReport {
  return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
}

// ---------------------------------------------------------------------------
// Readiness (docs/SCALABILITY.md)
// ---------------------------------------------------------------------------

/** Longest a readiness probe waits on MongoDB. */
const PING_TIMEOUT_MS = 2_000;

/**
 * How long one successful or failed ping answers for.
 *
 * Probes are unauthenticated, so without this every probe — or every request
 * from someone hammering the endpoint — would be a database round-trip. One
 * ping per second per instance is plenty for a load balancer.
 */
const PING_CACHE_MS = 1_000;

/** Set once a shutdown begins; this process will not take new work again. */
let shuttingDown = false;
let lastPing: { at: number; ok: boolean } | undefined;
let pendingPing: Promise<boolean> | undefined;

/** Mark this instance as draining so readiness fails and the balancer stops routing here. */
export function markShuttingDown(): void {
  shuttingDown = true;
}

export function isShuttingDown(): boolean {
  return shuttingDown;
}

/** Test seam. */
export function resetReadinessState(): void {
  shuttingDown = false;
  lastPing = undefined;
  pendingPing = undefined;
}

async function databaseAnswers(): Promise<boolean> {
  if (lastPing && Date.now() - lastPing.at < PING_CACHE_MS) return lastPing.ok;

  // Concurrent probes share one ping rather than each sending their own.
  pendingPing ??= pingDatabase(PING_TIMEOUT_MS)
    .then((ok) => {
      lastPing = { at: Date.now(), ok };
      return ok;
    })
    .finally(() => {
      pendingPing = undefined;
    });

  return pendingPing;
}

export async function getReadinessReport(): Promise<ReadinessReport> {
  const redis = getRedisStatus();

  if (shuttingDown) {
    return { status: 'not_ready', reason: 'shutting_down', database: getDatabaseStatus(), redis };
  }

  // Cheap check first: a driver that knows it is disconnected needs no ping,
  // and is never masked by a cached success.
  if (!isDatabaseConnected() || !(await databaseAnswers())) {
    return {
      status: 'not_ready',
      reason: 'database_unavailable',
      database: getDatabaseStatus(),
      redis,
    };
  }

  return { status: 'ready', database: 'connected', redis };
}
