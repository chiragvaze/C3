import { Types } from 'mongoose';
import { redisKey } from '../../config/redis.js';
import { bumpCacheGeneration, cacheGeneration, readThrough } from '../../utils/cache.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { buildViewerStateMap } from '../interactions/interaction.service.js';
import type { PublicArticleListResult } from '../articles/article.service.js';

/**
 * Cache for the public discovery lists — trending, featured, explore
 * (docs/SCALABILITY.md §Phase 2).
 *
 * What is stored is the *anonymous* page: every summary with `viewer: null`.
 * A signed-in caller gets that shared page plus their own like/bookmark/repost
 * state, read fresh from MongoDB on every request, so nothing personal is ever
 * written under a shared key and no caller can see another's state.
 *
 * Freshness:
 * - publication changes (publish, scheduled publish, unpublish, removal,
 *   featured on/off) and author archival invalidate every discovery entry at
 *   once via `invalidateDiscoveryCache`;
 * - engagement counts (likes, comments, reposts, views) are not invalidated —
 *   they change constantly — and may lag by at most the TTL.
 */

/** Short on purpose: engagement counts in a cached page lag by at most this. */
export const DISCOVERY_CACHE_TTL_SECONDS = 30;

/**
 * Only the first pages are cached. They take almost all the traffic, and a
 * bound keeps someone paging to 1,000,000 from filling Redis with one-off
 * entries. Deeper pages always come straight from MongoDB.
 */
export const MAX_CACHED_PAGE = 5;

const generationKey = (): string => redisKey('cache', 'discovery', 'gen');

export type DiscoveryEndpoint = 'trending' | 'featured' | 'explore';

/** Every parameter that shapes the response, in a fixed order, values escaped. */
function cacheKey(
  generation: string,
  endpoint: DiscoveryEndpoint,
  params: Record<string, string | number | undefined>,
): string {
  const query = Object.keys(params)
    .sort()
    .map((name) => `${name}=${encodeURIComponent(String(params[name] ?? ''))}`)
    .join('&');
  return redisKey('cache', 'discovery', `g${generation}`, endpoint, query);
}

/** Put the caller's own interaction state onto a shared anonymous page. */
async function withViewerState(
  page: PublicArticleListResult,
  viewer: UserDocument | undefined,
): Promise<PublicArticleListResult> {
  if (!viewer) return page;

  const ids = page.articles.map((article) => new Types.ObjectId(article.id));
  const viewerMap = await buildViewerStateMap(viewer, ids);

  return {
    ...page,
    articles: page.articles.map((article) => ({
      ...article,
      viewer: viewerMap?.get(article.id) ?? null,
    })),
  };
}

/**
 * Serve a discovery list through the cache when it is safe to.
 *
 * `load(viewer)` is the uncached implementation. It is called with no viewer
 * to fill the cache, and with the real viewer whenever the cache is skipped —
 * Redis unavailable, or a page beyond `MAX_CACHED_PAGE` — which is exactly the
 * pre-cache behaviour.
 */
export async function cachedDiscoveryList(
  endpoint: DiscoveryEndpoint,
  params: Record<string, string | number | undefined> & { page: number },
  viewer: UserDocument | undefined,
  load: (viewer: UserDocument | undefined) => Promise<PublicArticleListResult>,
): Promise<PublicArticleListResult> {
  const generation =
    params.page <= MAX_CACHED_PAGE ? await cacheGeneration(generationKey()) : undefined;
  if (generation === undefined) return load(viewer);

  const anonymous = await readThrough(
    cacheKey(generation, endpoint, params),
    DISCOVERY_CACHE_TTL_SECONDS,
    () => load(undefined),
  );

  return withViewerState(anonymous, viewer);
}

/**
 * Drop every cached discovery list. Called after any write that changes which
 * articles are public, their featured state, or how their author is shown.
 * Never throws: the write it follows has already succeeded in MongoDB.
 */
export async function invalidateDiscoveryCache(reason: string): Promise<void> {
  const reached = await bumpCacheGeneration(generationKey());
  if (reached) logger.debug(`Discovery cache invalidated (${reason}).`);
}
