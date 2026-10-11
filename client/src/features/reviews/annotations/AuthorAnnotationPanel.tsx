import type { Review } from '../review.types';
import type { AnnotationPosition } from './annotationHighlights';
import { AnnotationList, AnnotationSummary } from './AnnotationList';
import type { AnnotationItem } from './annotationItems';

/**
 * The author's view of a review's inline comments (docs/USER-FLOWS.md §9).
 *
 * Each comment's passage is highlighted in the article. As the author revises,
 * a comment whose passage they have changed is marked "Passage changed" — the
 * comment is kept, and nothing is ever re-attached to other text. That status
 * is information for the author, not a decision: only the next review
 * decides whether a change addressed the comment.
 */
export function AuthorAnnotationPanel({
  review,
  items,
  positions,
  activeId,
  onNavigate,
}: {
  review: Review;
  items: AnnotationItem[];
  positions: Map<string, AnnotationPosition>;
  activeId: string | null;
  onNavigate: (id: string) => void;
}) {
  return (
    <section
      aria-labelledby="author-annotations"
      className="space-y-3 rounded-xl border border-line bg-surface p-4 shadow-card"
    >
      <div className="space-y-1">
        <h2 id="author-annotations" className="text-base font-semibold tracking-tight text-ink">
          Inline comments on version {review.articleVersionNumber}
        </h2>
        <p className="text-xs text-muted">
          {review.reviewer ? review.reviewer.fullName : 'The reviewer'} marked these passages. Open
          comments are highlighted in the article — select one to read it there.
        </p>
      </div>
      <AnnotationSummary
        items={items}
        positions={positions}
        activeId={activeId}
        onNavigate={onNavigate}
      />
      <AnnotationList
        label="Inline comments"
        items={items}
        positions={positions}
        activeId={activeId}
        onSelect={onNavigate}
      />
    </section>
  );
}
