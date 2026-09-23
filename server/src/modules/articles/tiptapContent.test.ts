import { describe, expect, it } from 'vitest';
import {
  ContentValidationError,
  emptyDocument,
  extractPlainText,
  validateArticleContent,
} from './tiptapContent.js';

/**
 * Unit coverage of the TipTap content allow-list (docs/SECURITY.md §9;
 * Phase 14).
 *
 * `injectionSecurity.test.ts` (Phase 13) proves this sanitizer is actually
 * wired into `POST /api/articles` against real attack payloads over HTTP.
 * This file proves the sanitizer *itself*, directly, so every node type,
 * every attribute rule and both size caps can be exercised cheaply — one
 * function call each — rather than each needing its own database write.
 */

function doc(...content: unknown[]): unknown {
  return { type: 'doc', content };
}

function paragraph(...content: unknown[]): unknown {
  return { type: 'paragraph', content };
}

function text(value: string, marks?: unknown[]): unknown {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

describe('validateArticleContent: document shape', () => {
  it('accepts a minimal valid document', () => {
    const result = validateArticleContent(doc(paragraph(text('Hello.'))));
    expect(result).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello.' }] }],
    });
  });

  it('accepts an empty document with no content array', () => {
    expect(validateArticleContent({ type: 'doc' })).toEqual({ type: 'doc' });
  });

  it('rejects a non-object', () => {
    expect(() => validateArticleContent('a string')).toThrow(ContentValidationError);
    expect(() => validateArticleContent(null)).toThrow(ContentValidationError);
    expect(() => validateArticleContent(42)).toThrow(ContentValidationError);
  });

  it('rejects an array at the top level', () => {
    expect(() => validateArticleContent([paragraph()])).toThrow(ContentValidationError);
  });

  it('rejects a document whose root type is not "doc"', () => {
    expect(() => validateArticleContent({ type: 'paragraph' })).toThrow(ContentValidationError);
  });
});

describe('validateArticleContent: allowed node types', () => {
  const allowedLeafNodes = [
    'paragraph',
    'bulletList',
    'listItem',
    'blockquote',
    'horizontalRule',
    'hardBreak',
  ];

  it.each(allowedLeafNodes)('accepts a bare %s node', (type) => {
    expect(() => validateArticleContent(doc({ type }))).not.toThrow();
  });

  it('accepts a heading with a valid level', () => {
    const result = validateArticleContent(
      doc({ type: 'heading', attrs: { level: 2 }, content: [text('Title')] }),
    );
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toEqual({ level: 2 });
  });

  it.each([0, 7, -1, 3.5, '2', null])('rejects a heading with an invalid level: %s', (level) => {
    expect(() => validateArticleContent(doc({ type: 'heading', attrs: { level } }))).toThrow(
      ContentValidationError,
    );
  });

  it('accepts an orderedList with a numeric start', () => {
    const result = validateArticleContent(doc({ type: 'orderedList', attrs: { start: 5 } }));
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toEqual({ start: 5 });
  });

  it('drops a non-numeric orderedList start rather than rejecting the document', () => {
    const result = validateArticleContent(doc({ type: 'orderedList', attrs: { start: 'five' } }));
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toBeUndefined();
  });

  it('accepts a codeBlock with a safe language token', () => {
    const result = validateArticleContent(doc({ type: 'codeBlock', attrs: { language: 'ts' } }));
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toEqual({ language: 'ts' });
  });

  it('drops an unsafe codeBlock language rather than rejecting the document', () => {
    const result = validateArticleContent(
      doc({ type: 'codeBlock', attrs: { language: '<script>' } }),
    );
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toBeUndefined();
  });

  it('rejects an unrecognised node type entirely', () => {
    for (const type of ['script', 'iframe', 'svg', 'style', 'object', 'embed', 'video']) {
      expect(() => validateArticleContent(doc({ type }))).toThrow(ContentValidationError);
    }
  });

  it('rejects a node with no type', () => {
    expect(() => validateArticleContent(doc({}))).toThrow(ContentValidationError);
  });
});

describe('validateArticleContent: text nodes', () => {
  it('requires a string text field', () => {
    expect(() => validateArticleContent(doc(paragraph({ type: 'text' })))).toThrow(
      ContentValidationError,
    );
    expect(() => validateArticleContent(doc(paragraph({ type: 'text', text: 42 })))).toThrow(
      ContentValidationError,
    );
  });

  it('rejects text longer than the configured cap', () => {
    const tooLong = 'x'.repeat(50_001);
    expect(() => validateArticleContent(doc(paragraph(text(tooLong))))).toThrow(
      ContentValidationError,
    );
  });

  it('accepts text exactly at the cap', () => {
    const atCap = 'x'.repeat(50_000);
    expect(() => validateArticleContent(doc(paragraph(text(atCap))))).not.toThrow();
  });
});

