import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { buildTestApp, CapturingEmailTransport } from './helpers.js';
import { setEmailTransport } from '../modules/email/email.service.js';
import { doc, publishedArticle, socialActors, type SocialActors } from './socialHelpers.js';
import { countQueries } from './queryCounter.js';
import * as reviewService from '../modules/reviews/review.service.js';
import * as commentService from '../modules/comments/comment.service.js';
import * as removalRequestService from '../modules/removals/removalRequest.service.js';
import { UserModel } from '../modules/users/user.model.js';

/**
 * N+1 regression guard (Phase 15, docs/PRD.md §43 — "efficient reviewer queue
 * queries").
 *
 * Three list-building paths previously issued one extra query per row —
 * proven with `mongoose.set('debug', ...)` against a real dataset before the
 * fix (recorded in the Phase 15 report), fixed by batching author/category/
 * reviewer/version lookups the same way `article.service.ts`'s
 * `buildPublicSummaries` already did.
 *
 * These tests assert the query count stays *bounded* as the dataset grows —
 * a small constant, not a number that scales with row count — so a future
 * change that reintroduces a per-row lookup fails here rather than only
 * showing up as a slow endpoint in production.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
let people: SocialActors;

const ROWS = 15;

beforeAll(async () => {
  app = await buildTestApp();
  setEmailTransport(mailbox);
});

// Fresh actors per test: `setup.ts` truncates every collection after each
// test, which would otherwise leave `people`'s session cookies pointing at
// users that no longer exist.
beforeEach(async () => {
  mailbox.reset();
  people = await socialActors(app, mailbox);
});

describe('reviewer queue: listAvailable', () => {
  it(`issues a bounded number of queries for ${ROWS} submitted articles, not one per article`, async () => {
    for (let i = 0; i < ROWS; i += 1) {
      const created = await request(app)
        .post('/api/articles')
        .set('Cookie', people.author)
        .send({ title: `Queue Article ${i}`, content: doc('Body.') })
        .expect(201);
      await request(app)
        .post(`/api/articles/${created.body.data.article.id}/submit`)
        .set('Cookie', people.author)
        .expect(200);
    }

    const reviewer = await UserModel.findOne({ email: 'rev.one@vcet.edu.in' }).orFail();

    const { result, count } = await countQueries(() => reviewService.listAvailable(reviewer));

    expect(result).toHaveLength(ROWS);
    // 1 (the article query) + up to 2 (batched author/category lookups).
    // Was `1 + 2×ROWS` (31 for this dataset) before batching.
    expect(count).toBeLessThanOrEqual(3);
  });
});

describe('reviewer review history: listMyReviews / listArticleReviews', () => {
  it('issues a bounded number of queries for a reviewer with many past reviews', async () => {
    // Each review needs its own approved article so the reviewer accumulates
    // real history rather than repeatedly reviewing the same one.
    for (let i = 0; i < ROWS; i += 1) {
      const created = await request(app)
        .post('/api/articles')
        .set('Cookie', people.author)
        .send({ title: `History Article ${i}`, content: doc('Body.') })
        .expect(201);
      const id = created.body.data.article.id as string;
      await request(app)
        .post(`/api/articles/${id}/submit`)
        .set('Cookie', people.author)
        .expect(200);
      await request(app)
        .post(`/api/reviews/${id}/claim`)
        .set('Cookie', people.reviewer)
        .expect(200);
      await request(app)
        .post(`/api/reviews/${id}`)
        .set('Cookie', people.reviewer)
        .send({ decision: 'APPROVE', overallFeedback: 'Fine.', inlineComments: [] })
        .expect(201);
    }

    const reviewer = await UserModel.findOne({ email: 'rev.one@vcet.edu.in' }).orFail();

    const { result, count } = await countQueries(() => reviewService.listMyReviews(reviewer));

    expect(result.reviews.length).toBeGreaterThanOrEqual(ROWS);
    // locked-articles query + reviews query + up to 4 batched lookups
    // (author/category for `current`, reviewer/version for `reviews`).
    // Was `2 + 2×locked.length + 2×reviews.length` before batching.
    expect(count).toBeLessThanOrEqual(6);
  });
});

describe('comment listing: author hydration', () => {
  it(`issues a bounded number of queries for ${ROWS} distinct commenters`, async () => {
    const article = await publishedArticle(app, people, 'A Thread Worth Reading');

    // A distinct commenter per row — the case that actually stresses author
    // hydration; the same author repeated would not have proven anything.
    for (let i = 0; i < ROWS; i += 1) {
      const email = `commenter.${i}@vcet.edu.in`;
      await request(app)
        .post('/api/auth/register')
        .send({
          role: 'STUDENT',
          email,
          password: 'CorrectHorse123',
          fullName: `Commenter ${i}`,
          username: `commenter.${i}`,
          collegeId: `S${1000 + i}`,
          department: 'Computer Engineering',
          year: 1,
        })
        .expect(201);
      await request(app)
        .post('/api/auth/verify-email')
        .send({ token: mailbox.tokenFromLast() })
        .expect(200);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'CorrectHorse123' })
        .expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0] ?? '';

      await request(app)
        .post(`/api/articles/${article.id}/comments`)
        .set('Cookie', cookie)
        .send({ content: `Comment number ${i}.` })
        .expect(201);
    }

    const { result, count } = await countQueries(() =>
      commentService.listComments(article.id, undefined, { page: 1, limit: 50 }),
    );

    expect(result.comments.length).toBeGreaterThanOrEqual(ROWS);
    // A small constant (article load, top-level find, live count, replies,
    // one batched author `$in`) — was `~4 + distinctAuthors` before batching,
    // which would put this well past 15 for this dataset.
    expect(count).toBeLessThanOrEqual(8);
  });
});

describe('admin removal-requests queue: requester hydration', () => {
  it(`issues a bounded number of queries for ${ROWS} requests from distinct authors`, async () => {
    for (let i = 0; i < ROWS; i += 1) {
      const email = `remover.${i}@vcet.edu.in`;
      await request(app)
        .post('/api/auth/register')
        .send({
          role: 'STUDENT',
          email,
          password: 'CorrectHorse123',
          fullName: `Remover ${i}`,
          username: `remover.${i}`,
          collegeId: `S${2000 + i}`,
          department: 'Computer Engineering',
          year: 1,
        })
        .expect(201);
      await request(app)
        .post('/api/auth/verify-email')
        .send({ token: mailbox.tokenFromLast() })
        .expect(200);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'CorrectHorse123' })
        .expect(200);
      const cookie = (login.headers['set-cookie'] as unknown as string[])[0] ?? '';

      const authorPeople: SocialActors = { ...people, author: cookie };
      const article = await publishedArticle(app, authorPeople, `Removable ${i}`);

      await request(app)
        .post(`/api/articles/${article.id}/removal-request`)
        .set('Cookie', cookie)
        .send({ reason: 'No longer relevant.' })
        .expect(201);
    }

    const { result, count } = await countQueries(() =>
      removalRequestService.listRemovalRequestsForAdmin({ page: 1, limit: 50 }),
    );

    expect(result.requests.length).toBeGreaterThanOrEqual(ROWS);
    // A small constant (requests query, count, batched article `$in`,
    // batched requester `$in`) — was `1 + distinctRequesters` before
    // batching, which would put this at 16 for this dataset.
    expect(count).toBeLessThanOrEqual(6);
  });
});
