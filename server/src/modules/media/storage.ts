import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env, mediaStorageMode } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import type { ImageMime } from './imageInspection.js';

/**
 * Where uploaded image bytes live (docs/PRD.md §15.3, §35).
 *
 * Never MongoDB: the database stores only a reference (`media` collection).
 * Articles never contain a storage URL either — they reference
 * `/api/media/images/:id`, and the API decides per request who may see the
 * image before handing out its storage location (`media.service.ts`).
 *
 * - `CloudinaryStorage` — production. Signed uploads to the Cloudinary REST
 *   API; no SDK dependency. Credentials are read from the environment, used
 *   only to sign server-side requests, and never logged or returned.
 * - `LocalDiskStorage` — development only (refused in production by the env
 *   guard). Files on this machine, streamed back by the API.
 */

/** Cloudinary delivery types this app uses (`authenticated` = signed URLs only). */
export type DeliveryType = 'upload' | 'authenticated';

export interface StoredImage {
  /** Provider-side identifier, used to delete it later. */
  key: string;
  /** Where the bytes can be fetched; null when the API serves them itself. */
  deliveryUrl: string | null;
  /** Cloudinary delivery type; null for local files. */
  deliveryType: DeliveryType | null;
}

export interface ImageStorage {
  readonly kind: 'local' | 'cloudinary';
  put(input: { key: string; body: Buffer; mime: ImageMime }): Promise<StoredImage>;
  /** Delete by key. An already-missing file counts as deleted. */
  remove(key: string, deliveryType?: DeliveryType | null): Promise<void>;
}

export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageError';
  }
}

/** Server-generated keys only: a UUID and a known extension. */
export const STORAGE_KEY_PATTERN = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

// ---------------------------------------------------------------------------
// Local disk (development)
// ---------------------------------------------------------------------------

export class LocalDiskStorage implements ImageStorage {
  readonly kind = 'local' as const;
  readonly dir: string;

  constructor(dir = path.resolve(process.cwd(), env.MEDIA_LOCAL_DIR)) {
    this.dir = dir;
  }

  private pathFor(key: string): string {
    if (!STORAGE_KEY_PATTERN.test(key)) throw new StorageError('Invalid storage key.');
    return path.join(this.dir, key);
  }

