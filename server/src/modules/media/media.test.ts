import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { env } from '../../config/env.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import { jpegFile, pngFile, webpFile } from '../../test/imageFixtures.js';
import { inspectImage, stripImageMetadata } from './imageInspection.js';
import { MediaModel } from './media.model.js';
import { cleanupUnusedMedia, syncArticleImageReferences } from './media.service.js';
import { ArticleModel } from '../articles/article.model.js';
import { ArticleVersionModel } from '../articles/articleVersion.model.js';
import { ReviewModel } from '../reviews/review.model.js';
import { UserModel } from '../users/user.model.js';
import {
  CloudinaryStorage,
  LocalDiskStorage,
  StorageError,
  cloudinarySignature,
  describeCloudinaryError,
  setImageStorageForTests,
  signedDeliveryUrl,
  type ImageStorage,
} from './storage.js';

/**
 * Article image uploads (docs/PRD.md §15.3, docs/SECURITY.md §10).
 */

// ---------------------------------------------------------------------------
// Content inspection
// ---------------------------------------------------------------------------

describe('inspectImage', () => {
  it('identifies the three supported formats and reads their dimensions from the bytes', () => {
    expect(inspectImage(pngFile({ width: 4, height: 3 }))).toEqual({
      mime: 'image/png',
      width: 4,
      height: 3,
    });
    expect(inspectImage(jpegFile({ width: 640, height: 480 }))).toEqual({
      mime: 'image/jpeg',
      width: 640,
      height: 480,
    });
    expect(inspectImage(webpFile({ width: 300, height: 200 }))).toEqual({
      mime: 'image/webp',
      width: 300,
      height: 200,
    });
  });

  it.each([
    ['SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['HTML', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['GIF', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1')],
    ['an empty file', Buffer.alloc(0)],
    ['a truncated PNG', pngFile().subarray(0, 30)],
    [
      'a PNG signature followed by script',
      Buffer.concat([pngFile().subarray(0, 8), Buffer.from('<script>alert(1)</script>')]),
    ],
    ['a JPEG with no frame header', Buffer.from([0xff, 0xd8, 0xff, 0xd9])],
    ['a RIFF file that is not WebP', Buffer.from('RIFF\x04\x00\x00\x00WAVE', 'latin1')],
  ])('rejects %s', (_label, bytes) => {
    expect(() => inspectImage(bytes)).toThrow();
  });
});

describe('stripImageMetadata', () => {
  it('removes PNG text and EXIF chunks but keeps the image', () => {
    const original = pngFile({ text: 'Shot at 48.8584N 2.2945E', exif: true });
    const cleaned = stripImageMetadata(original, 'image/png');

    expect(cleaned.toString('latin1')).not.toContain('48.8584N');
    expect(cleaned.toString('latin1')).not.toContain('GPS-SECRET');
    expect(cleaned.toString('latin1')).toContain('IDAT');
    expect(inspectImage(cleaned)).toEqual(inspectImage(original));
  });

  it('removes JPEG EXIF (GPS) and comments, keeping orientation so photos stay upright', () => {
    const original = jpegFile({ orientation: 6, comment: 'Taken on my phone' });
    const cleaned = stripImageMetadata(original, 'image/jpeg');
    const text = cleaned.toString('latin1');

    expect(text).not.toContain('GPS-SECRET');
    expect(text).not.toContain('Taken on my phone');
    // A minimal EXIF block survives with only the orientation tag (6).
    const exifAt = text.indexOf('Exif\0\0');
    expect(exifAt).toBeGreaterThan(0);
    expect(cleaned.readUInt16BE(exifAt + 6 + 18)).toBe(6);
    expect(inspectImage(cleaned)).toEqual(inspectImage(original));
    // The scan data is untouched.
    expect(cleaned.subarray(-9)).toEqual(original.subarray(-9));
  });

  it('drops a JPEG orientation of 1 entirely — there is nothing to preserve', () => {
    const cleaned = stripImageMetadata(jpegFile({ orientation: 1 }), 'image/jpeg');
    expect(cleaned.toString('latin1')).not.toContain('Exif');
  });

  it('removes WebP EXIF and XMP chunks and clears their header flags', () => {
    const original = webpFile();
    const cleaned = stripImageMetadata(original, 'image/webp');
    const text = cleaned.toString('latin1');

    expect(text).not.toContain('GPS-SECRET');
    expect(text).not.toContain('xmpmeta');
    expect((cleaned[20] as number) & 0x0c).toBe(0);
    expect(cleaned.readUInt32LE(4)).toBe(cleaned.length - 8);
    expect(inspectImage(cleaned)).toEqual(inspectImage(original));
  });
});

// ---------------------------------------------------------------------------
// Cloudinary
// ---------------------------------------------------------------------------

