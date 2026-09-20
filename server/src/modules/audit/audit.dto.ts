import type { UserDocument } from '../users/user.model.js';
import type { AuditAction, AuditLogDocument, AuditTargetType } from './auditLog.model.js';

/** The admin audit-log viewer's row shape (docs/PRD.md §45, Phase 11). */

export interface AuditLogActorDto {
  id: string;
  fullName: string;
  username: string;
}

export interface AuditLogDto {
  id: string;
  actor: AuditLogActorDto | null;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export function toAuditLogDto(log: AuditLogDocument, actor: UserDocument | null): AuditLogDto {
  return {
    id: log.id as string,
    actor: actor
      ? {
          id: actor.id as string,
          fullName: actor.profile.fullName,
          username: actor.profile.username,
        }
      : null,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId.toString(),
    metadata: (log.metadata ?? {}) as Record<string, unknown>,
    createdAt: (log.createdAt as Date).toISOString(),
  };
}
