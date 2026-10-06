import { Link } from 'react-router-dom';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleFeed } from '../../features/articles/ArticleFeed';
import { usePagedArticles } from '../../features/articles/usePagedArticles';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { buttonClass } from '../../components/ui/buttonStyles';

/**
 * Trending (docs/ARCHITECTURE.md §13, Phase 9 decisions BD-2/BD-4).
 *
 * Deterministic ranking over the last 14 days of published articles. No
 * search, filter or sort controls — trending is its own fixed ranking.
 */

const PAGE_SIZE = 10;

export function TrendingPage() {
  const { state, page, goToPage, retry } = usePagedArticles(
    (params, signal) => discoveryApi.fetchTrending(params, signal),
    { pageSize: PAGE_SIZE, errorMessage: 'Could not load Trending.' },
  );

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="Last 14 days"
        title="Trending"
        description="The most read and discussed articles published in the last 14 days."
      />

      <ArticleFeed
        state={state}
        label="Trending articles"
        onRetry={retry}
        pagination={{ page, pageSize: PAGE_SIZE, onChange: goToPage }}
        empty={
          <EmptyState
            icon="trending"
            title="Nothing is trending yet"
            description="Trending ranks articles published in the last two weeks by how much readers engage with them. It fills up as people read and respond."
            action={
              <Link to="/articles" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                Browse latest articles
              </Link>
            }
          />
        }
      />
    </div>
  );
}