describe('CloudinaryStorage', () => {
  it('signs parameters the way Cloudinary documents', () => {
    // The worked example from Cloudinary's "Generating authentication
    // signatures" documentation.
    expect(
      cloudinarySignature(
        {
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
          public_id: 'sample_image',
          timestamp: '1315060510',
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  const config = {
    cloudName: 'demo-cloud',
    apiKey: 'key123',
    apiSecret: 'secret456',
    folder: 'c3/articles',
  };

  const SIGNED =
    'https://res.cloudinary.com/demo-cloud/image/authenticated/s--AbCd1234--/v1/c3/articles/abc.png';

  it('uploads with a signed request, as an authenticated asset, never sending the secret', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ secure_url: SIGNED, public_id: 'c3/articles/abc' }), {
        status: 200,
      }),
    );
    const storage = new CloudinaryStorage(config, fetchMock);

    const stored = await storage.put({
      key: '0b0a7c55-6a3e-4c1d-9f0e-0d6f1d2b9a11.png',
      body: pngFile(),
      mime: 'image/png',
    });

    expect(stored).toEqual({
      key: 'c3/articles/abc',
      deliveryUrl: SIGNED,
      deliveryType: 'authenticated',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/upload');
    const form = init.body as FormData;
    expect(form.get('api_key')).toBe('key123');
    expect(form.get('folder')).toBe('c3/articles');
    expect(form.get('public_id')).toBe('0b0a7c55-6a3e-4c1d-9f0e-0d6f1d2b9a11');
    expect(form.get('type')).toBe('authenticated');
    expect(form.get('signature')).toBe(
      cloudinarySignature(
        {
          folder: 'c3/articles',
          overwrite: 'false',
          public_id: '0b0a7c55-6a3e-4c1d-9f0e-0d6f1d2b9a11',
          timestamp: form.get('timestamp') as string,
          type: 'authenticated',
        },
        'secret456',
      ),
    );
    for (const [, value] of form.entries()) {
      if (typeof value === 'string') expect(value).not.toContain('secret456');
    }
  });

  it('builds the signed delivery URL itself when the response lacks one', async () => {
    const storage = new CloudinaryStorage(
      config,
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            secure_url:
              'https://res.cloudinary.com/demo-cloud/image/authenticated/v7/c3/articles/abc.png',
            public_id: 'c3/articles/abc',
            format: 'png',
            version: 7,
          }),
        ),
      ),
    );
    const stored = await storage.put({ key: 'k.png', body: pngFile(), mime: 'image/png' });
    expect(stored.deliveryUrl).toBe(
      signedDeliveryUrl({
        cloudName: 'demo-cloud',
        apiSecret: 'secret456',
        publicId: 'c3/articles/abc',
        format: 'png',
        version: 7,
      }),
    );
  });

  it('signs delivery URLs as s--<8 url-safe base64 chars>-- over "<public id>.<format>"', () => {
    const url = signedDeliveryUrl({
      cloudName: 'demo-cloud',
      apiSecret: 'secret456',
      publicId: 'c3/articles/abc',
      format: 'png',
      version: 7,
    });
    expect(url).toMatch(
      /^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/authenticated\/s--[A-Za-z0-9_-]{8}--\/v7\/c3\/articles\/abc\.png$/,
    );
    expect(url).not.toContain('secret456');
    // A different secret gives a different signature.
    expect(url).not.toBe(
      signedDeliveryUrl({
        cloudName: 'demo-cloud',
        apiSecret: 'other',
        publicId: 'c3/articles/abc',
        format: 'png',
        version: 7,
      }),
    );
  });

  it('uses public delivery when configured to', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/c3/articles/abc.png',
          public_id: 'c3/articles/abc',
        }),
      ),
    );
    const storage = new CloudinaryStorage({ ...config, deliveryType: 'upload' }, fetchMock);
    const stored = await storage.put({ key: 'k.png', body: pngFile(), mime: 'image/png' });
    expect(stored.deliveryType).toBe('upload');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get('type')).toBe('upload');
  });

  it('explains a refusal in the log without the credentials', () => {
    const body = {
      error: {
        message:
          '[prodenv:x] Request forbidden due to missing permissions (actions=["create"]) for key key123 / 123456789012345',
      },
    };
    const reason = describeCloudinaryError(body, 'key123');
    expect(reason).toContain('missing permissions');
    expect(reason).not.toContain('key123');
    expect(reason).not.toContain('123456789012345');
    expect(describeCloudinaryError({ error: 'Invalid Signature' }, 'key123')).toBe(
      'Invalid Signature',
    );
    expect(describeCloudinaryError('<html>', 'key123')).toBe('');
    expect(describeCloudinaryError(null, 'key123')).toBe('');
    const echoed = describeCloudinaryError(
      {
        error: {
          message:
            "Invalid Signature aa7c538a8576a1234567890afdd30f2f6d2476cf0. String to sign - 'folder=c3&timestamp=1791724952'.",
        },
      },
      'key123',
    );
    expect(echoed).toMatch(/^Invalid Signature <redacted>\. String to sign/);
    expect(echoed).not.toMatch(/[0-9a-f]{12,}/i);
  });

  it.each([
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
    ['an error status', () => Promise.resolve(new Response('{"error":{}}', { status: 401 }))],
    [
      'a non-https URL',
      () =>
        Promise.resolve(new Response(JSON.stringify({ secure_url: 'http://x', public_id: 'a' }))),
    ],
    ['an unreadable body', () => Promise.resolve(new Response('<html>', { status: 200 }))],
  ])('reports %s as a storage error', async (_label, impl) => {
    const storage = new CloudinaryStorage(config, vi.fn<typeof fetch>().mockImplementation(impl));
    await expect(
      storage.put({ key: 'k.png', body: pngFile(), mime: 'image/png' }),
    ).rejects.toBeInstanceOf(StorageError);
  });

  it('deletes with a signed request that also purges cached CDN copies', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));
    const storage = new CloudinaryStorage(config, fetchMock);

    await storage.remove('c3/articles/abc');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo-cloud/image/destroy');
    const form = init.body as FormData;
    expect(form.get('public_id')).toBe('c3/articles/abc');
    expect(form.get('invalidate')).toBe('true');
    expect(form.get('type')).toBe('upload');
    expect(form.get('signature')).toBe(
      cloudinarySignature(
        {
          invalidate: 'true',
          public_id: 'c3/articles/abc',
          timestamp: form.get('timestamp') as string,
          type: 'upload',
        },
        'secret456',
      ),
    );
  });

  it('deletes an authenticated asset with its delivery type', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ result: 'ok' }), { status: 200 }));
    await new CloudinaryStorage(config, fetchMock).remove('c3/articles/abc', 'authenticated');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.body as FormData).get('type')).toBe('authenticated');
  });

  it('treats an already-deleted image as deleted', async () => {
    const storage = new CloudinaryStorage(
      config,
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify({ result: 'not found' }), { status: 200 })),
    );
    await expect(storage.remove('c3/articles/gone')).resolves.toBeUndefined();
  });

  it.each([
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
    ['an error status', () => Promise.resolve(new Response('{"error":{}}', { status: 500 }))],
    ['an unconfirmed result', () => Promise.resolve(new Response('{"result":"error"}'))],
    ['an unreadable body', () => Promise.resolve(new Response('<html>', { status: 200 }))],
  ])('reports a delete with %s as a storage error', async (_label, impl) => {
    const storage = new CloudinaryStorage(config, vi.fn<typeof fetch>().mockImplementation(impl));
    await expect(storage.remove('c3/articles/abc')).rejects.toBeInstanceOf(StorageError);
  });
});

