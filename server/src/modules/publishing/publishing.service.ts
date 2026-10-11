import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findById as findUserById } from '../users/user.repository.js';
import { findCategoryById } from '../categories/category.service.js';
import * as articleRepository from '../articles/article.repository.js';
import { toAdminArticle } from '../articles/article.dto.js';
import type { ArticleDocument } from '../articles/article.model.js';
import {
  FEATURABLE_STATUSES,
  PUBLISHABLE_STATUSES,
  SCHEDULABLE_STATUSES,
  UNPUBLISHABLE_STATUSES,
  assertTransition,
} from '../articles/articleState.js';
import {
  ARTICLE_STATUSES,
  type AdminArticleDto,
  type ArticleStatus,
} from '../articles/article.types.js';
import { recordAudit } from '../audit/audit.service.js';
import { hasPublishingPermission } from '../users/permissions.js';
import type { AuditAction } from '../audit/auditLog.model.js';
import type {
  AdminArticleListInput,
  PublishableListInput,
  PublishingListInput,
  ScheduleArticleInput,
  SetFeaturedInput,
} from './publishing.validation.js';
import { invalidateDiscoveryCache } from '../discovery/discovery.cache.js';
import { syncArticleImageReferences } from '../media/media.service.js';

/**
 * Publishing business rules (docs/PRD.md §22, docs/USER-FLOWS.md §12, §13).
 *
 * Every transition here is applied by a single conditional update in the
 * repository, with the acceptable source statuses inside the filter. The checks
 * in this file exist to produce a precise error message; the update is what
 * actually guarantees the invariant, so a state that changes underneath a
 * request makes the write match nothing rather than apply wrongly.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

async function loadArticle(articleId: string): Promise<ArticleDocument> {
  const article = await articleRepository.findArticleById(articleId);
  if (!article) throw ApiError.notFound('Article not found.');
  return article;
}

/** Lost a compare-and-swap: the article moved while the request was in flight. */
function raceLost(): ApiError {
  return new ApiError(
    409,
    ERROR_CODES.ARTICLE_INVALID_STATE,
    'This article changed while your request was being processed. Reload and try again.',
  );
}

/**
 * The per-article half of publishing authorization (docs/SECURITY.md §6.3).
 *
 * The route has already required publishing permission; it is checked again
 * here so no caller of this service can skip it. A reviewer with the grant
 * may not publish, schedule or cancel the schedule of their *own* article —
 * the same conflict-of-interest rule that stops them featuring it. An
 * administrator's existing authority is unchanged.
 */
function assertMayPublish(actor: UserDocument, article: ArticleDocument): void {
  if (!hasPublishingPermission(actor)) {
    throw ApiError.forbidden('You do not have permission to perform this action.');
  }
  if (actor.role !== 'ADMIN' && article.authorId.equals(actor._id)) {
    throw ApiError.forbidden('You cannot publish or schedule your own article.');
  }
}

/** `ADMIN` or `REVIEWER` — recorded on every publishing audit entry. */
function actorRole(actor: UserDocument): 'ADMIN' | 'REVIEWER' {
  return actor.role === 'ADMIN' ? 'ADMIN' : 'REVIEWER';
}

async function buildAdminArticle(article: ArticleDocument): Promise<AdminArticleDto> {
  const [author, category] = await Promise.all([
    findUserById(article.authorId.toString()),
    article.categoryId ? findCategoryById(article.categoryId) : Promise.resolve(null),
  ]);

  return toAdminArticle(article, category, author);
}

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

/**
 * Publish immediately (docs/USER-FLOWS.md §12).
 *
 * Accepts `APPROVED` (publish now) and `SCHEDULED` (publish early). Nothing
 * else: "Only approved articles can be scheduled/published"
 * (docs/USER-FLOWS.md §25 invariant 6) has no exception — not for an
 * administrator, and not for a reviewer with publishing permission.
 */
