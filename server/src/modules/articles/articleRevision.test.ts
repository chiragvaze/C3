import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from './article.model.js';
import { ArticleVersionModel } from './articleVersion.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { STATUS_TRANSITIONS } from './articleState.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import type { UserRole } from '../users/user.types.js';

/**
 * Phase 6 — revisions and resubmission.
 *
 * The through-line of this file is version preservation: whatever the author
 * does to a revision, every version a reviewer has already judged must still
 * read back exactly as it did.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
});

async function register(overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

/** Register, verify, promote to a role, then sign in — mirrors the CLI. */
async function registerAs(role: UserRole, overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);
  await UserModel.updateOne({ email: registration['email'] }, { $set: { role } });

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: registration['email'], password: registration['password'] })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

const AUTHOR = STUDENT_REGISTRATION;
const REVIEWER = { email: 'rev.six@vcet.edu.in', username: 'rev.six', collegeId: 'R6' };
const REVIEWER_TWO = { email: 'rev.sev@vcet.edu.in', username: 'rev.sev', collegeId: 'R7' };
const ADMIN = { email: 'admin.six@vcet.edu.in', username: 'admin.six', collegeId: 'A6' };
const STRANGER = { email: 'nosy.user@vcet.edu.in', username: 'nosy.user', collegeId: 'S9' };

const ORIGINAL_BODY = 'The original first paragraph.';

function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

async function submittedArticle(authorCookie: string): Promise<string> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', authorCookie)
    .send({ title: 'Revisions On Campus', content: doc(ORIGINAL_BODY) })
    .expect(201);

  const id = created.body.data.article.id as string;
  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', authorCookie).expect(200);
  return id;
}

const REQUEST_CHANGES = {
  decision: 'REQUEST_CHANGES',
  overallFeedback: 'Please clarify the opening paragraph.',
  inlineComments: [
    { from: 1, to: 4, selectedText: 'The', comment: 'Vague.', errorType: 'CLARITY' },
  ],
};

/** Submit, claim and request changes — the starting point for a revision. */
async function articleAwaitingRevision(
  authorCookie: string,
  reviewerCookie: string,
): Promise<string> {
  const id = await submittedArticle(authorCookie);
  await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', reviewerCookie).expect(200);
  await request(app)
    .post(`/api/reviews/${id}`)
    .set('Cookie', reviewerCookie)
    .send(REQUEST_CHANGES)
    .expect(201);
  return id;
}

function startRevision(articleId: string, cookie: string) {
  return request(app).post(`/api/articles/${articleId}/versions`).set('Cookie', cookie);
}

function resubmit(articleId: string, cookie: string) {
  return request(app).post(`/api/articles/${articleId}/submit`).set('Cookie', cookie);
}

async function statusOf(articleId: string): Promise<string> {
  const article = await ArticleModel.findById(articleId).exec();
  return article?.status ?? 'MISSING';
}

// ---------------------------------------------------------------------------
// The documented state graph is untouched by this phase
// ---------------------------------------------------------------------------

describe('revision state transitions', () => {
  it('leaves the documented transition table exactly as documented', () => {
    // docs/ARCHITECTURE.md §8 — Phase 6 makes declared edges reachable, it
    // does not add any.
    expect(STATUS_TRANSITIONS.CHANGES_REQUESTED).toEqual(['RESUBMITTED']);
    expect(STATUS_TRANSITIONS.RESUBMITTED).toEqual(['UNDER_REVIEW']);
    expect(STATUS_TRANSITIONS.REJECTED).toEqual([]);
  });

  it('moves CHANGES_REQUESTED to RESUBMITTED once a revision exists', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    expect(await statusOf(id)).toBe('CHANGES_REQUESTED');

    await startRevision(id, author).expect(201);
    const response = await resubmit(id, author).expect(200);

    expect(response.body.data.article.status).toBe('RESUBMITTED');
    expect(await statusOf(id)).toBe('RESUBMITTED');
  });

  it('puts a resubmitted article back in the reviewer queue for any reviewer', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const other = await registerAs('REVIEWER', REVIEWER_TWO);
    const id = await articleAwaitingRevision(author, reviewer);

    await startRevision(id, author).expect(201);
    await resubmit(id, author).expect(200);

    const queue = await request(app).get('/api/reviews/available').set('Cookie', other).expect(200);

    const ids = (queue.body.data.articles as { articleId: string }[]).map((a) => a.articleId);
    expect(ids).toContain(id);

    // No stickiness: a different reviewer may take it.
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', other).expect(200);
    expect(await statusOf(id)).toBe('UNDER_REVIEW');
  });

  it('refuses to resubmit before a new version has been started', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const response = await resubmit(id, author).expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    expect(await statusOf(id)).toBe('CHANGES_REQUESTED');
  });

  it('refuses submission from every status that is not submittable', async () => {
    const author = await register(AUTHOR);
    const id = await submittedArticle(author);

    for (const status of ['SUBMITTED', 'UNDER_REVIEW', 'RESUBMITTED', 'APPROVED', 'REJECTED']) {
      await ArticleModel.updateOne({ _id: id }, { $set: { status } });
      const response = await resubmit(id, author).expect(409);
      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    }
  });

  it('does not allow withdrawal from CHANGES_REQUESTED or RESUBMITTED', async () => {
    const author = await register(AUTHOR);
    const id = await submittedArticle(author);

    for (const status of ['CHANGES_REQUESTED', 'RESUBMITTED']) {
      await ArticleModel.updateOne({ _id: id }, { $set: { status } });
      await request(app).post(`/api/articles/${id}/withdraw`).set('Cookie', author).expect(409);
      expect(await statusOf(id)).toBe(status);
    }
  });
});

