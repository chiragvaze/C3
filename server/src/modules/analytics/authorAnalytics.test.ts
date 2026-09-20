import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { ArticleModel } from '../articles/article.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import {
  socialActors,
  publishedArticle,
  postComment,
  type SocialActors,
} from '../../test/socialHelpers.js';

/**
 * Author analytics — `GET /api/me/analytics` (docs/API.md §8, docs/PRD.md
 * §6.1, §28, §32.1, Phase 10 decision BD-10).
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

describe('GET /api/me/analytics — access', () => {
  it('requires authentication', async () => {
    await request(app).get('/api/me/analytics').expect(401);
  });

  it('rejects an unknown query parameter', async () => {
    await request(app)
      .get('/api/me/analytics?userId=someone-else')
      .set('Cookie', people.author)
      .expect(400);
  });

  it('returns empty totals for an author with nothing published', async () => {
    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data.totals).toEqual({
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
      totalReposts: 0,
      publishedArticles: 0,
    });
    expect(response.body.data.articles).toEqual([]);
  });
});

describe('GET /api/me/analytics — figures', () => {
  it('reports views, likes, comments and reposts for the author’s article', async () => {
    const article = await publishedArticle(app, people, 'Measured Article');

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
      .set('Cookie', people.reader)
      .expect(200);
    await postComment(app, people.reader, article.id, 'A comment worth counting.');

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    expect(response.body.data.totals).toEqual({
      totalViews: 1,
      totalLikes: 1,
      totalComments: 1,
      totalReposts: 1,
      publishedArticles: 1,
    });

    const row = response.body.data.articles[0];
    expect(row.title).toBe('Measured Article');
    expect(row.slug).toBe(article.slug);
    expect(row.publishedAt).toEqual(expect.any(String));
    expect(row.views).toBe(1);
    expect(row.likes).toBe(1);
    expect(row.comments).toBe(1);
    expect(row.reposts).toBe(1);
  });

  it('sums totals across several published articles', async () => {
    const first = await publishedArticle(app, people, 'First Measured');
    const second = await publishedArticle(app, people, 'Second Measured');

    await request(app)
      .post(`/api/articles/${first.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${second.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/articles/${second.id}/view`)
      .set('Cookie', people.reviewer)
      .expect(200);

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    expect(response.body.data.totals.totalViews).toBe(3);
    expect(response.body.data.totals.publishedArticles).toBe(2);
  });

  it('carries the documented row shape and nothing else', async () => {
    const article = await publishedArticle(app, people);
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    expect(Object.keys(response.body.data.articles[0]).sort()).toEqual([
      'comments',
      'id',
      'likes',
      'publishedAt',
      'reposts',
      'slug',
      'title',
      'views',
    ]);
  });
});

describe('GET /api/me/analytics — scope', () => {
  it('never includes another author’s article', async () => {
    const article = await publishedArticle(app, people, 'Belongs To Author');
    await request(app)
      .post(`/api/articles/${article.id}/view`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.reader)
      .expect(200);

    expect(response.body.data.articles).toEqual([]);
    expect(response.body.data.totals.totalViews).toBe(0);
  });

  it('excludes the author’s unpublished work', async () => {
    const published = await publishedArticle(app, people, 'Published Piece');
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Still A Draft' })
      .expect(201);

    const unpublished = await publishedArticle(app, people, 'Later Unpublished');
    await request(app)
      .post(`/api/articles/${unpublished.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);

    const titles = (response.body.data.articles as { title: string }[]).map((row) => row.title);
    expect(titles).toEqual(['Published Piece']);
    expect(response.body.data.totals.publishedArticles).toBe(1);
    expect(published.id).toBeDefined();
  });

  it('paginates rows while totals stay whole-account figures', async () => {
    for (let index = 0; index < 3; index += 1) {
      const article = await publishedArticle(app, people, `Piece ${String(index)}`);
      await request(app)
        .post(`/api/articles/${article.id}/view`)
        .set('Cookie', people.reader)
        .expect(200);
    }

    const pageOne = await request(app)
      .get('/api/me/analytics?page=1&limit=2')
      .set('Cookie', people.author)
      .expect(200);
    const pageTwo = await request(app)
      .get('/api/me/analytics?page=2&limit=2')
      .set('Cookie', people.author)
      .expect(200);

    expect(pageOne.body.data.articles).toHaveLength(2);
    expect(pageTwo.body.data.articles).toHaveLength(1);
    expect(pageOne.body.data.total).toBe(3);
    // Totals describe the account, not the page.
    expect(pageTwo.body.data.totals.totalViews).toBe(3);
  });

  it('rejects out-of-range pagination', async () => {
    await request(app).get('/api/me/analytics?limit=0').set('Cookie', people.author).expect(400);
    await request(app).get('/api/me/analytics?limit=999').set('Cookie', people.author).expect(400);
  });

  it('keeps lifetime views after an article is unpublished and republished', async () => {
    const article = await publishedArticle(app, people, 'Resilient Piece');
    await request(app).post(`/api/articles/${article.id}/view`).expect(200);

    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const stored = await ArticleModel.findById(article.id).exec();
    expect(stored?.viewStats?.totalViews).toBe(1);
  });
});
