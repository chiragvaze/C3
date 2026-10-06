import { Button } from './Button';
import { Icon } from './Icon';

/**
 * Prev/next paging, shared by every paginated list.
 *
 * The server paginates by `page`/`limit` everywhere (docs/API.md §15), so a
 * single prev/next control matches every endpoint without inventing page
 * numbers the API does not return.
 */
interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  /** Describes what is being paged, e.g. "Articles pagination". */
  label?: string;
}

export function Pagination({ page, totalPages, onChange, label = 'Pagination' }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label={label}
      className="flex items-center justify-between gap-3 border-t border-line pt-4"
    >
      <Button
        variant="secondary"
        size="sm"
        icon="chevronLeft"
        disabled={page <= 1}
        onClick={() => {
          onChange(page - 1);
        }}
      >
        Previous
      </Button>

      <p className="text-xs text-muted" aria-live="polite">
        Page <span className="font-medium text-ink tabular-nums">{page}</span> of{' '}
        <span className="tabular-nums">{totalPages}</span>
      </p>

      <Button
        variant="secondary"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => {
          onChange(page + 1);
        }}
      >
        Next
        <Icon name="chevronRight" className="h-3.5 w-3.5" />
      </Button>
    </nav>
  );
}
