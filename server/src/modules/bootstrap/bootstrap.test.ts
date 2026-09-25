import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../app.js';
import { env } from '../../config/env.js';
import { setEmailTransport } from '../email/email.service.js';
import { UserModel } from '../users/user.model.js';
import { AuditLogModel } from '../audit/auditLog.model.js';
import { AUTH_COOKIE_NAME } from '../../utils/cookies.js';
import { signSessionToken } from '../../utils/jwt.js';
import {
  CapturingEmailTransport,
  STUDENT_REGISTRATION,
  TEACHER_REGISTRATION,
  findCookie,
} from '../../test/helpers.js';
import {
  bootstrapAdmin,
  reportAdminBootstrapStatus,
  type AdminBootstrapConfig,
} from './bootstrap.service.js';

/**
 * One-time production Admin bootstrap (docs/SECURITY.md §6.1,
 * docs/API.md §2.1).
 *
 * The route reads its configuration at request time, so each test opens or
 * closes it by setting fields on the validated `env` object and restoring them
 * afterwards. Only the bootstrap gate (and the health endpoint's label) reads
 * `NODE_ENV` at request time; cookies, CORS, rate limits and every other
 * control keep the test-environment behaviour they were loaded with.
 */

const mailbox = new CapturingEmailTransport();
let app: Express;

const TOKEN = 'bootstrap-token-for-tests-9f3a7c1e5b2d8046aa';
const TARGET = STUDENT_REGISTRATION;
const OTHER = {
  ...STUDENT_REGISTRATION,
  email: 'someone.else@vcet.edu.in',
  username: 'someone.else',
  collegeId: 'S9',
};

const ORIGINAL = {
  NODE_ENV: env.NODE_ENV,
  ADMIN_BOOTSTRAP_EMAIL: env.ADMIN_BOOTSTRAP_EMAIL,
  ADMIN_BOOTSTRAP_TOKEN: env.ADMIN_BOOTSTRAP_TOKEN,
};

function configure(values: Partial<typeof ORIGINAL>): void {
  Object.assign(env, values);
}

/** Production, with the bootstrap opened for TARGET. */
function openBootstrap(overrides: Partial<typeof ORIGINAL> = {}): void {
  configure({
    NODE_ENV: 'production',
    ADMIN_BOOTSTRAP_EMAIL: TARGET.email,
    ADMIN_BOOTSTRAP_TOKEN: TOKEN,
    ...overrides,
  });
}

beforeAll(() => {
  setEmailTransport(mailbox);
  app = createApp();
});

beforeEach(() => {
  mailbox.reset();
});

afterEach(() => {
  configure(ORIGINAL);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function register(registration: Record<string, unknown>, verify = true): Promise<void> {
  await request(app).post('/api/auth/register').send(registration).expect(201);
  if (verify) {
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
  }
}

async function signIn(email: string): Promise<string> {
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: STUDENT_REGISTRATION.password })
    .expect(200);
  return findCookie(login.headers['set-cookie'] as unknown as string[], AUTH_COOKIE_NAME) ?? '';
}

async function registeredAndSignedIn(
  registration: Record<string, unknown> & { email: string } = TARGET,
): Promise<string> {
  await register(registration);
  return signIn(registration.email);
}

function bootstrap(cookie: string | null, body: unknown = { token: TOKEN }) {
  const call = request(app).post('/api/bootstrap/admin');
  return (cookie ? call.set('Cookie', cookie) : call).send(body as object);
}

async function roleOf(email: string): Promise<string | undefined> {
  return (await UserModel.findOne({ email }).exec())?.role;
}

