import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  socialActors,
  publishedArticle,
  postComment,
  type SocialActors,
} from '../../test/socialHelpers.js';

/**
 * Admin analytics — `GET /api/admin/analytics/overview` and `/articles`
 * (docs/API.md §13, docs/PRD.md §6.4, §32.3, Phase 10 decision BD-11).
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

let people: SocialActors;

beforeEach(async () => {
  mailbox.reset();
  await seedCategories();
  people = await socialActors(app, mailbox);
});

describe('admin analytics — authorization', () => {
  it.each([
    ['the overview', '/api/admin/analytics/overview'],
    ['the article table', '/api/admin/analytics/articles'],
  ])('%s requires authentication', async (_label, path) => {
    await request(app).get(path).expect(401);
  });

  it.each([
    ['the overview', '/api/admin/analytics/overview'],
    ['the article table', '/api/admin/analytics/articles'],
  ])('%s refuses an ordinary reader', async (_label, path) => {
    await request(app).get(path).set('Cookie', people.reader).expect(403);
  });

  it.each([
    ['the overview', '/api/admin/analytics/overview'],
    ['the article table', '/api/admin/analytics/articles'],
  ])('%s refuses a reviewer', async (_label, path) => {
    await request(app).get(path).set('Cookie', people.reviewer).expect(403);
  });

  it.each([
    ['the overview', '/api/admin/analytics/overview'],
    ['the article table', '/api/admin/analytics/articles'],
  ])('%s admits an admin', async (_label, path) => {
    await request(app).get(path).set('Cookie', people.admin).expect(200);
  });
});

describe('GET /api/admin/analytics/overview', () => {
  it('reports platform totals', async () => {
    const article = await publishedArticle(app, people, 'Platform Piece');

    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/repost`)
      .set('Cookie', people.reviewer)
      .expect(200);
    await postComment(app, people.reader, article.id, 'Counted on the platform.');

    const response = await request(app)
      .get('/api/admin/analytics/overview')
      .set('Cookie', people.admin)
      .expect(200);

    const overview = response.body.data.overview;
    // The four seeded actors: author, reader, reviewer, admin.
    expect(overview.totalUsers).toBe(4);
    expect(overview.totalPublishedArticles).toBe(1);
    expect(overview.totalViews).toBe(1);
    expect(overview.totalLikes).toBe(1);
    expect(overview.totalComments).toBe(1);
    expect(overview.totalReposts).toBe(1);
  });

  it('carries exactly the documented fields and no moderation figures', async () => {
    const response = await request(app)
      .get('/api/admin/analytics/overview')
      .set('Cookie', people.admin)
      .expect(200);

    expect(Object.keys(response.body.data.overview).sort()).toEqual([
      'totalComments',
      'totalLikes',
      'totalPublishedArticles',
      'totalReposts',
      'totalUsers',
      'totalViews',
    ]);
  });

  it('counts only published articles in the published total', async () => {
    await publishedArticle(app, people, 'Published One');
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'A Draft' })
      .expect(201);

    const response = await request(app)
      .get('/api/admin/analytics/overview')
      .set('Cookie', people.admin)
      .expect(200);

    expect(response.body.data.overview.totalPublishedArticles).toBe(1);
  });
});

describe('GET /api/admin/analytics/articles', () => {
  it('lists articles most-viewed first', async () => {
    const quiet = await publishedArticle(app, people, 'Quiet Piece');
    const popular = await publishedArticle(app, people, 'Popular Piece');

    await request(app)
      .post(`/api/articles/${popular.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${popular.id}/view`)
      .set('Cookie', people.reviewer)
      .expect(200);
    await request(app)
      .post(`/api/articles/${quiet.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .get('/api/admin/analytics/articles')
      .set('Cookie', people.admin)
      .expect(200);

    const titles = (response.body.data.articles as { title: string }[]).map((row) => row.title);
    expect(titles).toEqual(['Popular Piece', 'Quiet Piece']);
    expect(response.body.data.articles[0].views).toBe(2);
  });

  it('includes unpublished articles, labelled with their status', async () => {
    const article = await publishedArticle(app, people, 'Withdrawn Piece');
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);
    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app)
      .get('/api/admin/analytics/articles')
      .set('Cookie', people.admin)
      .expect(200);

    const row = (
      response.body.data.articles as { title: string; status: string; views: number }[]
    ).find((entry) => entry.title === 'Withdrawn Piece');

    expect(row?.status).toBe('UNPUBLISHED');
    expect(row?.views).toBe(1);
  });

  it('carries the article’s author identity without an email address', async () => {
    await publishedArticle(app, people, 'Attributed Piece');

    const response = await request(app)
      .get('/api/admin/analytics/articles')
      .set('Cookie', people.admin)
      .expect(200);

    const row = response.body.data.articles[0];
    expect(row.author.username).toBe('asha.patil');
    expect(Object.keys(row.author).sort()).toEqual([
      'fullName',
      'id',
      'isFormerMember',
      'profilePhoto',
      'username',
    ]);
  });

  it('paginates', async () => {
    for (let index = 0; index < 3; index += 1) {
      await publishedArticle(app, people, `Admin Piece ${String(index)}`);
    }

    const pageOne = await request(app)
      .get('/api/admin/analytics/articles?page=1&limit=2')
      .set('Cookie', people.admin)
      .expect(200);
    const pageTwo = await request(app)
      .get('/api/admin/analytics/articles?page=2&limit=2')
      .set('Cookie', people.admin)
      .expect(200);

    expect(pageOne.body.data.articles).toHaveLength(2);
    expect(pageTwo.body.data.articles).toHaveLength(1);
    expect(pageOne.body.data.total).toBe(3);

    const idsOne = (pageOne.body.data.articles as { id: string }[]).map((row) => row.id);
    const idsTwo = (pageTwo.body.data.articles as { id: string }[]).map((row) => row.id);
    expect(idsOne.some((id) => idsTwo.includes(id))).toBe(false);
  });

  it('rejects an unknown query parameter', async () => {
    await request(app)
      .get('/api/admin/analytics/articles?status=PUBLISHED')
      .set('Cookie', people.admin)
      .expect(400);
  });
});
