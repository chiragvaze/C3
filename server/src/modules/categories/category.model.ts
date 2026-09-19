import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `categories` collection (docs/DATABASE.md §8).
 *
 * Admin management of categories is Phase 11; this phase only reads them and
 * seeds the documented initial set (docs/PRD.md §12).
 */
const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
    description: { type: String, default: null, maxlength: 300 },
    displayOrder: { type: Number, required: true, default: 0 },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

// Unique name and slug (docs/DATABASE.md §8).
categorySchema.index({ name: 1 }, { unique: true });
categorySchema.index({ slug: 1 }, { unique: true });
categorySchema.index({ isActive: 1, displayOrder: 1 });

export type CategorySchemaType = InferSchemaType<typeof categorySchema>;
export type CategoryDocument = HydratedDocument<CategorySchemaType>;

export const CategoryModel: Model<CategorySchemaType> = model<CategorySchemaType>(
  'Category',
  categorySchema,
  'categories',
);
