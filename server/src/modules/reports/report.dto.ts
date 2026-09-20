import type { UserDocument } from '../users/user.model.js';
import type { ArticleDocument } from '../articles/article.model.js';
import type { CommentDocument } from '../comments/comment.model.js';
import type {
  ReportDocument,
  ReportReason,
  ReportStatus,
  ReportTargetType,
} from './report.model.js';

/**
 * The admin reports queue (docs/API.md §11, docs/PRD.md §26, §32.3, Phase 11).
 *
 * Built field by field like every other admin DTO (docs/CODING-RULES.md §8):
 * the reporter's public identity only — never their email — and a small
 * summary of the reported content, never the full raw record.
 */

export interface ReportReporterDto {
  id: string;
  fullName: string;
  username: string;
}

export type ReportTargetSummaryDto =
  | { type: 'ARTICLE'; id: string; title: string; slug: string; status: string }
  | { type: 'COMMENT'; id: string; content: string; deleted: boolean; articleId: string }
  | null;

export interface ReportAdminDto {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  status: ReportStatus;
  adminAction: string | null;
  reporter: ReportReporterDto | null;
  target: ReportTargetSummaryDto;
  createdAt: string;
  resolvedAt: string | null;
}

function toReporterDto(user: UserDocument | null): ReportReporterDto | null {
  if (!user) return null;
  return {
    id: user.id as string,
    fullName: user.profile.fullName,
    username: user.profile.username,
  };
}

export function toReportAdminDto(
  report: ReportDocument,
  reporter: UserDocument | null,
  target: ArticleDocument | CommentDocument | null,
): ReportAdminDto {
  let targetSummary: ReportTargetSummaryDto = null;

  if (target && report.targetType === 'ARTICLE') {
    const article = target as ArticleDocument;
    targetSummary = {
      type: 'ARTICLE',
      id: article.id as string,
      title: article.title,
      slug: article.slug,
      status: article.status,
    };
  } else if (target && report.targetType === 'COMMENT') {
    const comment = target as CommentDocument;
    targetSummary = {
      type: 'COMMENT',
      id: comment.id as string,
      content: comment.content,
      deleted: comment.deleted,
      articleId: comment.articleId.toString(),
    };
  }

  return {
    id: report.id as string,
    targetType: report.targetType,
    targetId: report.targetId.toString(),
    reason: report.reason,
    status: report.status,
    adminAction: report.adminAction ?? null,
    reporter: toReporterDto(reporter),
    target: targetSummary,
    createdAt: (report.createdAt as Date).toISOString(),
    resolvedAt: report.resolvedAt ? (report.resolvedAt as Date).toISOString() : null,
  };
}