// ---------------------------------------------------------------------------
// Version preservation and immutability
// ---------------------------------------------------------------------------

describe('version immutability', () => {
  it('refuses edits while the current version is the one the reviewer read', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const response = await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', author)
      .send({ content: doc('Sneaking a change into the reviewed version.') })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');

    const versions = await ArticleVersionModel.find({ articleId: id }).exec();
    expect(versions).toHaveLength(1);
    expect(JSON.stringify(versions[0]?.content)).toContain(ORIGINAL_BODY);
  });

  it('keeps the reviewed version byte-for-byte after the revision is rewritten', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const before = await ArticleVersionModel.findOne({ articleId: id, versionNumber: 1 }).exec();
    const snapshot = JSON.stringify(before?.toObject());

    await startRevision(id, author).expect(201);
    await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', author)
      .send({ title: 'A Completely New Title', content: doc('Rewritten from scratch.') })
      .expect(200);

    const after = await ArticleVersionModel.findOne({ articleId: id, versionNumber: 1 }).exec();
    expect(JSON.stringify(after?.toObject())).toBe(snapshot);

    const revision = await ArticleVersionModel.findOne({ articleId: id, versionNumber: 2 }).exec();
    expect(JSON.stringify(revision?.content)).toContain('Rewritten from scratch.');
    expect(revision?.title).toBe('A Completely New Title');
  });

  it('carries the previous content forward into the new version', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const response = await startRevision(id, author).expect(201);

    expect(response.body.data.version.versionNumber).toBe(2);
    expect(JSON.stringify(response.body.data.version.content)).toContain(ORIGINAL_BODY);
  });

  it('places no limit on revisions and preserves every one of them', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    for (const expected of [2, 3, 4]) {
      const response = await startRevision(id, author).expect(201);
      expect(response.body.data.version.versionNumber).toBe(expected);

      await request(app)
        .patch(`/api/articles/${id}`)
        .set('Cookie', author)
        .send({ content: doc(`Draft attempt ${String(expected)}.`) })
        .expect(200);
    }

    const versions = await ArticleVersionModel.find({ articleId: id })
      .sort({ versionNumber: 1 })
      .exec();

    expect(versions.map((version) => version.versionNumber)).toEqual([1, 2, 3, 4]);
    // The reviewed version is still the text the reviewer actually read.
    expect(JSON.stringify(versions[0]?.content)).toContain(ORIGINAL_BODY);
    expect(JSON.stringify(versions[1]?.content)).toContain('Draft attempt 2.');
    expect(JSON.stringify(versions[3]?.content)).toContain('Draft attempt 4.');
  });

  it('refuses a revision unless changes have been requested', async () => {
    const author = await register(AUTHOR);
    const id = await submittedArticle(author);

    for (const status of ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED']) {
      await ArticleModel.updateOne({ _id: id }, { $set: { status } });
      await startRevision(id, author).expect(409);
    }

    expect(await ArticleVersionModel.countDocuments({ articleId: id }).exec()).toBe(1);
  });

  it('never lets an author delete an article that has been through review', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const response = await request(app)
      .delete(`/api/articles/${id}`)
      .set('Cookie', author)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    expect(await ArticleModel.countDocuments({ _id: id }).exec()).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Concurrency
// ---------------------------------------------------------------------------

describe('revision concurrency', () => {
  it('never duplicates a version number when two revisions are started at once', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const results = await Promise.all([startRevision(id, author), startRevision(id, author)]);

    // Depending on how the two requests interleave, the second either loses on
    // the unique index (409) or lands cleanly as the next number. What must
    // never happen is a duplicate or a gap.
    expect(results.some((response) => response.status === 201)).toBe(true);
    expect(results.every((response) => response.status === 201 || response.status === 409)).toBe(
      true,
    );

    const numbers = (await ArticleVersionModel.find({ articleId: id }).exec())
      .map((version) => version.versionNumber)
      .sort((a, b) => a - b);

    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  it('relies on the unique index to reject a duplicate version number', async () => {
    const author = await register(AUTHOR);
    const id = await submittedArticle(author);
    const existing = await ArticleVersionModel.findOne({ articleId: id }).orFail();

    // The documented (articleId, versionNumber) uniqueness is what actually
    // stops two revisions colliding (docs/DATABASE.md §4, §16).
    await expect(
      ArticleVersionModel.create({
        articleId: existing.articleId,
        versionNumber: existing.versionNumber,
        title: existing.title,
        content: existing.content,
        categoryId: existing.categoryId ?? null,
        tagIds: [],
        createdBy: existing.createdBy,
      }),
    ).rejects.toThrow(/E11000|duplicate key/i);
  });

  it('applies exactly one of two simultaneous resubmissions', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);
    await startRevision(id, author).expect(201);

    const [first, second] = await Promise.all([resubmit(id, author), resubmit(id, author)]);

    const codes = [first.status, second.status].sort((a, b) => a - b);
    expect(codes).toEqual([200, 409]);
    expect(await statusOf(id)).toBe('RESUBMITTED');
  });
});

