import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CategoryModel } from '../categories/category.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, type SocialActors } from '../../test/socialHelpers.js';
import { publishedArticleWithMeta } from '../../test/discoveryHelpers.js';

/** The personalized feed (docs/PRD.md §14, Phase 9 decision BD-7). */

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

async function categoryId(slug: string): Promise<string> {
  const category = await CategoryModel.findOne({ slug }).exec();
  if (!category) throw new Error(`Seed category missing: ${slug}`);
  return category.id as string;
}

function titles(response: { body: { data: { articles: { title: string }[] } } }): string[] {
  return response.body.data.articles.map((a) => a.title);
}

describe('GET /api/me/feed', () => {
  it('requires authentication', async () => {
    await request(app).get('/api/me/feed').expect(401);
  });

  it('returns followed-category articles, newest first', async () => {
    const tech = await categoryId('technology');
    const career = await categoryId('career');

    await publishedArticleWithMeta(app, people, { title: 'Tech Older', categoryId: tech });
    await publishedArticleWithMeta(app, people, { title: 'Tech Newer', categoryId: tech });
    await publishedArticleWithMeta(app, people, { title: 'Career Piece', categoryId: career });

    await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);

    const response = await request(app)
      .get('/api/me/feed')
      .set('Cookie', people.reader)
      .expect(200);

    const feedTitles = titles(response);
    expect(feedTitles).toContain('Tech Older');
    expect(feedTitles).toContain('Tech Newer');
    expect(feedTitles).not.toContain('Career Piece');
    expect(feedTitles.indexOf('Tech Newer')).toBeLessThan(feedTitles.indexOf('Tech Older'));
  });

  it('falls back to Latest when the user follows nothing', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Latest Fallback Piece' });

    const response = await request(app)
      .get('/api/me/feed')
      .set('Cookie', people.reader)
      .expect(200);

    expect(titles(response)).toContain('Latest Fallback Piece');
  });

  it('only ever returns PUBLISHED articles', async () => {
    const tech = await categoryId('technology');
    await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);

    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Draft In Followed Category', categoryId: tech })
      .expect(201);

    const response = await request(app)
      .get('/api/me/feed')
      .set('Cookie', people.reader)
      .expect(200);

    expect(titles(response)).not.toContain('Draft In Followed Category');
  });
});
