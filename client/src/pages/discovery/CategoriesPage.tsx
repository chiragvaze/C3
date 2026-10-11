import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as categoryFollowApi from '../../features/categories/categoryFollow.api';
import { FollowCategoryButton } from '../../features/categories/FollowCategoryButton';
import { useAuth } from '../../features/auth/useAuth';
import type { Category } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Alert } from '../../components/ui/Alert';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Icon } from '../../components/ui/Icon';

/** Categories grid, with follow buttons (docs/UI-UX.md §2, docs/API.md §10). */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; categories: Category[] }
  | { status: 'error'; message: string };

export function CategoriesPage() {
  const { status: authStatus } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [followed, setFollowed] = useState<Set<string> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    articleApi
      .fetchCategories(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', categories: result.categories });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load categories.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  useEffect(() => {
    // Nothing to fetch until a session is confirmed; the render below treats
    // any non-authenticated status as "not following anything yet".
    if (authStatus !== 'authenticated') return;

    const controller = new AbortController();
    categoryFollowApi
      .fetchFollowedCategories(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setFollowed(new Set(result.categories.map((category) => category.id)));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFollowed(new Set());
      });

    return () => {
      controller.abort();
    };
  }, [authStatus]);

  const followedCount = followed?.size ?? 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Discover"
        title="Categories"
        description="Follow the categories you care about and their newest articles collect in your feed."
        {...(authStatus === 'authenticated' && followedCount > 0
          ? {
              actions: (
                <Link
                  to="/feed"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
                >
                  Following {followedCount}
                  <Icon name="arrowRight" className="h-3.5 w-3.5" />
                </Link>
              ),
            }
          : {})}
      />

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <span className="sr-only">Loading categories…</span>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-[4.5rem] rounded-xl" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load categories"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.categories.length === 0 && (
        <EmptyState
          icon="layers"
          title="No categories yet"
          description="Categories are set up by the administrators. Once they exist, they appear here to follow and browse."
        />
      )}

      {state.status === 'ready' && state.categories.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.categories.map((category) => (
            <li
              key={category.id}
              className="group flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 shadow-card transition-[transform,border-color,box-shadow] duration-200 ease-out-quint hover:-translate-y-0.5 hover:border-line-strong hover:shadow-raised"
            >
              <div className="min-w-0">
                <Link
                  to={`/categories/${encodeURIComponent(category.slug)}`}
                  className="block truncate font-medium text-ink transition-colors hover:text-accent"
                >
                  {category.name}
                </Link>
                {category.description && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted">{category.description}</p>
                )}
              </div>

              <FollowCategoryButton
                categoryId={category.id}
                following={
                  authStatus === 'authenticated' && followed ? followed.has(category.id) : null
                }
                onRequireSignIn={() => {
                  void navigate('/login', { state: { from: '/categories' } });
                }}
                onError={setActionError}
                onChange={(following) => {
                  setFollowed((current) => {
                    const next = new Set(current ?? []);
                    if (following) next.add(category.id);
                    else next.delete(category.id);
                    return next;
                  });
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