// ---------------------------------------------------------------------------
// Version history access
// ---------------------------------------------------------------------------

describe('version history access', () => {
  it('serves version history to the author', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);
    await startRevision(id, author).expect(201);

    const response = await request(app)
      .get(`/api/articles/${id}/versions`)
      .set('Cookie', author)
      .expect(200);

    expect(response.body.data.versions).toHaveLength(2);
    expect(response.body.data.versions[0].versionNumber).toBe(2);
  });

  it('serves version history to the assigned reviewer so versions can be compared', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);
    await startRevision(id, author).expect(201);
    await resubmit(id, author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', reviewer).expect(200);

    const response = await request(app)
      .get(`/api/articles/${id}/versions`)
      .set('Cookie', reviewer)
      .expect(200);

    expect(response.body.data.versions).toHaveLength(2);
  });

  it('serves version history to an administrator', async () => {
    const author = await register(AUTHOR);
    const admin = await registerAs('ADMIN', ADMIN);
    const id = await submittedArticle(author);

    await request(app).get(`/api/articles/${id}/versions`).set('Cookie', admin).expect(200);
  });

  it('hides version history from an unrelated user and from a reviewer without the claim', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const stranger = await register(STRANGER);
    const id = await submittedArticle(author);

    for (const cookie of [stranger, reviewer]) {
      const response = await request(app)
        .get(`/api/articles/${id}/versions`)
        .set('Cookie', cookie)
        .expect(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('requires authentication for version history', async () => {
    const author = await register(AUTHOR);
    const id = await submittedArticle(author);

    await request(app).get(`/api/articles/${id}/versions`).expect(401);
  });

  it('refuses a reviewer any authoring action on the article they hold', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', reviewer)
      .send({ content: doc('Reviewer rewriting the author’s work.') })
      .expect(404);
    await startRevision(id, reviewer).expect(404);
    await resubmit(id, reviewer).expect(404);
  });
});

// ---------------------------------------------------------------------------
// Review history stays bound to the right versions
// ---------------------------------------------------------------------------

