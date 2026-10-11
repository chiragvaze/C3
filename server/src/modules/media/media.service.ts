import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { env, mediaPublicBaseUrl } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import type { TipTapNode } from '../articles/tiptapContent.js';
import {
  IMAGE_EXTENSIONS,
  ImageInspectionError,
  inspectImage,
  stripImageMetadata,
  type ImageMime,
} from './imageInspection.js';
import {
  findArticlesForMediaAccess,
  findVersionById,
  findVersionContents,
  streamVersionContents,
  type ArticleMediaAccess,
} from '../articles/article.repository.js';
import { findReviewerArticleIds } from '../reviews/review.repository.js';
import { MediaModel } from './media.model.js';
import {
  LocalDiskStorage,
  StorageError,
  getImageStorage,
  type DeliveryType,
  type ImageStorage,
} from './storage.js';

/**
 * Image uploads for the article editor (docs/PRD.md §15.3, docs/API.md §15).
 *
 * The order of checks is deliberate: everything that can be decided from the
 * request alone (storage configured, a body at all, the claimed type and
 * extension) comes before reading the bytes, and the bytes are inspected
 * before anything is written anywhere.
 */

export interface MediaImageDto {
  id: string;
  url: string;
  mimeType: ImageMime;
  width: number;
  height: number;
  bytes: number;
}

const DECLARED_TYPES: Record<string, ImageMime> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

export const ACCEPTED_UPLOAD_TYPES = Object.keys(DECLARED_TYPES);

function unsupported(message = 'Only JPEG, PNG and WebP images can be uploaded.'): ApiError {
  return new ApiError(415, ERROR_CODES.MEDIA_UNSUPPORTED_TYPE, message);
}

export function maxUploadMegabytes(): string {
  const megabytes = env.MEDIA_MAX_IMAGE_BYTES / (1024 * 1024);
  return Number.isInteger(megabytes) ? String(megabytes) : megabytes.toFixed(1);
}

