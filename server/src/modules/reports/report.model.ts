import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `reports` collection (docs/DATABASE.md §11).
 *
 * This phase only *creates* reports. Resolution — `adminAction`, `resolvedBy`,
 * `resolvedAt` and every status beyond `OPEN` — belongs to the moderation
 * phase, so those fields are declared to match the documented shape but
 * nothing here writes them.
 *
 * There is deliberately no unique index: a reporter must be able to report the
 * same target again once an earlier report has been resolved. "One open report
 * per reporter per target" is enforced in the service instead (Phase 8
 * decision A10).
 *
 * The documented shape has no free-text field, so a report carries a reason
 * and nothing else — there is no user-supplied prose to store or sanitise.
 */

export const REPORT_TARGET_TYPES = ['ARTICLE', 'COMMENT'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  'SPAM',
  'INAPPROPRIATE',
  'COPYRIGHT',
  'FALSE_INFORMATION',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['OPEN', 'DISMISSED', 'ACTION_TAKEN'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

const reportSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    targetType: { type: String, enum: REPORT_TARGET_TYPES, required: true },
    // Points at an Article or a Comment depending on `targetType`, so it
    // carries no single `ref`.
    targetId: { type: Schema.Types.ObjectId, required: true },

    reason: { type: String, enum: REPORT_REASONS, required: true },

    status: {
      type: String,
      enum: REPORT_STATUSES,
      required: true,
      default: 'OPEN' satisfies ReportStatus,
    },

    // --- Moderation phase: declared, never written here -------------------
    adminAction: { type: String, default: null },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// docs/DATABASE.md §16: the admin queue reads open reports newest-first.
reportSchema.index({ status: 1, createdAt: -1 });

// Supports the "one open report per reporter per target" check.
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1, status: 1 });

export type ReportSchemaType = InferSchemaType<typeof reportSchema>;
export type ReportDocument = HydratedDocument<ReportSchemaType>;

export const ReportModel: Model<ReportSchemaType> = model<ReportSchemaType>(
  'Report',
  reportSchema,
  'reports',
);
