import type { DatabaseStatus } from '../../config/database.js';
import type { RedisStatus } from '../../config/redis.js';

export interface HealthReport {
  status: 'ok' | 'degraded';
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
  database: DatabaseStatus;
}

/** Liveness: the process is running and answering. Checks no dependency. */
export interface LivenessReport {
  status: 'ok';
  uptimeSeconds: number;
}

/**
 * Readiness: whether this instance should receive traffic right now.
 *
 * `redis` is reported but never decides readiness: without Redis the instance
 * still serves every request correctly (per-process rate limits, uncached
 * reads), so taking it out of rotation would only turn a degraded service
 * into an outage — every instance shares the same Redis.
 */
export type ReadinessReport =
  | { status: 'ready'; database: 'connected'; redis: RedisStatus }
  | {
      status: 'not_ready';
      reason: 'shutting_down' | 'database_unavailable';
      database: DatabaseStatus;
      redis: RedisStatus;
    };
