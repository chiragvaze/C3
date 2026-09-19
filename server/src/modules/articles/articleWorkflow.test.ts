import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { ArticleModel } from './article.model.js';
import { ArticleVersionModel } from './articleVersion.model.js';
import { seedCategories } from '../categories/category.seed.js';
import {
  STATUS_TRANSITIONS,
  SUBMITTABLE_STATUSES,
  WITHDRAWABLE_STATUSES,
  canTransition,
} from './articleState.js';
import { ARTICLE_STATUSES, type ArticleStatus } from './article.types.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';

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

async function signIn(overrides: Record<string, unknown> = {}): Promise<string> {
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

function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

/** A draft with a real title and body, ready to submit. */
async function createReadyDraft(cookie: string, overrides: Record<string, unknown> = {}) {
  const response = await request(app)
    .post('/api/articles')
    .set('Cookie', cookie)
    .send({ title: 'Compilers on Campus', content: doc('A real body.'), ...overrides })
    .expect(201);

  return response.body.data.article as { id: string; slug: string; [key: string]: unknown };
}

/** Force a status the later phases would normally produce. */
async function forceStatus(articleId: string, status: ArticleStatus): Promise<void> {
  await ArticleModel.updateOne({ _id: articleId }, { $set: { status } });
}

const OTHER_USER = {
  email: 'mallory.rane@vcet.edu.in',
  username: 'mallory.rane',
  collegeId: 'S999',
};

// ---------------------------------------------------------------------------
// The state machine itself
// ---------------------------------------------------------------------------

describe('article state machine', () => {
  it('declares exactly the documented transition graph', () => {
    // docs/ARCHITECTURE.md §8 and docs/PRD.md §17, plus the withdrawal edges
    // from docs/PRD.md §27 and the cancel-schedule edge from docs/PRD.md §22.
    expect(STATUS_TRANSITIONS).toEqual({
      DRAFT: ['SUBMITTED'],
      SUBMITTED: ['UNDER_REVIEW', 'DRAFT'],
      UNDER_REVIEW: ['CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'DRAFT'],
      CHANGES_REQUESTED: ['RESUBMITTED'],
      RESUBMITTED: ['UNDER_REVIEW'],
      REJECTED: [],
      APPROVED: ['SCHEDULED', 'PUBLISHED'],
      SCHEDULED: ['PUBLISHED', 'APPROVED'],
      PUBLISHED: ['UNPUBLISHED'],
      UNPUBLISHED: [],
    });
  });

  it('keeps UNPUBLISHED terminal', () => {
    // No document defines republication, so no edge is invented for it
    // (Phase 7 decision D3).
    expect(STATUS_TRANSITIONS.UNPUBLISHED).toEqual([]);
  });

  it('covers every status with no undocumented target', () => {
    for (const status of ARTICLE_STATUSES) {
      expect(STATUS_TRANSITIONS[status]).toBeDefined();
      for (const target of STATUS_TRANSITIONS[status]) {
        expect(ARTICLE_STATUSES).toContain(target);
      }
    }
  });

  it('treats terminal statuses as terminal', () => {
    expect(STATUS_TRANSITIONS.REJECTED).toHaveLength(0);
    expect(STATUS_TRANSITIONS.UNPUBLISHED).toHaveLength(0);
  });

  it('rejects moves that skip the workflow', () => {
    expect(canTransition('DRAFT', 'PUBLISHED')).toBe(false);
    expect(canTransition('DRAFT', 'APPROVED')).toBe(false);
    expect(canTransition('DRAFT', 'UNDER_REVIEW')).toBe(false);
    expect(canTransition('SUBMITTED', 'PUBLISHED')).toBe(false);
    expect(canTransition('REJECTED', 'DRAFT')).toBe(false);
    expect(canTransition('PUBLISHED', 'DRAFT')).toBe(false);
  });

  it('allows only the documented forward path', () => {
    expect(canTransition('DRAFT', 'SUBMITTED')).toBe(true);
    expect(canTransition('SUBMITTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransition('UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransition('APPROVED', 'SCHEDULED')).toBe(true);
    expect(canTransition('SCHEDULED', 'PUBLISHED')).toBe(true);
  });

  it('permits withdrawal only from the documented states', () => {
    // docs/PRD.md §27 names "Submitted/Under Review" and nothing else — in
    // particular a revision cannot be abandoned by withdrawing it.
    expect(WITHDRAWABLE_STATUSES).toEqual(['SUBMITTED', 'UNDER_REVIEW']);
  });

  it('permits submission from a draft and from a revision', () => {
    // A first submission and a resubmission share one endpoint because
    // docs/API.md §3 defines no separate resubmit route.
    expect(SUBMITTABLE_STATUSES).toEqual(['DRAFT', 'CHANGES_REQUESTED']);
  });
});

// ---------------------------------------------------------------------------
// Submit
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/submit', () => {
  it('rejects an anonymous caller', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).expect(401);
  });

  it('moves a ready draft to SUBMITTED', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    const response = await request(app)
      .post(`/api/articles/${article.id}/submit`)
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.data.article.status).toBe('SUBMITTED');

    const stored = await ArticleModel.findById(article.id).orFail();
    expect(stored.status).toBe('SUBMITTED');
  });

  it('does not create a new version on submit', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);

    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);
  });

  it('refuses to submit an untitled article', async () => {
    const cookie = await signIn();
    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ content: doc('Body without a title.') })
      .expect(201);

    const failure = await request(app)
      .post(`/api/articles/${response.body.data.article.id as string}/submit`)
      .set('Cookie', cookie)
      .expect(400);

    expect(failure.body.error.fields.title).toBeDefined();
    expect(
      (await ArticleModel.findById(response.body.data.article.id as string).orFail()).status,
    ).toBe('DRAFT');
  });

  it('refuses to submit an empty body', async () => {
    const cookie = await signIn();
    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', cookie)
      .send({ title: 'Has a title only' })
      .expect(201);

    const failure = await request(app)
      .post(`/api/articles/${response.body.data.article.id as string}/submit`)
      .set('Cookie', cookie)
      .expect(400);

    expect(failure.body.error.fields.content).toBeDefined();
  });

  it('does not let another user submit the article', async () => {
    const ownerCookie = await signIn();
    const article = await createReadyDraft(ownerCookie);
    const attackerCookie = await signIn(OTHER_USER);

    await request(app)
      .post(`/api/articles/${article.id}/submit`)
      .set('Cookie', attackerCookie)
      .expect(404);

    expect((await ArticleModel.findById(article.id).orFail()).status).toBe('DRAFT');
  });

  it('refuses to submit from any non-submittable status', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    // CHANGES_REQUESTED is excluded because it is the resubmission path, which
    // has its own preconditions and is covered in articleRevision.test.ts.
    for (const status of ARTICLE_STATUSES.filter(
      (s) => s !== 'DRAFT' && s !== 'CHANGES_REQUESTED',
    )) {
      await forceStatus(article.id, status);

      const response = await request(app)
        .post(`/api/articles/${article.id}/submit`)
        .set('Cookie', cookie)
        .expect(409);

      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    }
  });

  it('lets only one of two concurrent submits win', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    const results = await Promise.all([
      request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie),
      request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie),
    ]);

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(1);
    expect((await ArticleModel.findById(article.id).orFail()).status).toBe('SUBMITTED');
  });

  it('returns 404 for an unknown or malformed id', async () => {
    const cookie = await signIn();
    await request(app).post('/api/articles/not-an-id/submit').set('Cookie', cookie).expect(404);
    await request(app)
      .post('/api/articles/000000000000000000000000/submit')
      .set('Cookie', cookie)
      .expect(404);
  });
});

