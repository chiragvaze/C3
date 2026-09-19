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
 * The broader moderation audit surface is a later phase, as is the admin-facing
 * viewer for these records.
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
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_TARGET_TYPES = ['ARTICLE', 'USER', 'REVIEW'] as const;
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
