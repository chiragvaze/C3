/**
 * Image content inspection for uploads (docs/PRD.md §15.3, docs/SECURITY.md §10).
 *
 * The browser's filename and MIME type are claims; this module reads the
 * bytes. It recognises exactly the three formats the product supports —
 * JPEG, PNG and WebP — from their signatures, reads their dimensions from the
 * headers (nothing is decoded, so a malicious file cannot exhaust memory
 * here), and checks the container structure is internally consistent.
 *
 * It also removes embedded metadata — EXIF (which can carry the GPS position
 * a phone photo was taken at), XMP, IPTC and text chunks — before the file is
 * stored, so publishing an image never publishes where or on what device it
 * was taken. A JPEG's EXIF orientation is the one value kept, re-written as a
 * minimal EXIF block, so photos do not appear rotated.
 *
 * Everything else — SVG, GIF, HEIC, HTML or script dressed up with an image
 * extension, polyglots that do not parse as the format they claim — is
 * rejected because it is simply not recognised.
 */

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const IMAGE_EXTENSIONS: Record<ImageMime, readonly string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

export interface InspectedImage {
  mime: ImageMime;
  width: number;
  height: number;
}

export class ImageInspectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageInspectionError';
  }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fail(message = 'The file is not a valid JPEG, PNG or WebP image.'): never {
  throw new ImageInspectionError(message);
}

// ---------------------------------------------------------------------------
// JPEG
// ---------------------------------------------------------------------------

/** Start-of-frame markers that carry the image size (not DHT/JPG/DAC). */
const JPEG_SOF = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

interface JpegSegment {
  marker: number;
  /** Offset of the 0xFF that starts the segment. */
  start: number;
  /** Offset one past the segment's last byte. */
  end: number;
  /** Payload, excluding marker and length bytes. */
  payload: Buffer;
}

/** Segments up to and including SOS; `rest` is the scan data onwards. */
function jpegSegments(buf: Buffer): { segments: JpegSegment[]; scanStart: number } {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) fail();

  const segments: JpegSegment[] = [];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) fail();
    // Fill bytes.
    while (buf[i] === 0xff && i < buf.length) i += 1;
    const marker = buf[i];
    if (marker === undefined) fail();
    const start = i - 1;
    i += 1;

    // Markers with no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9) fail();

    if (i + 2 > buf.length) fail();
    const length = buf.readUInt16BE(i);
    if (length < 2 || i + length > buf.length) fail();
    const payload = buf.subarray(i + 2, i + length);
    const end = i + length;
    segments.push({ marker, start, end, payload });
    i = end;

    if (marker === 0xda) return { segments, scanStart: end };
  }
  return fail();
}

function inspectJpeg(buf: Buffer): InspectedImage {
  const { segments } = jpegSegments(buf);
  const sof = segments.find((segment) => JPEG_SOF.has(segment.marker));
  if (!sof || sof.payload.length < 5) fail();
  const height = sof.payload.readUInt16BE(1);
  const width = sof.payload.readUInt16BE(3);
  // The image must end with an EOI marker somewhere after the scan.
  if (buf.lastIndexOf(Buffer.from([0xff, 0xd9])) < 0) fail();
  return { mime: 'image/jpeg', width, height };
}

const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');

/** EXIF orientation (1–8) from an APP1 Exif payload, if present and valid. */
function exifOrientation(payload: Buffer): number | null {
  if (!payload.subarray(0, 6).equals(EXIF_HEADER)) return null;
  const tiff = payload.subarray(6);
  if (tiff.length < 8) return null;
  const order = tiff.toString('latin1', 0, 2);
  const le = order === 'II';
  if (!le && order !== 'MM') return null;
  const u16 = (offset: number) => (le ? tiff.readUInt16LE(offset) : tiff.readUInt16BE(offset));
  const u32 = (offset: number) => (le ? tiff.readUInt32LE(offset) : tiff.readUInt32BE(offset));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(ifd);
  for (let n = 0; n < count; n += 1) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) === 0x0112) {
      const value = u16(entry + 8);
      return value >= 1 && value <= 8 ? value : null;
    }
  }
  return null;
}

/** A minimal APP1 Exif segment carrying only an orientation tag. */
function orientationSegment(orientation: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(0x002a, 2);
  tiff.writeUInt32BE(8, 4); // IFD0 offset
  tiff.writeUInt16BE(1, 8); // one entry
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14); // count
  tiff.writeUInt16BE(orientation, 18); // value (left-justified)
  tiff.writeUInt32BE(0, 22); // no next IFD
  const payload = Buffer.concat([EXIF_HEADER, tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

function stripJpeg(buf: Buffer): Buffer {
  const { segments, scanStart } = jpegSegments(buf);
  let orientation: number | null = null;
  const kept: Buffer[] = [buf.subarray(0, 2)];
  // Where the orientation block goes: right after SOI, or after a leading
  // JFIF APP0, which readers expect to come first.
  let orientationAt = 1;

  for (const segment of segments) {
    if (segment.marker === 0xe1) {
      orientation ??= exifOrientation(segment.payload);
      continue; // EXIF and XMP
    }
    // APP3–APP13 (incl. APP13 Photoshop/IPTC) and APP15, plus comments.
    // Keep APP0 (JFIF), APP2 (ICC colour profile) and APP14 (Adobe colour).
    const app = segment.marker >= 0xe0 && segment.marker <= 0xef;
    if (app && ![0xe0, 0xe2, 0xee].includes(segment.marker)) continue;
    if (segment.marker === 0xfe) continue;
    kept.push(buf.subarray(segment.start, segment.end));
    if (segment.marker === 0xe0 && kept.length === 2) orientationAt = 2;
  }

  if (orientation !== null && orientation !== 1) {
    kept.splice(orientationAt, 0, orientationSegment(orientation));
  }

  kept.push(buf.subarray(scanStart));
  return Buffer.concat(kept);
}

// ---------------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------------

interface PngChunk {
  type: string;
  start: number;
  end: number;
  data: Buffer;
}

function pngChunks(buf: Buffer): PngChunk[] {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) fail();
  const chunks: PngChunk[] = [];
  let i = 8;
  while (i < buf.length) {
    if (i + 12 > buf.length) fail();
    const length = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) fail();
    const end = i + 12 + length;
    if (end > buf.length) fail();
    chunks.push({ type, start: i, end, data: buf.subarray(i + 8, i + 8 + length) });
    i = end;
    if (type === 'IEND') break;
  }
  if (chunks[0]?.type !== 'IHDR' || chunks.at(-1)?.type !== 'IEND') fail();
  return chunks;
}

