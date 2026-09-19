import type { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import * as commentRepository from '../comments/comment.repository.js';
import { loadInteractableArticle } from '../interactions/interaction.service.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { ReportModel, type ReportReason, type ReportTargetType } from './report.model.js';
import type { CreateReportInput } from './report.validation.js';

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