describe('closed unless production and configured', () => {
  it('is an ordinary 404 outside production, even when configured', async () => {
    const cookie = await registeredAndSignedIn();
    openBootstrap({ NODE_ENV: 'test' });

    const response = await bootstrap(cookie).expect(404);
    const unknown = await request(app).post('/api/bootstrap/nothing-here').expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.message).toBe('Route POST /api/bootstrap/admin not found.');
    expect(unknown.body.error.code).toBe('NOT_FOUND');
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('is an ordinary 404 in production when the variables are not set', async () => {
    const cookie = await registeredAndSignedIn();
    configure({ NODE_ENV: 'production' });

    await bootstrap(cookie).expect(404);
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('does not reveal itself to an anonymous caller while closed', async () => {
    await bootstrap(null).expect(404);
  });
});

describe('open (production, configured)', () => {
  it('promotes the configured, verified account to ADMIN — the first Admin', async () => {
    const cookie = await registeredAndSignedIn();
    const usersBefore = await UserModel.countDocuments();
    openBootstrap();

    const response = await bootstrap(cookie).expect(200);

    expect(response.body.data.alreadyAdmin).toBe(false);
    expect(response.body.data.user.role).toBe('ADMIN');
    expect(await roleOf(TARGET.email)).toBe('ADMIN');
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(1);
    expect(await UserModel.countDocuments()).toBe(usersBefore);

    // The existing session now carries admin authority — roles are read from
    // the database on every request, not from the token.
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
    expect(me.body.data.user.role).toBe('ADMIN');

    const audit = await AuditLogModel.find({ action: 'ADMIN_BOOTSTRAPPED' }).lean().exec();
    expect(audit).toHaveLength(1);
    expect(String(audit[0]?.actorId)).toBe(response.body.data.user.id);
    expect(String(audit[0]?.targetId)).toBe(response.body.data.user.id);
    expect(audit[0]?.metadata).toMatchObject({ previousRole: 'STUDENT' });
  });

  it('is idempotent: running it again changes nothing', async () => {
    const cookie = await registeredAndSignedIn();
    openBootstrap();

    await bootstrap(cookie).expect(200);
    const again = await bootstrap(cookie).expect(200);

    expect(again.body.data.alreadyAdmin).toBe(true);
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'ADMIN_BOOTSTRAPPED' })).toBe(1);
  });

  it('stays correct when the same request arrives several times at once', async () => {
    const cookie = await registeredAndSignedIn();
    openBootstrap();

    const results = await Promise.all([bootstrap(cookie), bootstrap(cookie), bootstrap(cookie)]);

    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'ADMIN_BOOTSTRAPPED' })).toBe(1);
  });

  it('refuses once any administrator exists', async () => {
    await register(OTHER);
    await UserModel.updateOne({ email: OTHER.email }, { $set: { role: 'ADMIN' } }).exec();
    const cookie = await registeredAndSignedIn();
    openBootstrap();

    const response = await bootstrap(cookie).expect(409);

    expect(response.body.error.code).toBe('CONFLICT');
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'ADMIN_BOOTSTRAPPED' })).toBe(0);
  });
});