function inspectPng(buf: Buffer): InspectedImage {
  const chunks = pngChunks(buf);
  const ihdr = (chunks[0] as PngChunk).data;
  if (ihdr.length < 8) fail();
  return { mime: 'image/png', width: ihdr.readUInt32BE(0), height: ihdr.readUInt32BE(4) };
}

/** Text and metadata chunks; none affect how the image is drawn. */
const PNG_METADATA_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

function stripPng(buf: Buffer): Buffer {
  const chunks = pngChunks(buf);
  return Buffer.concat([
    PNG_SIGNATURE,
    ...chunks
      .filter((chunk) => !PNG_METADATA_CHUNKS.has(chunk.type))
      .map((chunk) => buf.subarray(chunk.start, chunk.end)),
  ]);
}

// ---------------------------------------------------------------------------
// WebP
// ---------------------------------------------------------------------------

interface RiffChunk {
  id: string;
  start: number;
  end: number;
  data: Buffer;
}

function webpChunks(buf: Buffer): RiffChunk[] {
  if (
    buf.length < 20 ||
    buf.toString('latin1', 0, 4) !== 'RIFF' ||
    buf.toString('latin1', 8, 12) !== 'WEBP'
  ) {
    fail();
  }
  const riffSize = buf.readUInt32LE(4);
  if (riffSize + 8 > buf.length || riffSize < 12) fail();
  const limit = riffSize + 8;
  const chunks: RiffChunk[] = [];
  let i = 12;
  while (i + 8 <= limit) {
    const id = buf.toString('latin1', i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    const dataEnd = i + 8 + size;
    if (dataEnd > limit) fail();
    const end = dataEnd + (size % 2);
    chunks.push({ id, start: i, end: Math.min(end, limit), data: buf.subarray(i + 8, dataEnd) });
    i = end;
  }
  if (chunks.length === 0) fail();
  return chunks;
}

function inspectWebp(buf: Buffer): InspectedImage {
  const chunks = webpChunks(buf);
  const first = chunks[0] as RiffChunk;
  const data = first.data;

  if (first.id === 'VP8X') {
    if (data.length < 10) fail();
    return {
      mime: 'image/webp',
      width: data.readUIntLE(4, 3) + 1,
      height: data.readUIntLE(7, 3) + 1,
    };
  }
  if (first.id === 'VP8 ') {
    if (data.length < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) fail();
    return {
      mime: 'image/webp',
      width: data.readUInt16LE(6) & 0x3fff,
      height: data.readUInt16LE(8) & 0x3fff,
    };
  }
  if (first.id === 'VP8L') {
    if (data.length < 5 || data[0] !== 0x2f) fail();
    const bits = data.readUInt32LE(1);
    return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return fail();
}

function stripWebp(buf: Buffer): Buffer {
  const chunks = webpChunks(buf);
  if (chunks[0]?.id !== 'VP8X') return buf; // Simple formats carry no metadata.

  const kept = chunks
    .filter((chunk) => chunk.id !== 'EXIF' && chunk.id !== 'XMP ')
    .map((chunk) => Buffer.from(buf.subarray(chunk.start, chunk.end)));
  // Clear the EXIF (0x08) and XMP (0x04) presence flags in the VP8X header.
  const vp8x = kept[0] as Buffer;
  vp8x[8] = (vp8x[8] as number) & ~0x0c;

  const body = Buffer.concat(kept);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Identify a JPEG, PNG or WebP image from its bytes, or throw. */
export function inspectImage(buf: Buffer): InspectedImage {
  let result: InspectedImage;
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    result = inspectJpeg(buf);
  } else if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    result = inspectPng(buf);
  } else if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF') {
    result = inspectWebp(buf);
  } else {
    return fail('Only JPEG, PNG and WebP images can be uploaded.');
  }
  if (result.width < 1 || result.height < 1) fail();
  return result;
}

/** Return a copy of the image without embedded metadata (see module comment). */
export function stripImageMetadata(buf: Buffer, mime: ImageMime): Buffer {
  switch (mime) {
    case 'image/jpeg':
      return stripJpeg(buf);
    case 'image/png':
      return stripPng(buf);
    case 'image/webp':
      return stripWebp(buf);
  }
}
