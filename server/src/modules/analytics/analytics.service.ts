import type { Types } from 'mongoose';
import type { UserDocument } from '../users/user.model.js';
import * as userRepository from '../users/user.repository.js';
import { loadInteractableArticle } from '../interactions/interaction.service.js';
import * as analyticsRepository from './analytics.repository.js';
import { toAdminAnalyticsRow, toAuthorAnalyticsRow } from './analytics.dto.js';
import type { ViewIdentity } from './viewIdentity.js';
import type {
  AdminAnalyticsResult,
  AdminOverviewDto,
  AuthorAnalyticsResult,
  RecordViewResultDto,
} from './analytics.types.js';
import type { AnalyticsListInput } from './analytics.validation.js';

/**
 * Analytics (docs/PRD.md §28, docs/API.md §7, §8, §13).
 *
 * Views must be tracked internally and never displayed publicly, so this
 * module writes exactly two things — a deduplicated event and the lifetime
 * counter — and hands the resulting figures to precisely two audiences: an
 * article's own author, and an Admin.
 */

/**
 * Record a view (docs/API.md §7, Phase 10 decisions BD-2, BD-5, BD-12).
 *
 * `loadInteractableArticle` is the Phase 8 guard: a missing article is a 404
 * and anything that is not `PUBLISHED` is refused, so a draft, a scheduled
 * article and an unpublished one accrue nothing.
 *
 * An author's view of their own article is not counted (BD-5): it would
 * inflate the one number the author is being shown. It is reported as
 * `recorded: false` rather than an error, because nothing went wrong.
 */
export async function recordArticleView(
  articleId: string,
  viewer: UserDocument | undefined,
  identity: ViewIdentity,
): Promise<RecordViewResultDto> {
  const article = await loadInteractableArticle(articleId);

  if (viewer && article.authorId.toString() === (viewer.id as string)) {
    return { recorded: false };
  }

  const created = await analyticsRepository.recordViewEvent({
    articleId: article._id,
    identityKey: identity.identityKey,
    viewerUserId: identity.viewerUserId,
    anonymousVisitorKey: identity.anonymousVisitorKey,
    now: new Date(),
  });

  // The counter moves only when the event was genuinely new, so a refresh,
  // a retry and a double-submit all leave it untouched.
  if (created) {
    await analyticsRepository.incrementViewCount(article._id);
  }

  return { recorded: created };
}

/**
 * An author's own analytics (docs/API.md §8, docs/PRD.md §6.1, §32.1,
 * decision BD-10).
 *
 * Published articles only, owner resolved from the session. Totals cover
 * every published article; the rows are paginated.
 */
export async function getAuthorAnalytics(
  user: UserDocument,
  query: AnalyticsListInput,
): Promise<AuthorAnalyticsResult> {
  const [totals, page] = await Promise.all([
    analyticsRepository.sumAuthorTotals(user._id),
    analyticsRepository.listAuthorArticles(user._id, { page: query.page, limit: query.limit }),
  ]);

  return {
    totals: {
      totalViews: totals.totalViews,
      totalLikes: totals.likeCount,
      totalComments: totals.commentCount,
      totalReposts: totals.repostCount,
      publishedArticles: totals.articleCount,
    },
    articles: page.articles.map(toAuthorAnalyticsRow),
    total: page.total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Platform overview for an Admin (docs/API.md §13, docs/PRD.md §32.3,
 * decision BD-11).
 *
 * Deliberately carries no moderation figures — reports, removal requests and
 * audit data belong to the admin/moderation phase.
 */
export async function getAdminOverview(): Promise<AdminOverviewDto> {
  const [totals, totalUsers] = await Promise.all([
    analyticsRepository.sumPlatformTotals(),
    analyticsRepository.countUsers(),
  ]);

  return {
    totalUsers,
    totalPublishedArticles: totals.articleCount,
    totalViews: totals.totalViews,
    totalLikes: totals.likeCount,
    totalComments: totals.commentCount,
    totalReposts: totals.repostCount,
  };
}

/**
 * The Admin per-article table, most-viewed first (decision BD-11).
 *
 * Authors are resolved in one batched query for the whole page rather than
 * one per row (docs/PRD.md §43, the Phase 9 BD-9 discipline).
 */
export async function getAdminArticleAnalytics(
  query: AnalyticsListInput,
): Promise<AdminAnalyticsResult> {
  const { articles, total } = await analyticsRepository.listAllArticlesByViews({
    page: query.page,
    limit: query.limit,
  });

  const authorIdByKey = new Map<string, Types.ObjectId>();
  for (const article of articles) {
    authorIdByKey.set(article.authorId.toString(), article.authorId);
  }

  const authors = await userRepository.findByIds([...authorIdByKey.values()]);
  const authorById = new Map(authors.map((author) => [author.id as string, author]));

  return {
    articles: articles.map((article) =>
      toAdminAnalyticsRow(article, authorById.get(article.authorId.toString()) ?? null),
    ),
    total,
    page: query.page,
    limit: query.limit,
  };
}
