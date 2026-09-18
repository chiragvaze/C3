import { env } from '../../config/env.js';
import { getDatabaseStatus, isDatabaseConnected } from '../../config/database.js';
import type { HealthReport } from './health.types.js';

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
