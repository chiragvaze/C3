import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as reportService from './report.service.js';
import type { CreateReportInput } from './report.validation.js';
import type { UserDocument } from '../users/user.model.js';

/** HTTP layer for reporting (docs/API.md §6, §11). */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

function idParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

type ReportAction = (
  reporter: UserDocument,
  targetId: string,
  input: CreateReportInput,
) => Promise<reportService.ReportResultDto>;

function handleReport(action: ReportAction, notFound: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = requireUser(req, next);
    if (!user) return;

    const id = idParam(req);
    if (!id) {
      next(ApiError.notFound(notFound));
      return;
    }

    action(user, id, req.body as CreateReportInput)
      .then((report) => {
        // 201 when a report was filed, 200 when an identical open report was
        // already on record — the caller has been heard either way.
        sendSuccess(res, { report }, report.created ? 201 : 200);
      })
      .catch(next);
  };
}

/** POST /api/articles/:id/report */
export const reportArticle = handleReport(reportService.reportArticle, 'Article not found.');

/** POST /api/comments/:id/report */
export const reportComment = handleReport(reportService.reportComment, 'Comment not found.');