// ---------------------------------------------------------------------------
// Endpoint
// ---------------------------------------------------------------------------

/** Records what would have been stored, without a provider. */
class MemoryStorage implements ImageStorage {
  readonly kind = 'cloudinary' as const;
  readonly files = new Map<string, Buffer>();
  removed: string[] = [];
  removedTypes: (string | null | undefined)[] = [];
  failPut = false;
  /** Fail this many upcoming removals (Infinity: all of them). */
  failRemovals = 0;

  put({ key, body }: { key: string; body: Buffer }) {
    if (this.failPut) return Promise.reject(new StorageError('down'));
    this.files.set(key, body);
    return Promise.resolve({
      key,
      deliveryUrl: `https://res.cloudinary.com/test/image/authenticated/s--sig12345--/v1/${key}`,
      deliveryType: 'authenticated' as const,
    });
  }

  remove(key: string, deliveryType?: string | null) {
    if (this.failRemovals > 0) {
      this.failRemovals -= 1;
      return Promise.reject(new StorageError('Image storage could not be reached.'));
    }
    this.removed.push(key);
    this.removedTypes.push(deliveryType);
    this.files.delete(key);
    return Promise.resolve();
  }
}

const mailbox = new CapturingEmailTransport();
let app: Express;
let storage: MemoryStorage;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(() => {
  mailbox.reset();
  storage = new MemoryStorage();
  setImageStorageForTests(storage);
});

afterEach(() => {
  setImageStorageForTests(undefined);
});

async function signIn(overrides: Record<string, unknown> = {}): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };
  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);
  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

function upload(cookie: string | null, body: Buffer, type: string, ext?: string) {
  const call = request(app)
    .post(`/api/media/images${ext ? `?ext=${ext}` : ''}`)
    .set('Content-Type', type);
  return (cookie ? call.set('Cookie', cookie) : call).send(body);
}

