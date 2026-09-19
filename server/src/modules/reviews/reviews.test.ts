import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from '../articles/article.model.js';
import { ReviewModel } from './review.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION, findCookie } from '../../test/helpers.js';
import type { UserRole } from '../users/user.types.js';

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

async function signIn(overrides: Record<string, unknown>): Promise<string> {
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
async function signInAs(role: UserRole, overrides: Record<string, unknown>): Promise<string> {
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
const REVIEWER_A = { email: 'rev.one@vcet.edu.in', username: 'rev.one', collegeId: 'R1' };
const REVIEWER_B = { email: 'rev.two@vcet.edu.in', username: 'rev.two', collegeId: 'R2' };
const ADMIN = { email: 'admin.user@vcet.edu.in', username: 'admin.user', collegeId: 'A1' };

function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

/** An article the author has submitted, ready to be claimed. */
async function submittedArticle(authorCookie: string): Promise<string> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', authorCookie)
    .send({ title: 'An Article For Review', content: doc('Please review this body.') })
    .expect(201);

  const id = created.body.data.article.id as string;
  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', authorCookie).expect(200);
  return id;
}

async function expireLock(articleId: string): Promise<void> {
  await ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'review.lockExpiresAt': new Date(Date.now() - 1000) } },
  );
}

const VALID_REVIEW = {
  decision: 'APPROVE',
  overallFeedback: 'Clear and well argued.',
  inlineComments: [
    {
      from: 1,
      to: 6,
      selectedText: 'Please',
      comment: 'Consider rewording.',
      errorType: 'CLARITY',
    },
  ],
};

// ---------------------------------------------------------------------------
// Authorization (D1: single role field)
// ---------------------------------------------------------------------------

describe('reviewer authorization', () => {
  it('denies every review route to a STUDENT', async () => {
    const cookie = await signIn(AUTHOR);

    for (const path of ['/api/reviews/available', '/api/reviews/my']) {
      const response = await request(app).get(path).set('Cookie', cookie).expect(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('denies review routes to a TEACHER', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        role: 'TEACHER',
        email: 'teach.rev@vcet.edu.in',
        password: 'CorrectHorse123',
        fullName: 'Teach Rev',
        username: 'teach.rev',
        collegeId: 'T7',
        department: 'IT',
      })
      .expect(201);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
    await UserModel.updateOne(
      { email: 'teach.rev@vcet.edu.in' },
      { $set: { teacherApprovalStatus: 'APPROVED' } },
    );
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teach.rev@vcet.edu.in', password: 'CorrectHorse123' })
      .expect(200);
    const cookie =
      findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';

    await request(app).get('/api/reviews/available').set('Cookie', cookie).expect(403);
  });

  it('denies review routes to anonymous callers', async () => {
    await request(app).get('/api/reviews/available').expect(401);
    await request(app).post('/api/reviews/000000000000000000000000/claim').expect(401);
  });

  it('allows a REVIEWER and an ADMIN', async () => {
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    await request(app).get('/api/reviews/available').set('Cookie', reviewerCookie).expect(200);
    await request(app).get('/api/reviews/available').set('Cookie', adminCookie).expect(200);
  });

  it('still refuses REVIEWER at registration', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...AUTHOR, email: 'sneaky@vcet.edu.in', username: 'sneaky', role: 'REVIEWER' })
      .expect(400);
  });
});

// ---------------------------------------------------------------------------
// Available queue
// ---------------------------------------------------------------------------