// ---------------------------------------------------------------------------
// Version immutability after submission
// ---------------------------------------------------------------------------

describe('version immutability', () => {
  it('freezes the version once the article is submitted', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    const before = await ArticleVersionModel.findOne({ articleId: article.id }).orFail();

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);

    const response = await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({ content: doc('Sneaky post-submission edit.') })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');

    const after = await ArticleVersionModel.findOne({ articleId: article.id }).orFail();
    expect(JSON.stringify(after.content)).toBe(JSON.stringify(before.content));
    expect(after.title).toBe(before.title);
  });

  it('refuses to delete a submitted article', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);

    await request(app).delete(`/api/articles/${article.id}`).set('Cookie', cookie).expect(409);
    expect(await ArticleModel.countDocuments({ _id: article.id })).toBe(1);
  });

  it('makes the version editable again after withdrawal', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/withdraw`)
      .set('Cookie', cookie)
      .expect(200);

    await request(app)
      .patch(`/api/articles/${article.id}`)
      .set('Cookie', cookie)
      .send({ content: doc('Edited after withdrawal.') })
      .expect(200);

    const version = await ArticleVersionModel.findOne({ articleId: article.id }).orFail();
    expect(JSON.stringify(version.content)).toContain('Edited after withdrawal.');
  });
});

// ---------------------------------------------------------------------------
// Withdraw
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/withdraw', () => {
  it('rejects an anonymous caller', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'SUBMITTED');

    await request(app).post(`/api/articles/${article.id}/withdraw`).expect(401);
  });

  it('returns a submitted article to DRAFT', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);

    const response = await request(app)
      .post(`/api/articles/${article.id}/withdraw`)
      .set('Cookie', cookie)
      .expect(200);

    expect(response.body.data.article.status).toBe('DRAFT');
  });

  it('withdraws from UNDER_REVIEW and clears the reviewer lock', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    // Simulates a Phase 5 reviewer claim.
    await ArticleModel.updateOne(
      { _id: article.id },
      {
        $set: {
          status: 'UNDER_REVIEW',
          'review.reviewerId': '000000000000000000000001',
          'review.claimedAt': new Date(),
          'review.lockExpiresAt': new Date(Date.now() + 60_000),
        },
      },
    );

    await request(app)
      .post(`/api/articles/${article.id}/withdraw`)
      .set('Cookie', cookie)
      .expect(200);

    const stored = await ArticleModel.findById(article.id).orFail();
    expect(stored.status).toBe('DRAFT');
    expect(stored.review?.reviewerId).toBeNull();
    expect(stored.review?.claimedAt).toBeNull();
    expect(stored.review?.lockExpiresAt).toBeNull();
  });

  it('refuses to withdraw from any state the documentation does not allow', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    const notWithdrawable = ARTICLE_STATUSES.filter(
      (status) => !WITHDRAWABLE_STATUSES.includes(status),
    );

    for (const status of notWithdrawable) {
      await forceStatus(article.id, status);

      const response = await request(app)
        .post(`/api/articles/${article.id}/withdraw`)
        .set('Cookie', cookie)
        .expect(409);

      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    }
  });

  it('does not let another user withdraw the article', async () => {
    const ownerCookie = await signIn();
    const article = await createReadyDraft(ownerCookie);
    await forceStatus(article.id, 'SUBMITTED');

    const attackerCookie = await signIn(OTHER_USER);

    await request(app)
      .post(`/api/articles/${article.id}/withdraw`)
      .set('Cookie', attackerCookie)
      .expect(404);

    expect((await ArticleModel.findById(article.id).orFail()).status).toBe('SUBMITTED');
  });

  it('lets only one of two concurrent withdrawals win', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'SUBMITTED');

    const results = await Promise.all([
      request(app).post(`/api/articles/${article.id}/withdraw`).set('Cookie', cookie),
      request(app).post(`/api/articles/${article.id}/withdraw`).set('Cookie', cookie),
    ]);

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await ArticleModel.findById(article.id).orFail()).status).toBe('DRAFT');
  });

  it('supports a full submit → withdraw → resubmit cycle', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/withdraw`)
      .set('Cookie', cookie)
      .expect(200);
    await request(app).post(`/api/articles/${article.id}/submit`).set('Cookie', cookie).expect(200);

    expect((await ArticleModel.findById(article.id).orFail()).status).toBe('SUBMITTED');
    // Still a single version: none of this cuts a new one.
    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Version creation
