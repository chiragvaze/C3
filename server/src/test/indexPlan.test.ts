import { beforeAll, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { ArticleModel } from '../modules/articles/article.model.js';
import { findClaimableArticles } from '../modules/articles/article.repository.js';

/**
 * Index regression guard for the reviewer queue (Phase 15, docs/PRD.md §43 —
 * "efficient reviewer queue queries", docs/DATABASE.md §16).
 *
 * Measured before this phase's `{status, updatedAt}` index, against 1,000
 * claimable articles: a blocking in-memory `SORT` stage examined all 1,000
 * matching documents to return a 100-row page (28ms). With the index, the
 * winning plan changes shape entirely — `IXSCAN` per status value already in
 * `updatedAt` order, merged, then `LIMIT` — and docs examined drops to ~100
 * (10ms). Full plans for both are in the Phase 15 report.
 *
 * This test uses a smaller backlog (300 claimable) to keep runtime down; the
 * property it guards — docs examined stays near the page size rather than
 * scaling with the backlog — holds at any scale a compound index supports.
 */

const CLAIMABLE_COUNT = 300;
const PAGE_LIMIT = 100;

beforeAll(async () => {
  const now = Date.now();
  const claimable = ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'] as const;

  const docs = Array.from({ length: CLAIMABLE_COUNT }, (_, i) => ({
    authorId: new Types.ObjectId(),
    title: `Queue Plan Article ${i}`,
    slug: `queue-plan-article-${i}`,
    status: claimable[i % claimable.length],
    updatedAt: new Date(now - i * 1000),
    createdAt: new Date(now - i * 1000),
  }));

  // The raw driver, not `ArticleModel.insertMany` — the schema's
  // `timestamps: true` would otherwise overwrite every doc's manually staged
  // `updatedAt` with "now", collapsing the very ordering this test measures.
  await ArticleModel.collection.insertMany(docs);
});

describe('reviewer queue: query plan', () => {
  it(`examines close to one page of documents, not the whole ${CLAIMABLE_COUNT}-article backlog`, async () => {
    const reviewer = new Types.ObjectId();
    const now = new Date();

    const explanation = (await ArticleModel.find({
      status: { $in: ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'] },
      authorId: { $ne: reviewer },
      $or: [
        { 'review.reviewerId': null },
        { 'review.lockExpiresAt': null },
        { 'review.lockExpiresAt': { $lt: now } },
      ],
    })
      .sort({ updatedAt: 1 })
      .limit(PAGE_LIMIT)
      .explain('executionStats')) as unknown as {
      executionStats: { nReturned: number; totalDocsExamined: number };
      queryPlanner: { winningPlan: unknown };
    };

    const stats = explanation.executionStats;

    expect(stats.nReturned).toBe(PAGE_LIMIT);
    // Was `CLAIMABLE_COUNT` (300) examined before the index; a small margin
    // over the page size confirms the scan stops once it has enough rows
    // rather than materializing the entire backlog to sort it.
    expect(stats.totalDocsExamined).toBeLessThan(PAGE_LIMIT * 1.5);

    // The plan must not contain a blocking in-memory SORT of the whole
    // candidate set — that is exactly the shape this index removes.
    expect(JSON.stringify(explanation.queryPlanner.winningPlan)).not.toContain('"stage":"SORT"');
  });

  it('the real repository function returns a correctly bounded, sorted page', async () => {
    const reviewer = new Types.ObjectId();
    const results = await findClaimableArticles(reviewer, new Date());

    expect(results.length).toBeLessThanOrEqual(PAGE_LIMIT);
    for (let i = 1; i < results.length; i += 1) {
      const previous = results[i - 1]?.updatedAt as Date;
      const current = results[i]?.updatedAt as Date;
      expect(previous.getTime()).toBeLessThanOrEqual(current.getTime());
    }
  });
});
