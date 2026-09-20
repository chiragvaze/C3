import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import * as auditService from './audit.service.js';
import { listAuditLogsQuerySchema } from './audit.validation.js';

/** HTTP layer for the audit-log viewer (docs/API.md, Phase 11). Read-only. */

/** GET /api/admin/audit-logs */
export function listAuditLogs(req: Request, res: Response, next: NextFunction): void {
  const parsed = listAuditLogsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  auditService
    .listAuditLogsForAdmin(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}
