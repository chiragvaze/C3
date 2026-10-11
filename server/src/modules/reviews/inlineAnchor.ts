/**
 * Server-side anchoring for inline review comments (docs/DATABASE.md §5).
 *
 * A reviewer's inline comment names a passage by ProseMirror document
 * positions (`from`, `to`) plus the text they selected. Rather than trust
 * either, the server re-derives the passage from the stored, immutable
 * version content and requires the two to agree. It then records a short
 * stretch of text either side of the passage (`quotePrefix` /
 * `quoteSuffix`), which is what lets a client find the same passage again in
 * a *later* version — or decide, safely, that it no longer exists.
 *
 * Nothing here touches the article: the version content is only read.
 *
 * Position model — the same arithmetic ProseMirror uses for this schema:
 *   - the document's content starts at position 0;
 *   - a text node occupies one position per character;
 *   - a leaf node (`image`, `hardBreak`, `horizontalRule`) occupies one;
 *   - any other node occupies an opening token, its content, and a closing
 *     token.
 *
 * Text model — whitespace-insensitive: block boundaries and hard breaks read
 * as a space, and every run of whitespace collapses to one. That makes the
 * comparison independent of exactly which separator a client's
 * `textBetween` call used, while still requiring the same words in the same
 * order.
 */

import type { TipTapNode } from '../articles/tiptapContent.js';

/** Nodes that occupy exactly one position and contain no text. */
const LEAF_NODES = new Set(['image', 'hardBreak', 'horizontalRule']);

/** How much context is stored either side of a passage. */
export const QUOTE_CONTEXT_LENGTH = 32;

/** One character of document text and the position it sits at. */
interface IndexedChar {
  char: string;
  pos: number;
}

export interface DocumentText {
  /** Every character, with block boundaries as `' '`, before normalising. */
  chars: IndexedChar[];
  /** The position one past the end of the document's content. */
  size: number;
}

/** Collapse whitespace runs to one space and trim — the comparison form. */
export function normalizeQuote(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function walk(node: TipTapNode, pos: number, out: IndexedChar[]): number {
  if (node.type === 'text') {
    const text = node.text ?? '';
    for (let i = 0; i < text.length; i += 1) out.push({ char: text[i] as string, pos: pos + i });
    return pos + text.length;
  }

  if (LEAF_NODES.has(node.type)) {
    out.push({ char: ' ', pos });
    return pos + 1;
  }

  // Opening token, then the content, then the closing token. Both boundaries
  // read as whitespace so adjacent blocks never run their words together.
  out.push({ char: ' ', pos });
  let cursor = pos + 1;
  for (const child of node.content ?? []) cursor = walk(child, cursor, out);
  out.push({ char: ' ', pos: cursor });
  return cursor + 1;
}

/** Index a TipTap document's text by ProseMirror position. */
export function indexDocument(doc: TipTapNode): DocumentText {
  const chars: IndexedChar[] = [];
  let pos = 0;
  // The document node itself contributes no tokens; its children start at 0.
  for (const child of doc.content ?? []) pos = walk(child, pos, chars);
  return { chars, size: pos };
}

/** The normalised text between two positions (`from` inclusive, `to` exclusive). */
export function textBetween(index: DocumentText, from: number, to: number): string {
  let text = '';
  for (const { char, pos } of index.chars) {
    if (pos >= from && pos < to) text += char;
  }
  return normalizeQuote(text);
}

export interface InlineAnchorInput {
  from: number;
  to: number;
  selectedText: string;
}

export type AnchorResult =
  { ok: true; quotePrefix: string; quoteSuffix: string } | { ok: false; reason: string };

/**
 * Check one comment against the version it was written on, and derive its
 * context. A comment is accepted only when its range lies inside the
 * document, is non-empty, and contains exactly the text the reviewer says
 * they selected.
 */
export function anchorInlineComment(index: DocumentText, input: InlineAnchorInput): AnchorResult {
  if (input.from >= input.to) {
    return { ok: false, reason: 'The commented passage is empty.' };
  }
  if (input.to > index.size) {
    return { ok: false, reason: 'The commented passage is outside the article.' };
  }

  const passage = textBetween(index, input.from, input.to);
  if (passage === '' || passage !== normalizeQuote(input.selectedText)) {
    return {
      ok: false,
      reason: 'The commented passage does not match the version under review. Select it again.',
    };
  }

  const before = textBetween(index, Math.max(0, input.from - 400), input.from);
  const after = textBetween(index, input.to, input.to + 400);

  return {
    ok: true,
    // Trimmed again: a cut can land just after a space.
    quotePrefix: before.slice(-QUOTE_CONTEXT_LENGTH).trim(),
    quoteSuffix: after.slice(0, QUOTE_CONTEXT_LENGTH).trim(),
  };
}
