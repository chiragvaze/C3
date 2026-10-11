import { afterEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@tiptap/core';
import { buildExtensions } from '../../articles/editor/editorExtensions';
import {
  AnnotationHighlights,
  setActiveAnnotation,
  setAnnotations,
  type AnnotationPosition,
  type AnnotationSpec,
} from './annotationHighlights';

/**
 * Highlights are decorations: drawn over the article, never written into it.
 * They follow edits made elsewhere, and drop — rather than move — when the
 * passage itself is edited.
 */

const CONTENT = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Technology is changing the world very fast.' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Every student ', marks: [{ type: 'bold' }] },
        { type: 'text', text: 'should learn to program.' },
      ],
    },
  ],
};

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function mount(editable: boolean) {
  const positions = vi.fn<(value: Map<string, AnnotationPosition>) => void>();
  const activate = vi.fn<(id: string) => void>();
  editor = new Editor({
    element: document.createElement('div'),
    extensions: buildExtensions({
      editable,
      extra: [
        AnnotationHighlights.configure({ onPositionsChange: positions, onActivate: activate }),
      ],
    }),
    content: CONTENT,
    editable,
  });
  return { editor, positions, activate };
}

function spec(id: string, phrase: string, exact = true): AnnotationSpec {
  const text = editor?.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ') ?? '';
  // Positions by hand from the known structure: paragraph one opens at 0.
  const firstLength = 'Technology is changing the world very fast.'.length;
  const index = text.indexOf(phrase);
  const from = index <= firstLength ? 1 + index : 1 + index + 1;
  return {
    id,
    from,
    to: from + phrase.length,
    selectedText: phrase,
    quotePrefix: '',
    quoteSuffix: '',
    tone: 'review',
    exact,
  };
}

function highlighted(id: string): string {
  const nodes = editor?.view.dom.querySelectorAll(`.annotation-id-${id}`) ?? [];
  return Array.from(nodes)
    .map((node) => node.textContent)
    .join('');
}

describe('annotation highlights', () => {
  it('draws each passage without changing the document', () => {
    const { editor: instance, positions } = mount(false);
    const before = JSON.stringify(instance.getJSON());

    setAnnotations(instance.view, [spec('a', 'changing the world'), spec('b', 'learn to program')]);

    expect(highlighted('a')).toBe('changing the world');
    expect(highlighted('b')).toBe('learn to program');
    expect(JSON.stringify(instance.getJSON())).toBe(before);
    // Nothing is stored as markup inside the article.
    expect(JSON.stringify(instance.getJSON())).not.toContain('annotation');

    const latest = positions.mock.calls.at(-1)?.[0];
    expect(latest?.get('a')?.status).toBe('anchored');
    expect(latest?.get('b')?.status).toBe('anchored');
  });

  it('draws overlapping passages as nested layers, each with its own id', () => {
    const { editor: instance } = mount(false);
    setAnnotations(instance.view, [
      spec('outer', 'is changing the world very'),
      spec('inner', 'the world'),
    ]);

    expect(highlighted('outer')).toBe('is changing the world very');
    expect(highlighted('inner')).toBe('the world');
    // The overlap is a nested layer, not a merged one.
    const inner = instance.view.dom.querySelector('.annotation-id-inner');
    expect(inner?.closest('.annotation-id-outer')).not.toBeNull();
  });

  it('highlights across formatting marks', () => {
    const { editor: instance } = mount(false);
    setAnnotations(instance.view, [spec('x', 'student should')]);
    expect(highlighted('x')).toBe('student should');
  });

  it('outlines the active annotation only', () => {
    const { editor: instance } = mount(false);
    setAnnotations(instance.view, [spec('a', 'changing'), spec('b', 'program')]);
    setActiveAnnotation(instance.view, 'b');

    const active = instance.view.dom.querySelectorAll('.annotation-active');
    expect(active).toHaveLength(1);
    expect(active[0]?.classList.contains('annotation-id-b')).toBe(true);
  });

  it('follows the passage when the author edits text before it', () => {
    const { editor: instance, positions } = mount(true);
    setAnnotations(instance.view, [spec('a', 'learn to program', false)]);

    instance.commands.insertContentAt(1, 'Recently, ');

    expect(highlighted('a')).toBe('learn to program');
    expect(positions.mock.calls.at(-1)?.[0].get('a')?.status).toBe('anchored');
  });

  it('drops the highlight — not moves it — once the passage itself is edited', () => {
    const { editor: instance, positions } = mount(true);
    setAnnotations(instance.view, [spec('a', 'changing the world', false)]);
    const at = spec('a', 'changing the world').from;

    // Rewrite one word inside the passage.
    instance.commands.insertContentAt({ from: at, to: at + 'changing'.length }, 'reshaping');

    expect(highlighted('a')).toBe('');
    expect(positions.mock.calls.at(-1)?.[0].get('a')).toEqual({
      status: 'outdated',
      from: null,
      to: null,
    });
    expect(instance.getText()).toContain('reshaping the world');
  });

  it('reports a passage that is not in the text as outdated and draws nothing', () => {
    const { editor: instance, positions } = mount(false);
    setAnnotations(instance.view, [
      { ...spec('gone', 'changing the world'), selectedText: 'a sentence that was removed' },
    ]);

    expect(highlighted('gone')).toBe('');
    expect(positions.mock.calls.at(-1)?.[0].get('gone')?.status).toBe('outdated');
  });
});
