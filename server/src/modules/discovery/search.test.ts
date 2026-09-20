import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, type SocialActors } from '../../test/socialHelpers.js';
import { createTag, publishedArticleWithMeta } from '../../test/discoveryHelpers.js';

/**
 * Search (docs/PRD.md §11, Phase 9 decision BD-3).
 *
 * Title matching goes through the text index declared on `articles.title`,
 * which is word-based — every title-search case here searches by a whole
 * word actually present in the title, matching how the text index works.
 * Author/username/category/tag matching goes through an explicit escaped
 * regular expression instead, so partial names still match.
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

function titles(response: { body: { data: { articles: { title: string }[] } } }): string[] {
  return response.body.data.articles.map((a) => a.title);
}

describe('GET /api/explore?q= — search targets', () => {
  it('matches by a word in the title', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Quantum Computing Breakthrough' });
    await publishedArticleWithMeta(app, people, { title: 'Unrelated Piece' });

    const response = await request(app).get('/api/explore?q=Quantum').expect(200);
    expect(titles(response)).toEqual(['Quantum Computing Breakthrough']);
  });

  it('matches by author full name', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Some Piece' });

    // `socialHelpers.AUTHOR` registers as "Asha Patil".
    const response = await request(app).get('/api/explore?q=Asha').expect(200);
    expect(titles(response)).toEqual(['Some Piece']);
  });

  it('matches by username', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Some Piece' });

    const response = await request(app).get('/api/explore?q=asha.patil').expect(200);
    expect(titles(response)).toEqual(['Some Piece']);
  });

  it('matches by tag name', async () => {
    const tagId = await createTag(app, people.author, 'astrophysics');
    await publishedArticleWithMeta(app, people, { title: 'Tagged Piece', tagIds: [tagId] });
    await publishedArticleWithMeta(app, people, { title: 'Untagged Piece' });

    const response = await request(app).get('/api/explore?q=astrophysics').expect(200);
    expect(titles(response)).toEqual(['Tagged Piece']);
  });

  it('matches by category name', async () => {
    const categoryResponse = await request(app).get('/api/categories').expect(200);
    const technology = (
      categoryResponse.body.data.categories as { id: string; name: string }[]
    ).find((c) => c.name === 'Technology');
    if (!technology) throw new Error('Seed category missing: Technology');

    await publishedArticleWithMeta(app, people, {
      title: 'Category Matched',
      categoryId: technology.id,
    });
    await publishedArticleWithMeta(app, people, { title: 'Other Piece' });

    const response = await request(app).get('/api/explore?q=Technology').expect(200);
    expect(titles(response)).toEqual(['Category Matched']);
  });

  it('does not match an unpublished article', async () => {
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Unpublished Zebra Draft' })
      .expect(201);

    const response = await request(app).get('/api/explore?q=Zebra').expect(200);
    expect(response.body.data.articles).toEqual([]);
  });

  it('never matches an email address, and email is never a target', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Some Piece' });

    const response = await request(app).get('/api/explore?q=asha.patil@vcet.edu.in').expect(200);
    expect(response.body.data.articles).toEqual([]);
  });
});

describe('GET /api/explore?q= — regex metacharacters are escaped', () => {
  it.each(['.*', '((', '[[', '$where', 'a{2,}', 'b|c', '\\\\'])(
    'treats %j as a literal, not a pattern',
    async (needle) => {
      await publishedArticleWithMeta(app, people, { title: 'Safe Title' });

      // Must not throw, must not crash the server, must not match anything
      // that does not literally contain the needle.
      const response = await request(app)
        .get(`/api/explore?q=${encodeURIComponent(needle)}`)
        .expect(200);

      expect(response.body.data.articles).toEqual([]);
    },
  );

  it('a literal match for an escaped pattern still succeeds', async () => {
    await publishedArticleWithMeta(app, people, { title: 'C++ Programming Notes' });

    const response = await request(app).get('/api/explore?q=C%2B%2B').expect(200);
    expect(titles(response)).toEqual(['C++ Programming Notes']);
  });
});

describe('GET /api/explore?q= — bounds', () => {
  it('rejects a 1-character query with SEARCH_QUERY_INVALID', async () => {
    const response = await request(app).get('/api/explore?q=a').expect(400);
    expect(response.body.error.code).toBe('SEARCH_QUERY_INVALID');
  });

  it('rejects a 101-character query', async () => {
    const response = await request(app)
      .get(`/api/explore?q=${'a'.repeat(101)}`)
      .expect(400);
    expect(response.body.error.code).toBe('SEARCH_QUERY_INVALID');
  });

  it('accepts exactly 2 and exactly 100 characters', async () => {
    await request(app)
      .get(`/api/explore?q=${'a'.repeat(2)}`)
      .expect(200);
    await request(app)
      .get(`/api/explore?q=${'a'.repeat(100)}`)
      .expect(200);
  });

  it('treats an empty or whitespace-only q as ordinary browsing', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Any Piece' });

    const empty = await request(app).get('/api/explore?q=').expect(200);
    const whitespace = await request(app).get('/api/explore?q=%20%20').expect(200);

    expect(titles(empty)).toEqual(['Any Piece']);
    expect(titles(whitespace)).toEqual(['Any Piece']);
  });
});