describe('validateArticleContent: marks', () => {
  it.each(['bold', 'italic', 'strike', 'code'])('accepts the %s mark with no attrs', (type) => {
    const result = validateArticleContent(doc(paragraph(text('styled', [{ type }]))));
    const marks = (result.content?.[0] as { content?: { marks?: unknown }[] }).content?.[0]?.marks;
    expect(marks).toEqual([{ type }]);
  });

  it('rejects an unrecognised mark type', () => {
    expect(() => validateArticleContent(doc(paragraph(text('x', [{ type: 'blink' }]))))).toThrow(
      ContentValidationError,
    );
  });

  it('accepts a link mark with an http(s) href and hardens rel/target', () => {
    const result = validateArticleContent(
      doc(
        paragraph(
          text('click', [
            { type: 'link', attrs: { href: 'https://example.com', target: '_self', rel: '' } },
          ]),
        ),
      ),
    );
    const marks = (result.content?.[0] as { content?: { marks?: unknown }[] }).content?.[0]?.marks;
    expect(marks).toEqual([
      {
        type: 'link',
        attrs: {
          href: 'https://example.com',
          target: '_blank',
          rel: 'noopener noreferrer nofollow',
        },
      },
    ]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/file',
    'not a url',
    '',
  ])('rejects a link with an unsafe href: %s', (href) => {
    expect(() =>
      validateArticleContent(doc(paragraph(text('click', [{ type: 'link', attrs: { href } }])))),
    ).toThrow(ContentValidationError);
  });

  it('rejects a link href longer than 2000 characters', () => {
    const longHref = `https://example.com/${'a'.repeat(2000)}`;
    expect(() =>
      validateArticleContent(
        doc(paragraph(text('click', [{ type: 'link', attrs: { href: longHref } }]))),
      ),
    ).toThrow(ContentValidationError);
  });

  it('drops the whole marks array when empty rather than storing []', () => {
    // Every mark in the input is invalid/rejected scenario aside — this
    // checks the "no marks survive" case renders as `undefined`, not `[]`.
    const result = validateArticleContent(doc(paragraph({ type: 'text', text: 'x' })));
    const node = (result.content?.[0] as { content?: { marks?: unknown }[] }).content?.[0];
    expect(node?.marks).toBeUndefined();
  });
});

describe('validateArticleContent: images', () => {
  it('accepts an image with a safe src and optional alt/title', () => {
    const result = validateArticleContent(
      doc({
        type: 'image',
        attrs: { src: 'https://example.com/a.png', alt: 'An image', title: 'Title' },
      }),
    );
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toEqual({
      src: 'https://example.com/a.png',
      alt: 'An image',
      title: 'Title',
    });
  });

  it('rejects an unsafe image src', () => {
    for (const src of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA']) {
      expect(() => validateArticleContent(doc({ type: 'image', attrs: { src } }))).toThrow(
        ContentValidationError,
      );
    }
  });

  it('truncates alt/title text to 300 characters rather than rejecting', () => {
    const result = validateArticleContent(
      doc({
        type: 'image',
        attrs: { src: 'https://example.com/a.png', alt: 'a'.repeat(400) },
      }),
    );
    const attrs = (result.content?.[0] as { attrs?: { alt?: string } }).attrs;
    expect(attrs?.alt).toHaveLength(300);
  });
});

describe('validateArticleContent: unknown attributes are dropped, not rejected', () => {
  it('strips an attribute the allow-list does not name, for a node that allows none', () => {
    const result = validateArticleContent(
      doc({ type: 'paragraph', attrs: { onclick: 'alert(1)', style: 'color:red' } }),
    );
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toBeUndefined();
  });

  it('strips an extra attribute from a node that allows some, keeping only the allowed one', () => {
    const result = validateArticleContent(
      doc({ type: 'heading', attrs: { level: 1, onmouseover: 'evil()' } }),
    );
    expect((result.content?.[0] as { attrs?: unknown }).attrs).toEqual({ level: 1 });
  });
});

describe('validateArticleContent: size limits', () => {
  it('rejects content nested deeper than the configured cap', () => {
    let node: unknown = paragraph(text('bottom'));
    // 31 levels of blockquote nesting — one past the cap of 30.
    for (let i = 0; i < 31; i += 1) {
      node = { type: 'blockquote', content: [node] };
    }
    expect(() => validateArticleContent(doc(node))).toThrow(ContentValidationError);
  });

  it('accepts content nested exactly at the cap', () => {
    let node: unknown = paragraph(text('bottom'));
    // 28 blockquote layers + the paragraph + the text node = depth 30 for the
    // deepest (text) node, exactly at MAX_DEPTH.
    for (let i = 0; i < 28; i += 1) {
      node = { type: 'blockquote', content: [node] };
    }
    expect(() => validateArticleContent(doc(node))).not.toThrow();
  });

  it('rejects a document with more nodes than the configured cap', () => {
    const paragraphs = Array.from({ length: 10_001 }, () => paragraph(text('x')));
    expect(() => validateArticleContent(doc(...paragraphs))).toThrow(ContentValidationError);
  });
});

describe('extractPlainText', () => {
  it('joins text across nested nodes with a separating space', () => {
    const content = validateArticleContent(
      doc(paragraph(text('First')), paragraph(text('Second'))),
    );
    expect(extractPlainText(content)).toBe('First Second');
  });

  it('returns an empty string for a document with no text', () => {
    const content = validateArticleContent(doc({ type: 'horizontalRule' }));
    expect(extractPlainText(content)).toBe('');
  });

  it('returns the text of a bare text node', () => {
    expect(extractPlainText({ type: 'text', text: 'bare' })).toBe('bare');
  });
});

describe('emptyDocument', () => {
  it('produces a doc containing a single empty paragraph', () => {
    expect(emptyDocument()).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });

  it('is itself valid input to validateArticleContent', () => {
    expect(() => validateArticleContent(emptyDocument())).not.toThrow();
  });

  it('extracts to empty plain text', () => {
    expect(extractPlainText(emptyDocument())).toBe('');
  });
});
