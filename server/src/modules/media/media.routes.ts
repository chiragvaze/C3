import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { mediaReadRateLimiter, mediaUploadRateLimiter } from '../../middleware/rateLimit.js';
import * as mediaController from './media.controller.js';
import { ACCEPTED_UPLOAD_TYPES, maxUploadMegabytes } from './media.service.js';

/**
 * Media routes mounted at `/api/media` (docs/API.md §15).
 *
 * `POST /images` takes the image itself as the request body — no multipart
 * parser, no filename. Authentication and the per-account limiter run first,
 * so an anonymous or throttled caller is refused before a single body byte is
 * buffered. The parser accepts only the three image types and stops at the
 * configured size.
 */
export const mediaRouter: Router = Router();

const rawImageBody = express.raw({ type: ACCEPTED_UPLOAD_TYPES, limit: env.MEDIA_MAX_IMAGE_BYTES });

/** Turn the parser's generic "too large" into the media-specific error. */
function parseImageBody(req: Request, res: Response, next: NextFunction): void {
  rawImageBody(req, res, (error?: unknown) => {
    if (
      error &&
      typeof error === 'object' &&
      (error as { type?: unknown }).type === 'entity.too.large'
    ) {
      next(
        new ApiError(
          413,
          ERROR_CODES.MEDIA_TOO_LARGE,
          `Images must be ${maxUploadMegabytes()} MB or smaller.`,
        ),
      );
      return;
    }
    next(error);
  });
}

mediaRouter.post(
  '/images',
  requireAuth,
  mediaUploadRateLimiter,
  parseImageBody,
  mediaController.uploadImage,
);

/**
 * `GET /images/:id` — the URL articles contain for every uploaded image.
 * Anyone may load an image once an article showing it is published; until
 * then only the people who can see that draft (`resolveImageForViewer`).
 * Cloudinary images are a redirect to the (signed) CDN URL; development files
 * are streamed.
 */
mediaRouter.get('/images/:id', mediaReadRateLimiter, optionalAuth, mediaController.serveImage);