// ---------------------------------------------------------------------------

describe('POST /api/articles/:id/versions', () => {
  it('rejects an anonymous caller', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    await request(app).post(`/api/articles/${article.id}/versions`).expect(401);
  });

  it('creates the next version once changes have been requested', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    const response = await request(app)
      .post(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(201);

    expect(response.body.data.version.versionNumber).toBe(2);
    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(2);

    const stored = await ArticleModel.findById(article.id).orFail();
    expect(stored.currentVersionId?.toString()).toBe(response.body.data.version.id);
    // Creating a version does not advance the workflow.
    expect(stored.status).toBe('CHANGES_REQUESTED');
  });

  it('preserves the previous version untouched', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    const original = await ArticleVersionModel.findOne({ articleId: article.id }).orFail();

    await forceStatus(article.id, 'CHANGES_REQUESTED');
    await request(app)
      .post(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(201);

    const stillThere = await ArticleVersionModel.findById(original._id).orFail();
    expect(stillThere.versionNumber).toBe(1);
    expect(JSON.stringify(stillThere.content)).toBe(JSON.stringify(original.content));
  });

  it('copies the current content into the new version', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    const response = await request(app)
      .post(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(201);

    expect(JSON.stringify(response.body.data.version.content)).toContain('A real body.');
    expect(response.body.data.version.title).toBe('Compilers on Campus');
  });

  it('numbers successive versions without gaps or duplicates', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    for (const expected of [2, 3, 4]) {
      const response = await request(app)
        .post(`/api/articles/${article.id}/versions`)
        .set('Cookie', cookie)
        .expect(201);
      expect(response.body.data.version.versionNumber).toBe(expected);
    }

    const versions = await ArticleVersionModel.find({ articleId: article.id }).sort({
      versionNumber: 1,
    });
    expect(versions.map((v) => v.versionNumber)).toEqual([1, 2, 3, 4]);
  });

  it('refuses in any state other than CHANGES_REQUESTED', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);

    for (const status of ARTICLE_STATUSES.filter((s) => s !== 'CHANGES_REQUESTED')) {
      await forceStatus(article.id, status);

      const response = await request(app)
        .post(`/api/articles/${article.id}/versions`)
        .set('Cookie', cookie)
        .expect(409);

      expect(response.body.error.code).toBe('ARTICLE_INVALID_STATE');
    }

    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);
  });

  it('does not let another user create a version', async () => {
    const ownerCookie = await signIn();
    const article = await createReadyDraft(ownerCookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    const attackerCookie = await signIn(OTHER_USER);

    await request(app)
      .post(`/api/articles/${article.id}/versions`)
      .set('Cookie', attackerCookie)
      .expect(404);

    expect(await ArticleVersionModel.countDocuments({ articleId: article.id })).toBe(1);
  });

  it('lists every version, newest first', async () => {
    const cookie = await signIn();
    const article = await createReadyDraft(cookie);
    await forceStatus(article.id, 'CHANGES_REQUESTED');

    await request(app)
      .post(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(201);

    const response = await request(app)
      .get(`/api/articles/${article.id}/versions`)
      .set('Cookie', cookie)
      .expect(200);

    expect(
      (response.body.data.versions as Array<{ versionNumber: number }>).map((v) => v.versionNumber),
    ).toEqual([2, 1]);
  });
});

// ---------------------------------------------------------------------------
// Dashboard status filtering (status UI support)
// ---------------------------------------------------------------------------

describe('author dashboard status filtering', () => {
  it('filters the author’s articles by workflow status', async () => {
    const cookie = await signIn();
    const draft = await createReadyDraft(cookie, { title: 'Still a draft' });
    const submitted = await createReadyDraft(cookie, { title: 'Sent for review' });

    await request(app)
      .post(`/api/articles/${submitted.id}/submit`)
      .set('Cookie', cookie)
      .expect(200);

    const drafts = await request(app)
      .get('/api/me/articles?status=DRAFT')
      .set('Cookie', cookie)
      .expect(200);
    expect(drafts.body.data.total).toBe(1);
    expect(drafts.body.data.articles[0].id).toBe(draft.id);

    const inReview = await request(app)
      .get('/api/me/articles?status=SUBMITTED')
      .set('Cookie', cookie)
      .expect(200);
    expect(inReview.body.data.total).toBe(1);
    expect(inReview.body.data.articles[0].id).toBe(submitted.id);
  });
});
