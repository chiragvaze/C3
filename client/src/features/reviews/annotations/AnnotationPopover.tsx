import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import type { AnnotationPosition } from './annotationHighlights';
import { errorTypeLabel, type AnnotationItem } from './annotationItems';

/**
 * The comment for the active passage, shown right under it.
 *
 * Keeps the reader's place on every screen size: on a phone the panel sits
 * below the whole article, so clicking a highlight there would otherwise mean
 * scrolling away from the text to read the note. Positioned inside the
 * article container (which must be `position: relative`) from ProseMirror's
 * own coordinates for the passage; plain text only.
 */

const CARD_WIDTH = 320;
const GAP = 8;
/** Roughly a card with a two-line comment; only used to decide above/below. */
const ESTIMATED_HEIGHT = 170;

interface Props {
  editor: Editor | null;
  containerRef: RefObject<HTMLElement | null>;
  item: AnnotationItem | null;
  position: AnnotationPosition | undefined;
  total: number;
  onClose: () => void;
  onStep: (direction: 1 | -1) => void;
  actions?: ReactNode;
}

export function AnnotationPopover({
  editor,
  containerRef,
  item,
  position,
  total,
  onClose,
  onStep,
  actions,
}: Props) {
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  // Measured after layout, in a frame callback, and again on resize.
  useLayoutEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      if (!editor || editor.isDestroyed || !container || !position || position.to === null) {
        return null;
      }
      try {
        const end = editor.view.coordsAtPos(position.to, -1);
        const box = container.getBoundingClientRect();
        const width = Math.min(CARD_WIDTH, box.width - 2 * GAP);
        const left = Math.min(
          Math.max(end.left - box.left - width / 2, GAP),
          box.width - width - GAP,
        );
        // Below the passage, or above it when the article ends too soon to
        // fit the card (the editor frame clips anything past its edge).
        let top = end.bottom - box.top + GAP;
        if (top + ESTIMATED_HEIGHT > box.height && position.from !== null) {
          const start = editor.view.coordsAtPos(position.from, 1);
          const above = start.top - box.top - GAP - ESTIMATED_HEIGHT;
          if (above >= 0) top = above;
        }
        return { top, left, width };
      } catch {
        return null;
      }
    };
    const update = () => {
      setCoords(measure());
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
    };
  }, [editor, containerRef, position]);

  useEffect(() => {
    if (!item) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [item, onClose]);

  if (!item || !coords) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`Annotation ${String(item.number)} of ${String(total)}`}
      style={{ top: coords.top, left: coords.left, width: coords.width }}
      className="animate-pop absolute z-30 space-y-2 rounded-xl border border-line-strong bg-elevated p-3 text-sm text-ink shadow-raised"
    >
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`annotation-marker annotation-marker-${item.tone}`}>
          {item.number}
        </span>
        <Badge tone="highlight">{errorTypeLabel(item.errorType)}</Badge>
        <span className="text-xs text-faint">
          {item.number} of {total}
        </span>
        <Button
          variant="ghost"
          size="sm"
          icon="close"
          aria-label="Close annotation"
          className="ml-auto"
          onClick={onClose}
        />
      </div>
      <p className="whitespace-pre-line text-ink">{item.comment}</p>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {total > 1 && (
          <span className="ml-auto flex gap-1">
            <Button
              variant="ghost"
              size="sm"
              icon="chevronLeft"
              aria-label="Previous annotation"
              onClick={() => {
                onStep(-1);
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              icon="chevronRight"
              aria-label="Next annotation"
              onClick={() => {
                onStep(1);
              }}
            />
          </span>
        )}
      </div>
    </div>
  );
}
