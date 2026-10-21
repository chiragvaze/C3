import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleFeed, type FeedState } from '../../features/articles/ArticleFeed';
import type { Category } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { buttonClass } from '../../components/ui/buttonStyles';
import { scrollBehavior } from '../../hooks/motion';

/**
 * One category's articles (docs/UI-UX.md §2).
 *
 * Reuses `GET /api/explore?category=` rather than a dedicated endpoint —
 * there is no separate category-listing API (Phase 9 resolved item). The
 * heading uses the category's real name, looked up from the categories list,
 * rather than a slug with its hyphens removed.
 */

const PAGE_SIZE = 10;

export function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState(1);
  const [state, setState] = useState<FeedState | { status: 'missing' }>({ status: 'loading' });
  const [category, setCategory] = useState<Category | null>(null);

  useEffect(() => {
    if (!slug) return;

    const controller = new AbortController();

    articleApi
      .fetchCategories(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setCategory(result.categories.find((item) => item.slug === slug) ?? null);
      })
      .catch(() => {
        // The name is a nicety; the slug still identifies the page.
      });

    return () => {
      controller.abort();
    };
  }, [slug]);

  useEffect(() => {
    if (!slug) return;

    const controller = new AbortController();

    discoveryApi
      .fetchExplore({ category: slug, page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiRequestError && error.code === 'CATEGORY_NOT_FOUND') {
          setState({ status: 'missing' });
          return;
        }
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load this category.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [slug, page]);

  if (!slug) return null;

  const title = category?.name ?? slug.replace(/-/g, ' ');

  if (state.status === 'missing') {
    return (
      <div className="mx-auto max-w-3xl space-y-8">
        <PageHeader title="Category not found" />
        <EmptyState
          icon="layers"
          title="That category does not exist"
          description="It may have been renamed or removed. Browse the full list to find what you are after."
          action={
            <Link to="/categories" className={buttonClass({ variant: 'primary', size: 'sm' })}>
              All categories
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow={
          <Link to="/categories" className="hit-area hover:text-ink">
            Categories
          </Link>
        }
        title={title}
        {...(category?.description ? { description: category.description } : {})}
      />

      <ArticleFeed
        state={state}
        label={`Articles in ${title}`}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          onChange: (next) => {
            setState({ status: 'loading' });
            setPage(next);
            window.scrollTo({ top: 0, behavior: scrollBehavior() });
          },
        }}
        empty={
          <EmptyState
            icon="bookOpen"
            title={`Nothing published in ${title} yet`}
            description="Articles appear here once they are published in this category."
            action={
              <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                Explore other categories
              </Link>
            }
          />
        }
      />
    </div>
  );
}
