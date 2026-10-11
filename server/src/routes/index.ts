import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { meRouter, usersRouter } from '../modules/users/user.routes.js';
import { articlesRouter } from '../modules/articles/article.routes.js';
import { categoriesRouter } from '../modules/categories/category.routes.js';
import { tagsRouter } from '../modules/tags/tag.routes.js';
import { adminReviewsRouter, reviewsRouter } from '../modules/reviews/review.routes.js';
import { adminArticlesRouter } from '../modules/publishing/publishing.routes.js';
import { commentsRouter } from '../modules/comments/comment.routes.js';
import { discoveryRouter } from '../modules/discovery/discovery.routes.js';
import { adminAnalyticsRouter } from '../modules/analytics/analytics.routes.js';
import { adminReportsRouter } from '../modules/reports/report.routes.js';
import { adminRemovalRequestsRouter } from '../modules/removals/removalRequest.routes.js';
import { adminAuditRouter } from '../modules/audit/audit.routes.js';
import { bootstrapRouter } from '../modules/bootstrap/bootstrap.routes.js';
import { adminUsersRouter } from '../modules/users/userAdmin.routes.js';
import { mediaRouter } from '../modules/media/media.routes.js';

/**
 * Root router for the `/api` base path (`docs/API.md`).
 *
 * Feature routers are mounted here as their phases are implemented.
 */
export const apiRouter: Router = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/articles', articlesRouter);
apiRouter.use('/comments', commentsRouter);
apiRouter.use('/categories', categoriesRouter);
apiRouter.use('/tags', tagsRouter);
apiRouter.use('/reviews', reviewsRouter);
apiRouter.use('/admin/reviews', adminReviewsRouter);
apiRouter.use('/admin/articles', adminArticlesRouter);
// Platform analytics (docs/API.md §13, Phase 10). Admin only.
apiRouter.use('/admin/analytics', adminAnalyticsRouter);
// Moderation (docs/API.md §11, §12, Phase 11). Admin only.
apiRouter.use('/admin/reports', adminReportsRouter);
apiRouter.use('/admin/removal-requests', adminRemovalRequestsRouter);
apiRouter.use('/admin/audit-logs', adminAuditRouter);
// Admin user management (docs/API.md §13): teacher approval, reviewer
// grant/revoke, account archive/restore. Admin only.
apiRouter.use('/admin/users', adminUsersRouter);

// Article images (docs/API.md §15).
apiRouter.use('/media', mediaRouter);
// One-time production Admin bootstrap (docs/API.md §2.1). A 404 unless the
// operator has opened it; see the router for the layered checks.
apiRouter.use('/bootstrap', bootstrapRouter);
// Discovery (docs/API.md §15): /explore, /trending, /featured. `/me/feed` is
// mounted with the rest of `/api/me` below.
apiRouter.use('/', discoveryRouter);