describe('GET /api/reviews/available', () => {
  it('lists submitted articles awaiting review', async () => {
    const authorCookie = await signIn(AUTHOR);
    await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    const response = await request(app)
      .get('/api/reviews/available')
      .set('Cookie', reviewerCookie)
      .expect(200);

    expect(response.body.data.articles).toHaveLength(1);
    const item = response.body.data.articles[0];
    expect(item.title).toBe('An Article For Review');
    expect(item.author.username).toBe(AUTHOR.username);
    expect(item.status).toBe('SUBMITTED');
  });

  it('excludes drafts and the reviewer’s own articles', async () => {
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    // A draft by someone else — not claimable.
    const authorCookie = await signIn(AUTHOR);
    await request(app)
      .post('/api/articles')
      .set('Cookie', authorCookie)
      .send({ title: 'Just a draft', content: doc('x') })
      .expect(201);

    // The reviewer's own submitted article — must not appear.
    const own = await request(app)
      .post('/api/articles')
      .set('Cookie', reviewerCookie)
      .send({ title: 'Reviewer own work', content: doc('Body text here.') })
      .expect(201);
    await request(app)
      .post(`/api/articles/${own.body.data.article.id as string}/submit`)
      .set('Cookie', reviewerCookie)
      .expect(200);

    const response = await request(app)
      .get('/api/reviews/available')
      .set('Cookie', reviewerCookie)
      .expect(200);

    expect(response.body.data.articles).toHaveLength(0);
  });

  it('hides an article that another reviewer holds', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    const response = await request(app)
      .get('/api/reviews/available')
      .set('Cookie', reviewerB)
      .expect(200);

    expect(response.body.data.articles).toHaveLength(0);
  });

  it('returns an expired-lock article to the queue (D3)', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);
    await expireLock(articleId);

    const response = await request(app)
      .get('/api/reviews/available')
      .set('Cookie', reviewerB)
      .expect(200);

    expect(response.body.data.articles).toHaveLength(1);
    // Status is unchanged — no undocumented transition was introduced.
    expect(response.body.data.articles[0].status).toBe('UNDER_REVIEW');
    expect(response.body.data.articles[0].lockExpiredAt).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Atomic claim — the critical Phase 5 test
// ---------------------------------------------------------------------------

describe('POST /api/reviews/:articleId/claim', () => {
  it('claims a submitted article and locks it', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    const response = await request(app)
      .post(`/api/reviews/${articleId}/claim`)
      .set('Cookie', reviewerCookie)
      .expect(200);

    expect(response.body.data.article.status).toBe('UNDER_REVIEW');
    expect(response.body.data.article.lockExpiresAt).toBeDefined();
    expect(response.body.data.article.content).toBeDefined();

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.status).toBe('UNDER_REVIEW');
    expect(stored.review?.reviewerId).not.toBeNull();
    expect(stored.review?.lockExpiresAt).toBeInstanceOf(Date);
  });

  it('CRITICAL: two reviewers claiming simultaneously — exactly one succeeds', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    const results = await Promise.all([
      request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA),
      request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerB),
    ]);

    const won = results.filter((r) => r.status === 200);
    const lost = results.filter((r) => r.status === 409);

    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]?.body.error.code).toBe('ARTICLE_ALREADY_CLAIMED');

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.review?.reviewerId).not.toBeNull();
  });

  it('survives many simultaneous claims with a single winner', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    const cookies = [reviewerA, reviewerB, reviewerA, reviewerB, reviewerA, reviewerB];
    const results = await Promise.all(
      cookies.map((cookie) =>
        request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', cookie),
      ),
    );

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await ArticleModel.countDocuments({ _id: articleId })).toBe(1);
  });

  it('refuses a second claim while the lock is live', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    const response = await request(app)
      .post(`/api/reviews/${articleId}/claim`)
      .set('Cookie', reviewerB)
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_ALREADY_CLAIMED');
  });

  it('allows a different reviewer to claim once the lock expires (D3)', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);
    await expireLock(articleId);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerB).expect(200);

    const stored = await ArticleModel.findById(articleId).orFail();
    const holder = await UserModel.findById(stored.review?.reviewerId).orFail();
    expect(holder.email).toBe(REVIEWER_B.email);
  });

  it('refuses to let an author claim their own article', async () => {
    // The author is also a reviewer here, which is the interesting case.
    const authorReviewer = await signInAs('REVIEWER', REVIEWER_A);

    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', authorReviewer)
      .send({ title: 'Self review attempt', content: doc('Body.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', authorReviewer).expect(200);

    const response = await request(app)
      .post(`/api/reviews/${id}/claim`)
      .set('Cookie', authorReviewer)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('refuses to claim a draft or a decided article', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    for (const status of ['DRAFT', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'PUBLISHED']) {
      await ArticleModel.updateOne({ _id: articleId }, { $set: { status } });
      await request(app)
        .post(`/api/reviews/${articleId}/claim`)
        .set('Cookie', reviewerCookie)
        .expect(409);
    }
  });

  it('returns 404 for an unknown article', async () => {
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);
    await request(app)
      .post('/api/reviews/000000000000000000000000/claim')
      .set('Cookie', reviewerCookie)
      .expect(404);
  });
});

// ---------------------------------------------------------------------------
// Release (D3)
// ---------------------------------------------------------------------------

