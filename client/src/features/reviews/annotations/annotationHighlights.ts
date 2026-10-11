import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { buildTextMap, locateQuote, rangeStillMatches, type QuoteAnchor } from './anchoring';

/**
 * Inline annotation highlights (docs/PRD.md §20, docs/UI-UX.md §8).
 *
 * Highlights are ProseMirror *decorations*: they are drawn over the document
 * and never become part of it, so the article JSON that is saved, versioned
 * and published is byte-for-byte what it would be without them.
 *
 * Rendering strategy for overlapping and adjacent passages: every annotation
 * gets its own inline decoration. Where two overlap, ProseMirror nests the
 * spans, and because each paints a translucent background the overlap reads
 * darker; adjacent passages each keep their own underline, so the boundary
 * between them stays visible. The active annotation gets an outline.
 *
 * Positions follow edits: after a change, each range is mapped through the
 * transaction and re-checked against its quote. If the author changed the
 * passage itself, the annotation becomes `outdated` and is no longer drawn —
 * it is never moved onto different text.
 */

export type AnnotationTone = 'draft' | 'review' | 'previous';
export type AnnotationStatus = 'anchored' | 'outdated' | 'ambiguous';

export interface AnnotationSpec extends QuoteAnchor {
  id: string;
  tone: AnnotationTone;
  /** True when the document is the exact version the comment was written on. */
  exact: boolean;
}

export interface AnnotationPosition {
  status: AnnotationStatus;
  from: number | null;
  to: number | null;
}

interface PluginState {
  specs: AnnotationSpec[];
  positions: Map<string, AnnotationPosition>;
  activeId: string | null;
  decorations: DecorationSet;
}

type Meta = { type: 'set'; specs: AnnotationSpec[] } | { type: 'active'; id: string | null };

export const annotationPluginKey = new PluginKey<PluginState>('annotationHighlights');

function locateAll(doc: PMNode, specs: AnnotationSpec[]): Map<string, AnnotationPosition> {
  const map = buildTextMap(doc);
  const positions = new Map<string, AnnotationPosition>();
  for (const spec of specs) {
    const result = locateQuote(doc, map, spec, spec.exact);
    positions.set(
      spec.id,
      result.status === 'anchored'
        ? { status: 'anchored', from: result.from, to: result.to }
        : { status: result.status, from: null, to: null },
    );
  }
  return positions;
}

function remap(
  tr: Transaction,
  specs: AnnotationSpec[],
  previous: Map<string, AnnotationPosition>,
): Map<string, AnnotationPosition> {
  const positions = new Map<string, AnnotationPosition>();
  for (const spec of specs) {
    const before = previous.get(spec.id);
    if (!before || before.status !== 'anchored' || before.from === null || before.to === null) {
      positions.set(spec.id, before ?? { status: 'outdated', from: null, to: null });
      continue;
    }
    const from = tr.mapping.map(before.from, 1);
    const to = tr.mapping.map(before.to, -1);
    positions.set(
      spec.id,
      rangeStillMatches(tr.doc, from, to, spec.selectedText)
        ? { status: 'anchored', from, to }
        : { status: 'outdated', from: null, to: null },
    );
  }
  return positions;
}

/** The class that identifies one annotation's highlight in the DOM. */
export function annotationClass(id: string): string {
  return `annotation-id-${id}`;
}

function buildDecorations(
  doc: PMNode,
  specs: AnnotationSpec[],
  positions: Map<string, AnnotationPosition>,
  activeId: string | null,
): DecorationSet {
  const placed: Array<{ from: number; to: number }> = [];
  const decorations: Decoration[] = [];

  specs.forEach((spec, index) => {
    const position = positions.get(spec.id);
    if (!position || position.from === null || position.to === null) return;
    const { from, to } = position;
    const active = spec.id === activeId;

    // ProseMirror merges overlapping decorations that use the same element,
    // keeping every class but only one value of any other attribute. So the
    // id lives in a class, and the wrapper alternates with overlap depth so
    // an overlap is a genuinely nested (and visibly darker) layer.
    const depth = placed.filter((range) => range.from < to && from < range.to).length;
    placed.push({ from, to });

    decorations.push(
      Decoration.inline(
        from,
        to,
        {
          nodeName: depth % 2 === 0 ? 'span' : 'mark',
          class: [
            'annotation-highlight',
            `annotation-${spec.tone}`,
            annotationClass(spec.id),
            active ? 'annotation-active' : '',
          ]
            .filter(Boolean)
            .join(' '),
          'data-annotation-id': spec.id,
          title: `Annotated passage ${String(index + 1)}`,
        },
        { annotationId: spec.id },
      ),
    );
  });
  return DecorationSet.create(doc, decorations);
}

