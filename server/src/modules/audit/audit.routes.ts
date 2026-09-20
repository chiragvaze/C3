import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { moderationActionRateLimiter } from '../../middleware/rateLimit.js';
import * as auditController from './audit.controller.js';

/**
 * `GET /api/admin/audit-logs` — the admin audit-log viewer (docs/PRD.md §45,
 * docs/SECURITY.md §20, docs/DEVELOPMENT-PLAN.md Phase 11).
 *
 * Not in `docs/API.md`, which defines no audit endpoint; the documented
 * requirement that "audit logs should be restricted to authorized
 * administrative users" (PRD.md §45) has no meaning without a way to read
 * them. Deliberately GET-only — the viewer never writes, matching
 * `audit.service.ts`'s append-only design.
 */
export const adminAuditRouter: Router = Router();

adminAuditRouter.use(requireAuth, requireRole('ADMIN'), moderationActionRateLimiter);

adminAuditRouter.get('/', auditController.listAuditLogs);