  async put({ key, body }: { key: string; body: Buffer }): Promise<StoredImage> {
    await mkdir(this.dir, { recursive: true });
    // `wx`: never overwrite an existing file.
    await writeFile(this.pathFor(key), body, { flag: 'wx' });
    return { key, deliveryUrl: null, deliveryType: null };
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  /** Read a stored file for the image route; null when absent. */
  async read(key: string): Promise<Buffer | null> {
    if (!STORAGE_KEY_PATTERN.test(key)) return null;
    try {
      return await readFile(this.pathFor(key));
    } catch {
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Cloudinary (production)
// ---------------------------------------------------------------------------

const CLOUDINARY_TIMEOUT_MS = 20_000;

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
  deliveryType?: DeliveryType;
}

/**
 * Cloudinary's request signature: the parameters sorted by name, joined as
 * `k=v&k=v`, with the API secret appended, hashed with SHA-1.
 */
export function cloudinarySignature(params: Record<string, string>, apiSecret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name] as string}`)
    .join('&');
  return createHash('sha1')
    .update(payload + apiSecret)
    .digest('hex');
}

/**
 * A signed delivery URL for an `authenticated` asset: `s--<sig>--`, where the
 * signature is the first 8 characters of the URL-safe base64 SHA-1 of
 * `<public id>.<format>` followed by the API secret. The version is part of
 * the URL but not of the signed string. The URL does not expire — whoever
 * holds it can fetch the image — which is why the API only hands it to viewers
 * allowed to see the image. Used only when an upload response lacks the
 * signed URL Cloudinary normally returns.
 */
export function signedDeliveryUrl(input: {
  cloudName: string;
  apiSecret: string;
  publicId: string;
  format: string;
  version: number | string;
}): string {
  const source = `${input.publicId}.${input.format}`;
  const signature = createHash('sha1')
    .update(source + input.apiSecret)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .slice(0, 8);
  return `https://res.cloudinary.com/${encodeURIComponent(input.cloudName)}/image/authenticated/s--${signature}--/v${String(input.version)}/${source}`;
}

/** Credentials shorter than this are not searched for (they would garble the text). */
const MIN_MASKED_CREDENTIAL_LENGTH = 4;

/**
 * Cloudinary's own reason for a refusal, safe to log. Cloudinary does not echo
 * the API secret, but every credential passed in is masked anyway, as are
 * echoed request signatures and other long hex tokens (wherever they sit —
 * next to `_`, `=` or letters, in either case) and any long digit run. Empty
 * or very short credentials are ignored rather than matched everywhere. The
 * result is whitespace-collapsed and at most 200 characters.
 */
export function describeCloudinaryError(body: unknown, ...credentials: string[]): string {
  const error = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
  const text =
    typeof error === 'string'
      ? error
      : error &&
          typeof error === 'object' &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : '';
  let masked = text;
  for (const credential of credentials) {
    if (credential.length >= MIN_MASKED_CREDENTIAL_LENGTH) {
      masked = masked.split(credential).join('<credential>');
    }
  }
  return (
    masked
      // Request signatures Cloudinary echoes back ("Invalid Signature <sha1>")
      // and other long hex tokens are masked before digit runs, so no part
      // of one is logged. Bounded by "not hex" rather than \b, which treats
      // `_` and letters as part of a word and would miss `x_<hex>`.
      .replace(/(?<![0-9a-f])[0-9a-f]{16,}(?![0-9a-f])/gi, '<redacted>')
      .replace(/\d{9,}/g, '<digits>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200)
  );
}

export class CloudinaryStorage implements ImageStorage {
  readonly kind = 'cloudinary' as const;
  private readonly config: CloudinaryConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(config: CloudinaryConfig, fetchImpl: typeof fetch = fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;
  }

  private get deliveryType(): DeliveryType {
    return this.config.deliveryType ?? 'authenticated';
  }

  private endpoint(action: 'upload' | 'destroy'): string {
    return `https://api.cloudinary.com/v1_1/${encodeURIComponent(this.config.cloudName)}/image/${action}`;
  }

  private signed(params: Record<string, string>): FormData {
    const form = new FormData();
    for (const [name, value] of Object.entries(params)) form.append(name, value);
    form.append('api_key', this.config.apiKey);
    form.append('signature', cloudinarySignature(params, this.config.apiSecret));
    return form;
  }

  /** Log Cloudinary's reason (sanitized) — the status alone rarely explains a refusal. */
  private async logRefusal(action: string, response: Response): Promise<void> {
    const body: unknown = await response.json().catch(() => null);
    const reason = describeCloudinaryError(body, this.config.apiKey, this.config.apiSecret);
    logger.warn(
      `Cloudinary ${action} failed with HTTP ${String(response.status)}${reason ? `: ${reason}` : '.'}`,
    );
  }

  async put({ key, body, mime }: { key: string; body: Buffer; mime: ImageMime }) {
    const publicId = key.replace(/\.[a-z]+$/, '');
    const params = {
      folder: this.config.folder,
      overwrite: 'false',
      public_id: publicId,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: this.deliveryType,
    };
    const form = this.signed(params);
    form.append('file', new Blob([new Uint8Array(body)], { type: mime }), key);

    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint('upload'), {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
      });
    } catch {
      throw new StorageError('Image storage could not be reached.');
    }

    if (!response.ok) {
      await this.logRefusal('upload', response);
      throw new StorageError('Image storage rejected the upload.');
    }

    const result = (await response.json().catch(() => null)) as {
      secure_url?: unknown;
      public_id?: unknown;
      format?: unknown;
      version?: unknown;
    } | null;
    if (
      !result ||
      typeof result.secure_url !== 'string' ||
      !result.secure_url.startsWith('https://') ||
      typeof result.public_id !== 'string'
    ) {
      throw new StorageError('Image storage returned an unexpected response.');
    }

    let deliveryUrl = result.secure_url;
    if (this.deliveryType === 'authenticated' && !deliveryUrl.includes('/s--')) {
      if (typeof result.format !== 'string' || typeof result.version !== 'number') {
        throw new StorageError('Image storage returned an unexpected response.');
      }
      deliveryUrl = signedDeliveryUrl({
        cloudName: this.config.cloudName,
        apiSecret: this.config.apiSecret,
        publicId: result.public_id,
        format: result.format,
        version: result.version,
      });
    }

    return { key: result.public_id, deliveryUrl, deliveryType: this.deliveryType };
  }

  /**
   * Delete by public id and delivery type. `invalidate` also purges cached CDN
   * copies, so a removed image stops being served. "not found" counts as
   * done: the file is gone either way, which is what makes a retried cleanup
   * safe.
   */
  async remove(key: string, deliveryType?: DeliveryType | null): Promise<void> {
    const params = {
      invalidate: 'true',
      public_id: key,
      timestamp: String(Math.floor(Date.now() / 1000)),
      type: deliveryType ?? 'upload',
    };
    let response: Response;
    try {
      response = await this.fetchImpl(this.endpoint('destroy'), {
        method: 'POST',
        body: this.signed(params),
        signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
      });
    } catch {
      throw new StorageError('Image storage could not be reached.');
    }
    if (!response.ok) {
      await this.logRefusal('delete', response);
      throw new StorageError('Image storage rejected the delete.');
    }
    const result = (await response.json().catch(() => null)) as { result?: unknown } | null;
    if (result?.result !== 'ok' && result?.result !== 'not found') {
      throw new StorageError('Image storage did not confirm the delete.');
    }
  }
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

let override: ImageStorage | null | undefined;
let cached: ImageStorage | null | undefined;

/** The configured storage, or null when uploads are switched off. */
export function getImageStorage(): ImageStorage | null {
  if (override !== undefined) return override;
  if (cached !== undefined) return cached;

  const mode = mediaStorageMode();
  if (mode === 'local') {
    cached = new LocalDiskStorage();
  } else if (
    mode === 'cloudinary' &&
    env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET
  ) {
    cached = new CloudinaryStorage({
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      folder: env.CLOUDINARY_FOLDER,
      deliveryType: env.CLOUDINARY_DELIVERY_TYPE,
    });
  } else {
    cached = null;
  }
  return cached;
}

/** Test seam: replace the storage (`undefined` restores the configured one). */
export function setImageStorageForTests(storage: ImageStorage | null | undefined): void {
  override = storage;
}