describe('POST /api/reviews/:articleId/release', () => {
  it('releases the lock without changing the status', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    await request(app)
      .post(`/api/reviews/${articleId}/claim`)
      .set('Cookie', reviewerCookie)
      .expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}/release`)
      .set('Cookie', reviewerCookie)
      .expect(200);

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.status).toBe('UNDER_REVIEW');
    expect(stored.review?.reviewerId).toBeNull();
    expect(stored.review?.lockExpiresAt).toBeNull();
  });

  it('stops the releasing reviewer from submitting a review (D3)', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    await request(app)
      .post(`/api/reviews/${articleId}/claim`)
      .set('Cookie', reviewerCookie)
      .expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}/release`)
      .set('Cookie', reviewerCookie)
      .expect(200);

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewerCookie)
      .send(VALID_REVIEW)
      .expect(403);

    expect(await ReviewModel.countDocuments()).toBe(0);

    // Re-claiming restores the ability to review.
    await request(app)
      .post(`/api/reviews/${articleId}/claim`)
      .set('Cookie', reviewerCookie)
      .expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewerCookie)
      .send(VALID_REVIEW)
      .expect(201);
  });

  it('does not let another reviewer release someone else’s lock', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    await request(app)
      .post(`/api/reviews/${articleId}/release`)
      .set('Cookie', reviewerB)
      .expect(403);

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.review?.reviewerId).not.toBeNull();
  });

  it('lets an ADMIN override the lock and audits it (D4)', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    await request(app)
      .post(`/api/reviews/${articleId}/release`)
      .set('Cookie', adminCookie)
      .expect(200);

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.review?.reviewerId).toBeNull();

    const audit = await AuditLogModel.findOne({ action: 'REVIEW_LOCK_OVERRIDDEN' }).orFail();
    expect(audit.targetType).toBe('ARTICLE');
    expect(audit.targetId.toString()).toBe(articleId);
  });

  it('rejects releasing an unclaimed article', async () => {
    const authorCookie = await signIn(AUTHOR);
    const articleId = await submittedArticle(authorCookie);
    const reviewerCookie = await signInAs('REVIEWER', REVIEWER_A);

    await request(app)
      .post(`/api/reviews/${articleId}/release`)
      .set('Cookie', reviewerCookie)
      .expect(409);
  });
});

// ---------------------------------------------------------------------------
// Review decisions
// ---------------------------------------------------------------------------

