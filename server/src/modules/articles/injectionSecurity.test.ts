import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { buildTestApp, CapturingEmailTransport } from '../../test/helpers.js';
import {
  doc,
  publishedArticle,
  socialActors,
  type SocialActors,
} from '../../test/socialHelpers.js';
import { setEmailTransport } from '../email/email.service.js';
import { UserModel } from '../users/user.model.js';

/**
 * Injection regression suite (docs/SECURITY.md §9, §15, §16; Phase 13).
 *
 * Every case here is an attack payload sent at the real HTTP surface. The
 * assertion is never merely "it did not crash" — it is that the payload was
 * refused, or stored as inert data, and that nothing it contained was ever
 * interpreted as a query operator or as markup.
 */

const mailbox = new CapturingEmailTransport();

let app: Express;
let people: SocialActors;
let article: { id: string; slug: string };

beforeAll(async () => {
  app = await buildTestApp();
  setEmailTransport(mailbox);
});

beforeEach(async () => {
  mailbox.reset();
  people = await socialActors(app, mailbox);
  article = await publishedArticle(app, people);
});

describe('NoSQL operator injection', () => {
  it('cannot turn a login email into an operator that matches any user', async () => {
    // The classic `{ email: { $ne: null }, password: { $ne: null } }` bypass.
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('cannot smuggle an operator through a login email string', async () => {
    await request(app)
      .post('/api/auth/login')
      .send({ email: '{"$ne":null}', password: 'CorrectHorse123' })
      .expect(400);
  });

  it('rejects a bracketed operator in a query string instead of building a filter from it', async () => {
    for (const path of [
      '/api/explore?page[$gt]=0',
      '/api/articles?limit[$ne]=1',
      '/api/users/search?q[$regex]=.*',
    ]) {
      const response = await request(app).get(path);
      expect(response.status).toBe(400);
    }
  });

  it('rejects an operator-shaped status filter on the author dashboard', async () => {
    const response = await request(app)
      .get('/api/me/articles?status[$ne]=DRAFT')
      .set('Cookie', people.author)
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an operator-shaped filter on every admin queue', async () => {
    for (const path of [
      '/api/admin/reports?status[$ne]=PENDING',
      '/api/admin/removal-requests?status[$ne]=PENDING',
      '/api/admin/audit-logs?action[$ne]=REPORT_DISMISSED',
      '/api/admin/audit-logs?actorId[$ne]=x',
    ]) {
      const response = await request(app).get(path).set('Cookie', people.admin);
      expect(response.status).toBe(400);
    }
  });

  it('cannot inject an operator through an object-valued body field', async () => {
    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Injected', content: doc('Body.'), categoryId: { $ne: null } })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('cannot inject an operator through a comment parent id', async () => {
    await request(app)
      .post(`/api/articles/${article.id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: 'Reply', parentCommentId: { $ne: null } })
      .expect(400);
  });

  it('treats regex metacharacters in search as literal text', async () => {
    // If `q` reached MongoDB as a pattern, this would match everything. The
    // search is escaped, so it matches an article whose title contains the
    // literal characters — of which there are none.
    const response = await request(app).get('/api/explore?q=.*').expect(200);
    expect(response.body.data.articles).toHaveLength(0);

    const users = await request(app).get('/api/users/search?q=.*').expect(200);
    expect(users.body.data.users).toHaveLength(0);
  });

  it('does not let a $where-shaped search execute anything', async () => {
    const response = await request(app)
      .get(`/api/explore?q=${encodeURIComponent('$where: sleep(1000)')}`)
      .expect(200);

    expect(response.body.data.articles).toHaveLength(0);
  });
});

describe('malformed identifiers', () => {
  it('answers a non-ObjectId path parameter with a 4xx, never a cast failure', async () => {
    const malformed = ['not-an-id', '../../etc/passwd', '%00', '1'.repeat(200), '{"$ne":null}'];

    for (const id of malformed) {
      const encoded = encodeURIComponent(id);

      const read = await request(app).get(`/api/articles/${encoded}`);
      expect(read.status).toBeLessThan(500);

      const write = await request(app)
        .post(`/api/articles/${encoded}/like`)
        .set('Cookie', people.reader);
      expect(write.status).toBeGreaterThanOrEqual(400);
      expect(write.status).toBeLessThan(500);
    }
  });

  it('does not distinguish a malformed id from a missing one in the response body', async () => {
    const malformed = await request(app)
      .post('/api/articles/not-an-id/like')
      .set('Cookie', people.reader);
    const missing = await request(app)
      .post('/api/articles/aaaaaaaaaaaaaaaaaaaaaaaa/like')
      .set('Cookie', people.reader);

    expect(malformed.status).toBe(missing.status);
    expect(malformed.body.error.code).toBe(missing.body.error.code);
  });
});

describe('XSS: article content', () => {
  const payloads: Array<[string, unknown]> = [
    [
      'a script node',
      { type: 'doc', content: [{ type: 'script', content: [{ type: 'text', text: 'alert(1)' }] }] },
    ],
    [
      'a javascript: link',
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'click',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
              },
            ],
          },
        ],
      },
    ],
    [
      'a data: image payload',
      {
        type: 'doc',
        content: [
          {
            type: 'image',
            attrs: {
              src: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
            },
          },
        ],
      },
    ],
    [
      'an SVG node',
      { type: 'doc', content: [{ type: 'svg', content: [{ type: 'text', text: 'x' }] }] },
    ],
    [
      'an iframe embed',
      { type: 'doc', content: [{ type: 'iframe', attrs: { src: 'https://evil.example.com' } }] },
    ],
    ['a raw HTML string instead of a document', '<img src=x onerror=alert(1)>'],
    ['an array instead of a document', [{ type: 'paragraph' }]],
  ];

  it.each(payloads)('refuses %s', async (_name, content) => {
    const response = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Payload', content })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('drops an event-handler attribute from a node that allows no attributes', async () => {
    // A rejection would be the wrong answer here: an unknown *attribute* on a
    // permitted node is dropped by the rebuild, so an editor that starts
    // emitting a new attribute cannot make every existing document unsavable.
    // What matters is that nothing unrecognised survives into storage.
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({
        title: 'Handler',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              attrs: { onclick: 'alert(1)' },
              content: [{ type: 'text', text: 'Body.' }],
            },
          ],
        },
      })
      .expect(201);

    expect(created.body.data.article.content.content[0].attrs).toBeUndefined();
  });

  it('strips an unexpected attribute from an otherwise valid node', async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({
        title: 'Rebuilt',
        content: {
          type: 'doc',
          content: [
            {
              type: 'heading',
              attrs: { level: 2, style: 'position:fixed', onmouseover: 'alert(1)' },
              content: [{ type: 'text', text: 'Heading' }],
            },
          ],
        },
      })
      .expect(201);

    const heading = created.body.data.article.content.content[0];
    // The document is rebuilt from an allow-list, not filtered, so only the
    // declared attribute survives.
    expect(heading.attrs).toEqual({ level: 2 });
  });

  it("hardens a permitted link rather than storing the caller's attributes", async () => {
    const created = await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({
        title: 'Linked',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'here',
                  marks: [
                    {
                      type: 'link',
                      attrs: {
                        href: 'https://example.com',
                        target: '_self',
                        rel: '',
                        onclick: 'x',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      })
      .expect(201);

    const mark = created.body.data.article.content.content[0].content[0].marks[0];
    expect(mark.attrs).toEqual({
      href: 'https://example.com',
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
    });
  });
});

describe('XSS: plain-text fields', () => {
  const SCRIPT = '<script>alert(document.cookie)</script>';

  it('stores a comment as literal text, never as markup', async () => {
    const created = await request(app)
      .post(`/api/articles/${article.id}/comments`)
      .set('Cookie', people.reader)
      .send({ content: SCRIPT })
      .expect(201);

    // Stored and returned verbatim: the server does not interpret it, and the
    // client renders it as a text node. Silently rewriting it would corrupt a
    // legitimate comment about HTML.
    expect(created.body.data.comment.content).toBe(SCRIPT);
    expect(created.headers['content-type']).toContain('application/json');
  });

  it('keeps a payload in a profile name inert and out of any link', async () => {
    await request(app)
      .patch('/api/me/profile')
      .set('Cookie', people.reader)
      .send({ fullName: SCRIPT, bio: `bio ${SCRIPT}` })
      .expect(200);

    const reader = await UserModel.findOne({ email: 'reader.one@vcet.edu.in' }).exec();
    const profile = await request(app)
      .get(`/api/users/${reader?.profile.username ?? ''}`)
      .expect(200);

    expect(profile.body.data.user.profile.fullName).toBe(SCRIPT);
    expect(profile.body.data.user.profile.socialLinks).toEqual({});
  });

  it('refuses a dangerous scheme in a profile link', async () => {
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
    ]) {
      const response = await request(app)
        .patch('/api/me/profile')
        .set('Cookie', people.reader)
        .send({ socialLinks: { site: url } })
        .expect(400);

      expect(response.body.error.fields).toHaveProperty('socialLinks.site');
    }
  });

  it('refuses markup in a tag name', async () => {
    await request(app)
      .post('/api/tags')
      .set('Cookie', people.author)
      .send({ name: '<img src=x onerror=alert(1)>' })
      .expect(400);
  });

  it('bounds a report reason instead of accepting an arbitrary payload', async () => {
    const response = await request(app)
      .post(`/api/articles/${article.id}/report`)
      .set('Cookie', people.reader)
      .send({ reason: 'SPAM', details: 'x'.repeat(50_000) })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('mass assignment', () => {
  it('cannot set a privileged field through the profile endpoint', async () => {
    const response = await request(app)
      .patch('/api/me/profile')
      .set('Cookie', people.reader)
      .send({ fullName: 'Reader One', role: 'ADMIN' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');

    const reader = await UserModel.findOne({ email: 'reader.one@vcet.edu.in' }).exec();
    expect(reader?.role).toBe('STUDENT');
  });

  it('cannot set article status or authorship at creation time', async () => {
    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Self-published', content: doc('Body.'), status: 'PUBLISHED' })
      .expect(400);

    await request(app)
      .post('/api/articles')
      .set('Cookie', people.author)
      .send({ title: 'Reattributed', content: doc('Body.'), authorId: 'aaaaaaaaaaaaaaaaaaaaaaaa' })
      .expect(400);
  });

  it('cannot grant itself a role at registration', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        role: 'ADMIN',
        email: 'climber@vcet.edu.in',
        password: 'CorrectHorse123',
        fullName: 'Role Climber',
        username: 'climber',
        collegeId: 'S9999',
        department: 'Computer Engineering',
        year: 2,
      })
      .expect(400);

    expect(await UserModel.findOne({ email: 'climber@vcet.edu.in' }).exec()).toBeNull();
  });
});
