import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { setEmailTransport } from '../email/email.service.js';
import { UserModel } from './user.model.js';
import { CapturingEmailTransport, STUDENT_REGISTRATION } from '../../test/helpers.js';

/**
 * `GET /api/users/search` (docs/API.md §8, docs/PRD.md §11, Phase 9 decision
 * BD-8).
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(() => {
  mailbox.reset();
});

async function register(overrides: Record<string, unknown>): Promise<string> {
  const registration = { ...STUDENT_REGISTRATION, ...overrides };
  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);
  return registration['email'] as string;
}

describe('GET /api/users/search', () => {
  it('matches by full name', async () => {
    await register({
      email: 'priya.rao@vcet.edu.in',
      username: 'priya.rao',
      fullName: 'Priya Rao',
      collegeId: 'S3001',
    });

    const response = await request(app).get('/api/users/search?q=Priya').expect(200);
    const usernames = (response.body.data.users as { username: string }[]).map((u) => u.username);

    expect(usernames).toContain('priya.rao');
  });

  it('matches by username', async () => {
    await register({
      email: 'devika.shah@vcet.edu.in',
      username: 'devika.shah',
      fullName: 'Devika Shah',
      collegeId: 'S3002',
    });

    const response = await request(app).get('/api/users/search?q=devika.shah').expect(200);
    const usernames = (response.body.data.users as { username: string }[]).map((u) => u.username);

    expect(usernames).toContain('devika.shah');
  });

  it('never matches an email address, and no result ever carries one', async () => {
    await register({
      email: 'kabir.mehta@vcet.edu.in',
      username: 'kabir.mehta',
      fullName: 'Kabir Mehta',
      collegeId: 'S3003',
    });

    const response = await request(app)
      .get('/api/users/search?q=kabir.mehta@vcet.edu.in')
      .expect(200);

    expect(response.body.data.users).toEqual([]);
  });

  it('never exposes an email field on any result', async () => {
    await register({
      email: 'nitin.joshi@vcet.edu.in',
      username: 'nitin.joshi',
      fullName: 'Nitin Joshi',
      collegeId: 'S3004',
    });

    const response = await request(app).get('/api/users/search?q=Nitin').expect(200);
    expect(JSON.stringify(response.body)).not.toContain('@vcet.edu.in');
    expect(response.body.data.users[0]).not.toHaveProperty('email');
  });

  it('includes an archived user, labelled isFormerMember', async () => {
    const email = await register({
      email: 'archived.member@vcet.edu.in',
      username: 'archived.member',
      fullName: 'Archived Member',
      collegeId: 'S3005',
    });
    await UserModel.updateOne({ email }, { $set: { accountStatus: 'ARCHIVED' } }).exec();

    const response = await request(app).get('/api/users/search?q=Archived').expect(200);
    const result = (
      response.body.data.users as { username: string; isFormerMember: boolean }[]
    ).find((u) => u.username === 'archived.member');

    expect(result?.isFormerMember).toBe(true);
  });

  it('rejects a 1-character query with SEARCH_QUERY_INVALID', async () => {
    const response = await request(app).get('/api/users/search?q=a').expect(400);
    expect(response.body.error.code).toBe('SEARCH_QUERY_INVALID');
  });

  it('rejects a missing query', async () => {
    await request(app).get('/api/users/search').expect(400);
  });

  it('paginates results', async () => {
    await register({
      email: 'pagina.one@vcet.edu.in',
      username: 'pagina.one',
      fullName: 'Pagination Target One',
      collegeId: 'S3006',
    });
    await register({
      email: 'pagina.two@vcet.edu.in',
      username: 'pagina.two',
      fullName: 'Pagination Target Two',
      collegeId: 'S3007',
    });

    const response = await request(app)
      .get('/api/users/search?q=Pagination&page=1&limit=1')
      .expect(200);

    expect(response.body.data.users).toHaveLength(1);
    expect(response.body.data.total).toBe(2);
  });

  it('is public — no authentication required', async () => {
    await register({
      email: 'public.search@vcet.edu.in',
      username: 'public.search',
      fullName: 'Public Search Target',
      collegeId: 'S3008',
    });

    await request(app).get('/api/users/search?q=Public').expect(200);
  });
});
