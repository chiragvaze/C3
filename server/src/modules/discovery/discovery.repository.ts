import { type Types, type PipelineStage } from 'mongoose';
import { ArticleModel, type ArticleDocument } from '../articles/article.model.js';
import { PUBLIC_STATUS } from '../articles/articleState.js';
import { UserModel } from '../users/user.model.js';
import { CategoryModel } from '../categories/category.model.js';
import { TagModel } from '../tags/tag.model.js';
import { containsPattern } from '../../utils/searchQuery.js';
import {
  MS_PER_DAY,
  TRENDING_COMMENT_WEIGHT,
  TRENDING_LIKE_WEIGHT,
  TRENDING_REPOST_WEIGHT,
  TRENDING_VIEW_WEIGHT,
  TRENDING_WINDOW_DAYS,
} from './discovery.constants.js';
import type { ExploreSort } from './discovery.types.js';

/**
 * Discovery reads (docs/API.md §15, Phase 9 decision BD-10).
 *
 * Every filter here re-asserts `status: 'PUBLISHED'` as a literal, exactly
 * like `articles/article.repository.ts:listPublished`, so no combination of
 * search, filter or sort parameters can surface a draft or an unpublished
 * article (docs/USER-FLOWS.md §25 invariant 1).
 */

export interface PaginationOptions {
  page: number;
  limit: number;
}

interface LeanId {
  _id: Types.ObjectId;
}

export interface SearchMatchIds {
  titleArticleIds: Types.ObjectId[];
  authorIds: Types.ObjectId[];
  categoryIds: Types.ObjectId[];
  tagIds: Types.ObjectId[];
}

/**
 * Resolve every id `q` matches, across all documented search targets
 * (`PRD.md` §11): article title, author full name, username, category name,
 * tag name. College email is never a target (docs/SECURITY.md §19).
 *
 * Title uses the text index declared on `articles.title` (Phase 9 decision
 * BD-3) via its own query — kept separate from the combined `$or` below
 * because MongoDB disallows `$text` inside an `$or` on a sorted query.
 * Author/category/tag matching uses an explicit, fully escaped regular
 * expression rather than `$text`, so partial names still match
 * (docs/SECURITY.md §16).
 */
async function findTitleMatches(q: string): Promise<LeanId[]> {
  try {
    return (await ArticleModel.find({ status: PUBLIC_STATUS, $text: { $search: q } })
      .select('_id')
      .lean()
      .exec()) as unknown as LeanId[];
  } catch {
    // A query with no tokenizable words (pure punctuation, for instance)
    // means no title can match, not a server error.
    return [];
  }
}

export async function resolveSearchMatches(q: string): Promise<SearchMatchIds> {
  const pattern = containsPattern(q);

  const [titleArticles, authors, categories, tags] = await Promise.all([
    findTitleMatches(q),
    UserModel.find({
      $or: [{ 'profile.fullName': pattern }, { 'profile.username': pattern }],
    })
      .select('_id')
      .lean()
      .exec(),
    CategoryModel.find({ name: pattern }).select('_id').lean().exec(),
    TagModel.find({ name: pattern }).select('_id').lean().exec(),
  ]);

  return {
    titleArticleIds: titleArticles.map((doc) => doc._id),
    authorIds: (authors as unknown as LeanId[]).map((doc) => doc._id),
    categoryIds: (categories as unknown as LeanId[]).map((doc) => doc._id),
    tagIds: (tags as unknown as LeanId[]).map((doc) => doc._id),
  };
}

/**
 * Turn resolved search matches into a query fragment.
 *
 * When nothing matched anywhere, this returns a sentinel that matches no
 * document rather than an empty `$or`, which MongoDB rejects outright.
 */
export function buildSearchFilter(matches: SearchMatchIds): Record<string, unknown> {
  const or: Record<string, unknown>[] = [];

  if (matches.titleArticleIds.length > 0) or.push({ _id: { $in: matches.titleArticleIds } });
  if (matches.authorIds.length > 0) or.push({ authorId: { $in: matches.authorIds } });
  if (matches.categoryIds.length > 0) or.push({ categoryId: { $in: matches.categoryIds } });
  if (matches.tagIds.length > 0) or.push({ tagIds: { $in: matches.tagIds } });

  if (or.length === 0) return { _id: { $in: [] } };

  return { $or: or };
}

const EXPLORE_SORT_SPECS: Record<ExploreSort, Record<string, 1 | -1>> = {
  latest: { 'publication.publishedAt': -1, _id: -1 },
  popular: { 'engagement.likeCount': -1, _id: -1 },
  discussed: { 'engagement.commentCount': -1, _id: -1 },
};

