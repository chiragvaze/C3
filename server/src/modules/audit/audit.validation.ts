import { z } from 'zod';
import { AUDIT_ACTIONS, AUDIT_TARGET_TYPES } from './auditLog.model.js';

/** Query schema for the read-only audit-log viewer (docs/API.md, Phase 11). */

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

export const listAuditLogsQuerySchema = z.strictObject({
  action: z.enum(AUDIT_ACTIONS).optional(),
  targetType: z.enum(AUDIT_TARGET_TYPES).optional(),
  actorId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListAuditLogsInput = z.infer<typeof listAuditLogsQuerySchema>;
