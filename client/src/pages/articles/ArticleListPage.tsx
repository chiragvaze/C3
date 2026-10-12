import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import { ArticleFeed, type FeedState } from '../../features/articles/ArticleFeed';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { buttonClass } from '../../components/ui/buttonStyles';
import { scrollBehavior } from '../../hooks/motion';

/**
 * The public article list (docs/API.md §3).
 *
 * Latest published articles, paginated. Deliberately not Explore: there is no
 * search, no filtering and no sorting here.
 */

const PAGE_SIZE = 10;

export function ArticleListPage() {
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<FeedState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    articleApi
      .fetchPublishedArticles({ page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load published articles.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [page, reloadToken]);

  // The loading state is set where the reader acts, not inside the effect.
  const goToPage = useCallback((next: number) => {
    setState({ status: 'loading' });
    setPage(next);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setReloadToken((token) => token + 1);
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="The archive"
        title="Articles"
        description="Published writing from across the college, newest first."
      />

      <ArticleFeed
        state={state}
        label="Published articles"
        onRetry={retry}
        pagination={{ page, pageSize: PAGE_SIZE, onChange: goToPage }}
        empty={
          <EmptyState
            icon="bookOpen"
            title="No articles published yet"
            description="Published work appears here once it has been reviewed and released."
            action={
              <Link to="/write" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                Write an article
              </Link>
            }
          />
        }
      />
    </div>
  );
}
