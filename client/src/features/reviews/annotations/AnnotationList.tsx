import type { ReactNode } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import type { AnnotationPosition } from './annotationHighlights';
import { STATUS_COPY, errorTypeLabel, statusOf, type AnnotationItem } from './annotationItems';

/**
 * The annotation panel shared by the reviewer and author views: a summary,
 * previous/next navigation, and one entry per passage-specific comment.
 * General (overall) feedback is shown elsewhere and never mixed in here.
 */

interface SummaryProps {
  items: AnnotationItem[];
  positions: Map<string, AnnotationPosition>;
  activeId: string | null;
  onNavigate: (id: string) => void;
}

/** "3 comments · 2 open · 1 passage changed" plus previous/next. */
export function AnnotationSummary({ items, positions, activeId, onNavigate }: SummaryProps) {
  const anchored = items.filter((item) => statusOf(positions, item.id) === 'anchored');
  const changed = items.filter((item) => statusOf(positions, item.id) === 'outdated').length;
  const unlocated = items.filter((item) => statusOf(positions, item.id) === 'ambiguous').length;

  const current = anchored.findIndex((item) => item.id === activeId);
  const step = (direction: 1 | -1) => {
    if (anchored.length === 0) return;
    const next =
      current === -1
        ? direction === 1
          ? 0
          : anchored.length - 1
        : (current + direction + anchored.length) % anchored.length;
    onNavigate((anchored[next] as AnnotationItem).id);
  };

  const parts = [
    `${String(items.length)} ${items.length === 1 ? 'comment' : 'comments'}`,
    `${String(anchored.length)} open`,
    ...(changed > 0 ? [`${String(changed)} passage${changed === 1 ? '' : 's'} changed`] : []),
    ...(unlocated > 0 ? [`${String(unlocated)} not located`] : []),
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted" aria-live="polite">
        {parts.join(' · ')}
      </p>
      {anchored.length > 0 && (
        <div className="flex items-center gap-1" role="group" aria-label="Annotation navigation">
          <Button
            variant="ghost"
            size="sm"
            icon="chevronLeft"
            aria-label="Previous annotation"
            onClick={() => {
              step(-1);
            }}
          >
            Prev
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="chevronRight"
            aria-label="Next annotation"
            onClick={() => {
              step(1);
            }}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

interface ListProps {
  items: AnnotationItem[];
  positions: Map<string, AnnotationPosition>;
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Extra controls per item (edit/delete for a reviewer's own drafts). */
  renderActions?: (item: AnnotationItem) => ReactNode;
  /** Field errors from the server, keyed by item id. */
  errors?: Record<string, string>;
  label: string;
}

export function AnnotationList({
  items,
  positions,
  activeId,
  onSelect,
  renderActions,
  errors = {},
  label,
}: ListProps) {
  return (
    <ol className="space-y-2" aria-label={label}>
      {items.map((item) => {
        const status = statusOf(positions, item.id);
        const copy = status ? STATUS_COPY[status] : null;
        const active = item.id === activeId;
        return (
          <li
            key={item.id}
            className={`rounded-lg border p-2.5 text-xs transition-colors ${
              active ? 'border-highlight bg-highlight-soft' : 'border-line bg-subtle'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`annotation-marker annotation-marker-${item.tone}`}
              >
                {item.number}
              </span>
              <span className="font-medium text-ink">{errorTypeLabel(item.errorType)}</span>
              {copy && (
                <Badge tone={copy.tone} className="ml-auto">
                  {copy.label}
                </Badge>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onSelect(item.id);
              }}
              disabled={status !== 'anchored'}
              aria-label={`Annotation ${String(item.number)}: show the passage in the article`}
              className="mt-1.5 block w-full rounded text-left text-muted enabled:cursor-pointer enabled:hover:text-ink disabled:cursor-default"
            >
              “
              {item.selectedText.length > 140
                ? `${item.selectedText.slice(0, 140)}…`
                : item.selectedText}
              ”
            </button>
            <p className="mt-1 whitespace-pre-line text-ink">{item.comment}</p>
            {copy && status !== 'anchored' && <p className="mt-1 text-faint">{copy.hint}</p>}
            {errors[item.id] && (
              <p className="mt-1 font-medium text-danger" role="alert">
                {errors[item.id]}
              </p>
            )}
            {renderActions && (
              <div className="mt-1.5 flex flex-wrap gap-3">{renderActions(item)}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
