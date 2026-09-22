import { EmptyState } from '../../components/ui/EmptyState';
import { Button } from '../../components/ui/Button';

/** Shown when a search/filter combination matches nothing (docs/UI-UX.md §12). */
interface EmptySearchStateProps {
  query?: string;
  /** Present when at least one filter is narrowing the results. */
  onClearFilters?: () => void;
}

export function EmptySearchState({ query, onClearFilters }: EmptySearchStateProps) {
  return (
    <EmptyState
      icon="search"
      title={query ? `No results for “${query}”` : 'Nothing matches these filters'}
      description={
        query
          ? 'Check the spelling, try a broader term, or clear the category and tag filters.'
          : 'Try widening your search — fewer filters usually helps.'
      }
      {...(onClearFilters
        ? {
            action: (
              <Button variant="secondary" size="sm" icon="close" onClick={onClearFilters}>
                Clear filters
              </Button>
            ),
          }
        : {})}
    />
  );
}
