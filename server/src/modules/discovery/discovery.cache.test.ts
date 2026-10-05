import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import { createApp } from '../../app.js';
import { setRedisClientForTests } from '../../config/redis.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CategoryModel } from '../categories/category.model.js';
import { UserModel } from '../users/user.model.js';
import { ArticleModel } from '../articles/article.model.js';
import { publishScheduledArticles } from '../../jobs/publishScheduled.job.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { countQueries } from '../../test/queryCounter.js';
import { AUTHOR, doc, socialActors, type SocialActors } from '../../test/socialHelpers.js';
import { publishedArticleWithMeta } from '../../test/discoveryHelpers.js';
import { DISCOVERY_CACHE_TTL_SECONDS, MAX_CACHED_PAGE } from './discovery.cache.js';
import { CATEGORY_CACHE_TTL_SECONDS } from '../categories/category.service.js';

/**
 * Redis caching of the public discovery lists and the category list
 * (docs/SCALABILITY.md §Phase 2).
 *
 * Runs the real application against MongoDB with an in-memory Redis, so every
 * assertion is about what a caller actually receives.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;
let redis: Redis;
let people: SocialActors;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(async () => {
  redis = new RedisMock() as unknown as Redis;
  setRedisClientForTests(redis);
  mailbox.reset();
  await seedCategories();
  people = await socialActors(app, mailbox);
});

afterEach(async () => {
  await redis.flushall();
  setRedisClientForTests(undefined);
});

type Summary = { id: string; title: string; viewer: unknown; author: { isFormerMember: boolean } };

async function titles(path: string, cookie?: string): Promise<string[]> {
  const call = request(app).get(path);
  if (cookie) void call.set('Cookie', cookie);
  const response = await call.expect(200);
  return (response.body.data.articles as Summary[]).map((article) => article.title);
}

async function discoveryKeys(): Promise<string[]> {
  return (await redis.keys('ccc:cache:discovery:*')).filter((key) => !key.endsWith(':gen')).sort();
}

describe('read-through', () => {
  it('fills the cache from MongoDB on a miss, then answers from Redis without querying MongoDB', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Cached Piece' });

    for (const path of ['/api/trending', '/api/featured', '/api/explore', '/api/categories']) {
      const miss = await countQueries(() => request(app).get(path).expect(200));
      const hit = await countQueries(() => request(app).get(path).expect(200));

      expect(miss.count).toBeGreaterThan(0);
      expect(hit.count).toBe(0);
      expect(hit.result.body).toEqual(miss.result.body);
    }

    // Generation 1: publishing the article above already invalidated once.
    expect(await discoveryKeys()).toEqual([
      'ccc:cache:discovery:g1:explore:category=&limit=20&page=1&sort=latest&tag=',
      'ccc:cache:discovery:g1:featured:limit=20&page=1',
      'ccc:cache:discovery:g1:trending:limit=20&page=1',
    ]);
    expect(await redis.exists('ccc:cache:categories')).toBe(1);
  });

  it('stores entries with the documented TTLs', async () => {
    await request(app).get('/api/trending').expect(200);
    await request(app).get('/api/categories').expect(200);

    const [trendingKey] = await discoveryKeys();
    const discoveryTtl = await redis.ttl(trendingKey as string);
    const categoryTtl = await redis.ttl('ccc:cache:categories');

    expect(discoveryTtl).toBeGreaterThan(0);
    expect(discoveryTtl).toBeLessThanOrEqual(DISCOVERY_CACHE_TTL_SECONDS);
    expect(categoryTtl).toBeGreaterThan(DISCOVERY_CACHE_TTL_SECONDS);
    expect(categoryTtl).toBeLessThanOrEqual(CATEGORY_CACHE_TTL_SECONDS);
  });

  it('goes back to MongoDB once an entry expires', async () => {
    await request(app).get('/api/trending').expect(200);
    const [key] = await discoveryKeys();
    await redis.pexpire(key as string, 10);
    await new Promise((resolve) => setTimeout(resolve, 40));

    const reload = await countQueries(() => request(app).get('/api/trending').expect(200));
    expect(reload.count).toBeGreaterThan(0);
  });

  it('collapses a burst of cold requests into one MongoDB load', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Popular Piece' });

    const single = await countQueries(() => request(app).get('/api/featured?limit=7').expect(200));
    await redis.flushall();

    const burst = await countQueries(() =>
      Promise.all(Array.from({ length: 20 }, () => request(app).get('/api/featured?limit=7'))),
    );

    expect(burst.result.every((response) => response.status === 200)).toBe(true);
    expect(burst.count).toBe(single.count);
  });
});

describe('cache keys', () => {
  it('never answers one query with another query’s cached page', async () => {
    const technology = await CategoryModel.findOne({ slug: 'technology' }).exec();
    await publishedArticleWithMeta(app, people, {
      title: 'Tech Piece',
      categoryId: technology?.id as string,
    });
    await publishedArticleWithMeta(app, people, { title: 'Other Piece' });

    const page1 = await titles('/api/explore?limit=1&page=1');
    const page2 = await titles('/api/explore?limit=1&page=2');
    const tech = await titles('/api/explore?category=technology');
    const all = await titles('/api/explore');
    const popular = await titles('/api/explore?sort=popular');

    expect(page1).toHaveLength(1);
    expect(page2).toHaveLength(1);
    expect(page1).not.toEqual(page2);
    expect(tech).toEqual(['Tech Piece']);
    expect(all).toHaveLength(2);
    expect([...popular].sort()).toEqual([...all].sort());

    // Same answers again, now from the cache.
    expect(await titles('/api/explore?limit=1&page=2')).toEqual(page2);
    expect(await titles('/api/explore?category=technology')).toEqual(tech);
    expect(await discoveryKeys()).toHaveLength(5);
  });

  it('does not cache text searches or pages beyond the cached range', async () => {
    await request(app).get('/api/explore?q=anything').expect(200);
    await request(app)
      .get(`/api/explore?page=${String(MAX_CACHED_PAGE + 1)}`)
      .expect(200);
    await request(app)
      .get(`/api/trending?page=${String(MAX_CACHED_PAGE + 1)}`)
      .expect(200);

    expect(await discoveryKeys()).toEqual([]);
  });

  it('does not cache an error: an unknown category is a 404 every time', async () => {
    await request(app).get('/api/explore?category=no-such-category').expect(404);
    await request(app).get('/api/explore?category=no-such-category').expect(404);
    expect(await discoveryKeys()).toEqual([]);
  });
});

describe('authorization and personal state', () => {
  it('shares only the anonymous page; each signed-in reader sees only their own state', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Liked Piece' });
    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(200);

    // Anonymous first, so the shared entry is built without any viewer.
    const anonymous = await request(app).get('/api/trending').expect(200);
    const asReader = await request(app).get('/api/trending').set('Cookie', people.reader);
    const asAuthor = await request(app).get('/api/trending').set('Cookie', people.author);

    expect(anonymous.body.data.articles[0].viewer).toBeNull();
    expect(asReader.body.data.articles[0].viewer).toEqual({
      liked: true,
      bookmarked: false,
      reposted: false,
    });
    expect(asAuthor.body.data.articles[0].viewer).toEqual({
      liked: false,
      bookmarked: false,
      reposted: false,
    });

    // What sits in Redis carries no one's state.
    const [key] = await discoveryKeys();
    const stored = JSON.parse((await redis.get(key as string)) ?? '{}') as {
      articles: Summary[];
    };
    expect(stored.articles.every((summary) => summary.viewer === null)).toBe(true);
  });

  it('a signed-in reader warming the cache does not leak their state to anyone else', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Bookmarked Piece' });
    await request(app)
      .post(`/api/articles/${article.id}/bookmark`)
      .set('Cookie', people.reader)
      .expect(200);

    const asReader = await request(app).get('/api/explore').set('Cookie', people.reader);
    expect(asReader.body.data.articles[0].viewer.bookmarked).toBe(true);

    const anonymous = await request(app).get('/api/explore').expect(200);
    const asAuthor = await request(app).get('/api/explore').set('Cookie', people.author);
    expect(anonymous.body.data.articles[0].viewer).toBeNull();
    expect(asAuthor.body.data.articles[0].viewer.bookmarked).toBe(false);
  });

  it('never caches the personalized feed, which still requires a session', async () => {
    await publishedArticleWithMeta(app, people);

    await request(app).get('/api/me/feed').expect(401);
    await request(app).get('/api/me/feed').set('Cookie', people.reader).expect(200);

    const keys = await redis.keys('ccc:cache:*');
    expect(keys.filter((key) => key.includes('feed'))).toEqual([]);
  });
});

describe('invalidation', () => {
  it('a newly published article appears immediately, not after the TTL', async () => {
    await publishedArticleWithMeta(app, people, { title: 'First Piece' });
    for (const path of ['/api/trending', '/api/explore']) {
      expect(await titles(path)).toEqual(['First Piece']);
    }

    await publishedArticleWithMeta(app, people, { title: 'Second Piece' });

    for (const path of ['/api/trending', '/api/explore']) {
      expect(await titles(path)).toEqual(expect.arrayContaining(['First Piece', 'Second Piece']));
    }
  });

  it('a scheduled article published by the scheduler appears immediately', async () => {
    expect(await titles('/api/explore')).toEqual([]);

    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Scheduled Piece', content: doc('Later.') })
      .expect(201);
    const id = created.body.data.article.id as string;
    await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
    await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
    await request(app)
      .post(`/api/reviews/${id}`)
      .set('Cookie', people.reviewer)
      .send({ decision: 'APPROVE', overallFeedback: 'Ready.', inlineComments: [] })
      .expect(201);
    await request(app)
      .post(`/api/articles/${id}/schedule`)
      .set('Cookie', people.admin)
      .send({ scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() })
      .expect(200);

    const later = new Date(Date.now() + 2 * 60 * 60 * 1000);
    expect((await publishScheduledArticles(later)).published).toBe(1);

    expect(await titles('/api/explore')).toEqual(['Scheduled Piece']);
  });

  it('featuring and unfeaturing show up immediately on /api/featured', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Star Piece' });
    expect(await titles('/api/featured')).toEqual([]);

    await request(app)
      .patch(`/api/articles/${article.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: true })
      .expect(200);
    expect(await titles('/api/featured')).toEqual(['Star Piece']);

    await request(app)
      .patch(`/api/articles/${article.id}/featured`)
      .set('Cookie', people.admin)
      .send({ featured: false })
      .expect(200);
    expect(await titles('/api/featured')).toEqual([]);
  });

  it('an unpublished article disappears immediately', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Withdrawn Piece' });
    expect(await titles('/api/explore')).toEqual(['Withdrawn Piece']);

    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);

    expect(await titles('/api/explore')).toEqual([]);
    expect(await titles('/api/trending')).toEqual([]);
  });

  it('an approved removal request removes the article immediately', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Retracted Piece' });
    expect(await titles('/api/explore')).toEqual(['Retracted Piece']);

    const filed = await request(app)
      .post(`/api/articles/${article.id}/removal-request`)
      .set('Cookie', people.author)
      .send({ reason: 'Retracting this.' })
      .expect(201);
    await request(app)
      .patch(`/api/admin/removal-requests/${filed.body.data.request.id as string}`)
      .set('Cookie', people.admin)
      .send({ status: 'APPROVED' })
      .expect(200);

    expect(await titles('/api/explore')).toEqual([]);
  });

  it('archiving an author shows them as a former member immediately', async () => {
    await publishedArticleWithMeta(app, people, { title: 'Author Piece' });
    const before = await request(app).get('/api/explore').expect(200);
    expect(before.body.data.articles[0].author.isFormerMember).toBe(false);

    const author = await UserModel.findOne({ email: AUTHOR.email }).exec();
    await request(app)
      .patch(`/api/admin/users/${author?.id as string}/status`)
      .set('Cookie', people.admin)
      .send({ status: 'ARCHIVED' })
      .expect(200);

    const after = await request(app).get('/api/explore').expect(200);
    expect(after.body.data.articles[0].author.isFormerMember).toBe(true);
  });

  it('the category seed invalidates the cached category list', async () => {
    const full = (await request(app).get('/api/categories').expect(200)).body.data.categories as {
      slug: string;
    }[];
    await CategoryModel.deleteOne({ slug: 'technology' }).exec();
    // Still cached: nothing announced the out-of-band deletion.
    expect((await request(app).get('/api/categories')).body.data.categories).toHaveLength(
      full.length,
    );

    await seedCategories();
    const reseeded = (await request(app).get('/api/categories').expect(200)).body.data
      .categories as { slug: string }[];
    expect(reseeded.map((category) => category.slug).sort()).toEqual(
      full.map((category) => category.slug).sort(),
    );
    // The re-seeded document is new, so the cached list must have been rebuilt.
    const technology = await CategoryModel.findOne({ slug: 'technology' }).exec();
    expect(reseeded.find((category) => category.slug === 'technology')).toMatchObject({
      id: technology?.id as string,
    });
  });
});

describe('when Redis is unavailable', () => {
  function brokenRedis(): Redis {
    const fail = (): Promise<never> => Promise.reject(new Error('Connection is closed.'));
    return {
      get: fail,
      set: fail,
      del: fail,
      incr: fail,
      exists: fail,
      pexpire: fail,
      multi: () => {
        const chain = { set: () => chain, incr: () => chain, pttl: () => chain, exec: fail };
        return chain;
      },
    } as unknown as Redis;
  }

  it('serves every cached endpoint straight from MongoDB, and writes still succeed', async () => {
    const article = await publishedArticleWithMeta(app, people, { title: 'Resilient Piece' });
    setRedisClientForTests(brokenRedis());

    expect(await titles('/api/trending')).toEqual(['Resilient Piece']);
    expect(await titles('/api/explore')).toEqual(['Resilient Piece']);
    await request(app).get('/api/categories').expect(200);

    // Invalidation cannot reach Redis, but the MongoDB write it follows stands.
    await request(app)
      .post(`/api/articles/${article.id}/unpublish`)
      .set('Cookie', people.admin)
      .expect(200);
    expect((await ArticleModel.findById(article.id).exec())?.status).toBe('UNPUBLISHED');
    expect(await titles('/api/explore')).toEqual([]);
  });
});
