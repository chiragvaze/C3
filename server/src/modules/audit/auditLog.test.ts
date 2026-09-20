import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { publishedArticle, socialActors, type SocialActors } from '../../test/socialHelpers.js';

/**
 * Phase 11 — the admin audit-log viewer (docs/PRD.md §45, docs/SECURITY.md §20).
 *
 * Read-only by construction: there is no route other than `GET` under
 * `/api/admin/audit-logs`, so this suite checks access, content and
 * filtering rather than a write path that does not exist.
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

describe('GET /api/admin/audit-logs', () => {
  it('is reachable by an admin and forbidden for everyone else', async () => {
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.admin).expect(200);
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.reviewer).expect(403);
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.reader).expect(403);
    await request(app).get('/api/admin/audit-logs').expect(401);
  });

  it('records the publication that happened while building a fixture, with the actor resolved', async () => {
    await publishedArticle(app, people);

    const response = await request(app)
      .get('/api/admin/audit-logs')
      .query({ action: 'ARTICLE_PUBLISHED' })
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.total).toBeGreaterThanOrEqual(1);
    const [entry] = response.body.data.logs;
    expect(entry.action).toBe('ARTICLE_PUBLISHED');
    expect(entry.actor.username).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toContain('@vcet.edu.in');
  });

  it('records a report resolution and a removal-request decision', async () => {
    const { id: articleId } = await publishedArticle(app, people);

    await request(app)
      .post(`/api/articles/${articleId}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM' })
      .expect(201);
    const reportId = (await request(app).get('/api/admin/reports').set('Cookie', people.admin)).body
      .data.reports[0].id as string;
    await request(app)
      .patch(`/api/admin/reports/${reportId}`)
      .set('Cookie', people.admin)
      .send({ action: 'DISMISS' })
      .expect(200);

    const filed = await request(app)
      .post(`/api/articles/${articleId}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Retracting this.' })
      .expect(201);
    await request(app)
      .patch(`/api/admin/removal-requests/${filed.body.data.request.id as string}`)
      .set('Cookie', people.admin)
      .send({ status: 'REJECTED' })
      .expect(200);

    const dismissed = await request(app)
      .get('/api/admin/audit-logs')
      .query({ action: 'REPORT_DISMISSED' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(dismissed.body.data.total).toBe(1);

    const rejected = await request(app)
      .get('/api/admin/audit-logs')
      .query({ action: 'REMOVAL_REQUEST_REJECTED' })
      .set('Cookie', people.admin)
      .expect(200);
    expect(rejected.body.data.total).toBe(1);
  });

  it('filters by targetType and paginates', async () => {
    await publishedArticle(app, people, 'First Article');
    await publishedArticle(app, people, 'Second Article');

    const filtered = await request(app)
      .get('/api/admin/audit-logs')
      .query({ targetType: 'ARTICLE', page: 1, limit: 1 })
      .set('Cookie', people.admin)
      .expect(200);

    expect(filtered.body.data.logs).toHaveLength(1);
    expect(filtered.body.data.total).toBeGreaterThanOrEqual(2);
  });

  it('rejects an unknown query parameter', async () => {
    await request(app)
      .get('/api/admin/audit-logs')
      .query({ bogus: 'x' })
      .set('Cookie', people.admin)
      .expect(400);
  });
});