export async function publishArticle(
  actor: UserDocument,
  articleId: string,
): Promise<AdminArticleDto> {
  const article = await loadArticle(articleId);
  const from = article.status as ArticleStatus;
  assertMayPublish(actor, article);

  if (from === 'PUBLISHED') {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_ALREADY_PUBLISHED,
      'This article is already published.',
    );
  }

  if (!PUBLISHABLE_STATUSES.includes(from)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_NOT_APPROVED,
      'Only an approved or scheduled article can be published.',
    );
  }

  assertTransition(from, 'PUBLISHED');

  const now = new Date();
  const updated = await articleRepository.publishArticle({
    articleId: article._id,
    fromStatuses: PUBLISHABLE_STATUSES,
    now,
  });

  if (!updated) throw raceLost();
  await syncArticleImageReferences(updated);
  await invalidateDiscoveryCache('article published');

  await recordAudit({
    actorId: actor._id,
    action: 'ARTICLE_PUBLISHED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: {
      previousStatus: from,
      wasScheduled: from === 'SCHEDULED',
      scheduledAt: article.publication?.scheduledAt?.toISOString() ?? null,
      // `ADMIN`, or `REVIEWER` acting under an explicit publishing grant.
      publishedBy: actorRole(actor),
    },
  });

  logger.info(
    `Article ${articleId} published by ${actorRole(actor).toLowerCase()} ${actor.id as string} (${from} → PUBLISHED).`,
  );
  return buildAdminArticle(updated);
}

/**
 * May the scheduler still carry out a schedule this account created?
 * (docs/SECURITY.md §6.3 — scheduled publications and revocation.)
 *
 * - An administrator's schedule: yes, exactly as before this rule existed.
 * - A reviewer's schedule: only while they still hold publishing permission —
 *   revoking the grant, the reviewer role or the account itself ends it.
 * - An account that no longer exists: no — nobody's authority remains.
 */
function scheduleStillAuthorized(scheduler: UserDocument | null): boolean {
  if (!scheduler) return false;
  return scheduler.role === 'ADMIN' || hasPublishingPermission(scheduler);
}

/** What one scheduler attempt did with a due article. */
export type DueArticleOutcome = 'published' | 'skipped' | 'cancelled';

/**
 * Publish one due article on behalf of the scheduler (docs/ARCHITECTURE.md §10).
 *
 * - `published`: this call published it.
 * - `skipped`: not an error — the article was rescheduled, cancelled or
 *   already published by another tick or server instance between the query
 *   and the write.
 * - `cancelled`: the account that scheduled it no longer has publishing
 *   authority, so instead of publishing, the schedule was cancelled and the
 *   article returned to `APPROVED` for an administrator to decide again.
 *
 * Authority is checked immediately before the write, and the write is bound to
 * the same `scheduledBy`, so the decision applies to exactly the schedule that
 * was checked.
 *
 * The audit actor is the account that scheduled the publication — their
 * decision is what the job is carrying out (or declining to) — with metadata
 * recording that the scheduler performed it. No synthetic system account is
 * invented.
 */
export async function publishDueArticle(
  article: ArticleDocument,
  now: Date,
): Promise<DueArticleOutcome> {
  const scheduledAt = article.publication?.scheduledAt ?? null;
  const scheduledBy = article.publication?.scheduledBy ?? null;

  // A legacy schedule with no recorded owner keeps its previous behaviour
  // (publish, with a logged warning below); every API path records one.
  if (scheduledBy) {
    const scheduler = await findUserById(scheduledBy.toString());
    if (!scheduleStillAuthorized(scheduler)) {
      return holdUnauthorizedSchedule(article, scheduledBy, scheduledAt);
    }
  }

  const updated = await articleRepository.publishDueScheduled({
    articleId: article._id,
    scheduledBy,
    now,
  });

  if (!updated) return 'skipped';
  await syncArticleImageReferences(updated);
  await invalidateDiscoveryCache('scheduled article published');

  if (scheduledBy) {
    await recordAudit({
      actorId: scheduledBy,
      action: 'ARTICLE_PUBLISHED',
      targetType: 'ARTICLE',
      targetId: article._id,
      metadata: {
        previousStatus: 'SCHEDULED',
        wasScheduled: true,
        scheduledAt: scheduledAt?.toISOString() ?? null,
        publishedBy: 'SCHEDULER',
      },
    });
  } else {
    // Nothing recorded who scheduled it, which should not happen for an
    // article scheduled through the API. Rather than fabricate an actor, note
    // it in the log — the publication itself still stands.
    logger.warn(
      `Scheduled article ${article.id as string} had no publication.scheduledBy; audit record skipped.`,
    );
  }

  logger.info(`Article ${article.id as string} published by the scheduler.`);
  return 'published';
}

