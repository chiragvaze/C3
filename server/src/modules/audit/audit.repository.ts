import type { Types } from 'mongoose';
import {
  AuditLogModel,
  type AuditAction,
  type AuditLogDocument,
  type AuditTargetType,
} from './auditLog.model.js';

/** Read access to `audit_logs` for the admin viewer (docs/SECURITY.md §20, Phase 11). */

export interface ListAuditLogsOptions {
  action?: AuditAction;
  targetType?: AuditTargetType;
  actorId?: Types.ObjectId;
  page: number;
  limit: number;
}

/** Newest first — the documented "chronological ordering" for the viewer. */
export async function listAuditLogs(
  options: ListAuditLogsOptions,
): Promise<{ logs: AuditLogDocument[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.action) filter['action'] = options.action;
  if (options.targetType) filter['targetType'] = options.targetType;
  if (options.actorId) filter['actorId'] = options.actorId;

  const [logs, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    AuditLogModel.countDocuments(filter).exec(),
  ]);

  return { logs, total };
}
