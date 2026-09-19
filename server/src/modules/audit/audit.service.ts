import type { Types } from 'mongoose';
import { AuditLogModel, type AuditAction, type AuditTargetType } from './auditLog.model.js';
import { logger } from '../../utils/logger.js';

/**
 * Write an audit record (docs/SECURITY.md §20).
 *
 * Append-only: this is the single way anything reaches `audit_logs`, and no
 * update or delete counterpart exists.
 *
 * A failure here is logged but never propagated — losing an audit line must
 * not roll back the administrative action the operator already performed.
 */
export async function recordAudit(params: {
  actorId: Types.ObjectId;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: Types.ObjectId;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await AuditLogModel.create({
      actorId: params.actorId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata ?? {},
    });
  } catch (error) {
    logger.error(
      `Failed to write audit record ${params.action}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
