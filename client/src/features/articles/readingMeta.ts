import type { JSONContent } from '@tiptap/react';

/**
 * Reading aids derived from an article's stored TipTap JSON.
 *
 * Computed in the browser from content the reader already has — nothing here
 * is sent to or stored by the server.
 */

const WORDS_PER_MINUTE = 225;

export interface OutlineHeading {
  level: 1 | 2 | 3;
  text: string;
}

function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(textOf).join(node.type === 'paragraph' ? '' : ' ');
}

/** Whole minutes, never less than one. */
export function readingMinutes(content: JSONContent | null): number {
  if (!content) return 1;
  const words = textOf(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/**
 * Every heading in document order. The read-only renderer emits `h1`–`h3`
 * in the same order, so the n-th entry here is the n-th heading element in
 * the rendered body.
 */
export function outlineOf(content: JSONContent | null): OutlineHeading[] {
  const headings: OutlineHeading[] = [];

  function walk(node: JSONContent) {
    if (node.type === 'heading') {
      const level = Number(node.attrs?.['level'] ?? 2);
      const text = textOf(node).trim();
      if (text && (level === 1 || level === 2 || level === 3)) headings.push({ level, text });
      return;
    }
    node.content?.forEach(walk);
  }

  if (content) walk(content);
  return headings;
}