/** The scheduler's refusal: cancel, never publish, and say so in the audit log. */
async function holdUnauthorizedSchedule(
  article: ArticleDocument,
  scheduledBy: Types.ObjectId,
  scheduledAt: Date | null,
): Promise<DueArticleOutcome> {
  const cancelled = await articleRepository.cancelSchedule({
    articleId: article._id,
    scheduledBy,
  });
  if (!cancelled) return 'skipped';

  await recordAudit({
    actorId: scheduledBy,
    action: 'ARTICLE_SCHEDULE_CANCELLED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: {
      cancelledScheduledAt: scheduledAt?.toISOString() ?? null,
      cancelledByRole: 'SCHEDULER',
      reason: 'PUBLISHING_PERMISSION_NOT_HELD',
      scheduledBy: scheduledBy.toString(),
    },
  });

  logger.warn(
    `Scheduled publication of article ${article.id as string} not carried out: ${scheduledBy.toString()} no longer has publishing permission. Returned to APPROVED.`,
  );
  return 'cancelled';
}

/** Why a set of schedules is being withdrawn (recorded on each audit entry). */
export type ScheduleWithdrawalReason =
  'PUBLISHING_PERMISSION_REVOKED' | 'REVIEWER_ROLE_REVOKED' | 'ACCOUNT_ARCHIVED';

/**
 * Withdraw every pending schedule an account created, because an
 * administrator has just removed that account's publishing authority
 * (docs/SECURITY.md §6.3).
 *
 * Each article returns to `APPROVED` with its schedule cleared — nothing is
 * deleted, nothing already published changes — and gets its own
 * `ARTICLE_SCHEDULE_CANCELLED` audit entry naming the administrator and the
 * reason. A schedule an administrator has since taken over, or one that has
 * just published, matches nothing and is left as it is. Safe to repeat.
 *
 * Returns the ids of the articles whose schedules this call withdrew.
 */
export async function withdrawSchedulesCreatedBy(
  admin: UserDocument,
  schedulerId: Types.ObjectId,
  reason: ScheduleWithdrawalReason,
): Promise<string[]> {
  const scheduled = await articleRepository.findScheduledBy(schedulerId);
  const withdrawn: string[] = [];

  for (const article of scheduled) {
    const cancelled = await articleRepository.cancelSchedule({
      articleId: article._id,
      scheduledBy: schedulerId,
    });
    if (!cancelled) continue;

    await recordAudit({
      actorId: admin._id,
      action: 'ARTICLE_SCHEDULE_CANCELLED',
      targetType: 'ARTICLE',
      targetId: article._id,
      metadata: {
        cancelledScheduledAt: article.publication?.scheduledAt?.toISOString() ?? null,
        cancelledByRole: 'ADMIN',
        reason,
        scheduledBy: schedulerId.toString(),
      },
    });
    withdrawn.push(article.id as string);
  }

  if (withdrawn.length > 0) {
    logger.info(
      `Admin ${admin.id as string}: withdrew ${String(withdrawn.length)} scheduled publication(s) created by ${schedulerId.toString()} (${reason}).`,
    );
  }
  return withdrawn;
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

/**
 * Schedule or reschedule a publication (docs/PRD.md §22).
 *
 * A past time is refused rather than treated as "publish now": the two are
 * different decisions, and accepting one for the other would publish content
 * an administrator believed was still pending.
 */
export async function scheduleArticle(
  actor: UserDocument,
  articleId: string,
  input: ScheduleArticleInput,
): Promise<AdminArticleDto> {
  const article = await loadArticle(articleId);
  const from = article.status as ArticleStatus;
  assertMayPublish(actor, article);

  if (!SCHEDULABLE_STATUSES.includes(from)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_NOT_APPROVED,
      'Only an approved article can be scheduled for publication.',
    );
  }

  const now = new Date();
  const scheduledAt = new Date(input.scheduledAt);
  const horizon = new Date(now.getTime() + env.PUBLISH_MAX_SCHEDULE_DAYS * MS_PER_DAY);

  if (scheduledAt <= now) {
    throw new ApiError(
      400,
      ERROR_CODES.SCHEDULE_TIME_INVALID,
      'Choose a publication time in the future. To publish straight away, use Publish now.',
    );
  }

  if (scheduledAt > horizon) {
    throw new ApiError(
      400,
      ERROR_CODES.SCHEDULE_TIME_INVALID,
      `A publication can be scheduled at most ${String(env.PUBLISH_MAX_SCHEDULE_DAYS)} days ahead.`,
    );
  }

  // Rescheduling stays SCHEDULED, which the state machine does not model as an
  // edge; only a genuine status change is asserted.
  if (from !== 'SCHEDULED') assertTransition(from, 'SCHEDULED');

  const previousScheduledAt = article.publication?.scheduledAt ?? null;

  const updated = await articleRepository.scheduleArticle({
    articleId: article._id,
    fromStatuses: SCHEDULABLE_STATUSES,
    scheduledAt,
    scheduledBy: actor._id,
  });

  if (!updated) throw raceLost();

  await recordAudit({
    actorId: actor._id,
    action: 'ARTICLE_SCHEDULED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: {
      scheduledAt: scheduledAt.toISOString(),
      previousScheduledAt: previousScheduledAt?.toISOString() ?? null,
      previousStatus: from,
      scheduledByRole: actorRole(actor),
    },
  });

  logger.info(
    `Article ${articleId} scheduled for ${scheduledAt.toISOString()} by ${actorRole(actor).toLowerCase()} ${actor.id as string}.`,
  );
  return buildAdminArticle(updated);
}

