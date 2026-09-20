import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as categoryFollowApi from '../../features/categories/categoryFollow.api';
import { FollowCategoryButton } from '../../features/categories/FollowCategoryButton';
import { useAuth } from '../../features/auth/useAuth';
import type { Category } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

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
  }, []);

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

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Categories</h1>
        <p className="text-sm text-slate-600">
          Follow the categories you care about to personalize your feed.
        </p>
      </header>

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading categories…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.categories.map((category) => (
            <div
              key={category.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
            >
              <Link
                to={`/categories/${encodeURIComponent(category.slug)}`}
                className="min-w-0 flex-1 font-medium text-slate-900 hover:underline"
              >
                {category.name}
              </Link>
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
          ))}
        </div>
      )}
    </div>
  );
}