export interface AnnotationHighlightOptions {
  /** Called whenever an annotation's position or status changes. */
  onPositionsChange: (positions: Map<string, AnnotationPosition>) => void;
  /** Called when a highlighted passage is clicked. */
  onActivate: (id: string) => void;
}

export const AnnotationHighlights = Extension.create<AnnotationHighlightOptions>({
  name: 'annotationHighlights',

  addOptions() {
    return {
      onPositionsChange: () => undefined,
      onActivate: () => undefined,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin<PluginState>({
        key: annotationPluginKey,

        state: {
          init: () => ({
            specs: [],
            positions: new Map(),
            activeId: null,
            decorations: DecorationSet.empty,
          }),

          apply: (tr, value) => {
            const meta = tr.getMeta(annotationPluginKey) as Meta | undefined;
            let { specs, positions, activeId } = value;
            let changed = false;

            if (meta?.type === 'set') {
              specs = meta.specs;
              positions = locateAll(tr.doc, specs);
              changed = true;
            } else if (tr.docChanged && specs.length > 0) {
              positions = remap(tr, specs, positions);
              changed = true;
            }

            if (meta?.type === 'active') {
              activeId = meta.id;
              changed = true;
            }

            if (!changed) return value;

            return {
              specs,
              positions,
              activeId,
              decorations: buildDecorations(tr.doc, specs, positions, activeId),
            };
          },
        },

        props: {
          decorations: (state) => annotationPluginKey.getState(state)?.decorations,

          handleClick: (view, pos) => {
            const state = annotationPluginKey.getState(view.state);
            if (!state) return false;
            // Innermost first: the shortest passage containing the click.
            const hits = state.specs
              .map((spec) => ({ spec, position: state.positions.get(spec.id) }))
              .filter(
                ({ position }) =>
                  position?.from !== null &&
                  position?.from !== undefined &&
                  position.to !== null &&
                  pos >= position.from &&
                  pos <= position.to,
              )
              .sort(
                (a, b) =>
                  (a.position?.to ?? 0) -
                  (a.position?.from ?? 0) -
                  ((b.position?.to ?? 0) - (b.position?.from ?? 0)),
              );
            const hit = hits[0];
            if (!hit) return false;
            options.onActivate(hit.spec.id);
            // Not consumed: the author can still place the cursor here.
            return false;
          },
        },

        view: () => {
          let last: Map<string, AnnotationPosition> | null = null;
          return {
            update: (view) => {
              const state = annotationPluginKey.getState(view.state);
              if (!state || state.positions === last) return;
              last = state.positions;
              options.onPositionsChange(state.positions);
            },
          };
        },
      }),
    ];
  },
});

/** Replace the annotations drawn in a view. */
export function setAnnotations(
  view: { state: EditorState; dispatch: (tr: Transaction) => void },
  specs: AnnotationSpec[],
): void {
  view.dispatch(
    view.state.tr
      .setMeta(annotationPluginKey, { type: 'set', specs } satisfies Meta)
      .setMeta('addToHistory', false),
  );
}

/** Mark one annotation as active (outlined), or none. */
export function setActiveAnnotation(
  view: { state: EditorState; dispatch: (tr: Transaction) => void },
  id: string | null,
): void {
  view.dispatch(
    view.state.tr
      .setMeta(annotationPluginKey, { type: 'active', id } satisfies Meta)
      .setMeta('addToHistory', false),
  );
}