/**
 * Cancel a scheduled publication (docs/PRD.md §22).
 *
 * The article returns to `APPROVED` and its schedule is cleared, so it can be
 * scheduled again or published directly without re-entering review.
 */
export async function cancelSchedule(
  actor: UserDocument,
  articleId: string,
): Promise<AdminArticleDto> {
  const article = await loadArticle(articleId);
  const from = article.status as ArticleStatus;
  assertMayPublish(actor, article);

  if (from !== 'SCHEDULED') {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_NOT_SCHEDULED,
      'This article does not have a scheduled publication to cancel.',
    );
  }

  assertTransition(from, 'APPROVED');

  const cancelledScheduledAt = article.publication?.scheduledAt ?? null;

  const updated = await articleRepository.cancelSchedule({ articleId: article._id });

  if (!updated) throw raceLost();

  await recordAudit({
    actorId: actor._id,
    action: 'ARTICLE_SCHEDULE_CANCELLED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: {
      cancelledScheduledAt: cancelledScheduledAt?.toISOString() ?? null,
      cancelledByRole: actorRole(actor),
    },
  });

  logger.info(
    `Scheduled publication cancelled for article ${articleId} by ${actorRole(actor).toLowerCase()} ${actor.id as string}.`,
  );
  return buildAdminArticle(updated);
}

// ---------------------------------------------------------------------------
// Unpublish
// ---------------------------------------------------------------------------

/**
 * Unpublish a published article (docs/PRD.md §6.4).
 *
 * Nothing is deleted: the record, its versions, its slug and its original
 * publication date all survive, because published work is part of the college
 * archive (docs/DATABASE.md §1, docs/PRD.md §29).
 */
export async function unpublishArticle(
  admin: UserDocument,
  articleId: string,
): Promise<AdminArticleDto> {
  const article = await loadArticle(articleId);
  const from = article.status as ArticleStatus;

  if (!UNPUBLISHABLE_STATUSES.includes(from)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_NOT_PUBLISHED,
      'Only a published article can be unpublished.',
    );
  }

  assertTransition(from, 'UNPUBLISHED');

  const now = new Date();
  const updated = await articleRepository.unpublishArticle({ articleId: article._id, now });

  if (!updated) throw raceLost();
  await invalidateDiscoveryCache('article unpublished');

  await recordAudit({
    actorId: admin._id,
    action: 'ARTICLE_UNPUBLISHED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: { publishedAt: article.publication?.publishedAt?.toISOString() ?? null },
  });

  logger.info(`Article ${articleId} unpublished by admin ${admin.id as string}.`);
  return buildAdminArticle(updated);
}

// ---------------------------------------------------------------------------
// Featured
// ---------------------------------------------------------------------------

const FEATURED_AUDIT_ACTION = {
  nominate: 'ARTICLE_FEATURE_NOMINATED',
  feature: 'ARTICLE_FEATURED',
  unfeature: 'ARTICLE_UNFEATURED',
} as const satisfies Record<string, AuditAction>;

/**
 * The featured decision (docs/PRD.md §21, docs/USER-FLOWS.md §13).
 *
 * One documented endpoint serves both steps of the workflow, and the caller's
 * role decides which step it is:
 *
 *   REVIEWER + featured:true  → nominate; `isFeatured` is untouched
 *   REVIEWER + featured:false → refused; withdrawing is not a reviewer's call
 *   ADMIN    + featured:true  → feature, approving any pending nomination
 *   ADMIN    + featured:false → unfeature
 *
 * A reviewer can never set `isFeatured`, and a nomination never features an
 * article on its own — "Admin final approval" is the whole point of the
 * documented workflow.
 */
