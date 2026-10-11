/**
 * Server-side validation of TipTap document JSON (docs/SECURITY.md §9,
 * docs/CODING-RULES.md §14).
 *
 * Rich text is untrusted input. Rather than sanitising HTML after the fact,
 * this rebuilds the document from an allow-list: unknown node types, unknown
 * marks, unknown attributes and unsafe URLs cannot survive, because nothing is
 * copied across unless it is explicitly permitted.
 *
 * Only structured JSON is ever stored — no HTML string is accepted, so there
 * is no markup for a browser to execute.
 */

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: TipTapMark[];
  text?: string;
}

export interface TipTapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export class ContentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentValidationError';
  }
}

/** Nesting cap, so a crafted document cannot exhaust the stack. */
const MAX_DEPTH = 30;
/** Node-count cap, bounding both storage and render cost. */
const MAX_NODES = 10_000;
const MAX_TEXT_LENGTH = 50_000;

/**
 * Permitted node types and the attributes each may carry.
 *
 * These correspond to the editor capabilities listed in docs/PRD.md §15.1.
 */
const ALLOWED_NODES: Record<string, readonly string[]> = {
  doc: [],
  paragraph: [],
  text: [],
  heading: ['level'],
  bulletList: [],
  orderedList: ['start'],
  listItem: [],
  blockquote: [],
  codeBlock: ['language'],
  horizontalRule: [],
  hardBreak: [],
  // Inserted by the editor from an upload (`POST /api/media/images`). `title`
  // is the visible caption; both it and `alt` are plain text.
  image: ['src', 'alt', 'title'],
};

const ALLOWED_MARKS: Record<string, readonly string[]> = {
  bold: [],
  italic: [],
  strike: [],
  code: [],
  link: ['href', 'target', 'rel'],
};

const HEADING_LEVELS = new Set([1, 2, 3, 4, 5, 6]);

/**
 * Only absolute http(s) URLs are allowed.
 *
 * This is what blocks `javascript:`, `data:` and `vbscript:` payloads from
 * reaching a rendered anchor or image (docs/SECURITY.md §9).
 */
function isSafeUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface ValidationState {
  nodeCount: number;
}

function sanitizeMarks(rawMarks: unknown): TipTapMark[] | undefined {
  if (rawMarks === undefined) return undefined;
  if (!Array.isArray(rawMarks)) {
    throw new ContentValidationError('Text marks must be a list.');
  }

  const marks: TipTapMark[] = [];

  for (const rawMark of rawMarks) {
    if (!isPlainObject(rawMark) || typeof rawMark['type'] !== 'string') {
      throw new ContentValidationError('Each mark must declare a type.');
    }

    const type = rawMark['type'];
    const allowedAttrs = ALLOWED_MARKS[type];
    if (!allowedAttrs) {
      throw new ContentValidationError(`Unsupported text style: ${type}.`);
    }

    if (type === 'link') {
      const attrs = isPlainObject(rawMark['attrs']) ? rawMark['attrs'] : {};
      if (!isSafeUrl(attrs['href'])) {
        throw new ContentValidationError('Links must use a full http(s) address.');
      }
      marks.push({
        type: 'link',
        // Rebuilt rather than copied: the stored link can only ever carry
        // these three values, with rel hardening applied server-side.
        attrs: { href: attrs['href'], target: '_blank', rel: 'noopener noreferrer nofollow' },
      });
      continue;
    }

    marks.push({ type });
  }

  return marks.length > 0 ? marks : undefined;
}

function sanitizeAttrs(type: string, rawAttrs: unknown): Record<string, unknown> | undefined {
  const allowed = ALLOWED_NODES[type] ?? [];
  if (allowed.length === 0 || !isPlainObject(rawAttrs)) return undefined;

  const attrs: Record<string, unknown> = {};

  if (type === 'heading') {
    const level = rawAttrs['level'];
    if (typeof level !== 'number' || !HEADING_LEVELS.has(level)) {
      throw new ContentValidationError('Heading level must be between 1 and 6.');
    }
    attrs['level'] = level;
    return attrs;
  }

  if (type === 'image') {
    if (!isSafeUrl(rawAttrs['src'])) {
      throw new ContentValidationError('Images must use a full http(s) address.');
    }
    attrs['src'] = rawAttrs['src'];
    // Caption/alt text is plain text only (docs/PRD.md §15.1).
    if (typeof rawAttrs['alt'] === 'string') attrs['alt'] = rawAttrs['alt'].slice(0, 300);
    if (typeof rawAttrs['title'] === 'string') attrs['title'] = rawAttrs['title'].slice(0, 300);
    return attrs;
  }

  if (type === 'codeBlock') {
    const language = rawAttrs['language'];
    if (typeof language === 'string' && /^[a-z0-9+#-]{1,20}$/i.test(language)) {
      attrs['language'] = language;
    }
    return Object.keys(attrs).length > 0 ? attrs : undefined;
  }

  if (type === 'orderedList') {
    const start = rawAttrs['start'];
    if (typeof start === 'number' && Number.isInteger(start)) attrs['start'] = start;
    return Object.keys(attrs).length > 0 ? attrs : undefined;
  }

  return undefined;
}

function sanitizeNode(raw: unknown, depth: number, state: ValidationState): TipTapNode {
  if (depth > MAX_DEPTH) {
    throw new ContentValidationError('Article content is nested too deeply.');
  }

  if (++state.nodeCount > MAX_NODES) {
    throw new ContentValidationError('Article content is too large.');
  }

  if (!isPlainObject(raw) || typeof raw['type'] !== 'string') {
    throw new ContentValidationError('Each content block must declare a type.');
  }

  const type = raw['type'];
  if (!(type in ALLOWED_NODES)) {
    throw new ContentValidationError(`Unsupported content block: ${type}.`);
  }

  const node: TipTapNode = { type };

  if (type === 'text') {
    const text = raw['text'];
    if (typeof text !== 'string') {
      throw new ContentValidationError('Text blocks must contain text.');
    }
    if (text.length > MAX_TEXT_LENGTH) {
      throw new ContentValidationError('A single text block is too long.');
    }
    node.text = text;

    const marks = sanitizeMarks(raw['marks']);
    if (marks) node.marks = marks;

    return node;
  }

  const attrs = sanitizeAttrs(type, raw['attrs']);
  if (attrs) node.attrs = attrs;

  const rawContent = raw['content'];
  if (rawContent !== undefined) {
    if (!Array.isArray(rawContent)) {
      throw new ContentValidationError('Block content must be a list.');
    }
    node.content = rawContent.map((child) => sanitizeNode(child, depth + 1, state));
  }

  return node;
}

/**
 * Validate and rebuild an article body.
 *
 * Returns a document containing only allow-listed structure. Throws
 * `ContentValidationError` with a caller-safe message otherwise.
 */
export function validateArticleContent(raw: unknown): TipTapNode {
  if (!isPlainObject(raw) || raw['type'] !== 'doc') {
    throw new ContentValidationError('Article content must be a TipTap document.');
  }

  const state: ValidationState = { nodeCount: 0 };
  return sanitizeNode(raw, 0, state);
}

/** An empty TipTap document, used when a draft is created with no body yet. */
export function emptyDocument(): TipTapNode {
  return { type: 'doc', content: [{ type: 'paragraph' }] };
}

/** Plain-text extraction, used to tell a genuinely empty body from a filled one. */
export function extractPlainText(node: TipTapNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (!node.content) return '';
  return node.content.map(extractPlainText).join(' ');
}
