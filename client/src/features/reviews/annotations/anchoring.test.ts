import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { Node } from '@tiptap/pm/model';
import { buildTextMap, locateQuote, normalizeQuote, selectionText } from './anchoring';

/**
 * Re-finding a reviewer's passage (docs/DATABASE.md §5). The rule under test:
 * highlight the passage where it can be located with confidence, and highlight
 * nothing — never the wrong words — when it cannot.
 */

const schema = getSchema([StarterKit.configure({ link: false }), Link, Image]);

function doc(...paragraphs: string[]): Node {
  return Node.fromJSON(schema, {
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  });
}

/** The range of the n-th occurrence of `phrase`, by ProseMirror position. */
function rangeOf(node: Node, phrase: string, occurrence = 0) {
  const found: Array<{ from: number; to: number }> = [];
  node.descendants((child, pos) => {
    if (!child.isText) return true;
    let index = (child.text ?? '').indexOf(phrase);
    while (index !== -1) {
      found.push({ from: pos + index, to: pos + index + phrase.length });
      index = (child.text ?? '').indexOf(phrase, index + 1);
    }
    return false;
  });
  const hit = found[occurrence];
  if (!hit) throw new Error(`"${phrase}" not found`);
  return hit;
}

function anchorFor(node: Node, phrase: string, prefix = '', suffix = '', occurrence = 0) {
  const { from, to } = rangeOf(node, phrase, occurrence);
  return { from, to, selectedText: phrase, quotePrefix: prefix, quoteSuffix: suffix };
}

describe('buildTextMap', () => {
  it('produces single-spaced text with a document position for each character', () => {
    const node = doc('Hello   world', 'Next block');
    const map = buildTextMap(node);

    expect(map.text).toBe('Hello world Next block');
    expect(map.positions).toHaveLength(map.text.length);
    // "H" is the first character inside the first paragraph.
    expect(map.positions[0]).toBe(1);
    // "N" starts the second paragraph: 13 characters + 2 boundary tokens on.
    expect(map.positions[map.text.indexOf('Next')]).toBe(16);
  });

  it('matches the text ProseMirror itself reports for any range', () => {
    const node = doc('Technology is changing the world.', 'Every student should program.');
    const { from, to } = rangeOf(node, 'changing the world');
    expect(selectionText(node, from, to)).toBe('changing the world');
    expect(normalizeQuote(node.textBetween(from, to, ' ', ' '))).toBe('changing the world');
  });
});

describe('locateQuote', () => {
  const original = doc(
    'Technology is changing the world very fast.',
    'Every student should learn to program.',
  );

  it('uses the stored offsets on the exact version once their text is confirmed', () => {
    const anchor = anchorFor(original, 'changing the world');
    expect(locateQuote(original, buildTextMap(original), anchor, true)).toEqual({
      status: 'anchored',
      from: anchor.from,
      to: anchor.to,
    });
  });

  it('does not trust offsets that no longer enclose the quote, even on the exact version', () => {
    const anchor = { ...anchorFor(original, 'changing the world'), from: 1, to: 5 };
    const result = locateQuote(original, buildTextMap(original), anchor, true);
    // Falls back to searching, and finds the real passage.
    expect(result).toEqual({ status: 'anchored', ...rangeOf(original, 'changing the world') });
  });

  it('handles offsets beyond the document without throwing', () => {
    const anchor = { ...anchorFor(original, 'world'), from: 900, to: 950 };
    expect(locateQuote(original, buildTextMap(original), anchor, true).status).toBe('anchored');
  });

  it('follows the passage into a revised version where text was added before it', () => {
    const anchor = anchorFor(original, 'learn to program');
    const revised = doc(
      'A brand new opening paragraph.',
      'Technology is changing the world very fast, according to the 2025 survey.',
      'Every student should learn to program.',
    );

    const result = locateQuote(revised, buildTextMap(revised), anchor, false);
    expect(result).toEqual({ status: 'anchored', ...rangeOf(revised, 'learn to program') });
    if (result.status === 'anchored') {
      expect(selectionText(revised, result.from, result.to)).toBe('learn to program');
    }
  });

  it('reports a passage the author rewrote as outdated rather than highlighting other text', () => {
    const anchor = anchorFor(original, 'changing the world very fast');
    const revised = doc(
      'Technology is reshaping how we work (Smith, 2024).',
      'Every student should learn to program.',
    );
    expect(locateQuote(revised, buildTextMap(revised), anchor, false)).toEqual({
      status: 'outdated',
    });
  });

  it('chooses between repeated phrases using the surrounding context', () => {
    const node = doc('The code is fast. The code is clean.', 'The code is tested.');
    const second = anchorFor(
      node,
      'The code is',
      'The code is fast.',
      'clean. The code is tested.',
      1,
    );

    const result = locateQuote(node, buildTextMap(node), second, false);
    expect(result).toEqual({ status: 'anchored', ...rangeOf(node, 'The code is', 1) });
  });

  it('refuses to guess between repeated phrases when there is no context', () => {
    const node = doc('The code is fast. The code is clean.');
    const anchor = anchorFor(node, 'The code is', '', '', 1);
    expect(locateQuote(node, buildTextMap(node), anchor, false)).toEqual({ status: 'ambiguous' });
  });

  it('refuses to guess when the context matches two places equally well', () => {
    const node = doc('Note: run it. Note: run it.');
    const anchor = anchorFor(node, 'run it', 'Note:', '', 0);
    expect(locateQuote(node, buildTextMap(node), anchor, false)).toEqual({ status: 'ambiguous' });
  });

  it('treats an empty or whitespace-only quote as outdated', () => {
    const anchor = { from: 1, to: 2, selectedText: '   ', quotePrefix: '', quoteSuffix: '' };
    expect(locateQuote(original, buildTextMap(original), anchor, true)).toEqual({
      status: 'outdated',
    });
  });

  it('matches across formatting and block boundaries', () => {
    const node = Node.fromJSON(schema, {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Bold ', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'claim.' },
          ],
        },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Point one' }] }],
            },
          ],
        },
      ],
    });
    const anchor = {
      from: 0,
      to: 0,
      selectedText: 'claim.\n Point',
      quotePrefix: 'Bold',
      quoteSuffix: 'one',
    };
    const result = locateQuote(node, buildTextMap(node), anchor, false);
    expect(result.status).toBe('anchored');
    if (result.status === 'anchored') {
      expect(selectionText(node, result.from, result.to)).toBe('claim. Point');
    }
  });
});