describe('POST /api/reviews/:articleId', () => {
  async function claimed(): Promise<{ articleId: string; reviewer: string; author: string }> {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);
    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    return { articleId, reviewer, author };
  }

  it.each([
    ['APPROVE', 'APPROVED'],
    ['REQUEST_CHANGES', 'CHANGES_REQUESTED'],
    ['REJECT', 'REJECTED'],
  ])('applies %s → %s', async (decision, expectedStatus) => {
    const { articleId, reviewer } = await claimed();

    const response = await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, decision })
      .expect(201);

    expect(response.body.data.review.decision).toBe(decision);

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.status).toBe(expectedStatus);
    // The lock is cleared once a decision lands.
    expect(stored.review?.reviewerId).toBeNull();
    expect(stored.review?.lastReviewId).not.toBeNull();
  });

  it('persists inline comments bound to the reviewed version', async () => {
    const { articleId, reviewer } = await claimed();
    const article = await ArticleModel.findById(articleId).orFail();

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(201);

    const review = await ReviewModel.findOne({ articleId }).orFail();
    expect(review.articleVersionId.toString()).toBe(article.currentVersionId?.toString());
    expect(review.inlineComments).toHaveLength(1);
    expect(review.inlineComments[0]?.errorType).toBe('CLARITY');
  });

  it('records an audit entry for every decision (D4)', async () => {
    const { articleId, reviewer } = await claimed();

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, decision: 'REJECT', overallFeedback: 'Not suitable.' })
      .expect(201);

    const audit = await AuditLogModel.findOne({ action: 'REVIEW_DECISION_REJECT' }).orFail();
    expect(audit.targetId.toString()).toBe(articleId);
  });

  it('requires a reason for REJECT and REQUEST_CHANGES', async () => {
    const { articleId, reviewer } = await claimed();

    for (const decision of ['REJECT', 'REQUEST_CHANGES']) {
      const response = await request(app)
        .post(`/api/reviews/${articleId}`)
        .set('Cookie', reviewer)
        .send({ decision, overallFeedback: '   ', inlineComments: [] })
        .expect(400);

      expect(response.body.error.fields.overallFeedback).toBeDefined();
    }

    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('rejects invalid inline comments', async () => {
    const { articleId, reviewer } = await claimed();

    const bad = [
      { ...VALID_REVIEW, inlineComments: [{ ...VALID_REVIEW.inlineComments[0], to: 0, from: 5 }] },
      {
        ...VALID_REVIEW,
        inlineComments: [{ ...VALID_REVIEW.inlineComments[0], errorType: 'SARCASM' }],
      },
      { ...VALID_REVIEW, inlineComments: [{ ...VALID_REVIEW.inlineComments[0], from: -1 }] },
      { ...VALID_REVIEW, inlineComments: [{ ...VALID_REVIEW.inlineComments[0], comment: '' }] },
    ];

    for (const payload of bad) {
      await request(app)
        .post(`/api/reviews/${articleId}`)
        .set('Cookie', reviewer)
        .send(payload)
        .expect(400);
    }
  });

  it('accepts an approval with no overall feedback', async () => {
    // docs/PRD.md §20 demands a reason for a rejection, not for an approval.
    const { articleId, reviewer } = await claimed();

    const response = await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ decision: 'APPROVE', overallFeedback: '', inlineComments: [] })
      .expect(201);

    expect(response.body.data.review.overallFeedback).toBe('');
    expect((await ArticleModel.findById(articleId).orFail()).status).toBe('APPROVED');
  });

  it('rejects unknown fields in the body', async () => {
    const { articleId, reviewer } = await claimed();

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, reviewerId: '000000000000000000000000' })
      .expect(400);
  });

  it('refuses a review from a reviewer who does not hold the lock', async () => {
    const { articleId } = await claimed();
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewerB)
      .send(VALID_REVIEW)
      .expect(403);

    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('refuses a review once the lock has expired', async () => {
    const { articleId, reviewer } = await claimed();
    await expireLock(articleId);

    const response = await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(409);

    expect(response.body.error.code).toBe('REVIEW_LOCK_EXPIRED');
    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('refuses a second decision on an already-decided article', async () => {
    const { articleId, reviewer } = await claimed();

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(201);

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(409);

    expect(await ReviewModel.countDocuments()).toBe(1);
  });

  it('lets only one of two concurrent decisions land', async () => {
    const { articleId, reviewer } = await claimed();

    const results = await Promise.all([
      request(app).post(`/api/reviews/${articleId}`).set('Cookie', reviewer).send(VALID_REVIEW),
      request(app).post(`/api/reviews/${articleId}`).set('Cookie', reviewer).send(VALID_REVIEW),
    ]);

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await ReviewModel.countDocuments()).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Review history and immutability (D6, D7)
// ---------------------------------------------------------------------------

describe('review history', () => {
  it('is readable by the author, the assigned reviewer and an admin (D6)', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, decision: 'REQUEST_CHANGES', overallFeedback: 'Tighten it up.' })
      .expect(201);

    // Author reads their feedback.
    const authorView = await request(app)
      .get(`/api/reviews/${articleId}`)
      .set('Cookie', author)
      .expect(200);
    expect(authorView.body.data.reviews).toHaveLength(1);
    expect(authorView.body.data.reviews[0].overallFeedback).toBe('Tighten it up.');

    // Admin reads it too.
    await request(app).get(`/api/reviews/${articleId}`).set('Cookie', adminCookie).expect(200);
  });

  it('is hidden from an unrelated reviewer (D6)', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    const reviewerB = await signInAs('REVIEWER', REVIEWER_B);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    const response = await request(app)
      .get(`/api/reviews/${articleId}`)
      .set('Cookie', reviewerB)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('preserves every review across successive decisions', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, decision: 'REQUEST_CHANGES', overallFeedback: 'First pass.' })
      .expect(201);

    // A later round: the article goes back under review and is decided again.
    await ArticleModel.updateOne({ _id: articleId }, { $set: { status: 'SUBMITTED' } });
    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send({ ...VALID_REVIEW, decision: 'APPROVE', overallFeedback: 'Second pass.' })
      .expect(201);

    const history = await request(app)
      .get(`/api/reviews/${articleId}`)
      .set('Cookie', author)
      .expect(200);

    expect(history.body.data.reviews).toHaveLength(2);
    const feedback = (history.body.data.reviews as Array<{ overallFeedback: string }>).map(
      (r) => r.overallFeedback,
    );
    expect(feedback).toContain('First pass.');
    expect(feedback).toContain('Second pass.');
  });

  it('exposes no endpoint that edits or deletes a review (D7)', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    const created = await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(201);

    const reviewId = created.body.data.review.id as string;

    for (const method of ['patch', 'put', 'delete'] as const) {
      const response = await request(app)
        [method](`/api/reviews/${reviewId}`)
        .set('Cookie', reviewer)
        .send({ overallFeedback: 'rewritten' });
      expect(response.status).toBe(404);
    }

    const stored = await ReviewModel.findById(reviewId).orFail();
    expect(stored.overallFeedback).toBe(VALID_REVIEW.overallFeedback);
  });

  it('lists the reviewer’s own work and current locks', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);

    const mid = await request(app).get('/api/reviews/my').set('Cookie', reviewer).expect(200);
    expect(mid.body.data.current).toHaveLength(1);
    expect(mid.body.data.reviews).toHaveLength(0);

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(201);

    const after = await request(app).get('/api/reviews/my').set('Cookie', reviewer).expect(200);
    expect(after.body.data.current).toHaveLength(0);
    expect(after.body.data.reviews).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Admin reassignment (D4)
