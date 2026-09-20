import { useEffect, useState } from 'react';
import * as articleApi from '../../features/articles/article.api';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleCard } from '../../features/articles/ArticleCard';
import { SearchBar } from '../../features/discovery/SearchBar';
import { SortSelect } from '../../features/discovery/SortSelect';
import { CategoryFilter } from '../../features/discovery/CategoryFilter';
import { TagFilter } from '../../features/discovery/TagFilter';
import { UserResultCard } from '../../features/discovery/UserResultCard';
import { EmptySearchState } from '../../features/discovery/EmptySearchState';
import type { PublicArticleSummary, Category, Tag } from '../../features/articles/article.types';
import type { ExploreSort } from '../../features/discovery/discovery.types';
import type { UserSearchResult } from '../../features/discovery/discovery.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

/**
 * Explore (docs/UI-UX.md §2, docs/API.md §15).
 *
 * Search, category/tag filters (AND) and sorting over published articles.
 * `q` under 2 characters is never sent — `SearchBar` withholds it — so the
 * server's `SEARCH_QUERY_INVALID` is never hit by ordinary typing.
 */

const PAGE_SIZE = 10;
const MIN_QUERY_LENGTH = 2;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: PublicArticleSummary[]; total: number }
  | { status: 'error'; message: string };

export function ExplorePage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<ExploreSort>('latest');
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [users, setUsers] = useState<UserSearchResult[]>([]);

  const effectiveQuery = query.trim().length >= MIN_QUERY_LENGTH ? query.trim() : '';

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      articleApi.fetchCategories(controller.signal),
      articleApi.fetchTags(controller.signal),
    ])
      .then(([categoryResult, tagResult]) => {
        if (controller.signal.aborted) return;
        setCategories(categoryResult.categories);
        setTags(tagResult.tags);
      })
      .catch(() => {
        // Filters are a convenience; their absence does not block browsing.
      });

    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    discoveryApi
      .fetchExplore(
        {
          ...(effectiveQuery ? { q: effectiveQuery } : {}),
          ...(category ? { category } : {}),
          ...(tag ? { tag } : {}),
          sort,
          page,
          limit: PAGE_SIZE,
        },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load Explore.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [effectiveQuery, category, tag, sort, page]);

  useEffect(() => {
    // Withholding the query below 2 characters is handled where it changes
    // (`handleQueryChange`), so this effect only ever fetches a real query.
    if (!effectiveQuery) return;

    const controller = new AbortController();
    discoveryApi
      .searchUsers(effectiveQuery, { limit: 5 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setUsers(result.users);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setUsers([]);
      });

    return () => {
      controller.abort();
    };
  }, [effectiveQuery]);

  // Any filter change restarts pagination and shows the loading state right
  // away, from the event handler rather than from inside an effect.
  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
    setState({ status: 'loading' });
    if (value.trim().length < MIN_QUERY_LENGTH) setUsers([]);
  }

  function handleCategoryChange(value: string) {
    setCategory(value);
    setPage(1);
    setState({ status: 'loading' });
  }

  function handleTagChange(value: string) {
    setTag(value);
    setPage(1);
    setState({ status: 'loading' });
  }

  function handleSortChange(value: ExploreSort) {
    setSort(value);
    setPage(1);
    setState({ status: 'loading' });
  }

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Explore</h1>
        <p className="text-sm text-slate-600">
          Search and filter published articles across the college.
        </p>
      </header>

      <div className="space-y-3">
        <SearchBar value={query} onChange={handleQueryChange} />
        <div className="flex flex-wrap gap-3">
          <SortSelect value={sort} onChange={handleSortChange} />
          <CategoryFilter
            categories={categories}
            value={category}
            onChange={handleCategoryChange}
          />
          <TagFilter tags={tags} value={tag} onChange={handleTagChange} />
        </div>
      </div>

      {users.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-700">People</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {users.map((user) => (
              <UserResultCard key={user.id} user={user} />
            ))}
          </div>
        </section>
      )}

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.articles.length === 0 && (
        <EmptySearchState query={effectiveQuery || undefined} />
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <>
          <div>
            {state.articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>

          {totalPages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((current) => current - 1);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-slate-600">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((current) => current + 1);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
