import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `article_versions` collection (docs/DATABASE.md §4).
 *
 * `content` holds validated TipTap JSON — never HTML (docs/CODING-RULES.md
 * §14).
 *
 * Versions are immutable once their article has left DRAFT. While the article
 * is still a draft the current version is edited in place, because the
 * documented model gives an unsubmitted draft nowhere else to store its
 * evolving body and PRD §16 requires autosave. Each submission/revision from
 * Phase 4 onwards creates a new, frozen version.
 */
const articleVersionSchema = new Schema(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'Article', required: true },
    versionNumber: { type: Number, required: true, min: 1 },

    title: { type: String, required: true, trim: true, maxlength: 200 },

    // Mixed: the shape is enforced by the TipTap validator before it is ever
    // written, not by Mongoose.
    content: { type: Schema.Types.Mixed, required: true },

    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    tagIds: { type: [Schema.Types.ObjectId], ref: 'Tag', default: [] },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: true } },
);

// Unique (articleId, versionNumber) per docs/DATABASE.md §4 and §16.
articleVersionSchema.index({ articleId: 1, versionNumber: 1 }, { unique: true });

export type ArticleVersionSchemaType = InferSchemaType<typeof articleVersionSchema>;
export type ArticleVersionDocument = HydratedDocument<ArticleVersionSchemaType>;

export const ArticleVersionModel: Model<ArticleVersionSchemaType> = model<ArticleVersionSchemaType>(
  'ArticleVersion',
  articleVersionSchema,
  'article_versions',
);
