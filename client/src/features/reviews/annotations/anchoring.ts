import type { Node as PMNode } from '@tiptap/pm/model';

/**
 * Finding a reviewer's passage in an article (docs/DATABASE.md §5).
 *
 * The same whitespace-insensitive text model the server uses to validate
 * inline comments (`server/src/modules/reviews/inlineAnchor.ts`): block
 * boundaries and hard breaks read as a space, whitespace runs collapse to one,
 * and the ends are trimmed. Positions are ProseMirror document positions.
 *
 * Nothing here changes the document. Highlights are drawn as decorations
 * from the positions this module returns.
 */

/** Collapse whitespace runs and trim — the comparison form of any quote. */
export function normalizeQuote(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Must match the server's `QUOTE_CONTEXT_LENGTH`. */
export const QUOTE_CONTEXT_LENGTH = 32;

export interface TextMap {
  /** Normalised document text: single spaces, no leading space. */
  text: string;
  /** For each character of `text`, the document position it came from. */
  positions: number[];
}

/**
 * Build the normalised text of a document with a position for every
 * character. A whitespace character is emitted only after a non-space one, so
 * the text never contains a double space and never starts with one.
 */
export function buildTextMap(doc: PMNode): TextMap {
  const chars: string[] = [];
  const positions: number[] = [];
  let pendingSpace: number | null = null;

  const pushSpace = (pos: number) => {
    if (chars.length > 0 && pendingSpace === null) pendingSpace = pos;
  };
  const pushChar = (char: string, pos: number) => {
    if (/\s/.test(char)) {
      pushSpace(pos);
      return;
    }
    if (pendingSpace !== null) {
      chars.push(' ');
      positions.push(pendingSpace);
      pendingSpace = null;
    }
    chars.push(char);
    positions.push(pos);
  };

  doc.descendants((node, pos) => {
    if (node.isText) {
      const text = node.text ?? '';
      for (let i = 0; i < text.length; i += 1) pushChar(text[i] as string, pos + i);
      return false;
    }
    // Every block boundary and every leaf (image, hard break, rule) separates
    // words, exactly as on the server.
    pushSpace(pos);
    if (node.isLeaf) return false;
    return true;
  });

  return { text: chars.join(''), positions };
}

/** The normalised text a client should send as `selectedText` for a range. */
export function selectionText(doc: PMNode, from: number, to: number): string {
  return normalizeQuote(doc.textBetween(from, to, ' ', ' '));
}

export interface QuoteAnchor {
  from: number;
  to: number;
  selectedText: string;
  quotePrefix: string;
  quoteSuffix: string;
}

export type LocateResult =
  | { status: 'anchored'; from: number; to: number }
  /** The passage is not in this text any more. */
  | { status: 'outdated' }
  /** The passage appears more than once and context cannot tell which. */
  | { status: 'ambiguous' };

function commonSuffixLength(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  return n;
}

function commonPrefixLength(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
}

function occurrences(haystack: string, needle: string): number[] {
  const found: number[] = [];
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    found.push(index);
    index = haystack.indexOf(needle, index + 1);
  }
  return found;
}

/**
 * Locate a passage in a document.
 *
 * `exact` is true when the document is the very version the comment was
 * written on (an immutable version, so the stored offsets are authoritative):
 * the offsets are used directly once their text is confirmed. Otherwise —
 * a later version, or text the author is editing — the passage is searched
 * for by its text:
 *
 *  - not found               → `outdated` (never highlight something else);
 *  - found once              → anchored there;
 *  - found more than once    → the occurrence whose surrounding text best
 *    matches the stored context, provided it is the single best; a tie is
 *    `ambiguous` and nothing is highlighted.
 */
export function locateQuote(
  doc: PMNode,
  map: TextMap,
  anchor: QuoteAnchor,
  exact: boolean,
): LocateResult {
  const needle = normalizeQuote(anchor.selectedText);
  if (needle === '') return { status: 'outdated' };

  if (
    exact &&
    anchor.from < anchor.to &&
    anchor.to <= doc.content.size &&
    selectionText(doc, anchor.from, anchor.to) === needle
  ) {
    return { status: 'anchored', from: anchor.from, to: anchor.to };
  }

  const found = occurrences(map.text, needle);
  if (found.length === 0) return { status: 'outdated' };

  let best = found[0] as number;
  if (found.length > 1) {
    const prefix = normalizeQuote(anchor.quotePrefix);
    const suffix = normalizeQuote(anchor.quoteSuffix);
    if (prefix === '' && suffix === '') return { status: 'ambiguous' };

    let bestScore = -1;
    let tied = false;
    for (const start of found) {
      const before = map.text.slice(Math.max(0, start - QUOTE_CONTEXT_LENGTH - 1), start).trim();
      const after = map.text
        .slice(start + needle.length, start + needle.length + QUOTE_CONTEXT_LENGTH + 1)
        .trim();
      const score = commonSuffixLength(before, prefix) + commonPrefixLength(after, suffix);
      if (score > bestScore) {
        bestScore = score;
        best = start;
        tied = false;
      } else if (score === bestScore) {
        tied = true;
      }
    }
    if (tied || bestScore <= 0) return { status: 'ambiguous' };
  }

  const from = map.positions[best] as number;
  const to = (map.positions[best + needle.length - 1] as number) + 1;
  return { status: 'anchored', from, to };
}

/**
 * Is a previously anchored range still exactly that passage? Used after an
 * edit has moved it: if the author changed any of its words, it is no longer
 * the passage the reviewer commented on.
 */
export function rangeStillMatches(doc: PMNode, from: number, to: number, quote: string): boolean {
  if (from >= to || to > doc.content.size) return false;
  return selectionText(doc, from, to) === normalizeQuote(quote);
}
