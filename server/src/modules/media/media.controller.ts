import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as mediaService from './media.service.js';

/** HTTP layer for media. Controllers stay thin (docs/CODING-RULES.md §6). */

/** POST /api/media/images?ext=png */
export function uploadImage(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  const ext = req.query['ext'];
  if (ext !== undefined && (typeof ext !== 'string' || !/^[a-z]{1,5}$/i.test(ext))) {
    next(ApiError.validation('Invalid file extension.'));
    return;
  }

  mediaService
    .uploadImage(user, {
      body: req.body,
      contentType: req.get('content-type'),
      extension: ext,
    })
    .then((image) => {
      sendSuccess(res, { image }, 201);
    })
    .catch(next);
}

export const PUBLIC_IMAGE_CACHE = 'public, max-age=300';
export const PRIVATE_IMAGE_CACHE = 'private, no-store';

/**
 * GET /api/media/images/:id — an uploaded image, for viewers allowed to see it.
 *
 * Public images may be cached for five minutes — short, so an unpublished
 * article's images stop being handed out soon after. That does not recall
 * copies already made: a browser's cached image, Cloudinary's CDN copy until
 * its invalidation completes, or a signed URL someone already has (signed URLs
 * do not expire). Private images are never stored, so signing out on a shared
 * computer leaves no viewable copy behind.
 */
export function serveImage(req: Request, res: Response, next: NextFunction): void {
  const id = req.params['id'];
  mediaService
    .resolveImageForViewer(req.user ?? null, typeof id === 'string' ? id : '')
    .then((image) => {
      res.setHeader('Cache-Control', image.isPublic ? PUBLIC_IMAGE_CACHE : PRIVATE_IMAGE_CACHE);
      if (image.kind === 'redirect') {
        res.redirect(302, image.url);
        return;
      }
      res.setHeader('Content-Type', image.mimeType);
      res.setHeader('Content-Disposition', 'inline');
      res.send(image.body);
    })
    .catch(next);
}
