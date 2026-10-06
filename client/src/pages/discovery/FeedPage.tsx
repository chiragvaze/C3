import { Link } from 'react-router-dom';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleFeed } from '../../features/articles/ArticleFeed';
import { usePagedArticles } from '../../features/articles/usePagedArticles';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { buttonClass } from '../../components/ui/buttonStyles';

/**
 * The personalized feed (docs/PRD.md §14, Phase 9 decision BD-7).
 *
 * Followed-category articles, newest first; falls back to Latest when the
 * reader follows nothing. `HomePage` is unaffected — this lives at `/feed`.
 */

const PAGE_SIZE = 10;

export function FeedPage() {
  const { state, page, goToPage, retry } = usePagedArticles(
    (params, signal) => discoveryApi.fetchFeed(params, signal),
    { pageSize: PAGE_SIZE, errorMessage: 'Could not load your feed.' },
  );

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="For you"
        title="My feed"
        description="Newest articles from the categories you follow."
        actions={
          <Link to="/categories" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            Manage categories
          </Link>
        }
      />

      <ArticleFeed
        state={state}
        label="Your feed"
        onRetry={retry}
        pagination={{ page, pageSize: PAGE_SIZE, onChange: goToPage }}
        empty={
          <EmptyState
            icon="home"
            title="Your feed is empty"
            description="Follow a few categories and their newest articles will collect here. Until then, Explore is the fastest way to find something to read."
            action={
              <>
                <Link to="/categories" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                  Follow categories
                </Link>
                <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                  Explore
                </Link>
              </>
            }
          />
        }
      />
    </div>
  );
}
