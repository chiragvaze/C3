import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `media` collection (docs/DATABASE.md §18).
 *
 * One record per uploaded image: who uploaded it, where the bytes live, and
 * what was verified about them. The bytes themselves are never stored here
 * (docs/PRD.md §15.3 — "storage outside MongoDB").
 *
 * Whether an image is in use is decided by the cleanup task from the saved
 * article versions themselves (`cleanupUnusedMedia`), not from a flag here:
 * an image stays while any version of any article contains its URL.
 * `lastReferencedAt` — refreshed by every save that contains the URL — is the
 * concurrency guard that stops cleanup removing an image a save has just
 * started using. The `delete*` fields track a deletion in progress or a failed
 * one, so a file whose removal failed is never left without a record.
 *
 * `url` is what article content contains: `<MEDIA_PUBLIC_BASE_URL>/images/<id>`
 * for uploads since protected delivery (older records hold the provider URL).
 * `deliveryUrl` is where the bytes actually are — handed out only by the image
 * route to viewers allowed to see them. `articleIds` lists every article whose
 * saved content has contained the image; the route uses it to decide who
 * that is.
 */
const mediaSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    storage: { type: String, enum: ['local', 'cloudinary'], required: true },
    // Provider-side identifier (local file name or Cloudinary public id).
    key: { type: String, required: true, maxlength: 300 },
    url: { type: String, required: true, maxlength: 2000 },
    // Provider delivery URL (signed for `authenticated`); null for local files.
    deliveryUrl: { type: String, default: null, maxlength: 2000 },
    // Cloudinary delivery type. Records from before protected delivery were
    // public `upload` assets, hence the default.
    deliveryType: { type: String, enum: ['upload', 'authenticated'], default: 'upload' },
    articleIds: { type: [Schema.Types.ObjectId], ref: 'Article', default: [] },
    mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    bytes: { type: Number, required: true, min: 1 },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    lastReferencedAt: { type: Date, default: null },
    // Set while cleanup is removing the file; cleared again if that fails.
    deletingAt: { type: Date, default: null },
    deleteAttempts: { type: Number, default: 0, min: 0 },
    lastDeleteAttemptAt: { type: Date, default: null },
    // A short, provider-agnostic reason — never a provider response body.
    lastDeleteError: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

mediaSchema.index({ url: 1 }, { unique: true });
mediaSchema.index({ ownerId: 1, createdAt: -1 });
// The cleanup query: one provider's uploads, oldest first.
mediaSchema.index({ storage: 1, createdAt: 1 });

export type MediaSchemaType = InferSchemaType<typeof mediaSchema>;
export type MediaDocument = HydratedDocument<MediaSchemaType>;

export const MediaModel: Model<MediaSchemaType> = model<MediaSchemaType>(
  'Media',
  mediaSchema,
  'media',
);
