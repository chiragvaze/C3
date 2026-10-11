import type { BadgeTone } from '../../../components/ui/Badge';
import type { InlineErrorType } from '../review.types';
import type { AnnotationPosition, AnnotationStatus, AnnotationTone } from './annotationHighlights';

/** Shared vocabulary for the annotation panel and popover. */

export interface AnnotationItem {
  id: string;
  /** 1-based, in document order of creation — the number shown to readers. */
  number: number;
  selectedText: string;
  comment: string;
  errorType: InlineErrorType;
  tone: AnnotationTone;
}

export const STATUS_COPY: Record<
  AnnotationStatus,
  { label: string; tone: BadgeTone; hint: string }
> = {
  anchored: {
    label: 'Open',
    tone: 'warning',
    hint: 'Highlighted in the text.',
  },
  outdated: {
    label: 'Passage changed',
    tone: 'neutral',
    hint: 'This passage has been edited or removed since the review, so it is not highlighted. The comment is kept.',
  },
  ambiguous: {
    label: 'Not located',
    tone: 'neutral',
    hint: 'This passage appears more than once and could not be located reliably, so nothing is highlighted.',
  },
};

export function errorTypeLabel(type: InlineErrorType): string {
  return type.charAt(0) + type.slice(1).toLowerCase();
}

export function statusOf(
  positions: Map<string, AnnotationPosition>,
  id: string,
): AnnotationStatus | null {
  return positions.get(id)?.status ?? null;
}
