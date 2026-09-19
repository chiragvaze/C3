import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `tags` collection (docs/DATABASE.md §9).
 *
 * `normalizedName` is the deduplication key: "AI", "ai" and " Ai " all
 * normalise to the same value so the same concept is not stored repeatedly
 * (docs/PRD.md §13).
 */
const tagSchema = new Schema(
  {
    // The display form, as first written by the author.
    name: { type: String, required: true, trim: true, maxlength: 40 },
    normalizedName: { type: String, required: true, trim: true, lowercase: true, maxlength: 40 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 60 },
    usageCount: { type: Number, required: true, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

tagSchema.index({ normalizedName: 1 }, { unique: true });
tagSchema.index({ slug: 1 }, { unique: true });
tagSchema.index({ usageCount: -1 });

export type TagSchemaType = InferSchemaType<typeof tagSchema>;
export type TagDocument = HydratedDocument<TagSchemaType>;

export const TagModel: Model<TagSchemaType> = model<TagSchemaType>('Tag', tagSchema, 'tags');
