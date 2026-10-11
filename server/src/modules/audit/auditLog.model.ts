import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `audit_logs` collection (docs/DATABASE.md §14).
 *
 * Append-only by construction: the repository exposes only a create, there is
 * no update or delete path, and the schema carries `createdAt` but no
 * `updatedAt` so a record has no mutable timestamp to rewrite.
 *
 * Records the actions the security requirements explicitly name — admin lock
 * overrides and reassignment, review decisions, and publication, unpublication
 * and featured changes (docs/SECURITY.md §8, §20; docs/PRD.md §45). Scheduling
 * is audited too: neither document names it, but a scheduled publication is a
 * publication decision and is what an operator would need to reconstruct.
 *
 * Phase 11 adds the moderation audit surface — report resolution, removal
 * request decisions and warnings — plus the admin-facing read-only viewer for
 * every record here (`GET /api/admin/audit-logs`).
 */
export const AUDIT_ACTIONS = [
  'REVIEW_CLAIM_REASSIGNED',
  'REVIEW_LOCK_OVERRIDDEN',
  'REVIEW_DECISION_APPROVE',
  'REVIEW_DECISION_REQUEST_CHANGES',
  'REVIEW_DECISION_REJECT',

  // --- Phase 7: publishing -----------------------------------------------
  'ARTICLE_PUBLISHED',
  'ARTICLE_SCHEDULED',
  'ARTICLE_SCHEDULE_CANCELLED',
  'ARTICLE_UNPUBLISHED',
  'ARTICLE_FEATURE_NOMINATED',
  'ARTICLE_FEATURED',
  'ARTICLE_UNFEATURED',

  // --- Phase 11: moderation -----------------------------------------------
  'REPORT_DISMISSED',
  'REPORT_ACTION_TAKEN',
  'REMOVAL_REQUEST_APPROVED',
  'REMOVAL_REQUEST_REJECTED',
  'USER_WARNED',

  // --- Production Admin bootstrap (docs/SECURITY.md §6.1) -----------------
  // The first administrator, promoting their own account. Actor and target
  // are the same user.
  'ADMIN_BOOTSTRAPPED',

  // --- Admin user management (docs/API.md §13) -----------------------------
  // All target the USER; the actor is the administrator.
  'TEACHER_APPROVED',
  'TEACHER_REJECTED',
  'REVIEWER_GRANTED',
  'REVIEWER_REVOKED',
  'USER_ARCHIVED',
  'USER_RESTORED',

  // --- Reviewer publishing permission (docs/SECURITY.md §6.3) -------------
  // Target is the reviewer; metadata records the previous and new value.
  'PUBLISHING_PERMISSION_GRANTED',
  'PUBLISHING_PERMISSION_REVOKED',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGET_TYPES = [
  'ARTICLE',
  'USER',
  'REVIEW',
  'REPORT',
  'COMMENT',
  'REMOVAL_REQUEST',
] as const;
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];

const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetType: { type: String, enum: AUDIT_TARGET_TYPES, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },

    // Small, non-sensitive context only. Never store secrets
    // (docs/DATABASE.md §14).
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

export type AuditLogSchemaType = InferSchemaType<typeof auditLogSchema>;
export type AuditLogDocument = HydratedDocument<AuditLogSchemaType>;

export const AuditLogModel: Model<AuditLogSchemaType> = model<AuditLogSchemaType>(
  'AuditLog',
  auditLogSchema,
  'audit_logs',
);
