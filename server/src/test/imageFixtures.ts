import { crc32, deflateSync } from 'node:zlib';

/**
 * Hand-built image files for the media tests.
 *
 * Built byte by byte so each test states exactly what a file contains —
 * including the embedded metadata the upload path must remove.
 */

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** A real, decodable RGB PNG, optionally with text and EXIF chunks. */
export function pngFile(
  options: { width?: number; height?: number; text?: string; exif?: boolean } = {},
): Buffer {
  const width = options.width ?? 4;
  const height = options.height ?? 3;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(Math.min(width, 64) * 3, 0x7f)]);
  // Only small images get real pixel data; large dimensions test the header.
  const raw = width <= 64 ? Buffer.concat(Array.from({ length: height }, () => row)) : row;
  const chunks = [pngChunk('IHDR', ihdr)];
  if (options.text) {
    chunks.push(pngChunk('tEXt', Buffer.from(`Comment\0${options.text}`, 'latin1')));
  }
  if (options.exif)
    chunks.push(pngChunk('eXIf', Buffer.from('MM\0*\0\0\0\x08GPS-SECRET', 'latin1')));
  chunks.push(pngChunk('IDAT', deflateSync(raw)));
  chunks.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}

function jpegSegment(marker: number, payload: Buffer): Buffer {
  const header = Buffer.from([0xff, marker, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

/** An APP1 EXIF block with an orientation tag and a fake GPS string. */
function exifPayload(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 * 2 + 4 + 16);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(2, 8);
  // Orientation
  tiff.writeUInt16LE(0x0112, 10);
  tiff.writeUInt16LE(3, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt16LE(orientation, 18);
  // A GPS IFD pointer (value unused by the tests)
  tiff.writeUInt16LE(0x8825, 22);
  tiff.writeUInt16LE(4, 24);
  tiff.writeUInt32LE(1, 26);
  tiff.writeUInt32LE(38, 30);
  tiff.writeUInt32LE(0, 34);
  tiff.write('GPS-SECRET-48.85', 38, 'latin1');
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
}

/**
 * A structurally valid baseline JPEG: SOI, JFIF, optional EXIF + comment,
 * SOF0 with the given size, SOS, scan bytes, EOI. Not decodable — the server
 * never decodes, it reads structure.
 */
export function jpegFile(
  options: { width?: number; height?: number; orientation?: number; comment?: string } = {},
): Buffer {
  const width = options.width ?? 640;
  const height = options.height ?? 480;
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  parts.push(jpegSegment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')));
  if (options.orientation !== undefined)
    parts.push(jpegSegment(0xe1, exifPayload(options.orientation)));
  if (options.comment) parts.push(jpegSegment(0xfe, Buffer.from(options.comment, 'latin1')));
  const sof = Buffer.alloc(15);
  sof[0] = 8;
  sof.writeUInt16BE(height, 1);
  sof.writeUInt16BE(width, 3);
  sof[5] = 3;
  parts.push(jpegSegment(0xc0, sof));
  parts.push(jpegSegment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])));
  parts.push(Buffer.from([0x12, 0x34, 0x56, 0x78, 0xff, 0x00, 0x9a]));
  parts.push(Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts);
}

function riffChunk(id: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(id, 0, 'latin1');
  header.writeUInt32LE(data.length, 4);
  return Buffer.concat([header, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

/** An extended (VP8X) WebP with EXIF and XMP chunks around a VP8L bitstream. */
export function webpFile(options: { width?: number; height?: number } = {}): Buffer {
  const width = options.width ?? 300;
  const height = options.height ?? 200;
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x08 | 0x04; // EXIF + XMP present
  vp8x.writeUIntLE(width - 1, 4, 3);
  vp8x.writeUIntLE(height - 1, 7, 3);
  const vp8l = Buffer.alloc(9);
  vp8l[0] = 0x2f;
  vp8l.writeUInt32LE(((height - 1) << 14) | (width - 1), 1);
  const body = Buffer.concat([
    riffChunk('VP8X', vp8x),
    riffChunk('VP8L', vp8l),
    riffChunk('EXIF', Buffer.from('GPS-SECRET', 'latin1')),
    riffChunk('XMP ', Buffer.from('<x:xmpmeta>author</x:xmpmeta>', 'latin1')),
  ]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}
