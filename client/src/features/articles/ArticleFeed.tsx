import type { ReactNode } from 'react';
import { ArticleCard } from './ArticleCard';
import type { PublicArticleSummary } from './article.types';
import { ArticleFeedSkeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';

/**
 * One renderer for every list of published articles — Latest, Explore,
 * Trending, Featured, the personalized feed, a category and a profile.
 *
 * Before this, each page hand-rolled its own loading line, empty box and
 * pagination row, which is exactly how four screens end up looking like four
 * products (docs/UI-UX.md §12).
 */

export type FeedState =
  | { status: 'loading' }
  | { status: 'ready'; articles: PublicArticleSummary[]; total: number }
  | { status: 'error'; message: string };

interface ArticleFeedProps {
  state: FeedState;
  /** Rendered when the request succeeded and returned nothing. */
  empty: ReactNode;
  /** Names the list for assistive technology when there is no visible heading. */
  label?: string;
  onRetry?: () => void;
  pagination?: {
    page: number;
    pageSize: number;
    onChange: (page: number) => void;
  };
  skeletonRows?: number;
}

export function ArticleFeed({
  state,
  empty,
  label,
  onRetry,
  pagination,
  skeletonRows = 4,
}: ArticleFeedProps) {
  if (state.status === 'loading') {
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading articles…</span>
        <ArticleFeedSkeleton rows={skeletonRows} />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <ErrorState
        title="Could not load articles"
        message={state.message}
        {...(onRetry ? { onRetry } : {})}
      />
    );
  }

  if (state.articles.length === 0) return <>{empty}</>;

  const totalPages = pagination ? Math.ceil(state.total / pagination.pageSize) : 0;

  return (
    <div className="space-y-6">
      <div aria-label={label} className="animate-fade-in divide-y divide-line">
        {state.articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>

      {pagination && (
        <Pagination page={pagination.page} totalPages={totalPages} onChange={pagination.onChange} />
      )}
    </div>
  );
}
