import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { publishedArticle, socialActors, type SocialActors } from '../../test/socialHelpers.js';
import { ArticleModel } from '../articles/article.model.js';
import { RemovalRequestModel } from './removalRequest.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';

/**
 * Phase 11 — removal requests (docs/API.md §12, docs/PRD.md §27,
 * docs/DATABASE.md §12).
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
let people: SocialActors;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
  people = await socialActors(app, mailbox);
});

describe('POST /api/articles/:id/removal-request', () => {
  it('lets the author request removal of their own published article', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'This article contains an error I cannot fix by editing.' })
      .expect(201);

    expect(response.body.data.request.status).toBe('PENDING');
    expect(response.body.data.request.article.id).toBe(articleId);

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.removal?.removalRequested).toBe(true);
    expect(article?.removal?.removalRequestId).not.toBeNull();
    expect(article?.status).toBe('PUBLISHED');
  });

  it('is forbidden for someone other than the author', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    const response = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.reader)
      .send({ reason: 'I just do not like it.' })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('requires an authenticated session', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .send({ reason: 'Anonymous attempt.' })
      .expect(401);
  });

  it('refuses a request for an article that is not published', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Still a draft', content: { type: 'doc', content: [] } })
      .expect(201);
    const draftId = created.body.data.article.id as string;

    const response = await request(app)
      .post(`/api/articles/${draftId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Never mind.' })
      .expect(409);

    expect(response.body.error.code).toBe('ARTICLE_NOT_INTERACTABLE');
  });

  it('rejects a reason over the documented length', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'x'.repeat(501) })
      .expect(400);
  });

  it('is idempotent while a request is pending — no second row is created', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    const first = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'First reason.' })
      .expect(201);

    const second = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Second reason, ignored.' })
      .expect(200);

    expect(second.body.data.request.id).toBe(first.body.data.request.id);
    expect(second.body.data.request.reason).toBe('First reason.');

    const count = await RemovalRequestModel.countDocuments({ articleId }).exec();
    expect(count).toBe(1);
  });

  it('lets exactly one of several concurrent requests create a row', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        request(app)
          .post(`/api/articles/${articleId}/removal-request`)
          .set('Cookie', people.author)
          .send({ reason: 'Concurrent attempt.' }),
      ),
    );

    const statuses = results.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 200, 201]);

    const count = await RemovalRequestModel.countDocuments({ articleId }).exec();
    expect(count).toBe(1);
  });
});

describe('GET /api/admin/removal-requests', () => {
  it('is reachable by an admin and forbidden for everyone else', async () => {
    await request(app).get('/api/admin/removal-requests').set('Cookie', people.admin).expect(200);
    await request(app)
      .get('/api/admin/removal-requests')
      .set('Cookie', people.reviewer)
      .expect(403);
    await request(app).get('/api/admin/removal-requests').set('Cookie', people.reader).expect(403);
    await request(app).get('/api/admin/removal-requests').expect(401);
  });

  it('lists a pending request with article and requester summaries', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Outdated information.' })
      .expect(201);

    const response = await request(app)
      .get('/api/admin/removal-requests')
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.total).toBe(1);
    const [entry] = response.body.data.requests;
    expect(entry.status).toBe('PENDING');
    expect(entry.article.id).toBe(articleId);
    expect(entry.requester.username).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain('@vcet.edu.in');
  });

  it('filters by status', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Please remove.' })
      .expect(201);

    const resolved = await request(app)
      .get('/api/admin/removal-requests')
      .query({ status: 'REJECTED' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(resolved.body.data.total).toBe(0);

    const pending = await request(app)
      .get('/api/admin/removal-requests')
      .query({ status: 'PENDING' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(pending.body.data.total).toBe(1);
  });
});

describe('PATCH /api/admin/removal-requests/:id', () => {
  it('approves the request, unpublishes the article, and clears the pending flag', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'This should come down.' })
      .expect(201);
    const requestId = filed.body.data.request.id as string;

    const response = await request(app)
      .patch(`/api/admin/removal-requests/${requestId}`)
      .set('Cookie', people.admin)
      .send({ status: 'APPROVED', adminComment: 'Agreed.' })
      .expect(200);

    expect(response.body.data.request.status).toBe('APPROVED');
    expect(response.body.data.request.adminComment).toBe('Agreed.');

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.status).toBe('UNPUBLISHED');
    expect(article?.removal?.removalRequested).toBe(false);

    const audit = await AuditLogModel.findOne({ action: 'REMOVAL_REQUEST_APPROVED' }).exec();
    expect(audit).not.toBeNull();
  });

  it('rejects the request and leaves the article published', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Please remove this.' })
      .expect(201);
    const requestId = filed.body.data.request.id as string;

    const response = await request(app)
      .patch(`/api/admin/removal-requests/${requestId}`)
      .set('Cookie', people.admin)
      .send({ status: 'REJECTED' })
      .expect(200);

    expect(response.body.data.request.status).toBe('REJECTED');

    const article = await ArticleModel.findById(articleId).exec();
    expect(article?.status).toBe('PUBLISHED');
    expect(article?.removal?.removalRequested).toBe(false);

    const audit = await AuditLogModel.findOne({ action: 'REMOVAL_REQUEST_REJECTED' }).exec();
    expect(audit).not.toBeNull();
  });

  it('allows a new request to be filed after the previous one is resolved', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const first = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'First try.' })
      .expect(201);

    await request(app)
      .patch(`/api/admin/removal-requests/${first.body.data.request.id as string}`)
      .set('Cookie', people.admin)
      .send({ status: 'REJECTED' })
      .expect(200);

    const second = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Second try.' })
      .expect(201);

    expect(second.body.data.request.id).not.toBe(first.body.data.request.id);

    const pendingCount = await RemovalRequestModel.countDocuments({
      articleId,
      status: 'PENDING',
    }).exec();
    expect(pendingCount).toBe(1);
  });

  it('refuses to resolve an already-resolved request', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Remove please.' })
      .expect(201);
    const requestId = filed.body.data.request.id as string;

    await request(app)
      .patch(`/api/admin/removal-requests/${requestId}`)
      .set('Cookie', people.admin)
      .send({ status: 'REJECTED' })
      .expect(200);

    const response = await request(app)
      .patch(`/api/admin/removal-requests/${requestId}`)
      .set('Cookie', people.admin)
      .send({ status: 'APPROVED' })
      .expect(409);

    expect(response.body.error.code).toBe('REMOVAL_REQUEST_ALREADY_RESOLVED');
  });

  it('lets exactly one of two concurrent resolutions win', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Race this.' })
      .expect(201);
    const requestId = filed.body.data.request.id as string;

    const results = await Promise.all([
      request(app)
        .patch(`/api/admin/removal-requests/${requestId}`)
        .set('Cookie', people.admin)
        .send({ status: 'APPROVED' }),
      request(app)
        .patch(`/api/admin/removal-requests/${requestId}`)
        .set('Cookie', people.admin)
        .send({ status: 'REJECTED' }),
    ]);

    const statuses = results.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('is forbidden for a reviewer', async () => {
    const { id: articleId } = await publishedArticle(app, people);
    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Remove.' })
      .expect(201);

    await request(app)
      .patch(`/api/admin/removal-requests/${filed.body.data.request.id as string}`)
      .set('Cookie', people.reviewer)
      .send({ status: 'APPROVED' })
      .expect(403);
  });

  it('returns 404 for an unknown request', async () => {
    await request(app)
      .patch('/api/admin/removal-requests/000000000000000000000000')
      .set('Cookie', people.admin)
      .send({ status: 'APPROVED' })
      .expect(404);
  });
});
