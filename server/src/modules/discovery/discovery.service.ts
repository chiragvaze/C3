import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import type { UserDocument } from '../users/user.model.js';
import * as categoryService from '../categories/category.service.js';
import * as categoryFollowRepository from '../categories/categoryFollow.repository.js';
import { findTagBySlug } from '../tags/tag.service.js';
import * as articleRepository from '../articles/article.repository.js';
import { buildPublicSummaries, type PublicArticleListResult } from '../articles/article.service.js';
import * as discoveryRepository from './discovery.repository.js';
import { cachedDiscoveryList } from './discovery.cache.js';
import type {
  ExploreQueryInput,
  FeaturedQueryInput,
  FeedQueryInput,
  TrendingQueryInput,
} from './discovery.validation.js';

/**
 * Discovery (docs/API.md §15, docs/DEVELOPMENT-PLAN.md Phase 9).
 *
 * Every function here only *reads* `articles.engagement.*` and publication
 * state written by earlier phases — nothing in this module writes a counter
 * (Phase 9 scope boundary).
 */

/** Resolve `?category=` to an id, or throw when the slug is unknown. */
async function resolveCategoryFilter(slug: string | undefined) {
  if (!slug) return undefined;

  const category = await categoryService.findCategoryBySlug(slug);
  if (!category) {
    throw new ApiError(404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Category not found.');
  }

  return category._id;
}

/**
 * Resolve `?tag=` to an id.
 *
 * An unknown tag slug yields an empty result set rather than an error
 * (Phase 9 resolved item) — a sentinel id that matches no article.
 */
async function resolveTagFilter(slug: string | undefined) {
  if (!slug) return undefined;

  const tag = await findTagBySlug(slug);
  if (!tag) {
    return NO_MATCH_SENTINEL;
  }

  return tag._id;
}

// A syntactically valid ObjectId that cannot belong to any real document,
// used so an unknown tag slug narrows the query to zero rows instead of
// requiring a separate "no results" code path.
const NO_MATCH_SENTINEL = new Types.ObjectId('000000000000000000000000');

/**
 * Explore: search, category/tag filters, sorting (docs/API.md §15).
 *
 * Browsing is cached (`discovery.cache.ts`); a text search is not — every
 * distinct search string would be its own rarely reused entry.
 */
export function explore(
  query: ExploreQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  if (query.q && query.q.length > 0) return loadExplore(query, viewer);

  return cachedDiscoveryList(
    'explore',
    {
      category: query.category,
      tag: query.tag,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    viewer,
    (cacheViewer) => loadExplore(query, cacheViewer),
  );
}

async function loadExplore(
  query: ExploreQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  const [categoryId, tagId] = await Promise.all([
    resolveCategoryFilter(query.category),
    resolveTagFilter(query.tag),
  ]);

  const searchFilter =
    query.q && query.q.length > 0
      ? discoveryRepository.buildSearchFilter(
          await discoveryRepository.resolveSearchMatches(query.q),
        )
      : undefined;

  const { articles, total } = await discoveryRepository.exploreArticles({
    ...(categoryId ? { categoryId } : {}),
    ...(tagId ? { tagId } : {}),
    ...(searchFilter ? { searchFilter } : {}),
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/** Public Featured browsing (docs/PRD.md §21). Cached (`discovery.cache.ts`). */
export function listFeatured(
  query: FeaturedQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  return cachedDiscoveryList(
    'featured',
    { page: query.page, limit: query.limit },
    viewer,
    (cacheViewer) => loadFeatured(query, cacheViewer),
  );
}

async function loadFeatured(
  query: FeaturedQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  const { articles, total } = await discoveryRepository.listFeaturedArticles({
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Trending (docs/ARCHITECTURE.md §13, Phase 9 decisions BD-2/BD-4).
 *
 * `now` is captured once here and threaded through the aggregation so a
 * single call is internally consistent. Cached (`discovery.cache.ts`).
 */
export function listTrending(
  query: TrendingQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  return cachedDiscoveryList(
    'trending',
    { page: query.page, limit: query.limit },
    viewer,
    (cacheViewer) => loadTrending(query, cacheViewer),
  );
}

async function loadTrending(
  query: TrendingQueryInput,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  const now = new Date();

  const { ids, total } = await discoveryRepository.findTrendingArticleIds({
    now,
    page: query.page,
    limit: query.limit,
  });

  // Re-fetches full documents in the aggregation's order and re-asserts
  // PUBLISHED a second time (`article.repository.ts:findPublishedByIds`).
  const articles = await articleRepository.findPublishedByIds(ids);

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * The personalized feed (docs/PRD.md §14, Phase 9 decision BD-7).
 *
 * Followed-category articles, newest first; a user following nothing falls
 * back to Latest. `HomePage` is untouched — this is `/feed` only.
 */
export async function getFeed(
  user: UserDocument,
  query: FeedQueryInput,
): Promise<PublicArticleListResult> {
  const followedCategoryIds = await categoryFollowRepository.listFollowedCategoryIds(user._id);

  const { articles, total } =
    followedCategoryIds.length > 0
      ? await discoveryRepository.listPublishedByCategories(followedCategoryIds, {
          page: query.page,
          limit: query.limit,
        })
      : await articleRepository.listPublished({ page: query.page, limit: query.limit });

  return {
    articles: await buildPublicSummaries(articles, user),
    total,
    page: query.page,
    limit: query.limit,
  };
}
