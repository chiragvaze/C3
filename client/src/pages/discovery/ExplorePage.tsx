import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleFeed, type FeedState } from '../../features/articles/ArticleFeed';
import { SearchBar } from '../../features/discovery/SearchBar';
import { SortSelect } from '../../features/discovery/SortSelect';
import { CategoryFilter } from '../../features/discovery/CategoryFilter';
import { TagFilter } from '../../features/discovery/TagFilter';
import { UserResultCard } from '../../features/discovery/UserResultCard';
import { EmptySearchState } from '../../features/discovery/EmptySearchState';
import type { Category, Tag } from '../../features/articles/article.types';
import type { ExploreSort, UserSearchResult } from '../../features/discovery/discovery.types';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { scrollBehavior } from '../../hooks/motion';

/**
 * Explore (docs/UI-UX.md §2, docs/API.md §15).
 *
 * Search, category/tag filters (AND) and sorting over published articles.
 * The initial query, category and tag are read from the URL, so tag links
 * (`/explore?tag=rust`) and the command palette's "search all" land on a
 * filtered page.
 * `q` under 2 characters is never sent — `SearchBar` withholds it — so the
 * server's `SEARCH_QUERY_INVALID` is never hit by ordinary typing.
 */

const PAGE_SIZE = 10;
const MIN_QUERY_LENGTH = 2;

export function ExplorePage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [category, setCategory] = useState(() => searchParams.get('category') ?? '');
  const [tag, setTag] = useState(() => searchParams.get('tag') ?? '');
  const [sort, setSort] = useState<ExploreSort>('latest');
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [state, setState] = useState<FeedState>({ status: 'loading' });
  const [users, setUsers] = useState<UserSearchResult[]>([]);

  const effectiveQuery = query.trim().length >= MIN_QUERY_LENGTH ? query.trim() : '';
  const hasFilters = Boolean(category || tag || effectiveQuery);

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
      .searchUsers(effectiveQuery, { limit: 4 }, controller.signal)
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

  const clearFilters = useCallback(() => {
    setQuery('');
    setCategory('');
    setTag('');
    setSort('latest');
    setPage(1);
    setUsers([]);
    setState({ status: 'loading' });
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        eyebrow="Explore"
        title="Discover ideas from your community."
        description="Search and browse technical articles, tutorials and insights written by students and faculty."
        illustrated
      />

      {/* Filters stay in reach under the masthead while the results scroll —
          from `sm` up; on a phone they would cover too much of the results. */}
      <div className="space-y-3 border-b border-line pb-4 sm:sticky sm:top-16 sm:z-20 sm:bg-canvas sm:pt-3">
        <SearchBar value={query} onChange={handleQueryChange} />

        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <SortSelect value={sort} onChange={handleSortChange} />
          <CategoryFilter
            categories={categories}
            value={category}
            onChange={handleCategoryChange}
          />
          <TagFilter tags={tags} value={tag} onChange={handleTagChange} />

          {hasFilters && (
            <Button variant="ghost" size="sm" icon="close" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {users.length > 0 && (
        <section aria-labelledby="people-heading" className="space-y-3">
          <h2 id="people-heading" className="text-sm font-semibold text-ink">
            People
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {users.map((user) => (
              <UserResultCard key={user.id} user={user} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="results-heading" className="space-y-3">
        <h2 id="results-heading" className="sr-only">
          Articles
        </h2>

        <ArticleFeed
          state={state}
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
            <EmptySearchState
              {...(effectiveQuery ? { query: effectiveQuery } : {})}
              {...(hasFilters ? { onClearFilters: clearFilters } : {})}
            />
          }
        />
      </section>
    </div>
  );
}