describe('POST /api/media/images', () => {
  it('stores a valid image without its metadata and returns a stable reference', async () => {
    const cookie = await signIn();

    const response = await upload(
      cookie,
      pngFile({ text: 'secret location', exif: true }),
      'image/png',
      'png',
    ).expect(201);

    const image = response.body.data.image;
    expect(image).toMatchObject({ mimeType: 'image/png', width: 4, height: 3 });
    // The article gets this API's URL, never the storage provider's.
    expect(image.url).toBe(
      `http://localhost:${String(env.PORT)}/api/media/images/${image.id as string}`,
    );

    const [stored] = [...storage.files.values()];
    expect(stored?.toString('latin1')).not.toContain('secret location');
    expect(stored?.toString('latin1')).not.toContain('GPS-SECRET');

    const record = await MediaModel.findById(image.id).lean().exec();
    expect(record).toMatchObject({
      url: image.url,
      mimeType: 'image/png',
      lastReferencedAt: null,
      deliveryType: 'authenticated',
      articleIds: [],
    });
    expect(record?.deliveryUrl).toMatch(
      /^https:\/\/res\.cloudinary\.com\/test\/image\/authenticated\/s--/,
    );
  });

  it.each([
    ['JPEG', jpegFile({ orientation: 3 }), 'image/jpeg', 'jpg'],
    ['WebP', webpFile(), 'image/webp', 'webp'],
  ])('accepts %s', async (_label, bytes, type, ext) => {
    const cookie = await signIn();
    await upload(cookie, bytes, type, ext).expect(201);
  });

  it('refuses anonymous uploads before storing anything', async () => {
    await upload(null, pngFile(), 'image/png').expect(401);
    expect(storage.files.size).toBe(0);
    expect(await MediaModel.countDocuments().exec()).toBe(0);
  });

  it('refuses a cross-site upload (CSRF origin check)', async () => {
    const cookie = await signIn();
    await upload(cookie, pngFile(), 'image/png').set('Origin', 'https://evil.example').expect(403);
    expect(storage.files.size).toBe(0);
  });

  it.each([
    [
      'an SVG',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/svg+xml',
      undefined,
    ],
    [
      'HTML claiming to be a PNG',
      Buffer.from('<html><script>x</script></html>'),
      'image/png',
      'png',
    ],
    ['a GIF', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'), 'image/gif', 'gif'],
    ['a JPEG claiming to be a PNG', jpegFile(), 'image/png', 'png'],
    ['a PNG with a .jpg extension', pngFile(), 'image/png', 'jpg'],
    ['a non-image content type', pngFile(), 'application/octet-stream', undefined],
  ])('rejects %s with 415', async (_label, bytes, type, ext) => {
    const cookie = await signIn();
    const response = await upload(cookie, bytes, type, ext).expect(415);
    expect(response.body.error.code).toBe('MEDIA_UNSUPPORTED_TYPE');
    expect(storage.files.size).toBe(0);
  });

  it('rejects a malformed extension parameter', async () => {
    const cookie = await signIn();
    await upload(cookie, pngFile(), 'image/png', '..%2Fx').expect(400);
  });

  it('rejects an empty body', async () => {
    const cookie = await signIn();
    await upload(cookie, Buffer.alloc(0), 'image/png').expect(400);
  });

  it('rejects a file over the size limit with 413', async () => {
    const cookie = await signIn();
    const oversized = Buffer.concat([pngFile(), Buffer.alloc(env.MEDIA_MAX_IMAGE_BYTES)]);
    const response = await upload(cookie, oversized, 'image/png').expect(413);
    expect(response.body.error.code).toBe('MEDIA_TOO_LARGE');
    expect(storage.files.size).toBe(0);
  });

  it('rejects images with excessive dimensions (a small file claiming a huge canvas)', async () => {
    const cookie = await signIn();
    const response = await upload(
      cookie,
      pngFile({ width: env.MEDIA_MAX_IMAGE_DIMENSION + 1, height: 2 }),
      'image/png',
    ).expect(413);
    expect(response.body.error.code).toBe('MEDIA_TOO_LARGE');
  });

  it('answers 503 when no storage is configured', async () => {
    setImageStorageForTests(null);
    const cookie = await signIn();
    const response = await upload(cookie, pngFile(), 'image/png').expect(503);
    expect(response.body.error.code).toBe('MEDIA_UPLOADS_DISABLED');
  });

  it('reports a storage failure as 502 and records nothing', async () => {
    storage.failPut = true;
    const cookie = await signIn();
    const response = await upload(cookie, pngFile(), 'image/png').expect(502);
    expect(response.body.error.code).toBe('MEDIA_STORAGE_FAILED');
    expect(await MediaModel.countDocuments().exec()).toBe(0);
  });
});

describe('cleanup of unused uploads', () => {
  const HOUR = 3600_000;
  /** Comfortably past the grace period, measured from now. */
  const afterGrace = () => new Date(Date.now() + (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * HOUR);
  const run = (now = afterGrace()) => cleanupUnusedMedia({ now, retryDelayMs: 0 });

  function doc(src: string) {
    return {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Body.' }] },
        // Nested, as in a blockquote: the scan must look at every depth.
        { type: 'blockquote', content: [{ type: 'image', attrs: { src, alt: 'A diagram' } }] },
      ],
    };
  }

  async function uploaded(cookie: string): Promise<{ id: string; url: string; key: string }> {
    const response = await upload(cookie, pngFile(), 'image/png').expect(201);
    const { id, url } = response.body.data.image as { id: string; url: string };
    const record = await MediaModel.findById(id).exec();
    return { id, url, key: record?.key as string };
  }

  async function draftWith(cookie: string, src: string): Promise<string> {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'With an image', content: doc(src) })
      .expect(201);
    return created.body.data.article.id as string;
  }

  const exists = async (id: string) => (await MediaModel.exists({ _id: id }).exec()) !== null;

  it('refreshes lastReferencedAt whenever a saved article contains the image', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    const articleId = await draftWith(cookie, image.url);
    const first = (await MediaModel.findById(image.id).exec())?.lastReferencedAt as Date;
    expect(first).toBeInstanceOf(Date);

    await new Promise((resolve) => setTimeout(resolve, 5));
    await request(app)
      .patch(`/api/articles/${articleId}`)
      .set('Cookie', cookie)
      .send({ content: doc(image.url) })
      .expect(200);
    const second = (await MediaModel.findById(image.id).exec())?.lastReferencedAt as Date;
    expect(second.getTime()).toBeGreaterThan(first.getTime());
  });

  it('removes an upload no article ever used once the grace period has passed', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);

    expect(await run(new Date())).toEqual({ examined: 0, deleted: 0, inUse: 0, failed: 0 });
    expect(await exists(image.id)).toBe(true);

    expect(await run()).toEqual({ examined: 1, deleted: 1, inUse: 0, failed: 0 });
    expect(await exists(image.id)).toBe(false);
    expect(storage.removed).toEqual([image.key]);
    expect(storage.files.has(image.key)).toBe(false);
  });

  it('keeps an image in a draft, and removes it after the draft is deleted', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    const articleId = await draftWith(cookie, image.url);

    expect(await run()).toMatchObject({ examined: 1, deleted: 0, inUse: 1 });
    expect(await exists(image.id)).toBe(true);

    await request(app).delete(`/api/articles/${articleId}`).set('Cookie', cookie).expect(200);

    // Deleting the draft is not taken as proof on its own: the grace period
    // still runs from the last save that used the image.
    expect(await run(new Date(Date.now() + HOUR))).toMatchObject({ deleted: 0 });
    const twoGracePeriods = 2 * (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * HOUR;
    expect(await run(new Date(Date.now() + twoGracePeriods))).toMatchObject({ deleted: 1 });
    expect(await exists(image.id)).toBe(false);
  });

  it('never removes an image in a published article', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    const articleId = await draftWith(cookie, image.url);
    await ArticleModel.updateOne({ _id: articleId }, { $set: { status: 'PUBLISHED' } }).exec();

    const farFuture = new Date(Date.now() + 5 * 365 * 24 * HOUR);
    expect(await run(farFuture)).toMatchObject({ deleted: 0, inUse: 1 });
    expect(await run(new Date(farFuture.getTime() + 5 * 365 * 24 * HOUR))).toMatchObject({
      deleted: 0,
    });
    expect(storage.removed).toEqual([]);
  });

  it('keeps an image shared by two members’ articles until neither uses it', async () => {
    const owner = await signIn();
    const other = await signIn({ email: 'other@vcet.edu.in', username: 'other', collegeId: 'O1' });
    const image = await uploaded(owner);
    const mine = await draftWith(owner, image.url);
    // Once public, another member may reuse it in their own article.
    await ArticleModel.updateOne({ _id: mine }, { $set: { status: 'PUBLISHED' } }).exec();
    const theirs = await draftWith(other, image.url);
    await ArticleModel.updateOne({ _id: mine }, { $set: { status: 'DRAFT' } }).exec();

    await request(app).delete(`/api/articles/${mine}`).set('Cookie', owner).expect(200);
    const later = new Date(Date.now() + 10 * (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * HOUR);
    expect(await run(later)).toMatchObject({ deleted: 0, inUse: 1 });

    await request(app).delete(`/api/articles/${theirs}`).set('Cookie', other).expect(200);
    const evenLater = new Date(
      later.getTime() + 10 * (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * HOUR,
    );
    expect(await run(evenLater)).toMatchObject({ deleted: 1 });
  });

  it('retries a failing removal within the run', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    storage.failRemovals = 2;

    expect(await run()).toMatchObject({ deleted: 1, failed: 0 });
    expect(await exists(image.id)).toBe(false);
  });

  it('keeps the record, with the error, when removal keeps failing — and retries next run', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    storage.failRemovals = Infinity;

    expect(await run()).toMatchObject({ examined: 1, deleted: 0, failed: 1 });
    const kept = await MediaModel.findById(image.id).exec();
    expect(kept).toMatchObject({
      deletingAt: null,
      deleteAttempts: 1,
      lastDeleteError: 'Image storage could not be reached.',
    });
    expect(kept?.lastDeleteAttemptAt).toBeInstanceOf(Date);
    expect(storage.files.has(image.key)).toBe(true);

    storage.failRemovals = 0;
    expect(await run()).toMatchObject({ deleted: 1, failed: 0 });
    expect(await exists(image.id)).toBe(false);
  });

  it('survives a database failure after the file is gone, finishing on a later run', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    const spy = vi
      .spyOn(MediaModel, 'deleteOne')
      .mockImplementationOnce(
        () => ({ exec: () => Promise.reject(new Error('database unavailable')) }) as never,
      );

    const now = afterGrace();
    expect(await run(now)).toMatchObject({ deleted: 0, failed: 1 });
    spy.mockRestore();
    // The record is still claimed, so nothing has lost track of it…
    expect((await MediaModel.findById(image.id).exec())?.deletingAt).toBeInstanceOf(Date);
    // …a run inside the claim's lease leaves it alone…
    expect(await run(new Date(now.getTime() + 10 * 60_000))).toMatchObject({ examined: 0 });
    // …and once the lease lapses the removal (of a file already gone) completes.
    expect(await run(new Date(now.getTime() + 2 * HOUR))).toMatchObject({ deleted: 1 });
    expect(await exists(image.id)).toBe(false);
  });

  it('is idempotent: a second run has nothing left to do', async () => {
    const cookie = await signIn();
    await uploaded(cookie);
    await uploaded(cookie);

    expect(await run()).toMatchObject({ examined: 2, deleted: 2 });
    expect(await run()).toEqual({ examined: 0, deleted: 0, inUse: 0, failed: 0 });
    expect(storage.removed).toHaveLength(2);
  });

  it('lets a save that lands mid-run win over the deletion', async () => {
    const cookie = await signIn();
    const image = await uploaded(cookie);
    const now = afterGrace();
    // An article starts using the image after the scan, just before the claim.
    const original = MediaModel.findOneAndUpdate.bind(MediaModel);
    const spy = vi.spyOn(MediaModel, 'findOneAndUpdate').mockImplementationOnce(((
      ...args: Parameters<typeof original>
    ) => {
      return {
        lean: () => ({
          exec: async () => {
            await MediaModel.updateOne({ _id: image.id }, { $set: { lastReferencedAt: now } });
            return original(...args)
              .lean()
              .exec();
          },
        }),
      };
    }) as never);

    expect(await run(now)).toMatchObject({ deleted: 0, inUse: 1 });
    spy.mockRestore();
    expect(await exists(image.id)).toBe(true);
    expect(storage.removed).toEqual([]);
  });

  it('removes the stored file when the upload record cannot be written', async () => {
    const cookie = await signIn();
    const spy = vi
      .spyOn(MediaModel, 'create')
      .mockRejectedValueOnce(new Error('database unavailable') as never);

    await upload(cookie, pngFile(), 'image/png').expect(500);
    spy.mockRestore();

    expect(storage.files.size).toBe(0);
    expect(storage.removed).toHaveLength(1);
    expect(await MediaModel.countDocuments().exec()).toBe(0);
  });

  it('does nothing when uploads are switched off', async () => {
    const cookie = await signIn();
    await uploaded(cookie);
    setImageStorageForTests(null);

    expect(await run()).toEqual({ examined: 0, deleted: 0, inUse: 0, failed: 0 });
    expect(await MediaModel.countDocuments().exec()).toBe(1);
  });
});

