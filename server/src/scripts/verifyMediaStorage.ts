import { randomUUID } from 'node:crypto';
import zlib from 'node:zlib';
import { env, mediaStorageMode } from '../config/env.js';
import { CloudinaryStorage, StorageError } from '../modules/media/storage.js';

/**
 * End-to-end check of the configured image storage (docs/DEPLOYMENT.md §5).
 *
 * Run with `npm run media:verify` (source) or `node dist/scripts/verifyMediaStorage.js`
 * (build) in the API's environment — e.g. a Render Shell. It uploads one
 * generated 16×16 PNG to `<CLOUDINARY_FOLDER>-verify`, fetches it the way a
 * browser would, checks that an `authenticated` asset is NOT reachable without
 * its signature, deletes it, and reports each step. It touches no database and
 * no existing image. Exit code 0 only when every step passed.
 *
 * Credentials are used only to sign the requests; nothing secret is printed.
 */

function tinyPng(): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = (table[(c ^ byte) & 0xff] as number) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const size = 16;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < size; y += 1) {
    rows.push(Buffer.from([0]));
    for (let x = 0; x < size; x += 1) rows.push(Buffer.from([x * 16, y * 16, 200]));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let failures = 0;
function report(ok: boolean, step: string, detail = ''): void {
  if (!ok) failures += 1;
  console.info(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? ` — ${detail}` : ''}`);
}

async function main(): Promise<void> {
  const mode = mediaStorageMode();
  console.info(`Image storage mode: ${mode}`);
  if (mode !== 'cloudinary') {
    console.info('Nothing to verify: MEDIA_STORAGE is not cloudinary.');
    process.exitCode = mode === 'none' ? 1 : 0;
    return;
  }
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    report(false, 'Cloudinary credentials present');
    return;
  }

  const folder = `${env.CLOUDINARY_FOLDER}-verify`;
  console.info(
    `Cloud: ${env.CLOUDINARY_CLOUD_NAME} · folder: ${folder} · delivery type: ${env.CLOUDINARY_DELIVERY_TYPE}`,
  );
  const storage = new CloudinaryStorage({
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    folder,
    deliveryType: env.CLOUDINARY_DELIVERY_TYPE,
  });

  let stored;
  try {
    stored = await storage.put({ key: `${randomUUID()}.png`, body: tinyPng(), mime: 'image/png' });
    report(true, 'Upload', stored.key);
  } catch (error) {
    report(
      false,
      'Upload',
      `${error instanceof StorageError ? error.message : 'unexpected error'} (Cloudinary's reason is in the warning above)`,
    );
    return;
  }

  const delivered = await fetch(stored.deliveryUrl as string);
  report(
    delivered.ok && (delivered.headers.get('content-type') ?? '').startsWith('image/'),
    'Fetch through the delivery URL',
    `HTTP ${String(delivered.status)}`,
  );

  if (stored.deliveryType === 'authenticated') {
    const unsigned = (stored.deliveryUrl as string).replace(/\/s--[^/]+--/, '');
    const anonymous = await fetch(unsigned);
    report(
      !anonymous.ok,
      'Not reachable without the signature (draft privacy)',
      `HTTP ${String(anonymous.status)}`,
    );
  }

  try {
    await storage.remove(stored.key, stored.deliveryType);
    report(true, 'Delete');
  } catch (error) {
    report(
      false,
      'Delete',
      `${error instanceof StorageError ? error.message : 'unexpected error'} — remove ${stored.key} by hand`,
    );
  }
}

main()
  .catch((error: unknown) => {
    report(false, 'Verification', error instanceof Error ? error.message : String(error));
  })
  .finally(() => {
    if (failures > 0) process.exitCode = 1;
  });
