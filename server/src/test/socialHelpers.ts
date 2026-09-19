import request from 'supertest';
import type { Express } from 'express';
import { expect } from 'vitest';
import { AUTH_COOKIE_NAME } from '../utils/cookies.js';
import { UserModel } from '../modules/users/user.model.js';
import { ArticleModel } from '../modules/articles/article.model.js';
import { STUDENT_REGISTRATION, findCookie, type CapturingEmailTransport } from './helpers.js';
import type { UserRole } from '../modules/users/user.types.js';

/**
 * Shared setup for the engagement suites.
 *
 * Every test needs a published article and a reader, and getting one there
 * means walking the real workflow — write, submit, claim, approve, publish.
 * Doing that inline in five files would bury the behaviour under scaffolding.
 */

export interface SocialActors {
  author: string;
  reader: string;
  reviewer: string;
  admin: string;
}

export const AUTHOR = STUDENT_REGISTRATION;
export const READER = { email: 'reader.one@vcet.edu.in', username: 'reader.one', collegeId: 'S2' };
export const REVIEWER = { email: 'rev.one@vcet.edu.in', username: 'rev.one', collegeId: 'R1' };
export const ADMIN = { email: 'admin.user@vcet.edu.in', username: 'admin.user', collegeId: 'A1' };

export function doc(text: string): unknown {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

async function register(
  app: Express,
  mailbox: CapturingEmailTransport,
  overrides: Record<string, unknown>,
): Promise<string> {
  const registration = { ...AUTHOR, ...overrides };

  await request(app).post('/api/auth/register').send(registration).expect(201);
  await request(app)
    .post('/api/auth/verify-email')
    .send({ token: mailbox.tokenFromLast() })
    .expect(200);

  return registration['email'] as string;
}

async function signIn(app: Express, email: string): Promise<string> {
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: AUTHOR.password })
    .expect(200);

  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

async function signInAs(
  app: Express,
  mailbox: CapturingEmailTransport,
  role: UserRole,
  overrides: Record<string, unknown>,
): Promise<string> {
  const email = await register(app, mailbox, overrides);
  await UserModel.updateOne({ email }, { $set: { role } });
  return signIn(app, email);
}

/** An author, an unrelated reader, a reviewer and an admin, all signed in. */
export async function socialActors(
  app: Express,
  mailbox: CapturingEmailTransport,
): Promise<SocialActors> {
  const authorEmail = await register(app, mailbox, AUTHOR);

  return {
    author: await signIn(app, authorEmail),
    reader: await signIn(app, await register(app, mailbox, READER)),
    reviewer: await signInAs(app, mailbox, 'REVIEWER', REVIEWER),
    admin: await signInAs(app, mailbox, 'ADMIN', ADMIN),
  };
}

/** Walk an article all the way to PUBLISHED through the documented workflow. */
export async function publishedArticle(
  app: Express,
  people: SocialActors,
  title = 'An Article Worth Discussing',
): Promise<{ id: string; slug: string }> {
  const created = await request(app)
    .post('/api/articles')
    .set('Cookie', people.author)
    .send({ title, content: doc('A body the college can argue about.') })
    .expect(201);

  const id = created.body.data.article.id as string;

  await request(app).post(`/api/articles/${id}/submit`).set('Cookie', people.author).expect(200);
  await request(app).post(`/api/reviews/${id}/claim`).set('Cookie', people.reviewer).expect(200);
  await request(app)
    .post(`/api/reviews/${id}`)
    .set('Cookie', people.reviewer)
    .send({ decision: 'APPROVE', overallFeedback: 'Ready.', inlineComments: [] })
    .expect(201);
  await request(app).post(`/api/articles/${id}/publish`).set('Cookie', people.admin).expect(200);

  const article = await ArticleModel.findById(id).exec();
  expect(article?.status).toBe('PUBLISHED');

  return { id, slug: article?.slug ?? '' };
}

/** Read one engagement counter straight from the database. */
export async function engagementOf(
  articleId: string,
): Promise<{ likeCount: number; commentCount: number; repostCount: number; shareCount: number }> {
  const article = await ArticleModel.findById(articleId).exec();

  return {
    likeCount: article?.engagement?.likeCount ?? -1,
    commentCount: article?.engagement?.commentCount ?? -1,
    repostCount: article?.engagement?.repostCount ?? -1,
    shareCount: article?.engagement?.shareCount ?? -1,
  };
}

/** Post a comment and return its id. */
export async function postComment(
  app: Express,
  cookie: string,
  articleId: string,
  content: string,
  parentCommentId?: string,
): Promise<string> {
  const response = await request(app)
    .post(`/api/articles/${articleId}/comments`)
    .set('Cookie', cookie)
    .send(parentCommentId ? { content, parentCommentId } : { content })
    .expect(201);

  return response.body.data.comment.id as string;
}