describe('development file storage', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'ccc-media-'));
    setImageStorageForTests(new LocalDiskStorage(dir));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('streams an uploaded file to its owner with its type and no-sniff, and to nobody else', async () => {
    const cookie = await signIn();
    const uploaded = await upload(cookie, pngFile(), 'image/png').expect(201);
    const id = uploaded.body.data.image.id as string;
    const record = await MediaModel.findById(id).lean().exec();

    expect(await readdir(dir)).toEqual([record?.key]);

    const file = await request(app)
      .get(`/api/media/images/${id}`)
      .set('Cookie', cookie)
      .expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(file.body as Buffer)).toEqual(stripImageMetadata(pngFile(), 'image/png'));

    await request(app).get(`/api/media/images/${id}`).expect(404);
  });

  it.each(['..%2F..%2Fpackage.json', 'not-an-id', '..', 'x.svg', '0b0a7c556a3e4c1d9f0e0d6f'])(
    'refuses %s',
    async (id) => {
      await request(app).get(`/api/media/images/${id}`).expect(404);
    },
  );

  it('no longer has the old unauthenticated file route', async () => {
    await request(app).get('/api/media/files/0b0a7c55-6a3e-4c1d-9f0e-0d6f1d2b9a11.png').expect(404);
  });

  it('cleans up unused files, and records whose file has already gone', async () => {
    const cookie = await signIn();
    await upload(cookie, pngFile(), 'image/png').expect(201);
    const missing = await upload(cookie, pngFile(), 'image/png').expect(201);
    const missingKey = (await MediaModel.findById(missing.body.data.image.id).lean().exec())?.key;
    await rm(path.join(dir, missingKey as string));

    const later = new Date(Date.now() + (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * 3600_000);
    expect(await cleanupUnusedMedia({ now: later, retryDelayMs: 0 })).toMatchObject({
      deleted: 2,
      failed: 0,
    });
    expect(await readdir(dir)).toEqual([]);
    expect(await MediaModel.countDocuments().exec()).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Who may load an image (docs/SECURITY.md §22.7)
// ---------------------------------------------------------------------------

function docWithImage(src: string) {
  return {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Body.' }] },
      { type: 'image', attrs: { src, alt: 'Diagram' } },
    ],
  };
}

async function userIdOf(email: string) {
  return (await UserModel.findOne({ email }).exec())?._id;
}

function createDraft(cookie: string, src: string) {
  return request(app)
    .post('/api/articles')
    .set('Cookie', cookie)
    .send({ title: 'With an image', content: docWithImage(src) });
}

const OTHER = { email: 'other.member@vcet.edu.in', username: 'other.member', collegeId: 'OM1' };
const ADMIN = { email: 'media.admin@vcet.edu.in', username: 'media.admin', collegeId: 'MA1' };

describe('GET /api/media/images/:id', () => {
  async function setup() {
    const owner = await signIn();
    const other = await signIn(OTHER);
    const admin = await signIn(ADMIN);
    await UserModel.updateOne({ email: ADMIN.email }, { $set: { role: 'ADMIN' } }).exec();
    const uploaded = await upload(owner, pngFile(), 'image/png').expect(201);
    const image = uploaded.body.data.image as { id: string; url: string };
    const record = await MediaModel.findById(image.id).lean().exec();
    return { owner, other, admin, image, deliveryUrl: record?.deliveryUrl as string };
  }

  const imagePath = (id: string) => `/api/media/images/${id}`;

  it('redirects the uploader to the signed delivery URL, privately cached', async () => {
    const { owner, image, deliveryUrl } = await setup();
    const response = await request(app).get(imagePath(image.id)).set('Cookie', owner).expect(302);
    expect(response.headers['location']).toBe(deliveryUrl);
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('hides an unpublished image from everyone else with a plain 404', async () => {
    const { other, image } = await setup();
    await request(app).get(imagePath(image.id)).expect(404);
    const response = await request(app).get(imagePath(image.id)).set('Cookie', other).expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(response.body)).not.toContain('cloudinary');
  });

  it('lets an administrator see it', async () => {
    const { admin, image } = await setup();
    await request(app).get(imagePath(image.id)).set('Cookie', admin).expect(302);
  });

  it('follows the article: author and assigned or past reviewers see a draft image', async () => {
    const { owner, other, image } = await setup();
    const created = await createDraft(owner, image.url).expect(201);
    const articleId = created.body.data.article.id as string;
    const otherId = await userIdOf(OTHER.email);

    await UserModel.updateOne({ email: OTHER.email }, { $set: { role: 'REVIEWER' } }).exec();
    await request(app).get(imagePath(image.id)).set('Cookie', other).expect(404);

    await ArticleModel.updateOne(
      { _id: articleId },
      { $set: { status: 'UNDER_REVIEW', 'review.reviewerId': otherId } },
    ).exec();
    await request(app).get(imagePath(image.id)).set('Cookie', other).expect(302);

    // No longer assigned, but has reviewed it.
    await ArticleModel.updateOne(
      { _id: articleId },
      { $set: { 'review.reviewerId': null } },
    ).exec();
    await request(app).get(imagePath(image.id)).set('Cookie', other).expect(404);
    const stored = await ArticleModel.findById(articleId).exec();
    await ReviewModel.collection.insertOne({ articleId: stored?._id, reviewerId: otherId });
    await request(app).get(imagePath(image.id)).set('Cookie', other).expect(302);
  });

  it('is public, and publicly cacheable, once an article showing it is published', async () => {
    const { owner, image, deliveryUrl } = await setup();
    const created = await createDraft(owner, image.url).expect(201);
    const articleId = created.body.data.article.id as string;

    await ArticleModel.updateOne({ _id: articleId }, { $set: { status: 'PUBLISHED' } }).exec();
    const response = await request(app).get(imagePath(image.id)).expect(302);
    expect(response.headers['location']).toBe(deliveryUrl);
    expect(response.headers['cache-control']).toBe('public, max-age=300');

    // Unpublishing makes it private again.
    await ArticleModel.updateOne({ _id: articleId }, { $set: { status: 'UNPUBLISHED' } }).exec();
    await request(app).get(imagePath(image.id)).expect(404);
  });

  it('serves a record from before protected delivery through its stored URL', async () => {
    const { owner } = await setup();
    const ownerId = await userIdOf(STUDENT_REGISTRATION.email);
    const legacy = await MediaModel.create({
      ownerId,
      storage: 'cloudinary',
      key: 'c3/articles/legacy',
      url: 'https://res.cloudinary.com/test/image/upload/v1/c3/articles/legacy.png',
      mimeType: 'image/png',
      bytes: 10,
      width: 1,
      height: 1,
    });
    const response = await request(app)
      .get(imagePath(legacy.id as string))
      .set('Cookie', owner)
      .expect(302);
    expect(response.headers['location']).toBe(legacy.url);
  });
});

// ---------------------------------------------------------------------------
// Which images an article may contain (docs/SECURITY.md §22.7)
// ---------------------------------------------------------------------------

describe('image sources in article content', () => {
  it('refuses an external image URL in a new article', async () => {
    const cookie = await signIn();
    const response = await createDraft(cookie, 'https://img.example.com/photo.jpg').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields.content).toMatch(/uploaded to Core Coding Club/);
  });

  it('accepts the author’s own upload and records the article on it', async () => {
    const cookie = await signIn();
    const image = (await upload(cookie, pngFile(), 'image/png').expect(201)).body.data.image;
    const created = await createDraft(cookie, image.url as string).expect(201);
    const record = await MediaModel.findById(image.id).lean().exec();
    expect(record?.articleIds.map(String)).toEqual([created.body.data.article.id]);
  });

  it('refuses another member’s unpublished upload, even with its exact URL', async () => {
    const owner = await signIn();
    const other = await signIn(OTHER);
    const image = (await upload(owner, pngFile(), 'image/png').expect(201)).body.data.image;
    const response = await createDraft(other, image.url as string).expect(400);
    expect(response.body.error.fields.content).toMatch(/unpublished/);
  });

  it('accepts another member’s image once it is public', async () => {
    const owner = await signIn();
    const other = await signIn(OTHER);
    const image = (await upload(owner, pngFile(), 'image/png').expect(201)).body.data.image;
    const mine = await createDraft(owner, image.url as string).expect(201);
    await ArticleModel.updateOne(
      { _id: mine.body.data.article.id },
      { $set: { status: 'PUBLISHED' } },
    ).exec();
    await createDraft(other, image.url as string).expect(201);
  });

  it('keeps an existing external image on save, but refuses to add another', async () => {
    const cookie = await signIn();

    // An article from before this rule, hotlinking an external image.
    const draft = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'Legacy' })
      .expect(201);
    const article = await ArticleModel.findById(draft.body.data.article.id).exec();
    const legacySrc = 'https://img.example.com/legacy.jpg';
    await ArticleVersionModel.updateOne(
      { _id: article?.currentVersionId },
      { $set: { content: docWithImage(legacySrc) } },
    ).exec();

    const withText = docWithImage(legacySrc);
    withText.content.unshift({ type: 'paragraph', content: [{ type: 'text', text: 'Edited.' }] });
    await request(app)
      .patch(`/api/articles/${article?.id as string}`)
      .set('Cookie', cookie)
      .send({ content: withText })
      .expect(200);

    const withAnother = docWithImage(legacySrc);
    withAnother.content.push({
      type: 'image',
      attrs: { src: 'https://img.example.com/new.jpg', alt: '' },
    });
    await request(app)
      .patch(`/api/articles/${article?.id as string}`)
      .set('Cookie', cookie)
      .send({ content: withAnother })
      .expect(400);
  });

  it('re-records references on publication, so a published image can never stay private', async () => {
    const cookie = await signIn();
    const image = (await upload(cookie, pngFile(), 'image/png').expect(201)).body.data.image;
    const created = await createDraft(cookie, image.url as string).expect(201);
    await MediaModel.updateOne({ _id: image.id }, { $set: { articleIds: [] } }).exec();

    const article = await ArticleModel.findById(created.body.data.article.id).exec();
    await syncArticleImageReferences(article!);
    const record = await MediaModel.findById(image.id).lean().exec();
    expect(record?.articleIds.map(String)).toEqual([created.body.data.article.id]);
  });

  it('cleanup deletes with each record’s own delivery type', async () => {
    const cookie = await signIn();
    await upload(cookie, pngFile(), 'image/png').expect(201);
    const later = new Date(Date.now() + (env.MEDIA_ABANDONED_UPLOAD_HOURS + 1) * 3600_000);
    expect(await cleanupUnusedMedia({ now: later, retryDelayMs: 0 })).toMatchObject({ deleted: 1 });
    expect(storage.removedTypes).toEqual(['authenticated']);
  });
});

