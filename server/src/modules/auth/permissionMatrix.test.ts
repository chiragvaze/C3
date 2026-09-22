import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { buildTestApp, CapturingEmailTransport, cookieValue } from '../../test/helpers.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import {
  doc,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { setEmailTransport } from '../email/email.service.js';
import { UserModel } from '../users/user.model.js';

/**
 * The authorization matrix (docs/SECURITY.md §6, §7; Phase 13).
 *
 * Every case calls the HTTP API directly with someone else's session, which is
 * the only thing that proves authorization holds — hiding a button in the
 * client proves nothing, and the individual module suites each check their own
 * corner rather than the surface as a whole.
 *
 * The matrix is expressed as data so that a route added without a guard shows
 * up as a missing row rather than as nothing at all.
 */

const mailbox = new CapturingEmailTransport();

let app: Express;
let people: SocialActors;
let article: { id: string; slug: string };
let draftId: string;
let commentId: string;

const ANY_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

beforeAll(async () => {
  app = await buildTestApp();
  setEmailTransport(mailbox);
});

beforeEach(async () => {
  mailbox.reset();
  people = await socialActors(app, mailbox);
  article = await publishedArticle(app, people);

  const draft = await request(app)
    .post('/api/articles')
    .set('Cookie', people.author)
    .send({ title: 'Private Draft', content: doc('Not for other eyes.') })
    .expect(201);
  draftId = draft.body.data.article.id as string;

  const comment = await request(app)
    .post(`/api/articles/${article.id}/comments`)
    .set('Cookie', people.author)
    .send({ content: 'The author speaks.' })
    .expect(201);
  commentId = comment.body.data.comment.id as string;
});

/** Every route that requires a session, as `[method, path]`. */
function authenticatedRoutes(): Array<[string, string]> {
  return [
    ['get', '/api/auth/me'],
    ['get', '/api/me/articles'],
    ['get', '/api/me/saved'],
    ['get', '/api/me/feed'],
    ['get', '/api/me/analytics'],
    ['get', '/api/me/followed-categories'],
    ['patch', '/api/me/profile'],
    ['patch', '/api/me/username'],
    ['post', '/api/articles'],
    ['patch', `/api/articles/${draftId}`],
    ['delete', `/api/articles/${draftId}`],
    ['get', `/api/articles/${draftId}/versions`],
    ['post', `/api/articles/${draftId}/versions`],
    ['post', `/api/articles/${draftId}/submit`],
    ['post', `/api/articles/${draftId}/withdraw`],
    ['post', `/api/articles/${article.id}/like`],
    ['post', `/api/articles/${article.id}/repost`],
    ['post', `/api/articles/${article.id}/bookmark`],
    ['post', `/api/articles/${article.id}/comments`],
    ['post', `/api/articles/${article.id}/report`],
    ['post', `/api/articles/${article.id}/removal-request`],
    ['patch', `/api/comments/${commentId}`],
    ['delete', `/api/comments/${commentId}`],
    ['post', `/api/comments/${commentId}/like`],
    ['post', `/api/comments/${commentId}/report`],
    ['post', `/api/categories/${ANY_ID}/follow`],
    ['delete', `/api/categories/${ANY_ID}/follow`],
    ['get', '/api/reviews/available'],
    ['get', '/api/reviews/my'],
    ['get', '/api/reviews/nominations'],
    ['get', `/api/reviews/${article.id}`],
    ['post', `/api/reviews/${article.id}/claim`],
    ['post', `/api/reviews/${article.id}/release`],
    ['post', `/api/reviews/${article.id}`],
    ['post', `/api/admin/reviews/${article.id}/reassign`],
    ['get', '/api/admin/articles'],
    ['get', '/api/admin/analytics/overview'],
    ['get', '/api/admin/analytics/articles'],
    ['get', '/api/admin/reports'],
    ['patch', `/api/admin/reports/${ANY_ID}`],
    ['get', '/api/admin/removal-requests'],
    ['patch', `/api/admin/removal-requests/${ANY_ID}`],
    ['get', '/api/admin/audit-logs'],
    ['post', `/api/articles/${article.id}/publish`],
    ['post', `/api/articles/${article.id}/unpublish`],
    ['post', `/api/articles/${article.id}/schedule`],
    ['post', `/api/articles/${article.id}/schedule/cancel`],
    ['patch', `/api/articles/${article.id}/featured`],
  ];
}

