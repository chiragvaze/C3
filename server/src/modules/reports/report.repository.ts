import { Types } from 'mongoose';
import {
  ReportModel,
  type ReportDocument,
  type ReportStatus,
  type ReportTargetType,
} from './report.model.js';

/** Persistence for the admin reports queue (Phase 11). */

export function toObjectId(value: string): Types.ObjectId | null {
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
}

export function findReportById(reportId: string): Promise<ReportDocument | null> {
  const id = toObjectId(reportId);
  if (!id) return Promise.resolve(null);
  return ReportModel.findById(id).exec();
}

export interface ListReportsOptions {
  status?: ReportStatus;
  targetType?: ReportTargetType;
  page: number;
  limit: number;
}

/** Newest first, matching `docs/DATABASE.md` §16's `status+createdAt desc` index. */
export async function listReports(
  options: ListReportsOptions,
): Promise<{ reports: ReportDocument[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (options.status) filter['status'] = options.status;
  if (options.targetType) filter['targetType'] = options.targetType;

  const [reports, total] = await Promise.all([
    ReportModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ReportModel.countDocuments(filter).exec(),
  ]);

  return { reports, total };
}

/**
 * Resolve a report, atomically.
 *
 * `status: 'OPEN'` is part of the filter, so two admins racing to resolve the
 * same report cannot both succeed — the second's update matches nothing and
 * the service reports the conflict rather than silently overwriting the first
 * admin's decision.
 */
export function resolveReport(params: {
  reportId: Types.ObjectId;
  status: ReportStatus;
  adminAction: string;
  resolvedBy: Types.ObjectId;
  now: Date;
}): Promise<ReportDocument | null> {
  return ReportModel.findOneAndUpdate(
    { _id: params.reportId, status: 'OPEN' as const },
    {
      $set: {
        status: params.status,
        adminAction: params.adminAction,
        resolvedBy: params.resolvedBy,
        resolvedAt: params.now,
      },
    },
    { new: true },
  ).exec();
}