// ---------------------------------------------------------------------------
// Log redaction edge cases (no real credentials — all values are made up)
// ---------------------------------------------------------------------------

describe('describeCloudinaryError hardening', () => {
  const said = (message: string) => ({ error: { message } });

  it('leaves the text intact when the API key is empty or too short to search for', () => {
    expect(describeCloudinaryError(said('Upload preset not found'), '')).toBe(
      'Upload preset not found',
    );
    expect(describeCloudinaryError(said('Upload preset not found'), 'pr')).toBe(
      'Upload preset not found',
    );
    expect(describeCloudinaryError(said('Resource not found'))).toBe('Resource not found');
  });

  it('masks every credential it is given, including the secret', () => {
    const reason = describeCloudinaryError(
      said('Bad credentials fakeKey-777 / fakeSecret-AbC_xyz'),
      'fakeKey-777',
      'fakeSecret-AbC_xyz',
    );
    expect(reason).toBe('Bad credentials <credential> / <credential>');
  });

  it.each([
    ['after an underscore', 'sig_aa7c538a8576a1234567890afdd30f2f6d2476cf0 rejected'],
    ['after an equals sign', 'signature=aa7c538a8576a1234567890afdd30f2f6d2476cf0'],
    ['after a non-hex letter', 'xaa7c538a8576a1234567890afdd30f2f6d2476cf0'],
    ['in upper case', 'Invalid Signature AA7C538A8576A1234567890AFDD30F2F6D2476CF0.'],
    ['in quotes', "Invalid Signature 'aa7c538a8576a1234567890afdd30f2f6d2476cf0'"],
  ])('masks a long hex token %s', (_label, message) => {
    const reason = describeCloudinaryError(said(message), 'key123');
    expect(reason).toContain('<redacted>');
    expect(reason).not.toMatch(/[0-9a-f]{12,}/i);
  });

  it('keeps short identifiers that help diagnosis', () => {
    const reason = describeCloudinaryError(
      said(
        'Resource c3/e2e-tests/7d406c29-36f4-408a-8c93-c40bc2e9d9ba not found (code abc123def456789)',
      ),
      'key123',
    );
    expect(reason).toContain('7d406c29-36f4-408a-8c93-c40bc2e9d9ba');
    expect(reason).toContain('abc123def456789');
  });

  it('still masks long digit runs, collapses whitespace and stops at 200 characters', () => {
    expect(describeCloudinaryError(said('  Timestamp   1791724952\n\n expired  '), 'key123')).toBe(
      'Timestamp <digits> expired',
    );
    const long = describeCloudinaryError(said(`Too long: ${'word '.repeat(80)}`), 'key123');
    expect(long.length).toBe(200);
    expect(long.startsWith('Too long: word word')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Public visibility follows the published version (docs/SECURITY.md §22.7)
// ---------------------------------------------------------------------------

describe('public image visibility follows the version readers see', () => {
  const imagePath = (id: string) => `/api/media/images/${id}`;

  async function uploadAs(cookie: string) {
    return (await upload(cookie, pngFile(), 'image/png').expect(201)).body.data.image as {
      id: string;
      url: string;
    };
  }

  /** v1 shows `first`; v2 (now current) shows only `second`. Then publish. */
  async function publishedWithHistory(cookie: string, first: string, second: string) {
    const created = await createDraft(cookie, first).expect(201);
    const articleId = created.body.data.article.id as string;
    const article = await ArticleModel.findById(articleId).exec();
    const v2 = await ArticleVersionModel.create({
      articleId: article!._id,
      versionNumber: 2,
      title: 'With an image',
      content: docWithImage(second),
      createdBy: article!.authorId,
    });
    await MediaModel.updateOne({ url: second }, { $addToSet: { articleIds: article!._id } }).exec();
    await ArticleModel.updateOne(
      { _id: articleId },
      { $set: { currentVersionId: v2._id, status: 'PUBLISHED' } },
    ).exec();
    return articleId;
  }

  async function setup() {
    const owner = await signIn();
    const other = await signIn(OTHER);
    const admin = await signIn(ADMIN);
    await UserModel.updateOne({ email: ADMIN.email }, { $set: { role: 'ADMIN' } }).exec();
    return { owner, other, admin };
  }

  it('publishes the current version’s image only; an earlier-version image stays private', async () => {
    const { owner, other, admin } = await setup();
    const old = await uploadAs(owner);
    const current = await uploadAs(owner);
    await publishedWithHistory(owner, old.url, current.url);

    const shown = await request(app).get(imagePath(current.id)).expect(302);
    expect(shown.headers['cache-control']).toBe('public, max-age=300');

    // Historical-only: hidden from the public and unrelated members…
    await request(app).get(imagePath(old.id)).expect(404);
    await request(app).get(imagePath(old.id)).set('Cookie', other).expect(404);
    // …but still visible, privately, to the author and administrators.
    const own = await request(app).get(imagePath(old.id)).set('Cookie', owner).expect(302);
    expect(own.headers['cache-control']).toBe('private, no-store');
    await request(app).get(imagePath(old.id)).set('Cookie', admin).expect(302);
  });

  it('keeps an assigned or past reviewer’s access to an earlier-version image', async () => {
    const { owner, other } = await setup();
    const old = await uploadAs(owner);
    const current = await uploadAs(owner);
    const articleId = await publishedWithHistory(owner, old.url, current.url);
    await UserModel.updateOne({ email: OTHER.email }, { $set: { role: 'REVIEWER' } }).exec();
    await request(app).get(imagePath(old.id)).set('Cookie', other).expect(404);

    const article = await ArticleModel.findById(articleId).exec();
    await ReviewModel.collection.insertOne({
      articleId: article!._id,
      reviewerId: await userIdOf(OTHER.email),
    });
    await request(app).get(imagePath(old.id)).set('Cookie', other).expect(302);
  });

  it('turns private again when the article is unpublished', async () => {
    const { owner } = await setup();
    const old = await uploadAs(owner);
    const current = await uploadAs(owner);
    const articleId = await publishedWithHistory(owner, old.url, current.url);

    await ArticleModel.updateOne({ _id: articleId }, { $set: { status: 'UNPUBLISHED' } }).exec();
    await request(app).get(imagePath(current.id)).expect(404);
    const own = await request(app).get(imagePath(current.id)).set('Cookie', owner).expect(302);
    expect(own.headers['cache-control']).toBe('private, no-store');
  });

  it('stays public while any other published article shows it in its current version', async () => {
    const { owner, other } = await setup();
    const shared = await uploadAs(owner);
    const later = await uploadAs(owner);

    // Published by the owner, then legitimately reused by another member.
    const first = await createDraft(owner, shared.url).expect(201);
    await ArticleModel.updateOne(
      { _id: first.body.data.article.id },
      { $set: { status: 'PUBLISHED' } },
    ).exec();
    const reuse = await createDraft(other, shared.url).expect(201);
    await ArticleModel.updateOne(
      { _id: reuse.body.data.article.id },
      { $set: { status: 'PUBLISHED' } },
    ).exec();

    // The owner's article moves on to a version without it.
    const ownerArticle = await ArticleModel.findById(first.body.data.article.id).exec();
    const v2 = await ArticleVersionModel.create({
      articleId: ownerArticle!._id,
      versionNumber: 2,
      title: 'Revised',
      content: docWithImage(later.url),
      createdBy: ownerArticle!.authorId,
    });
    await ArticleModel.updateOne(
      { _id: ownerArticle!._id },
      { $set: { currentVersionId: v2._id } },
    ).exec();

    // Still shown by the other member's published article → public.
    await request(app).get(imagePath(shared.id)).expect(302);

    // Once that article is unpublished too, nothing shows it publicly.
    await ArticleModel.updateOne(
      { _id: reuse.body.data.article.id },
      { $set: { status: 'UNPUBLISHED' } },
    ).exec();
    await request(app).get(imagePath(shared.id)).expect(404);
  });

  it('refuses reuse of another member’s image that only an earlier version showed', async () => {
    const { owner, other } = await setup();
    const old = await uploadAs(owner);
    const current = await uploadAs(owner);
    await publishedWithHistory(owner, old.url, current.url);

    const historical = await createDraft(other, old.url).expect(400);
    expect(historical.body.error.fields.content).toMatch(/unpublished/);
    await createDraft(other, current.url).expect(201);
  });
});