// ---------------------------------------------------------------------------

describe('POST /api/admin/reviews/:articleId/reassign', () => {
  it('is refused to reviewers and students', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);

    await request(app)
      .post(`/api/admin/reviews/${articleId}/reassign`)
      .set('Cookie', reviewer)
      .send({ reviewerId: '000000000000000000000000' })
      .expect(403);

    await request(app)
      .post(`/api/admin/reviews/${articleId}/reassign`)
      .set('Cookie', author)
      .send({ reviewerId: '000000000000000000000000' })
      .expect(403);
  });

  it('moves the claim to another reviewer and audits it', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    await signInAs('REVIEWER', REVIEWER_B);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);

    const targetId = (await UserModel.findOne({ email: REVIEWER_B.email }).orFail()).id as string;

    const response = await request(app)
      .post(`/api/admin/reviews/${articleId}/reassign`)
      .set('Cookie', adminCookie)
      .send({ reviewerId: targetId })
      .expect(200);

    expect(response.body.data.article.status).toBe('UNDER_REVIEW');

    const stored = await ArticleModel.findById(articleId).orFail();
    expect(stored.review?.reviewerId?.toString()).toBe(targetId);

    const audit = await AuditLogModel.findOne({ action: 'REVIEW_CLAIM_REASSIGNED' }).orFail();
    expect(audit.metadata).toMatchObject({ newReviewerId: targetId });
  });

  it('stops the displaced reviewer from submitting a review', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewerA = await signInAs('REVIEWER', REVIEWER_A);
    await signInAs('REVIEWER', REVIEWER_B);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewerA).expect(200);
    const targetId = (await UserModel.findOne({ email: REVIEWER_B.email }).orFail()).id as string;
    await request(app)
      .post(`/api/admin/reviews/${articleId}/reassign`)
      .set('Cookie', adminCookie)
      .send({ reviewerId: targetId })
      .expect(200);

    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewerA)
      .send(VALID_REVIEW)
      .expect(403);
  });

  it('refuses a target who is not an active reviewer', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const adminCookie = await signInAs('ADMIN', ADMIN);

    const studentId = (await UserModel.findOne({ email: AUTHOR.email }).orFail()).id as string;

    const response = await request(app)
      .post(`/api/admin/reviews/${articleId}/reassign`)
      .set('Cookie', adminCookie)
      .send({ reviewerId: studentId })
      .expect(400);

    expect(response.body.error.fields.reviewerId).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Audit log integrity (D4)
// ---------------------------------------------------------------------------

describe('audit log', () => {
  it('exposes no HTTP surface at all', async () => {
    const adminCookie = await signInAs('ADMIN', ADMIN);

    for (const path of ['/api/audit-logs', '/api/admin/audit-logs', '/api/audit']) {
      await request(app).get(path).set('Cookie', adminCookie).expect(404);
    }
  });

  it('stores no secrets and records the actor', async () => {
    const author = await signIn(AUTHOR);
    const articleId = await submittedArticle(author);
    const reviewer = await signInAs('REVIEWER', REVIEWER_A);

    await request(app).post(`/api/reviews/${articleId}/claim`).set('Cookie', reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${articleId}`)
      .set('Cookie', reviewer)
      .send(VALID_REVIEW)
      .expect(201);

    const entries = await AuditLogModel.find({});
    expect(entries.length).toBeGreaterThan(0);

    const serialised = JSON.stringify(entries);
    expect(serialised).not.toMatch(/password/i);
    expect(serialised).not.toMatch(/\$argon2/);
    expect(serialised).not.toContain(AUTHOR.email);

    for (const entry of entries) {
      expect(entry.actorId).toBeDefined();
      expect(entry.createdAt).toBeInstanceOf(Date);
    }
  });
});
