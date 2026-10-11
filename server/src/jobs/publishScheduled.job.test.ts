import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { ArticleModel } from '../modules/articles/article.model.js';
import { UserModel } from '../modules/users/user.model.js';
import type * as ArticleRepository from '../modules/articles/article.repository.js';

/**
 * Batch resilience for the publication scheduler.
 *
 * Lives in its own file because it mocks the repository: one article's write is
 * made to throw so the rest of the batch can be shown to publish anyway. The
 * mock would otherwise leak into every other test in the same module.
 */

const failingArticleIds = new Set<string>();

vi.mock('../modules/articles/article.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ArticleRepository>();

  return {
    ...actual,
    publishDueScheduled: (params: Parameters<typeof actual.publishDueScheduled>[0]) => {
      if (failingArticleIds.has(params.articleId.toString())) {
        return Promise.reject(new Error('Simulated database failure.'));
      }
      return actual.publishDueScheduled(params);
    },
  };
});

const { publishScheduledArticles } = await import('./publishScheduled.job.js');

beforeEach(() => {
  failingArticleIds.clear();
});

/**
 * Insert a due, scheduled article directly.
 *
 * The API path to `SCHEDULED` is covered in `articlePublishing.test.ts`; this
 * file is only concerned with how the job behaves once articles are due.
 */
async function dueArticle(title: string, scheduledBy: Types.ObjectId): Promise<string> {
  const article = await ArticleModel.create({
    authorId: new Types.ObjectId(),
    title,
    slug: `${title.toLowerCase().replace(/\s+/g, '-')}-${new Types.ObjectId().toString().slice(-8)}`,
    status: 'SCHEDULED',
    publication: {
      scheduledAt: new Date(Date.now() - 60_000),
      scheduledBy,
    },
  });

  return article.id as string;
}

async function schedulingAdmin(): Promise<Types.ObjectId> {
  const admin = await UserModel.create({
    email: `admin.${new Types.ObjectId().toString()}@vcet.edu.in`,
    passwordHash: 'not-a-real-hash',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    teacherApprovalStatus: 'NOT_APPLICABLE',
    emailVerified: true,
    profile: {
      fullName: 'Scheduling Admin',
      username: `admin.${new Types.ObjectId().toString().slice(-8)}`,
      collegeId: 'A99',
      department: 'Computer Engineering',
    },
  });

  return admin._id;
}

describe('publishScheduledArticles batch resilience', () => {
  it('publishes the rest of the batch when one article fails', async () => {
    const admin = await schedulingAdmin();
    const failing = await dueArticle('Doomed Article', admin);
    const first = await dueArticle('Healthy Article One', admin);
    const second = await dueArticle('Healthy Article Two', admin);

    failingArticleIds.add(failing);

    const result = await publishScheduledArticles();

    expect(result.due).toBe(3);
    expect(result.published).toBe(2);
    expect(result.failed).toBe(1);

    expect((await ArticleModel.findById(first).exec())?.status).toBe('PUBLISHED');
    expect((await ArticleModel.findById(second).exec())?.status).toBe('PUBLISHED');
    // The failure keeps its SCHEDULED status, which is what makes the next
    // tick retry it — polling is the retry mechanism.
    expect((await ArticleModel.findById(failing).exec())?.status).toBe('SCHEDULED');
  });

  it('retries a previously failed article on the next tick', async () => {
    const admin = await schedulingAdmin();
    const article = await dueArticle('Flaky Article', admin);

    failingArticleIds.add(article);
    const first = await publishScheduledArticles();
    expect(first.failed).toBe(1);
    expect((await ArticleModel.findById(article).exec())?.status).toBe('SCHEDULED');

    failingArticleIds.clear();
    const second = await publishScheduledArticles();

    expect(second.published).toBe(1);
    expect((await ArticleModel.findById(article).exec())?.status).toBe('PUBLISHED');
  });

  it('does not throw when every article in the batch fails', async () => {
    const admin = await schedulingAdmin();
    const article = await dueArticle('Always Fails', admin);
    failingArticleIds.add(article);

    // A tick must never take the process down.
    await expect(publishScheduledArticles()).resolves.toMatchObject({ failed: 1, published: 0 });
  });
});