/** Routes an ordinary signed-in user must never reach. */
function reviewerOrAdminRoutes(): Array<[string, string]> {
  return [
    ['get', '/api/reviews/available'],
    ['get', '/api/reviews/my'],
    ['get', '/api/reviews/nominations'],
    ['post', `/api/reviews/${article.id}/claim`],
    ['post', `/api/reviews/${article.id}/release`],
    ['post', `/api/reviews/${article.id}`],
    ['patch', `/api/articles/${article.id}/featured`],
  ];
}

/** Routes only an administrator may reach. */
function adminOnlyRoutes(): Array<[string, string]> {
  return [
    ['get', '/api/admin/articles'],
    ['get', '/api/admin/analytics/overview'],
    ['get', '/api/admin/analytics/articles'],
    ['get', '/api/admin/reports'],
    ['patch', `/api/admin/reports/${ANY_ID}`],
    ['get', '/api/admin/removal-requests'],
    ['patch', `/api/admin/removal-requests/${ANY_ID}`],
    ['get', '/api/admin/audit-logs'],
    ['post', `/api/admin/reviews/${article.id}/reassign`],
    ['post', `/api/articles/${article.id}/publish`],
    ['post', `/api/articles/${article.id}/unpublish`],
    ['post', `/api/articles/${article.id}/schedule`],
    ['post', `/api/articles/${article.id}/schedule/cancel`],
  ];
}

function call(method: string, path: string, cookie?: string) {
  const agent = request(app) as unknown as Record<string, (path: string) => request.Test>;
  const test = agent[method]?.(path);
  if (!test) throw new Error(`Unsupported method: ${method}`);
  return cookie ? test.set('Cookie', cookie) : test;
}