export async function uploadImage(
  user: UserDocument,
  input: { body: unknown; contentType: string | undefined; extension: string | undefined },
): Promise<MediaImageDto> {
  const storage = getImageStorage();
  if (!storage) {
    throw new ApiError(
      503,
      ERROR_CODES.MEDIA_UPLOADS_DISABLED,
      'Image uploads are not configured on this server.',
    );
  }

  const mediaType = (input.contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  const declared = DECLARED_TYPES[mediaType];
  if (!declared) throw unsupported();

  if (!Buffer.isBuffer(input.body) || input.body.length === 0) {
    throw ApiError.validation('Choose an image to upload.');
  }
  const original = input.body;
  if (original.length > env.MEDIA_MAX_IMAGE_BYTES) {
    throw new ApiError(
      413,
      ERROR_CODES.MEDIA_TOO_LARGE,
      `Images must be ${maxUploadMegabytes()} MB or smaller.`,
    );
  }

  let inspected;
  try {
    inspected = inspectImage(original);
  } catch (error) {
    if (error instanceof ImageInspectionError) throw unsupported(error.message);
    throw error;
  }

  // The bytes decide the type; a mismatching claim is refused rather than
  // corrected, because it means the file is not what it says it is.
  if (inspected.mime !== declared) {
    throw unsupported('The file content does not match its image type.');
  }
  const extension = input.extension?.toLowerCase();
  if (extension !== undefined && !IMAGE_EXTENSIONS[inspected.mime].includes(extension)) {
    throw unsupported('The file extension does not match the image content.');
  }

  if (
    inspected.width > env.MEDIA_MAX_IMAGE_DIMENSION ||
    inspected.height > env.MEDIA_MAX_IMAGE_DIMENSION ||
    inspected.width * inspected.height > env.MEDIA_MAX_IMAGE_PIXELS
  ) {
    throw new ApiError(
      413,
      ERROR_CODES.MEDIA_TOO_LARGE,
      `Images may be at most ${String(env.MEDIA_MAX_IMAGE_DIMENSION)} pixels on a side and ${String(Math.round(env.MEDIA_MAX_IMAGE_PIXELS / 1_000_000))} megapixels in total.`,
    );
  }

  let body: Buffer;
  try {
    body = stripImageMetadata(original, inspected.mime);
    // The cleaned file must still be the same image.
    const check = inspectImage(body);
    if (check.mime !== inspected.mime || check.width !== inspected.width) {
      throw new ImageInspectionError('Metadata removal changed the image.');
    }
  } catch (error) {
    if (error instanceof ImageInspectionError) throw unsupported();
    throw error;
  }

  // The stored name is ours alone: a random UUID and the canonical extension.
  // Nothing the client sent — filename included — reaches storage.
  const key = `${randomUUID()}.${IMAGE_EXTENSIONS[inspected.mime][0] as string}`;

  let stored;
  try {
    stored = await storage.put({ key, body, mime: inspected.mime });
  } catch (error) {
    if (error instanceof StorageError) {
      logger.warn(`Image upload by user ${user.id as string} failed: ${error.message}`);
      throw new ApiError(
        502,
        ERROR_CODES.MEDIA_STORAGE_FAILED,
        'The image could not be stored. Please try again.',
      );
    }
    throw error;
  }

  // The URL the article will contain points at this API, never at the
  // storage provider: `resolveImageForViewer` decides per request who may
  // see the image.
  const id = new Types.ObjectId();
  let record;
  try {
    record = await MediaModel.create({
      _id: id,
      ownerId: user._id,
      storage: storage.kind,
      key: stored.key,
      url: `${mediaPublicBaseUrl()}/images/${id.toString()}`,
      deliveryUrl: stored.deliveryUrl,
      ...(stored.deliveryType ? { deliveryType: stored.deliveryType } : {}),
      mimeType: inspected.mime,
      bytes: body.length,
      width: inspected.width,
      height: inspected.height,
    });
  } catch (error) {
    // Without a record nothing would ever clean the file up: remove it now.
    await storage.remove(stored.key, stored.deliveryType).catch(() => {
      logger.error(`Uploaded image ${stored.key} has no record and could not be removed.`);
    });
    throw error;
  }

  logger.info(
    `Image ${record.id as string} uploaded by user ${user.id as string} (${inspected.mime}, ${String(body.length)} bytes).`,
  );

  return {
    id: record.id as string,
    url: record.url,
    mimeType: inspected.mime,
    width: inspected.width,
    height: inspected.height,
    bytes: body.length,
  };
}

/** Every image URL in a TipTap document. */
export function imageSources(node: TipTapNode, found = new Set<string>()): Set<string> {
  if (node.type === 'image' && typeof node.attrs?.['src'] === 'string') {
    found.add(node.attrs['src']);
  }
  for (const child of node.content ?? []) imageSources(child, found);
  return found;
}

/**
 * Record that an article's saved content uses these uploads: add the article
 * to each image's `articleIds` (who may see the image follows from those
 * articles — `resolveImageForViewer`) and refresh `lastReferencedAt` (the
 * cleanup task's guard against removing an image a save has just started
 * using).
 *
 * Not best effort: an image a published article shows would otherwise stay
 * private. Callers save first and let a failure here fail the request;
 * repeating it is harmless.
 */
export async function markImagesReferenced(
  content: TipTapNode,
  articleId: Types.ObjectId,
): Promise<void> {
  const urls = [...imageSources(content)];
  if (urls.length === 0) return;
  await MediaModel.updateMany(
    { url: { $in: urls } },
    { $set: { lastReferencedAt: new Date() }, $addToSet: { articleIds: articleId } },
  ).exec();
}

/**
 * Re-record an article's current images as it goes public — a safety net so
 * a reference lost to an earlier failure cannot leave a published image
 * private. Never fails the publication: a failure is logged instead.
 */
export async function syncArticleImageReferences(article: {
  _id: Types.ObjectId;
  currentVersionId?: Types.ObjectId | null;
}): Promise<void> {
  try {
    if (!article.currentVersionId) return;
    const version = await findVersionById(article.currentVersionId);
    if (version) await markImagesReferenced(version.content as TipTapNode, article._id);
  } catch (error) {
    logger.error(
      `Could not sync image references for article ${article._id.toString()}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

/**
 * Is this image public? Only if a *published* article shows it in its
 * *current* version — the version readers actually see. An image used only in
 * an earlier version of a published article stays private: the author may
 * have removed it on purpose during review (docs/SECURITY.md §22.7).
 */
async function isShownByPublishedArticle(
  url: string,
  articles: ArticleMediaAccess[],
): Promise<boolean> {
  const versionIds = articles
    .filter((article) => article.status === 'PUBLISHED' && article.currentVersionId)
    .map((article) => article.currentVersionId as Types.ObjectId);
  if (versionIds.length === 0) return false;
  const versions = await findVersionContents(versionIds);
  return versions.some((version) => imageSources(version.content as TipTapNode).has(url));
}

const IMAGE_NOT_ALLOWED =
  'Images must be uploaded to Core Coding Club. Use Insert image to add one; images from other websites cannot be added.';
const IMAGE_NOT_YOURS =
  'One of the images belongs to another member’s unpublished article. Upload your own copy instead.';

/**
 * Server-side rule for images in article content (docs/SECURITY.md §22.7).
 *
 * Every image a save *adds* — one not already in the article's stored
 * content — must be an upload recorded in `media` that either belongs to the
 * author or is already public because a published article shows it. External
 * URLs and other people's unpublished uploads are refused. Images the article
 * already contained are left alone, so existing articles (including ones that
 * hotlink external images from before this rule) keep saving.
 */
export async function assertImageSourcesAllowed(
  user: UserDocument,
  content: TipTapNode,
  previousContent: TipTapNode | null,
): Promise<void> {
  const previous = previousContent ? imageSources(previousContent) : new Set<string>();
  const added = [...imageSources(content)].filter((src) => !previous.has(src));
  if (added.length === 0) return;

  const records = await MediaModel.find(
    { url: { $in: added } },
    { url: 1, ownerId: 1, articleIds: 1 },
  )
    .lean()
    .exec();
  const known = new Set(records.map((record) => record.url));
  if (added.some((src) => !known.has(src))) {
    throw ApiError.validation(IMAGE_NOT_ALLOWED, { content: IMAGE_NOT_ALLOWED });
  }

  // Someone else's upload is reusable only while it is public — by the same
  // rule as the image route, so a reused image can never expose one that is
  // private (for example, one used only in an earlier version).
  const foreign = records.filter((record) => !record.ownerId.equals(user._id));
  for (const record of foreign) {
    const articles = await findArticlesForMediaAccess(record.articleIds);
    if (!(await isShownByPublishedArticle(record.url, articles))) {
      throw ApiError.validation(IMAGE_NOT_YOURS, { content: IMAGE_NOT_YOURS });
    }
  }
}

export type ImageDelivery =
  | { kind: 'redirect'; url: string; isPublic: boolean }
  | { kind: 'file'; body: Buffer; mimeType: string; isPublic: boolean };

/**
 * Who may see an uploaded image (docs/SECURITY.md §22.7).
 *
 * - Anyone, while a published article shows it in its current version.
 * - Otherwise only: the uploader, the author of an article that has
 *   contained it (in any version), the reviewer assigned to such an article,
 *   a reviewer who has reviewed one, or an administrator.
 *
 * Everyone else gets the same 404 as for an image that does not exist. An
 * image used only in an earlier version of a published article is not public.
 */
export async function resolveImageForViewer(
  viewer: UserDocument | null,
  mediaId: string,
): Promise<ImageDelivery> {
  const notFound = () => ApiError.notFound('Image not found.');
  if (!/^[a-f0-9]{24}$/i.test(mediaId)) throw notFound();

  const media = await MediaModel.findById(mediaId).lean().exec();
  if (!media) throw notFound();

  const articles = await findArticlesForMediaAccess(media.articleIds);
  const isPublic = await isShownByPublishedArticle(media.url, articles);

  if (!isPublic) {
    if (!viewer) throw notFound();
    let allowed =
      viewer.role === 'ADMIN' ||
      media.ownerId.equals(viewer._id) ||
      articles.some((article) => article.authorId.equals(viewer._id)) ||
      articles.some((article) => article.review?.reviewerId?.equals(viewer._id) === true);
    if (!allowed && viewer.role === 'REVIEWER' && articles.length > 0) {
      const reviewed = await findReviewerArticleIds(
        viewer._id,
        articles.map((article) => article._id),
      );
      allowed = reviewed.length > 0;
    }
    if (!allowed) throw notFound();
  }

  if (media.storage === 'local') {
    const storage = getImageStorage();
    const body = storage instanceof LocalDiskStorage ? await storage.read(media.key) : null;
    if (!body) throw notFound();
    return { kind: 'file', body, mimeType: media.mimeType, isPublic };
  }

  // Records from before protected delivery hold the provider URL in `url`.
  const target = media.deliveryUrl ?? media.url;
  if (!target.startsWith('https://')) throw notFound();
  return { kind: 'redirect', url: target, isPublic };
}

/** Every image URL in any stored article version, restricted to `wanted`. */
async function imagesInUse(wanted: Set<string>): Promise<Set<string>> {
  const found = new Set<string>();
  for await (const version of streamVersionContents()) {
    for (const src of imageSources(version.content as TipTapNode)) {
      if (wanted.has(src)) found.add(src);
    }
    if (found.size === wanted.size) break;
  }
  return found;
}

/** A deletion claimed this long ago and never finished is retried. */
const DELETION_LEASE_MS = 60 * 60 * 1000;
const REMOVE_ATTEMPTS = 3;

export interface MediaCleanupResult {
  /** Uploads old enough to be considered. */
  examined: number;
  /** Files and records removed. */
  deleted: number;
  /** Still in a saved article version (or saved again meanwhile): kept. */
  inUse: number;
  /** Removal failed; the record stays, with the error, for the next run. */
  failed: number;
}

export interface MediaCleanupOptions {
  now?: Date;
  batchSize?: number;
  /** Base delay between removal attempts; tests pass 0. */
  retryDelayMs?: number;
}

async function removeWithRetry(
  storage: ImageStorage,
  key: string,
  deliveryType: DeliveryType | null | undefined,
  delayMs: number,
) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await storage.remove(key, deliveryType);
      return;
    } catch (error) {
      if (attempt >= REMOVE_ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs * 2 ** (attempt - 1)));
    }
  }
}

/**
 * Remove uploads that no article uses any more (run by `npm run media:cleanup`).
 *
 * An upload is removed only when all of these hold:
 *
 *  1. It is older than `MEDIA_ABANDONED_UPLOAD_HOURS` — the grace period.
 *  2. No save has referenced it within that period (`lastReferencedAt`).
 *  3. No stored version of any article — draft, revision or published
 *     history, anyone's — contains its URL, checked by scanning the versions
 *     themselves. This is what covers deleted drafts and images shared
 *     between articles; an article deletion alone is never taken as proof.
 *
 * Deletion order never loses track of a file. The record is first claimed
 * (`deletingAt`), conditionally on condition 2 still holding, so a save that
 * lands after the scan wins; then the file is removed, with retries; only
 * then is the record deleted. If removal fails the claim is released and the
 * error kept on the record for the next run. A claim abandoned by a crash is
 * retried after an hour. Removing an already-missing file counts as success,
 * so repeated runs are idempotent.
 */
export async function cleanupUnusedMedia(
  options: MediaCleanupOptions = {},
): Promise<MediaCleanupResult> {
  const result: MediaCleanupResult = { examined: 0, deleted: 0, inUse: 0, failed: 0 };
  const storage = getImageStorage();
  if (!storage) return result;

  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? 100;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const cutoff = new Date(now.getTime() - env.MEDIA_ABANDONED_UPLOAD_HOURS * 60 * 60 * 1000);
  const staleClaim = new Date(now.getTime() - DELETION_LEASE_MS);
  const notRecentlyReferenced = {
    $or: [{ lastReferencedAt: null }, { lastReferencedAt: { $lt: cutoff } }],
  };

  let inUse: Set<string> | null = null;
  let afterId: Types.ObjectId | null = null;

  for (;;) {
    const batch = await MediaModel.find({
      storage: storage.kind,
      createdAt: { $lt: cutoff },
      ...notRecentlyReferenced,
      $and: [{ $or: [{ deletingAt: null }, { deletingAt: { $lt: staleClaim } }] }],
      ...(afterId ? { _id: { $gt: afterId } } : {}),
    })
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean()
      .exec();
    if (batch.length === 0) break;
    afterId = batch[batch.length - 1]?._id ?? null;
    result.examined += batch.length;

    // One scan per run, and only once there is something to decide about.
    inUse ??= await imagesInUse(new Set(await allCandidateUrls(storage.kind, cutoff)));

    for (const media of batch) {
      if (inUse.has(media.url)) {
        result.inUse += 1;
        // Seen in use: no need to look again until the grace period passes.
        await MediaModel.updateOne(
          { _id: media._id, ...notRecentlyReferenced },
          { $set: { lastReferencedAt: now } },
        ).exec();
        continue;
      }

      const claimed = await MediaModel.findOneAndUpdate(
        { _id: media._id, deletingAt: media.deletingAt ?? null, ...notRecentlyReferenced },
        { $set: { deletingAt: now, lastDeleteAttemptAt: now }, $inc: { deleteAttempts: 1 } },
        { new: true },
      )
        .lean()
        .exec();
      if (!claimed) {
        result.inUse += 1; // Saved again, or claimed by a concurrent run.
        continue;
      }

      try {
        await removeWithRetry(storage, claimed.key, claimed.deliveryType, retryDelayMs);
      } catch (error) {
        result.failed += 1;
        const reason =
          error instanceof StorageError ? error.message : 'Unexpected error removing the file.';
        logger.warn(`Media cleanup: could not remove image ${String(claimed._id)}: ${reason}`);
        await MediaModel.updateOne(
          { _id: claimed._id, deletingAt: now },
          { $set: { deletingAt: null, lastDeleteError: reason.slice(0, 300) } },
        )
          .exec()
          // Still claimed: the lease expires and the next run retries.
          .catch(() => undefined);
        continue;
      }

      try {
        await MediaModel.deleteOne({ _id: claimed._id, deletingAt: now }).exec();
        result.deleted += 1;
      } catch {
        // The file is gone; the claimed record is retried (and removed) later.
        result.failed += 1;
      }
    }
  }

  return result;
}

/** URLs of every upload the run might delete, for the version scan. */
async function allCandidateUrls(kind: ImageStorage['kind'], cutoff: Date): Promise<string[]> {
  const rows = await MediaModel.find(
    {
      storage: kind,
      createdAt: { $lt: cutoff },
      $or: [{ lastReferencedAt: null }, { lastReferencedAt: { $lt: cutoff } }],
    },
    { url: 1, _id: 0 },
  )
    .lean()
    .exec();
  return rows.map((row) => row.url);
}
