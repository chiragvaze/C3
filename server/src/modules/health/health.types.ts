import type { DatabaseStatus } from '../../config/database.js';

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

/** Readiness: whether this instance should receive traffic right now. */
export type ReadinessReport =
  | { status: 'ready'; database: 'connected' }
  | {
      status: 'not_ready';
      reason: 'shutting_down' | 'database_unavailable';
      database: DatabaseStatus;
    };
