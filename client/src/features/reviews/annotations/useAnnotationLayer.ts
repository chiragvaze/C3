import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AnnotationHighlights,
  annotationClass,
  setActiveAnnotation,
  setAnnotations,
  type AnnotationPosition,
  type AnnotationSpec,
} from './annotationHighlights';

/**
 * React side of the annotation highlights, in two halves because the editor
 * needs the extension before it exists:
 *
 *  1. `useAnnotationLayer()` — the extension to mount (stable for the
 *     component's lifetime) and the state it reports: where each annotation
 *     sits and which one is active.
 *  2. `useAnnotationSync(editor, specs, layer)` — once the editor exists,
 *     keeps its highlights in sync and offers `focusAnnotation`.
 */
export function useAnnotationLayer() {
  const [positions, setPositions] = useState<Map<string, AnnotationPosition>>(() => new Map());
  const [activeId, setActiveId] = useState<string | null>(null);

  const extension = useMemo(
    () =>
      AnnotationHighlights.configure({
        onPositionsChange: (next) => {
          setPositions(next);
        },
        onActivate: (id) => {
          setActiveId(id);
        },
      }),
    [],
  );

  return { extension, positions, activeId, setActiveId };
}

export type AnnotationLayer = ReturnType<typeof useAnnotationLayer>;

export function useAnnotationSync(
  editor: Editor | null,
  specs: AnnotationSpec[],
  layer: AnnotationLayer,
) {
  const { activeId, setActiveId } = layer;

  // A content key, so a new array holding the same annotations is a no-op.
  const specsKey = useMemo(
    () =>
      JSON.stringify(
        specs.map((spec) => [
          spec.id,
          spec.from,
          spec.to,
          spec.selectedText,
          spec.tone,
          spec.exact,
        ]),
      ),
    [specs],
  );

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setAnnotations(editor.view, specs);
    // `specs` is represented by `specsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, specsKey]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setActiveAnnotation(editor.view, activeId);
  }, [editor, activeId]);

  /** Activate an annotation and bring its passage into view. */
  const focusAnnotation = useCallback(
    (id: string) => {
      setActiveId(id);
      if (!editor || editor.isDestroyed) return;
      const element = editor.view.dom.querySelector<HTMLElement>(
        `.${CSS.escape(annotationClass(id))}`,
      );
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      element?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    },
    [editor, setActiveId],
  );

  return { focusAnnotation };
}