export interface ExploreQueryOptions extends PaginationOptions {
  categoryId?: Types.ObjectId;
  tagId?: Types.ObjectId;
  /** From `buildSearchFilter`; omitted entirely when `q` was not supplied. */
  searchFilter?: Record<string, unknown>;
  sort: ExploreSort;
}

/**
 * Explore (docs/API.md §15, Phase 9 decisions BD-3/BD-6).
 *
 * `categoryId`, `tagId` and `searchFilter` combine with implicit AND — each
 * is a distinct top-level key in one filter object, never nested inside a
 * caller-controlled structure (docs/SECURITY.md §16).
 */
export async function exploreArticles(
  options: ExploreQueryOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter: Record<string, unknown> = { status: PUBLIC_STATUS };
  if (options.categoryId) filter['categoryId'] = options.categoryId;
  if (options.tagId) filter['tagIds'] = options.tagId;
  if (options.searchFilter) Object.assign(filter, options.searchFilter);

  const sortSpec = EXPLORE_SORT_SPECS[options.sort];

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort(sortSpec)
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/** Public Featured browsing (docs/PRD.md §21, deferred from Phases 7/8). */
export async function listFeaturedArticles(
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { status: PUBLIC_STATUS, 'featured.isFeatured': true };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'featured.featuredAt': -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/** Published articles from a set of categories, for the personalized feed. */
export async function listPublishedByCategories(
  categoryIds: Types.ObjectId[],
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { status: PUBLIC_STATUS, categoryId: { $in: categoryIds } };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'publication.publishedAt': -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/**
 * Trending article ids, ranked by the documented formula (docs/ARCHITECTURE.md
 * §13, Phase 9 decisions BD-2/BD-4, Phase 10 decision BD-8):
 *
 *   score = (totalViews + likes + 2*comments + 3*reposts) / (1 + ageInDays)
 *
 * Views are the *lifetime* `viewStats.totalViews`, not a count of events
 * inside the window: raw events expire after 90 days (Phase 10 decision
 * BD-7), so ranking on them would make yesterday's ordering depend on when
 * the retention job last ran. The counter is stable and never decremented.
 *
 * `now` is a parameter rather than `$$NOW`, so a fixed instant produces a
 * reproducible ranking in tests and across repeated calls. Only ids are
 * returned; the caller re-fetches full documents (`article.repository.ts:
 * findPublishedByIds`), which is what keeps this pipeline free of any DTO
 * concern and re-applies the `PUBLISHED` guarantee a second time.
 */
export async function findTrendingArticleIds(params: {
  now: Date;
  page: number;
  limit: number;
}): Promise<{ ids: Types.ObjectId[]; total: number }> {
  const windowStart = new Date(params.now.getTime() - TRENDING_WINDOW_DAYS * MS_PER_DAY);

  const pipeline: PipelineStage[] = [
    { $match: { status: PUBLIC_STATUS, 'publication.publishedAt': { $gte: windowStart } } },
    {
      $addFields: {
        trendingScore: {
          $divide: [
            {
              $add: [
                {
                  $multiply: [
                    TRENDING_VIEW_WEIGHT,
                    // An article published before Phase 10 has no `viewStats`
                    // sub-document at all; missing reads as zero rather than
                    // poisoning the whole score with null.
                    { $ifNull: ['$viewStats.totalViews', 0] },
                  ],
                },
                { $multiply: [TRENDING_LIKE_WEIGHT, '$engagement.likeCount'] },
                { $multiply: [TRENDING_COMMENT_WEIGHT, '$engagement.commentCount'] },
                { $multiply: [TRENDING_REPOST_WEIGHT, '$engagement.repostCount'] },
              ],
            },
            {
              $add: [
                1,
                {
                  $divide: [{ $subtract: [params.now, '$publication.publishedAt'] }, MS_PER_DAY],
                },
              ],
            },
          ],
        },
      },
    },
    { $sort: { trendingScore: -1, _id: -1 } },
    {
      $facet: {
        data: [
          { $skip: (params.page - 1) * params.limit },
          { $limit: params.limit },
          { $project: { _id: 1 } },
        ],
        totalCount: [{ $count: 'count' }],
      },
    },
  ];

  const [result] = (await ArticleModel.aggregate(pipeline).exec()) as {
    data: LeanId[];
    totalCount: { count: number }[];
  }[];

  return {
    ids: (result?.data ?? []).map((doc) => doc._id),
    total: result?.totalCount[0]?.count ?? 0,
  };
}