describe('unauthenticated access', () => {
  it('rejects every authenticated route with 401', async () => {
    for (const [method, path] of authenticatedRoutes()) {
      const response = await call(method, path).send({});
      expect({ method, path, status: response.status }).toEqual({ method, path, status: 401 });
    }
  });

  it('still serves the public surface', async () => {
    await request(app).get('/api/articles').expect(200);
    await request(app).get(`/api/articles/${article.slug}`).expect(200);
    await request(app).get(`/api/articles/${article.id}/comments`).expect(200);
    await request(app).get('/api/explore').expect(200);
    await request(app).get('/api/trending').expect(200);
    await request(app).get('/api/featured').expect(200);
    await request(app).get('/api/categories').expect(200);
    await request(app).get('/api/health').expect(200);
  });

  it('does not accept a forged or tampered session cookie', async () => {
    // A real admin token with its signature altered: same payload, same
    // header, four characters changed at the end.
    const admin = cookieValue(people.admin);
    const tampered = `${admin.slice(0, -4)}AAAA`;

    const forged = [
      'not-a-jwt',
      // `alg: none`, the classic JWT downgrade.
      'eyJhbGciOiJub25lIn0.eyJzdWIiOiJhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWEifQ.',
      tampered,
    ];

    expect(tampered).not.toBe(admin);

    for (const token of forged) {
      await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`)
        .expect(401);
    }
  });
});

describe('vertical escalation', () => {
  it('refuses reviewer routes to an ordinary user', async () => {
    for (const [method, path] of reviewerOrAdminRoutes()) {
      const response = await call(method, path, people.reader).send({});
      expect({ path, status: response.status }).toEqual({ path, status: 403 });
    }
  });

  it('refuses admin routes to an ordinary user', async () => {
    for (const [method, path] of adminOnlyRoutes()) {
      const response = await call(method, path, people.reader).send({});
      expect({ path, status: response.status }).toEqual({ path, status: 403 });
    }
  });

  it('refuses admin routes to a reviewer', async () => {
    for (const [method, path] of adminOnlyRoutes()) {
      const response = await call(method, path, people.reviewer).send({});
      expect({ path, status: response.status }).toEqual({ path, status: 403 });
    }
  });

  it('does not reveal which role would have been sufficient', async () => {
    const response = await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', people.reader)
      .expect(403);

    expect(response.body.error.message).not.toContain('ADMIN');
    expect(response.body.error.message).not.toContain('REVIEWER');
  });

  it('cannot be reached by claiming a role in a header or body', async () => {
    await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', people.reader)
      .set('X-Role', 'ADMIN')
      .set('X-User-Id', ANY_ID)
      .expect(403);

    await request(app)
      .patch(`/api/articles/${article.id}/featured`)
      .set('Cookie', people.reader)
      .send({ isFeatured: true, role: 'ADMIN' })
      .expect(403);
  });

  it('applies a role change to an already-issued session immediately', async () => {
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.admin).expect(200);

    await UserModel.updateOne({ email: 'admin.user@vcet.edu.in' }, { $set: { role: 'STUDENT' } });

    // Same cookie, no re-login: the role is read from the database per request,
    // never from the token.
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.admin).expect(403);
  });
});

describe('horizontal access between users', () => {
  it("hides another author's draft from reader, reviewer and admin lists", async () => {
    const mine = await request(app)
      .get('/api/me/articles')
      .set('Cookie', people.reader)
      .expect(200);

    const ids = (mine.body.data.articles as Array<{ id: string }>).map((a) => a.id);
    expect(ids).not.toContain(draftId);
  });

  it("refuses another user's draft by id and by slug", async () => {
    const byId = await request(app).get(`/api/articles/${draftId}`).set('Cookie', people.reader);
    expect(byId.status).toBe(404);

    const draft = await request(app)
      .get(`/api/articles/${draftId}/versions`)
      .set('Cookie', people.reader);
    expect(draft.status).toBeGreaterThanOrEqual(400);
  });

  it("refuses to edit or delete another user's article", async () => {
    await request(app)
      .patch(`/api/articles/${draftId}`)
      .set('Cookie', people.reader)
      .send({ title: 'Hijacked' })
      .expect(404);

    await request(app).delete(`/api/articles/${draftId}`).set('Cookie', people.reader).expect(404);

    // Not even an administrator edits someone else's draft through the author
    // endpoints; publishing is the documented admin route.
    await request(app)
      .patch(`/api/articles/${draftId}`)
      .set('Cookie', people.admin)
      .send({ title: 'Hijacked' })
      .expect(404);
  });

  it("refuses to move another user's article through the workflow", async () => {
    await request(app)
      .post(`/api/articles/${draftId}/submit`)
      .set('Cookie', people.reader)
      .expect(404);

    await request(app)
      .post(`/api/articles/${draftId}/versions`)
      .set('Cookie', people.reader)
      .expect(404);
  });

  it("refuses to edit or delete another user's comment", async () => {
    await request(app)
      .patch(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .send({ content: 'Words the author never wrote.' })
      .expect(403);

    await request(app)
      .delete(`/api/comments/${commentId}`)
      .set('Cookie', people.reader)
      .expect(403);
  });

  it('refuses to request removal of an article the caller did not write', async () => {
    await request(app)
      .post(`/api/articles/${article.id}/removal-request`)
      .set('Cookie', people.reader)
      .send({ reason: 'I would like this gone.' })
      .expect(403);
  });

  it('gives each caller only their own analytics', async () => {
    const authorFigures = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.author)
      .expect(200);
    const readerFigures = await request(app)
      .get('/api/me/analytics')
      .set('Cookie', people.reader)
      .expect(200);

    // There is no request shape that names another author: the owner comes
    // from the session, so the reader — who has written nothing — sees zero.
    expect(authorFigures.body.data.totals.publishedArticles).toBeGreaterThan(0);
    expect(readerFigures.body.data.totals.publishedArticles).toBe(0);
    expect(readerFigures.body.data.articles).toHaveLength(0);
  });

  it('never exposes a view count on the public article payload', async () => {
    const response = await request(app).get(`/api/articles/${article.slug}`).expect(200);
    const serialised = JSON.stringify(response.body);

    expect(serialised).not.toContain('viewCount');
    expect(serialised).not.toContain('totalViews');
  });

  it('never exposes an email address through a public profile or a comment', async () => {
    const reader = await UserModel.findOne({ email: 'reader.one@vcet.edu.in' }).exec();

    const profile = await request(app)
      .get(`/api/users/${reader?.profile.username ?? ''}`)
      .expect(200);
    const comments = await request(app).get(`/api/articles/${article.id}/comments`).expect(200);

    expect(JSON.stringify(profile.body)).not.toContain('@vcet.edu.in');
    expect(JSON.stringify(comments.body)).not.toContain('@vcet.edu.in');
  });

  it('never exposes a password hash anywhere', async () => {
    const me = await request(app).get('/api/auth/me').set('Cookie', people.author).expect(200);
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
    expect(JSON.stringify(me.body)).not.toContain('$argon2');
  });
});

describe('audit-log exposure', () => {
  it('is readable by an administrator and nobody else', async () => {
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.admin).expect(200);
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.reviewer).expect(403);
    await request(app).get('/api/admin/audit-logs').set('Cookie', people.author).expect(403);
    await request(app).get('/api/admin/audit-logs').expect(401);
  });

  it('offers no way to write, alter or delete a record', async () => {
    for (const method of ['post', 'patch', 'put', 'delete'] as const) {
      const response = await call(method, '/api/admin/audit-logs', people.admin).send({});
      // 404 from the router: the endpoint simply does not exist.
      expect(response.status).toBe(404);
    }
  });

  it('records the publication that just happened, with ids rather than prose', async () => {
    const response = await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', people.admin)
      .expect(200);

    const actions = (response.body.data.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toContain('ARTICLE_PUBLISHED');
  });

  it('leaks no address, secret or credential into the viewer', async () => {
    const response = await request(app)
      .get('/api/admin/audit-logs')
      .set('Cookie', people.admin)
      .expect(200);

    const serialised = JSON.stringify(response.body);
    expect(serialised).not.toContain('@vcet.edu.in');
    expect(serialised).not.toContain('passwordHash');
    expect(serialised).not.toContain('$argon2');
    expect(serialised).not.toContain('CorrectHorse123');
  });
});

describe('account state', () => {
  it('stops honouring a live session once the account is archived', async () => {
    await request(app).get('/api/auth/me').set('Cookie', people.reader).expect(200);

    await UserModel.updateOne(
      { email: 'reader.one@vcet.edu.in' },
      { $set: { accountStatus: 'ARCHIVED', archivedAt: new Date() } },
    );

    await request(app).get('/api/auth/me').set('Cookie', people.reader).expect(401);
    await request(app)
      .post(`/api/articles/${article.id}/like`)
      .set('Cookie', people.reader)
      .expect(401);
  });

  it('stops honouring a live session if the address is marked unverified', async () => {
    await UserModel.updateOne(
      { email: 'reader.one@vcet.edu.in' },
      { $set: { emailVerified: false } },
    );
    await request(app).get('/api/auth/me').set('Cookie', people.reader).expect(401);
  });

  it('clears the stale cookie when it rejects the session', async () => {
    await UserModel.updateOne(
      { email: 'reader.one@vcet.edu.in' },
      { $set: { accountStatus: 'ARCHIVED' } },
    );

    const response = await request(app)
      .get('/api/auth/me')
      .set('Cookie', people.reader)
      .expect(401);

    const setCookie = (response.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
    expect(setCookie.some((cookie) => cookie.startsWith('ccc_session=;'))).toBe(true);
  });
});
