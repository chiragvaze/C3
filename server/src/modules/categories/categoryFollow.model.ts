import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `category_follows` collection (docs/DATABASE.md §10).
 *
 * The single source of truth for category following (Phase 9 decision BD-1).
 * `users.followedCategories[]` exists for shape stability only and is never
 * written.
 */
const categoryFollowSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  },
  // A follow is created or removed, never edited.
  { timestamps: { createdAt: true, updatedAt: false } },
);

categoryFollowSchema.index({ userId: 1, categoryId: 1 }, { unique: true });
// Serves `GET /api/me/followed-categories`, newest-followed first.
categoryFollowSchema.index({ userId: 1, createdAt: -1 });

export type CategoryFollowSchemaType = InferSchemaType<typeof categoryFollowSchema>;
export type CategoryFollowDocument = HydratedDocument<CategoryFollowSchemaType>;

export const CategoryFollowModel: Model<CategoryFollowSchemaType> = model<CategoryFollowSchemaType>(
  'CategoryFollow',
  categoryFollowSchema,
  'category_follows',
);
