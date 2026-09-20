import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CategoryModel } from '../categories/category.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, type SocialActors } from '../../test/socialHelpers.js';
import { createTag, publishedArticleWithMeta, setEngagement } from '../../test/discoveryHelpers.js';

/**
 * Explore: filters, sorting, pagination, privacy (docs/API.md §15, Phase 9
 * decisions BD-5/BD-6, §13 of the Phase 9 plan).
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

async function categoryId(slug: string): Promise<string> {
  const category = await CategoryModel.findOne({ slug }).exec();
  if (!category) throw new Error(`Seed category missing: ${slug}`);
  return category.id as string;
}

describe('GET /api/explore — status and shape', () => {
  it('returns only PUBLISHED articles: every other status is absent', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Visible Piece' });

    // A draft by the same author must never surface on a public surface.
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Invisible Draft' })
      .expect(201);

    const response = await request(app).get('/api/explore').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toContain('Visible Piece');
    expect(titles).not.toContain('Invisible Draft');
    expect(response.body.data.articles).toHaveLength(1);
  });

  it('rejects an unknown query parameter (strictObject)', async () => {
    await request(app).get('/api/explore?bogus=1').expect(400);
  });

  it('rejects sort=trending — trending is its own endpoint', async () => {
    await request(app).get('/api/explore?sort=trending').expect(400);
  });

  it('rejects out-of-range pagination', async () => {
    await request(app).get('/api/explore?limit=0').expect(400);
    await request(app).get('/api/explore?limit=999').expect(400);
  });

  it('anonymous viewer is null; signed-in caller sees only their own state', async () => {
    const article = await publishedArticleWithMeta(app, people);
    await request(app).post(`/api/articles/${article.id}/like`).set('Cookie', people.reader);

    const anon = await request(app).get('/api/explore').expect(200);
    expect(anon.body.data.articles[0].viewer).toBeNull();

    const asReader = await request(app)
      .get('/api/explore')
      .set('Cookie', people.reader)
      .expect(200);
    expect(asReader.body.data.articles[0].viewer).toEqual({
      liked: true,
      bookmarked: false,
      reposted: false,
    });
  });

  it('never exposes shareCount, bookmark counts, viewStats, review or removal data, or email', async () => {
    await publishedArticleWithMeta(app, people);

    const response = await request(app).get('/api/explore').expect(200);
    const article = response.body.data.articles[0];

    expect(article.engagement).toEqual(
      expect.not.objectContaining({ shareCount: expect.anything() }),
    );
    expect(Object.keys(article.engagement).sort()).toEqual([
      'commentCount',
      'likeCount',
      'repostCount',
    ]);
    expect(article).not.toHaveProperty('viewStats');
    expect(article).not.toHaveProperty('review');
    expect(article).not.toHaveProperty('removal');
    expect(article).not.toHaveProperty('bookmarkCount');
    expect(JSON.stringify(article)).not.toContain('@vcet.edu.in');
  });
});

describe('GET /api/explore — category and tag filters', () => {
  it('filters by category slug', async () => {
    const tech = await categoryId('technology');
    const career = await categoryId('career');

    await publishedArticleWithMeta(app, people, { title: 'Tech Piece', categoryId: tech });
    await publishedArticleWithMeta(app, people, { title: 'Career Piece', categoryId: career });

    const response = await request(app).get('/api/explore?category=technology').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['Tech Piece']);
  });

  it('unknown category slug returns CATEGORY_NOT_FOUND', async () => {
    const response = await request(app).get('/api/explore?category=not-a-real-slug').expect(404);
    expect(response.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('filters by tag slug', async () => {
    const aiTag = await createTag(app, people.author, 'quantum-computing');
    await publishedArticleWithMeta(app, people, { title: 'Tagged Piece', tagIds: [aiTag] });
    await publishedArticleWithMeta(app, people, { title: 'Untagged Piece' });

    const response = await request(app).get('/api/explore?tag=quantum-computing').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['Tagged Piece']);
  });

  it('unknown tag slug yields an empty result set, not an error', async () => {
    await publishedArticleWithMeta(app, people);

    const response = await request(app).get('/api/explore?tag=no-such-tag').expect(200);
    expect(response.body.data.articles).toEqual([]);
    expect(response.body.data.total).toBe(0);
  });

  it('combines category and tag with AND semantics', async () => {
    const tech = await categoryId('technology');
    const tag = await createTag(app, people.author, 'robotics-club');

    await publishedArticleWithMeta(app, people, {
      title: 'Both Match',
      categoryId: tech,
      tagIds: [tag],
    });
    await publishedArticleWithMeta(app, people, { title: 'Category Only', categoryId: tech });

    const response = await request(app)
      .get('/api/explore?category=technology&tag=robotics-club')
      .expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['Both Match']);
  });
});

describe('GET /api/explore — sorting', () => {
  it('sort=popular orders by likeCount descending', async () => {
    const low = await publishedArticleWithMeta(app, people, { title: 'Low Likes' });
    const high = await publishedArticleWithMeta(app, people, { title: 'High Likes' });
    await setEngagement(low.id, { likeCount: 1 });
    await setEngagement(high.id, { likeCount: 9 });

    const response = await request(app).get('/api/explore?sort=popular').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['High Likes', 'Low Likes']);
  });

  it('sort=discussed orders by commentCount descending', async () => {
    const low = await publishedArticleWithMeta(app, people, { title: 'Quiet' });
    const high = await publishedArticleWithMeta(app, people, { title: 'Loud' });
    await setEngagement(low.id, { commentCount: 0 });
    await setEngagement(high.id, { commentCount: 5 });

    const response = await request(app).get('/api/explore?sort=discussed').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['Loud', 'Quiet']);
  });

  it('default sort (latest) orders by publishedAt descending', async () => {
    await publishedArticleWithMeta(app, people, { title: 'First' });
    await publishedArticleWithMeta(app, people, { title: 'Second' });

    const response = await request(app).get('/api/explore').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles[0]).toBe('Second');
    expect(titles).toContain('First');
  });
});

describe('GET /api/explore — pagination', () => {
  it('paginates with disjoint pages', async () => {
    for (let index = 0; index < 5; index += 1) {
      await publishedArticleWithMeta(app, people, { title: `Piece ${String(index)}` });
    }

    const pageOne = await request(app).get('/api/explore?page=1&limit=2').expect(200);
    const pageTwo = await request(app).get('/api/explore?page=2&limit=2').expect(200);

    const idsOne = (pageOne.body.data.articles as { id: string }[]).map((a) => a.id);
    const idsTwo = (pageTwo.body.data.articles as { id: string }[]).map((a) => a.id);

    expect(pageOne.body.data.total).toBe(5);
    expect(idsOne).toHaveLength(2);
    expect(idsTwo).toHaveLength(2);
    expect(idsOne.some((id) => idsTwo.includes(id))).toBe(false);
  });
});

describe('GET /api/featured', () => {
  it('returns only featured, published articles', async () => {
    const featured = await publishedArticleWithMeta(app, people, { title: 'Featured Piece' });
    await publishedArticleWithMeta(app, people, { title: 'Plain Piece' });

    await request(app)
      .patch(`/api/articles/${featured.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);

    const response = await request(app).get('/api/featured').expect(200);
    const titles = (response.body.data.articles as { title: string }[]).map((a) => a.title);

    expect(titles).toEqual(['Featured Piece']);
  });

  it('unfeaturing removes an article from the Featured list', async () => {
    const featured = await publishedArticleWithMeta(app, people);
    await request(app)
      .patch(`/api/articles/${featured.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .patch(`/api/articles/${featured.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: false })
      .expect(200);

    const response = await request(app).get('/api/featured').expect(200);
    expect(response.body.data.articles).toEqual([]);
  });

  it('unpublishing removes an article from the Featured list', async () => {
    const featured = await publishedArticleWithMeta(app, people);
    await request(app)
      .patch(`/api/articles/${featured.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);
    await request(app)
      .post(`/api/articles/${featured.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const response = await request(app).get('/api/featured').expect(200);
    expect(response.body.data.articles).toEqual([]);
  });
});

describe('Unpublish propagation', () => {
  it('removes an unpublished article from Explore', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Soon Gone' });

    const before = await request(app).get('/api/explore').expect(200);
    expect((before.body.data.articles as { title: string }[]).map((a) => a.title)).toContain(
      'Soon Gone',
    );

    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    const after = await request(app).get('/api/explore').expect(200);
    expect((after.body.data.articles as { title: string }[]).map((a) => a.title)).not.toContain(
      'Soon Gone',
    );
  });
});
