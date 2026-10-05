import type { NextFunction, Request, Response } from 'express';
import { sendError, sendSuccess } from '../../utils/apiResponse.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { getHealthReport, getLivenessReport, getReadinessReport } from './health.service.js';

/**
 * GET /api/health (and the /health alias).
 *
 * 200 when the service and its dependencies are usable, 503 when a dependency
 * is down so infrastructure probes can act on the status code alone.
 */
export function getHealth(_req: Request, res: Response): void {
  const report = getHealthReport();

  if (report.status === 'ok') {
    sendSuccess(res, report);
    return;
  }

  sendError(res, 503, ERROR_CODES.SERVICE_UNAVAILABLE, 'Database connection is not available.', {
    database: report.database,
  });
}

/**
 * GET /api/health/live (and /health/live).
 *
 * Liveness: 200 whenever the process can answer at all, including while it
 * drains and while MongoDB is down — restarting the process fixes neither.
 */
export function getLiveness(_req: Request, res: Response): void {
  sendSuccess(res, getLivenessReport());
}

/**
 * GET /ready, /health/ready and /api/health/ready.
 *
 * Readiness: 200 only when this instance should receive traffic — MongoDB
 * answers a ping and no shutdown is in progress. 503 otherwise, so a load
 * balancer takes the instance out of rotation without restarting it.
 */
export function getReadiness(_req: Request, res: Response, next: NextFunction): void {
  getReadinessReport()
    .then((report) => {
      if (report.status === 'ready') {
        sendSuccess(res, report);
        return;
      }

      sendError(
        res,
        503,
        ERROR_CODES.SERVICE_UNAVAILABLE,
        report.reason === 'shutting_down'
          ? 'This instance is shutting down.'
          : 'Database connection is not available.',
        { reason: report.reason, database: report.database, redis: report.redis },
      );
    })
    .catch(next);
}
