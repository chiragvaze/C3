import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `removal_requests` collection (docs/DATABASE.md §12, docs/PRD.md §27, Phase 11).
 *
 * An author cannot delete a published article directly; they request its
 * removal and an Admin decides. `reason` is free text — unlike `reports`
 * (docs/DATABASE.md §11), the documented shape has no reason enum here, and
 * the author is explaining their own request rather than picking from a fixed
 * list of complaints about someone else's content.
 *
 * The unique partial index is the concurrency guarantee, in the same style as
 * every other "at most one of X" rule in this codebase (docs/DATABASE.md §13
 * view dedup, §10 category follows): at most one `PENDING` request per
 * article. A second submission while one is already pending loses on the
 * index rather than being prevented by a read-then-write check, so two
 * concurrent submissions can never both create a row.
 */

export const REMOVAL_REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type RemovalRequestStatus = (typeof REMOVAL_REQUEST_STATUSES)[number];

export const REMOVAL_REQUEST_REASON_MAX_LENGTH = 500;

const removalRequestSchema = new Schema(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'Article', required: true },
    requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: REMOVAL_REQUEST_REASON_MAX_LENGTH,
    },

    status: {
      type: String,
      enum: REMOVAL_REQUEST_STATUSES,
      required: true,
      default: 'PENDING' satisfies RemovalRequestStatus,
    },

    // --- Written only on resolution ----------------------------------------
    adminId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    adminComment: { type: String, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// The concurrency guarantee: at most one PENDING request per article.
removalRequestSchema.index(
  { articleId: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);

// The admin queue reads newest-first, optionally filtered by status.
removalRequestSchema.index({ status: 1, createdAt: -1 });

export type RemovalRequestSchemaType = InferSchemaType<typeof removalRequestSchema>;
export type RemovalRequestDocument = HydratedDocument<RemovalRequestSchemaType>;

export const RemovalRequestModel: Model<RemovalRequestSchemaType> = model<RemovalRequestSchemaType>(
  'RemovalRequest',
  removalRequestSchema,
  'removal_requests',
);
