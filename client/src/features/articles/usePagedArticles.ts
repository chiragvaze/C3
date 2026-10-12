import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '../../services/apiClient';
import type { FeedState } from './ArticleFeed';
import type { PublicArticleListResponse } from './article.types';
import { scrollBehavior } from '../../hooks/motion';

/**
 * Paged loading for the read-only article lists — Latest, Trending, Featured,
 * the personalized feed and a category.
 *
 * Those pages differ only in which endpoint they call and what they say when
 * it fails, so the fetch/abort/paginate machinery lives here once. The fetcher
 * is held in a ref rather than a dependency: callers pass an inline arrow, and
 * depending on it would refetch on every render.
 */

type Fetcher = (
  params: { page: number; limit: number },
  signal: AbortSignal,
) => Promise<PublicArticleListResponse>;

interface PagedArticles {
  state: FeedState;
  page: number;
  goToPage: (page: number) => void;
  retry: () => void;
}

export function usePagedArticles(
  fetcher: Fetcher,
  options: { pageSize: number; errorMessage: string },
): PagedArticles {
  const { pageSize, errorMessage } = options;
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<FeedState>({ status: 'loading' });

  const fetcherRef = useRef(fetcher);
  const messageRef = useRef(errorMessage);

  // Kept current in an effect rather than during render: a ref written while
  // rendering is a side effect, and React is free to render twice.
  useEffect(() => {
    fetcherRef.current = fetcher;
    messageRef.current = errorMessage;
  });

  useEffect(() => {
    const controller = new AbortController();

    fetcherRef
      .current({ page, limit: pageSize }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : messageRef.current,
        });
      });

    return () => {
      controller.abort();
    };
  }, [page, pageSize, reloadToken]);

  // Both of these set the loading state from the event handler, so the effect
  // body never triggers a cascading render.
  const goToPage = useCallback((next: number) => {
    setState({ status: 'loading' });
    setPage(next);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }, []);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setReloadToken((token) => token + 1);
  }, []);

  return { state, page, goToPage, retry };
}