describe('credentials', () => {
  it('requires a signed-in session', async () => {
    await register(TARGET);
    openBootstrap();

    await bootstrap(null).expect(401);
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('refuses a wrong token', async () => {
    const cookie = await registeredAndSignedIn();
    openBootstrap();

    const response = await bootstrap(cookie, { token: `${TOKEN}x` }).expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('refuses the right token from any account other than the configured one', async () => {
    await register(TARGET);
    const otherCookie = await registeredAndSignedIn(OTHER);
    openBootstrap();

    const wrongAccount = await bootstrap(otherCookie).expect(403);
    const wrongToken = await bootstrap(otherCookie, { token: 'nope' }).expect(403);

    // Indistinguishable, so a caller cannot tell which half was wrong.
    expect(wrongAccount.body.error.message).toBe(wrongToken.body.error.message);
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(0);
  });

  it('tells a wrong caller nothing — not even whether an administrator exists', async () => {
    await register(TARGET);
    const otherCookie = await registeredAndSignedIn(OTHER);
    await UserModel.updateOne({ email: TARGET.email }, { $set: { role: 'ADMIN' } }).exec();
    openBootstrap();

    // 403 like any refusal, not the 409 the configured account would see.
    await bootstrap(otherCookie).expect(403);
  });

  it('accepts only the token in the body — no email, id or role from the client', async () => {
    const cookie = await registeredAndSignedIn();
    openBootstrap();

    await bootstrap(cookie, {}).expect(400);
    await bootstrap(cookie, { token: TOKEN, role: 'ADMIN' }).expect(400);
    await bootstrap(cookie, { token: TOKEN, email: OTHER.email }).expect(400);
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });
});

describe('target account', () => {
  it('cannot promote an address with no account, and never creates one', async () => {
    const otherCookie = await registeredAndSignedIn(OTHER);
    openBootstrap({ ADMIN_BOOTSTRAP_EMAIL: 'no.such.person@vcet.edu.in' });
    const usersBefore = await UserModel.countDocuments();

    await bootstrap(otherCookie).expect(403);

    expect(await UserModel.countDocuments()).toBe(usersBefore);
    expect(await UserModel.exists({ email: 'no.such.person@vcet.edu.in' })).toBeNull();
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(0);
  });

  it('cannot promote an unverified account', async () => {
    await register(TARGET, false);
    openBootstrap();

    // No session is possible: sign-in refuses an unverified address …
    await request(app)
      .post('/api/auth/login')
      .send({ email: TARGET.email, password: TARGET.password })
      .expect(403);

    // … and even a correctly signed token for it is not a session.
    const user = await UserModel.findOne({ email: TARGET.email }).exec();
    const forged = `${AUTH_COOKIE_NAME}=${signSessionToken(String(user?.id), 'session')}`;
    await bootstrap(forged).expect(401);

    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('cannot promote an archived account, even with a session from before', async () => {
    const cookie = await registeredAndSignedIn();
    await UserModel.updateOne({ email: TARGET.email }, { $set: { accountStatus: 'ARCHIVED' } });
    openBootstrap();

    await bootstrap(cookie).expect(401);
    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('refuses ineligible accounts at the service too, not only at the session', async () => {
    const config: AdminBootstrapConfig = { enabled: true, email: TARGET.email, token: TOKEN };

    await register(TARGET);
    const user = await UserModel.findOne({ email: TARGET.email }).exec();
    if (!user) throw new Error('missing user');

    user.emailVerified = false;
    await expect(bootstrapAdmin(user, TOKEN, config)).rejects.toMatchObject({ statusCode: 403 });

    user.emailVerified = true;
    user.accountStatus = 'ARCHIVED';
    await expect(bootstrapAdmin(user, TOKEN, config)).rejects.toMatchObject({ statusCode: 403 });

    user.accountStatus = 'ACTIVE';
    user.role = 'TEACHER';
    user.teacherApprovalStatus = 'PENDING';
    await expect(bootstrapAdmin(user, TOKEN, config)).rejects.toMatchObject({ statusCode: 403 });

    expect(await roleOf(TARGET.email)).toBe('STUDENT');
  });

  it('refuses a pending teacher, who cannot sign in either', async () => {
    const teacher = { ...TEACHER_REGISTRATION, email: TARGET.email, username: 'target.teacher' };
    await register(teacher);
    openBootstrap();

    await request(app)
      .post('/api/auth/login')
      .send({ email: TARGET.email, password: teacher.password })
      .expect(403);
    expect(await roleOf(TARGET.email)).toBe('TEACHER');
  });
});

describe('no privilege escalation through registration', () => {
  it('rejects ADMIN and REVIEWER as registration roles, open or not', async () => {
    openBootstrap();

    for (const role of ['ADMIN', 'REVIEWER']) {
      await request(app)
        .post('/api/auth/register')
        .send({ ...TARGET, role })
        .expect(400);
    }
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('registering the configured address yields an ordinary account', async () => {
    openBootstrap();

    await register(TARGET, false);

    expect(await roleOf(TARGET.email)).toBe('STUDENT');
    expect(await UserModel.countDocuments({ role: 'ADMIN' })).toBe(0);
  });
});

describe('secrets stay out of the logs', () => {
  it('never writes the token, or the password, on success or refusal', async () => {
    vi.stubEnv('LOG_LEVEL', 'debug');
    const lines: string[] = [];
    for (const method of ['error', 'warn', 'info', 'debug', 'log'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(String).join(' '));
      });
    }

    const cookie = await registeredAndSignedIn();
    openBootstrap();
    await bootstrap(cookie, { token: 'a-wrong-guess-that-must-not-be-logged' }).expect(403);
    await bootstrap(cookie).expect(200);

    const output = lines.join('\n');
    expect(output).toContain('promoted');
    expect(output).not.toContain(TOKEN);
    expect(output).not.toContain('a-wrong-guess-that-must-not-be-logged');
    expect(output).not.toContain(TARGET.password);
  });
});

describe('start-up reminder', () => {
  function captureWarnings(): string[] {
    vi.stubEnv('LOG_LEVEL', 'debug');
    const lines: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
    return lines;
  }

  it('says nothing while closed', async () => {
    const lines = captureWarnings();
    await reportAdminBootstrapStatus();
    expect(lines).toEqual([]);
  });

  it('warns that the bootstrap is open while no administrator exists', async () => {
    const lines = captureWarnings();
    openBootstrap();
    await reportAdminBootstrapStatus();
    expect(lines.join('\n')).toContain('Admin bootstrap is OPEN');
    expect(lines.join('\n')).not.toContain(TOKEN);
  });

  it('asks for the variables to be removed once an administrator exists', async () => {
    await register(OTHER);
    await UserModel.updateOne({ email: OTHER.email }, { $set: { role: 'ADMIN' } }).exec();
    const lines = captureWarnings();
    openBootstrap();
    await reportAdminBootstrapStatus();
    expect(lines.join('\n')).toContain('an administrator already exists');
  });
});

describe('grant:role keeps refusing production', () => {
  it('exits before touching any database when NODE_ENV=production', () => {
    const require = createRequire(import.meta.url);
    const tsxCli = require.resolve('tsx/cli');

    const result = spawnSync(
      process.execPath,
      [tsxCli, 'src/scripts/grantRole.ts', `--email=${TARGET.email}`, '--role=ADMIN'],
      {
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          LOG_LEVEL: 'info',
          // A complete, valid production configuration, so the script's own
          // guard — not env validation — is what stops it. The URI is not
          // reachable; a regression would fail to connect with a different
          // message instead of silently succeeding.
          MONGODB_URI: 'mongodb+srv://ccc-app:x@ccc-prod.example.mongodb.net/ccc_prod',
          CLIENT_URL: 'https://ccc.example.edu',
          JWT_SECRET: 'a-real-production-secret-of-sufficient-length',
          MAIL_TRANSPORT: 'smtp',
          SMTP_HOST: 'smtp.example.com',
          SMTP_USER: 'ccc-app',
          SMTP_PASSWORD: 'not-a-real-password',
        },
      },
    );

    expect(result.status).toBe(1);
    expect(`${result.stdout}${result.stderr}`).toContain('refuses to run with NODE_ENV=production');
  }, 90_000);
});
