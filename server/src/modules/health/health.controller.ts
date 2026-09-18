import type { Request, Response } from 'express';
import { sendError, sendSuccess } from '../../utils/apiResponse.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { getHealthReport } from './health.service.js';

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
