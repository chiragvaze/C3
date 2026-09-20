import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findByIds as findUsersByIds } from '../users/user.repository.js';
import * as commentRepository from '../comments/comment.repository.js';
import * as articleRepository from '../articles/article.repository.js';
import { loadInteractableArticle } from '../interactions/interaction.service.js';
import { recordAudit } from '../audit/audit.service.js';
import { ERROR_CODES } from '../../types/api.types.js';
import {
  ReportModel,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from './report.model.js';
import * as reportRepository from './report.repository.js';
import { toReportAdminDto, type ReportAdminDto } from './report.dto.js';
import type {
  CreateReportInput,
  ListReportsInput,
  ResolveReportInput,
} from './report.validation.js';

/**
 * Reporting (docs/PRD.md §26, docs/USER-FLOWS.md §20, docs/API.md §6, §11).
 *
 * This phase only files reports. The admin queue, resolution and every
 * moderation action belong to the moderation phase.
 */

export interface ReportResultDto {
  /** Always `OPEN` — a freshly filed report has no outcome yet. */
  status: 'OPEN';
  /** False when an open report from this reporter already existed. */
  created: boolean;
}

/**
 * Collapse any duplicate `OPEN` reports for one reporter/target down to one.
 *
 * `fileReport` below is a find-or-insert with no unique index to arbitrate a
 * race (Phase 8 decision A10 forbids one), so two concurrent submissions can
 * each find nothing and both insert. This is the convergence step that makes
 * the end state correct anyway: keep the oldest surviving report — the one
 * whichever reporter action landed first — and remove any extras.
 *
 * Every call to `fileReport` runs this immediately after its own write, so
 * whichever of the two racing calls commits *second* is guaranteed to run
 * this query after both inserts exist, and will observe and collapse both.
 * The other call's cleanup either runs first and sees only its own document
 * (a harmless no-op) or is unnecessary because the later call already
 * converged the pair — either way the reporter is left with exactly one
 * `OPEN` report, never two.
 */
async function collapseDuplicateOpenReports(filter: {
  reporterId: Types.ObjectId;
  targetType: ReportTargetType;
  targetId: Types.ObjectId;
}): Promise<void> {
  const openReports = await ReportModel.find({ ...filter, status: 'OPEN' })
    .sort({ createdAt: 1, _id: 1 })
    .select('_id')
    .lean()
    .exec();

  if (openReports.length <= 1) return;

  const [, ...duplicates] = openReports;
  await ReportModel.deleteMany({ _id: { $in: duplicates.map((report) => report._id) } }).exec();
}

/**
 * File a report, at most one open at a time per reporter and target.
 *
 * A repeat submission is idempotent rather than an error: the reporter has
 * already been heard, and a second identical row would only add noise to the
 * moderation queue. Once an earlier report has been resolved its status is no
 * longer `OPEN`, so the same target can be reported again (Phase 8 decision
 * A10).
 *
 * Uses an atomic upsert rather than a separate find-then-create, so a single
 * request can never itself produce a duplicate. Two *concurrent* requests can
 * still each observe no match and both insert — there is deliberately no
 * unique index to prevent that (decision A10) — so `collapseDuplicateOpenReports`
 * always runs afterward to converge any such race to exactly one record.
 */
async function fileReport(params: {
  reporter: UserDocument;
  targetType: ReportTargetType;
  targetId: Types.ObjectId;
  ownerId: Types.ObjectId;
  reason: ReportReason;
}): Promise<ReportResultDto> {
  if (params.ownerId.toString() === (params.reporter.id as string)) {
    throw ApiError.forbidden('You cannot report your own content.');
  }

  const filter = {
    reporterId: params.reporter._id,
    targetType: params.targetType,
    targetId: params.targetId,
    status: 'OPEN' as const,
  };

  const result = await ReportModel.findOneAndUpdate(
    filter,
    {
      // Only applied on insert, so a matched existing report keeps its
      // original reason rather than being overwritten by the repeat.
      $setOnInsert: { ...filter, reason: params.reason },
    },
    { upsert: true, new: true, includeResultMetadata: true },
  ).exec();

  const created = Boolean(result.lastErrorObject?.upserted);

  await collapseDuplicateOpenReports(filter);

  if (created) {
    // The reason is recorded on the report itself; it is not logged, so the
    // log carries no judgement about a named user's content.
    logger.info(
      `${params.targetType} ${params.targetId.toString()} reported by user ${params.reporter.id as string}.`,
    );
  }

  return { status: 'OPEN', created };
}

/** Report a published article (docs/PRD.md §26). */
export async function reportArticle(
  reporter: UserDocument,
  articleId: string,
  input: CreateReportInput,
): Promise<ReportResultDto> {
  const article = await loadInteractableArticle(articleId);

  return fileReport({
    reporter,
    targetType: 'ARTICLE',
    targetId: article._id,
    ownerId: article.authorId,
    reason: input.reason,
  });
}

/** Report a comment (docs/API.md §6). */
export async function reportComment(
  reporter: UserDocument,
  commentId: string,
  input: CreateReportInput,
): Promise<ReportResultDto> {
  const comment = await commentRepository.findCommentById(commentId);

  if (!comment) {
    throw new ApiError(404, ERROR_CODES.COMMENT_NOT_FOUND, 'Comment not found.');
  }

  if (comment.deleted) {
    throw new ApiError(409, ERROR_CODES.COMMENT_DELETED, 'This comment has already been removed.');
  }

  // The discussion must still be publicly readable for a report to be
  // actionable.
  await loadInteractableArticle(comment.articleId.toString());

  return fileReport({
    reporter,
    targetType: 'COMMENT',
    targetId: comment._id,
    ownerId: comment.authorId,
    reason: input.reason,
  });
}

// ---------------------------------------------------------------------------
// Phase 11 — admin moderation queue
// ---------------------------------------------------------------------------

export interface ReportListResult {
  reports: ReportAdminDto[];
  total: number;
  page: number;
  limit: number;
}

/**
 * The admin reports queue (docs/API.md §11, docs/PRD.md §32.3).
 *
 * Reporters and reported content are resolved in two batches — one query per
 * kind rather than one per row (docs/PRD.md §43).
 */
export async function listReportsForAdmin(query: ListReportsInput): Promise<ReportListResult> {
  const { reports, total } = await reportRepository.listReports(query);

  const reporterIds = [...new Set(reports.map((report) => report.reporterId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );
  const articleIds = reports
    .filter((report) => report.targetType === 'ARTICLE')
    .map((report) => report.targetId);
  const commentIds = reports
    .filter((report) => report.targetType === 'COMMENT')
    .map((report) => report.targetId);

  const [reporters, articles, comments] = await Promise.all([
    findUsersByIds(reporterIds),
    articleRepository.findArticlesByIds(articleIds),
    commentRepository.findCommentsByIds(commentIds),
  ]);

  const reporterMap = new Map(reporters.map((user) => [user.id as string, user]));
  const articleMap = new Map(articles.map((article) => [article.id as string, article]));
  const commentMap = new Map(comments.map((comment) => [comment.id as string, comment]));

  return {
    reports: reports.map((report) => {
      const reporter = reporterMap.get(report.reporterId.toString()) ?? null;
      const target =
        report.targetType === 'ARTICLE'
          ? (articleMap.get(report.targetId.toString()) ?? null)
          : (commentMap.get(report.targetId.toString()) ?? null);

      return toReportAdminDto(report, reporter, target);
    }),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Resolve a report (docs/PRD.md §25, §26, Phase 11 binding rule).
 *
 * `DELETE_CONTENT` and `WARN` are refused for an `ARTICLE` report: PRD.md §25
 * ties both actions to comment moderation specifically, and an article is
 * instead handled through `POST /api/articles/:id/unpublish` or the
 * removal-request workflow, both of which already exist. Bundling either as a
 * silent side effect of resolving a report would be a second, undocumented
 * path to the same outcome.
 */
export async function resolveReport(
  admin: UserDocument,
  reportId: string,
  input: ResolveReportInput,
): Promise<ReportAdminDto> {
  const report = await reportRepository.findReportById(reportId);

  if (!report) {
    throw new ApiError(404, ERROR_CODES.REPORT_NOT_FOUND, 'Report not found.');
  }

  if (report.status !== 'OPEN') {
    throw new ApiError(
      409,
      ERROR_CODES.REPORT_ALREADY_RESOLVED,
      'This report has already been resolved.',
    );
  }

  if (input.action !== 'DISMISS' && report.targetType !== 'COMMENT') {
    throw new ApiError(
      400,
      ERROR_CODES.REPORT_ACTION_UNSUPPORTED,
      'Use unpublish or a removal request to act on a reported article.',
    );
  }

  const now = new Date();
  let warnedUserId: Types.ObjectId | null = null;

  if (input.action === 'DELETE_CONTENT') {
    const deleted = await commentRepository.moderatorSoftDeleteComment(report.targetId, now);
    if (deleted) {
      await articleRepository.incrementEngagement(deleted.articleId, 'commentCount', -1);
    }
  } else if (input.action === 'WARN') {
    const comment = await commentRepository.findCommentById(report.targetId.toString());
    warnedUserId = comment?.authorId ?? null;
  }

  const nextStatus: ReportStatus = input.action === 'DISMISS' ? 'DISMISSED' : 'ACTION_TAKEN';

  const resolved = await reportRepository.resolveReport({
    reportId: report._id,
    status: nextStatus,
    adminAction: input.action,
    resolvedBy: admin._id,
    now,
  });

  if (!resolved) {
    // Another admin resolved it in between the read above and this write.
    throw new ApiError(
      409,
      ERROR_CODES.REPORT_ALREADY_RESOLVED,
      'This report has already been resolved.',
    );
  }

  await recordAudit({
    actorId: admin._id,
    action: nextStatus === 'DISMISSED' ? 'REPORT_DISMISSED' : 'REPORT_ACTION_TAKEN',
    targetType: 'REPORT',
    targetId: report._id,
    metadata: {
      reportedType: report.targetType,
      reportedId: report.targetId.toString(),
      resolution: input.action,
    },
  });

  if (warnedUserId) {
    await recordAudit({
      actorId: admin._id,
      action: 'USER_WARNED',
      targetType: 'USER',
      targetId: warnedUserId,
      metadata: { reportId: report.id as string, commentId: report.targetId.toString() },
    });
  }

  logger.info(`Report ${reportId} resolved (${input.action}) by admin ${admin.id as string}.`);

  const [reporter, target] = await Promise.all([
    findUsersByIds([resolved.reporterId]).then((users) => users[0] ?? null),
    resolved.targetType === 'ARTICLE'
      ? articleRepository.findArticleById(resolved.targetId.toString())
      : commentRepository.findCommentById(resolved.targetId.toString()),
  ]);

  return toReportAdminDto(resolved, reporter, target);
}
