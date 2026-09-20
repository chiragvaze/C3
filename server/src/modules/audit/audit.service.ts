import { Types } from 'mongoose';
import { AuditLogModel, type AuditAction, type AuditTargetType } from './auditLog.model.js';
import { logger } from '../../utils/logger.js';
import { findByIds as findUsersByIds } from '../users/user.repository.js';
import * as auditRepository from './audit.repository.js';
import { toAuditLogDto, type AuditLogDto } from './audit.dto.js';
import type { ListAuditLogsInput } from './audit.validation.js';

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

export interface AuditLogListResult {
  logs: AuditLogDto[];
  total: number;
  page: number;
  limit: number;
}

/**
 * The admin audit-log viewer (docs/PRD.md §45, docs/SECURITY.md §20, Phase 11).
 *
 * Read-only: there is no update or delete counterpart anywhere in this
 * module, so the viewer cannot be the thing that lets a record be altered.
 * Actors are resolved in one batch (docs/PRD.md §43).
 */
export async function listAuditLogsForAdmin(
  query: ListAuditLogsInput,
): Promise<AuditLogListResult> {
  const actorId = query.actorId ? new Types.ObjectId(query.actorId) : undefined;

  const { logs, total } = await auditRepository.listAuditLogs({
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(actorId ? { actorId } : {}),
    page: query.page,
    limit: query.limit,
  });

  const actorIds = [...new Set(logs.map((log) => log.actorId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );
  const actors = await findUsersByIds(actorIds);
  const actorMap = new Map(actors.map((user) => [user.id as string, user]));

  return {
    logs: logs.map((log) => toAuditLogDto(log, actorMap.get(log.actorId.toString()) ?? null)),
    total,
    page: query.page,
    limit: query.limit,
  };
}
