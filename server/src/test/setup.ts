import { afterAll, afterEach, beforeAll } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

/**
 * Test bootstrap.
 *
 * Environment variables are assigned before anything that reads them is
 * imported, because `config/env.ts` validates `process.env` at module load.
 * Application modules are therefore imported dynamically, after this point.
 */
process.env['NODE_ENV'] = 'test';
process.env['LOG_LEVEL'] = 'error';
process.env['CLIENT_URL'] = 'http://localhost:5173';
process.env['COLLEGE_EMAIL_DOMAINS'] = 'vcet.edu.in';
process.env['JWT_SECRET'] = 'test-only-secret-value-at-least-32-characters-long';
process.env['ACCESS_TOKEN_TTL_MINUTES'] = '15';
process.env['REMEMBER_ME_TTL_DAYS'] = '30';
process.env['EMAIL_VERIFICATION_TTL_HOURS'] = '24';
process.env['PASSWORD_RESET_TTL_MINUTES'] = '30';
process.env['MONGODB_URI'] = 'mongodb://127.0.0.1:27017/ccc_test';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env['MONGODB_URI'] = mongoServer.getUri('ccc_test');

  await mongoose.connect(process.env['MONGODB_URI']);

  // Build unique indexes up front so duplicate-key behaviour is exercised.
  const { UserModel } = await import('../modules/users/user.model.js');
  const { AuthTokenModel } = await import('../modules/auth/authToken.model.js');
  const { ArticleModel } = await import('../modules/articles/article.model.js');
  const { ArticleVersionModel } = await import('../modules/articles/articleVersion.model.js');
  await UserModel.init();
  await AuthTokenModel.init();
  await ArticleModel.init();
  // (articleId, versionNumber) is what stops a concurrent revision from
  // duplicating a version number (docs/DATABASE.md §4).
  await ArticleVersionModel.init();

  // The interaction collections' unique (target, user) pairs are what make the
  // engagement toggles correct under concurrency. Without `init()` the indexes
  // would not exist and every duplicate-prevention test would pass for the
  // wrong reason (docs/DATABASE.md §7).
  const { CommentModel } = await import('../modules/comments/comment.model.js');
  const { ReportModel } = await import('../modules/reports/report.model.js');
  const { ArticleLikeModel, CommentLikeModel, RepostModel, BookmarkModel } =
    await import('../modules/interactions/interaction.model.js');
  await CommentModel.init();
  await ReportModel.init();
  await ArticleLikeModel.init();
  await CommentLikeModel.init();
  await RepostModel.init();
  await BookmarkModel.init();

  // `category_follows`' unique (userId, categoryId) pair is what makes
  // following idempotent under concurrency (docs/DATABASE.md §10, Phase 9
  // decision BD-1) — the same precaution as the Phase 8 interaction models.
  const { CategoryModel } = await import('../modules/categories/category.model.js');
  const { CategoryFollowModel } = await import('../modules/categories/categoryFollow.model.js');
  await CategoryModel.init();
  await CategoryFollowModel.init();

  // `article_view_events`' unique (articleId, identityKey, bucketStart) pair
  // is what makes view deduplication correct under concurrency, and the TTL
  // index is the documented retention mechanism (docs/DATABASE.md §13,
  // Phase 10 decisions BD-3/BD-7). Without `init()` both would be absent and
  // every deduplication test would pass for the wrong reason.
  const { ArticleViewEventModel } = await import('../modules/analytics/articleViewEvent.model.js');
  await ArticleViewEventModel.init();

  // `removal_requests`' unique partial index — `{ articleId: 1 }` where
  // `status: 'PENDING'` — is what makes "at most one pending request per
  // article" correct under concurrency (docs/DATABASE.md §12, Phase 11).
  // Without `init()` the index would not exist and the duplicate-request test
  // would pass for the wrong reason.
  const { RemovalRequestModel } = await import('../modules/removals/removalRequest.model.js');
  await RemovalRequestModel.init();
});

afterEach(async () => {
  const { collections } = mongoose.connection;
  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});