export async function setFeatured(
  user: UserDocument,
  articleId: string,
  input: SetFeaturedInput,
): Promise<AdminArticleDto> {
  const article = await loadArticle(articleId);
  const from = article.status as ArticleStatus;
  const isAdmin = user.role === 'ADMIN';

  if (!FEATURABLE_STATUSES.includes(from)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'Only an approved article can be nominated or featured.',
    );
  }

  if (article.authorId.toString() === (user.id as string)) {
    throw ApiError.forbidden('You cannot nominate or feature your own article.');
  }

  const now = new Date();

  if (!isAdmin) {
    // Reviewer path: nomination only.
    if (!input.featured) {
      throw ApiError.forbidden(
        'A reviewer can nominate an article for Featured, but only an administrator can change its featured status.',
      );
    }

    const nominated = await articleRepository.nominateFeatured({
      articleId: article._id,
      reviewerId: user._id,
      statuses: FEATURABLE_STATUSES,
      now,
    });

    if (!nominated) throw raceLost();

    await recordAudit({
      actorId: user._id,
      action: FEATURED_AUDIT_ACTION.nominate,
      targetType: 'ARTICLE',
      targetId: article._id,
      metadata: { articleStatus: from },
    });

    logger.info(`Article ${articleId} nominated for Featured by reviewer ${user.id as string}.`);
    return buildAdminArticle(nominated);
  }

  const nominatedBy = article.featured?.nominatedBy?.toString() ?? null;

  const updated = await articleRepository.setFeatured({
    articleId: article._id,
    adminId: user._id,
    featured: input.featured,
    statuses: FEATURABLE_STATUSES,
    now,
  });

  if (!updated) throw raceLost();
  await invalidateDiscoveryCache(input.featured ? 'article featured' : 'article unfeatured');

  await recordAudit({
    actorId: user._id,
    action: input.featured ? FEATURED_AUDIT_ACTION.feature : FEATURED_AUDIT_ACTION.unfeature,
    targetType: 'ARTICLE',
    targetId: article._id,
    // Always a populated object: Mongoose drops an empty one on a Mixed path,
    // which would leave the record with no metadata at all.
    metadata: { nominatedBy, articleStatus: from },
  });

  logger.info(
    `Article ${articleId} ${input.featured ? 'featured' : 'unfeatured'} by admin ${user.id as string}.`,
  );
  return buildAdminArticle(updated);
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

function parseStatusFilter(raw: string | undefined): ArticleStatus | undefined {
  if (raw === undefined) return undefined;

  const candidate = raw.toUpperCase();
  if (!(ARTICLE_STATUSES as readonly string[]).includes(candidate)) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      status: 'Unknown article status.',
    });
  }

  return candidate as ArticleStatus;
}

export interface AdminArticleListResult {
  articles: AdminArticleDto[];
  total: number;
  page: number;
  limit: number;
}

/**
 * The administrator's publishing queue (docs/UI-UX.md §9).
 *
 * Minimal on purpose: an optional status filter and pagination. Search,
 * sorting and the rest of article management belong to the admin phase.
 */
export async function listAdminArticles(
  query: AdminArticleListInput,
): Promise<AdminArticleListResult> {
  const status = parseStatusFilter(query.status);

  const { articles, total } = await articleRepository.listForAdmin({
    ...(status ? { status } : {}),
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await Promise.all(articles.map(buildAdminArticle)),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Approved or scheduled articles, for a reviewer with publishing permission
 * (docs/SECURITY.md §6.3). The same rows an administrator's queue shows for
 * those two statuses — titles, authors and schedules, never a body — so the
 * grant reveals nothing beyond what it lets the reviewer act on.
 */
export async function listPublishable(
  query: PublishableListInput,
): Promise<AdminArticleListResult> {
  const { articles, total } = await articleRepository.listForAdmin({
    status: query.status,
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await Promise.all(articles.map(buildAdminArticle)),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/** Articles a reviewer has nominated and an administrator has not yet judged. */
export async function listPendingNominations(
  query: PublishingListInput,
): Promise<AdminArticleListResult> {
  const { articles, total } = await articleRepository.listPendingNominations({
    page: query.page,
    limit: query.limit,
  });

  return {
    articles: await Promise.all(articles.map(buildAdminArticle)),
    total,
    page: query.page,
    limit: query.limit,
  };
}
