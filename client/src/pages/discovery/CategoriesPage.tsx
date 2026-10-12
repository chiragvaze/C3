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
import { toneFor } from '../../features/articles/tone';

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
        eyebrow="Categories"
        title="Explore categories"
        description="Follow the topics you care about and their newest articles collect in your feed."
        illustrated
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
        <div
          aria-busy="true"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4"
        >
          <span className="sr-only">Loading categories…</span>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-44 rounded-xl" />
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
        // One quiet card per topic: a tinted monogram, the name, what it
        // covers, and the follow toggle. No per-topic artwork, and no article
        // counts — the API does not provide them.
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {state.categories.map((category) => (
            <li
              key={category.id}
              className="group relative flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong sm:gap-4 sm:p-5"
            >
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-lg font-display text-xl font-medium text-ink"
                style={{
                  backgroundColor: `color-mix(in srgb, var(${toneFor(category.id)}) 22%, var(--c3-surface))`,
                }}
              >
                {category.name.charAt(0)}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="font-sans text-base leading-snug font-semibold text-ink">
                  <Link
                    to={`/categories/${encodeURIComponent(category.slug)}`}
                    className="transition-colors after:absolute after:inset-0 after:rounded-xl hover:text-accent"
                  >
                    {category.name}
                  </Link>
                </h2>
                {category.description && (
                  <p className="line-clamp-2 text-sm leading-relaxed text-muted">
                    {category.description}
                  </p>
                )}
              </div>

              <div className="relative z-10">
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
