import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { seedCategories } from '../categories/category.seed.js';
import { CategoryModel } from '../categories/category.model.js';
import { UserModel } from '../users/user.model.js';
import { CategoryFollowModel } from './categoryFollow.model.js';
import { CapturingEmailTransport } from '../../test/helpers.js';
import { socialActors, type SocialActors } from '../../test/socialHelpers.js';

/**
 * Category following (docs/API.md §10, docs/DATABASE.md §10, Phase 9
 * decision BD-1).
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

describe('POST/DELETE /api/categories/:id/follow', () => {
  it('follows, then unfollows, then follows again', async () => {
    const tech = await categoryId('technology');

    const followed = await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(followed.body.data.following).toBe(true);

    const list = await request(app)
      .get('/api/me/followed-categories')
      .set('Cookie', people.reader)
      .expect(200);
    expect(list.body.data.categories).toHaveLength(1);

    const unfollowed = await request(app)
      .delete(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(unfollowed.body.data.following).toBe(false);

    const emptyList = await request(app)
      .get('/api/me/followed-categories')
      .set('Cookie', people.reader)
      .expect(200);
    expect(emptyList.body.data.categories).toHaveLength(0);

    const followedAgain = await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);
    expect(followedAgain.body.data.following).toBe(true);
  });

  it('is idempotent under a concurrent double-follow: exactly one record survives', async () => {
    const tech = await categoryId('technology');

    await Promise.all([
      request(app).post(`/api/categories/${tech}/follow`).set('Cookie', people.reader),
      request(app).post(`/api/categories/${tech}/follow`).set('Cookie', people.reader),
    ]);

    const count = await CategoryFollowModel.countDocuments({ categoryId: tech }).exec();
    expect(count).toBe(1);
  });

  it('requires authentication', async () => {
    const tech = await categoryId('technology');
    await request(app).post(`/api/categories/${tech}/follow`).expect(401);
  });

  it('returns 404 for an unknown category', async () => {
    await request(app)
      .post('/api/categories/000000000000000000000000/follow')
      .set('Cookie', people.reader)
      .expect(404);
  });

  it('does not write to users.followedCategories[] (BD-1: category_follows is the single source of truth)', async () => {
    const tech = await categoryId('technology');
    await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);

    const readerEmail = 'reader.one@vcet.edu.in';
    const user = await UserModel.findOne({ email: readerEmail }).exec();
    expect(user?.followedCategories).toEqual([]);
  });

  it('follow state never appears on a public profile payload', async () => {
    const tech = await categoryId('technology');
    await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);

    const profile = await request(app).get('/api/users/reader.one').expect(200);
    expect(JSON.stringify(profile.body)).not.toMatch(/followedCategories|following/i);
  });
});

describe('GET /api/me/followed-categories', () => {
  it('returns only the caller’s followed categories', async () => {
    const tech = await categoryId('technology');
    const career = await categoryId('career');

    await request(app)
      .post(`/api/categories/${tech}/follow`)
      .set('Cookie', people.reader)
      .expect(200);
    await request(app)
      .post(`/api/categories/${career}/follow`)
      .set('Cookie', people.author)
      .expect(200);

    const readerList = await request(app)
      .get('/api/me/followed-categories')
      .set('Cookie', people.reader)
      .expect(200);

    const slugs = (readerList.body.data.categories as { slug: string }[]).map((c) => c.slug);
    expect(slugs).toEqual(['technology']);
  });

  it('requires authentication', async () => {
    await request(app).get('/api/me/followed-categories').expect(401);
  });
});