describe('review history across versions', () => {
  it('binds each review to the version it judged', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    await startRevision(id, author).expect(201);
    await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', author)
      .send({ content: doc('A much clearer opening paragraph.') })
      .expect(200);
    await resubmit(id, author).expect(200);

    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Much better.', inlineComments: [] })
      .expect(201);

    const history = await request(app).get(`/api/reviews/${id}`).set('Cookie', author).expect(200);

    const reviews = history.body.data.reviews as {
      decision: string;
      articleVersionNumber: number;
    }[];

    expect(reviews).toHaveLength(2);
    expect(reviews.find((r) => r.decision === 'REQUEST_CHANGES')?.articleVersionNumber).toBe(1);
    expect(reviews.find((r) => r.decision === 'APPROVE')?.articleVersionNumber).toBe(2);
    expect(await statusOf(id)).toBe('APPROVED');
  });

  it('keeps the first review pointing at version 1 after the article is approved', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    const firstVersion = await ArticleVersionModel.findOne({
      articleId: id,
      versionNumber: 1,
    }).exec();

    await startRevision(id, author).expect(201);
    await resubmit(id, author).expect(200);

    const history = await request(app).get(`/api/reviews/${id}`).set('Cookie', author).expect(200);

    const [first] = history.body.data.reviews as { articleVersionId: string }[];
    expect(first?.articleVersionId).toBe(firstVersion?.id);
  });

  it('preserves the inline comments written against the earlier version', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const id = await articleAwaitingRevision(author, reviewer);

    await startRevision(id, author).expect(201);
    await request(app)
      .patch(`/api/articles/${id}`)
      .set('Cookie', author)
      .send({ content: doc('Entirely different text now.') })
      .expect(200);

    const history = await request(app).get(`/api/reviews/${id}`).set('Cookie', author).expect(200);

    const [review] = history.body.data.reviews as {
      articleVersionNumber: number;
      inlineComments: { selectedText: string }[];
    }[];

    expect(review?.articleVersionNumber).toBe(1);
    expect(review?.inlineComments[0]?.selectedText).toBe('The');
  });
});

// ---------------------------------------------------------------------------
// Administrative reassignment must not strand a revision
// ---------------------------------------------------------------------------

describe('reassignment status precondition', () => {
  it('refuses to reassign an article whose author is revising it', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const other = await registerAs('REVIEWER', REVIEWER_TWO);
    const admin = await registerAs('ADMIN', ADMIN);
    const id = await articleAwaitingRevision(author, reviewer);
    await startRevision(id, author).expect(201);

    const target = await UserModel.findOne({ email: REVIEWER_TWO.email }).exec();
    const response = await request(app)
      .post(`/api/admin/reviews/${id}/reassign`)
      .set('Cookie', admin)
      .send({ reviewerId: target?.id })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    // The revision survives untouched.
    expect(await statusOf(id)).toBe('CHANGES_REQUESTED');
    const article = await ArticleModel.findById(id).exec();
    expect(article?.review?.reviewerId).toBeNull();

    // And the author can still finish it.
    await resubmit(id, author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', other).expect(200);
  });

  it('refuses to reassign an article outside the review workflow', async () => {
    const author = await register(AUTHOR);
    const admin = await registerAs('ADMIN', ADMIN);
    await registerAs('REVIEWER', REVIEWER_TWO);
    const id = await submittedArticle(author);
    const target = await UserModel.findOne({ email: REVIEWER_TWO.email }).exec();

    for (const status of ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'PUBLISHED']) {
      await ArticleModel.updateOne({ _id: id }, { $set: { status } });
      const response = await request(app)
        .post(`/api/admin/reviews/${id}/reassign`)
        .set('Cookie', admin)
        .send({ reviewerId: target?.id })
        .expect(409);
      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
      expect(await statusOf(id)).toBe(status);
    }
  });

  it('still reassigns in the review states Phase 5 supported', async () => {
    const author = await register(AUTHOR);
    const reviewer = await registerAs('REVIEWER', REVIEWER);
    const other = await registerAs('REVIEWER', REVIEWER_TWO);
    const admin = await registerAs('ADMIN', ADMIN);
    const id = await submittedArticle(author);
    const target = await UserModel.findOne({ email: REVIEWER_TWO.email }).exec();

    // SUBMITTED — unclaimed.
    await request(app)
      .post(`/api/admin/reviews/${id}/reassign`)
      .set('Cookie', admin)
      .send({ reviewerId: target?.id })
      .expect(200);
    expect(await statusOf(id)).toBe('UNDER_REVIEW');

    // UNDER_REVIEW — overriding a live lock held by someone else.
    await request(app).post(`/api/reviews/${id}/release`).set('Cookie', other).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/admin/reviews/${id}/reassign`)
      .set('Cookie', admin)
      .send({ reviewerId: target?.id })
      .expect(200);

    const article = await ArticleModel.findById(id).exec();
    expect(article?.review?.reviewerId?.toString()).toBe(target?.id);

    // RESUBMITTED — reassignment reaches a revision that is back with review.
    await ArticleModel.updateOne({ _id: id }, { $set: { status: 'RESUBMITTED' } });
    await request(app)
      .post(`/api/admin/reviews/${id}/reassign`)
      .set('Cookie', admin)
      .send({ reviewerId: target?.id })
      .expect(200);
    expect(await statusOf(id)).toBe('UNDER_REVIEW');
  });
});
