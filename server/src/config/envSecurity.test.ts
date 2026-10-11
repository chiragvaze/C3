import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Environment and cookie hardening that only differs by NODE_ENV
 * (docs/SECURITY.md §3, §17; Phase 13).
 *
 * `config/env.ts` reads `process.env` once at import and `utils/cookies.ts`
 * reads the result, so the only way to exercise production behaviour is to
 * load both modules again under a production environment. Every test here
 * therefore resets the module registry rather than importing at the top of the
 * file.
 */

const PRODUCTION_ENV = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://ccc-app:x@ccc-prod.example.mongodb.net/ccc_prod',
  CLIENT_URL: 'https://ccc.example.edu',
  JWT_SECRET: 'a-real-production-secret-of-sufficient-length',
  COLLEGE_EMAIL_DOMAINS: 'vcet.edu.in',
  MAIL_TRANSPORT: 'smtp',
  SMTP_HOST: 'smtp.example.com',
  SMTP_USER: 'ccc-app',
  SMTP_PASSWORD: 'a-real-smtp-password',
} as const;

/** `undefined` removes the variable, for tests about a value being absent. */
function applyEnv(values: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

/**
 * Load `config/env.ts` fresh, reporting whether it refused to start.
 *
 * `dotenv` is replaced with a no-op so the environment is exactly what the
 * test states. Otherwise `env.ts` would fill any variable a test leaves out
 * from the developer's own `server/.env` — and a machine with working SMTP
 * settings there made "missing SMTP credentials" impossible to test.
 */
async function loadConfig(values: Record<string, string | undefined>): Promise<{
  exited: boolean;
  problems: string;
}> {
  vi.resetModules();
  vi.doMock('dotenv', () => ({ default: { config: () => ({ parsed: {} }) } }));
  applyEnv(values);

  const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
    throw new Error('process.exit');
  }) as never);
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  let exited = false;
  try {
    await import('./env.js');
  } catch {
    exited = true;
  }

  const problems = error.mock.calls.map((call) => String(call[0])).join('\n');
  exit.mockRestore();
  error.mockRestore();

  return { exited, problems };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock('dotenv');
  vi.resetModules();
});

describe('production configuration guards', () => {
  it('starts with a complete production configuration', async () => {
    const { exited } = await loadConfig({ ...PRODUCTION_ENV });
    expect(exited).toBe(false);
  });

  it('refuses to start with the example placeholder secret', async () => {
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      JWT_SECRET: 'replace-with-a-long-random-secret-at-least-32-chars',
    });

    expect(exited).toBe(true);
    expect(problems).toContain('JWT_SECRET');
  });

  it('refuses to start with the test secret', async () => {
    const { exited } = await loadConfig({
      ...PRODUCTION_ENV,
      JWT_SECRET: 'test-only-secret-value-at-least-32-characters-long',
    });

    expect(exited).toBe(true);
  });

  it('refuses a plain-http client origin in production', async () => {
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      CLIENT_URL: 'http://ccc.example.edu',
    });

    expect(exited).toBe(true);
    expect(problems).toContain('CLIENT_URL');
  });

  it('refuses the local file mail transport in production', async () => {
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      MAIL_TRANSPORT: 'file',
    });

    expect(exited).toBe(true);
    expect(problems).toContain('MAIL_TRANSPORT');
  });

  it('refuses a loopback MongoDB URI in production', async () => {
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      MONGODB_URI: 'mongodb://127.0.0.1:27017/ccc_prod',
    });

    expect(exited).toBe(true);
    expect(problems).toContain('MONGODB_URI');
  });

  it('refuses SMTP transport with missing credentials, in any environment', async () => {
    const { exited, problems } = await loadConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/ccc_dev',
      CLIENT_URL: 'http://localhost:5173',
      JWT_SECRET: 'a-local-development-secret-of-sufficient-length',
      COLLEGE_EMAIL_DOMAINS: 'vcet.edu.in',
      MAIL_TRANSPORT: 'smtp',
      // Deliberately absent, even if the surrounding environment sets them.
      SMTP_HOST: undefined,
      SMTP_USER: undefined,
      SMTP_PASSWORD: undefined,
    });

    expect(exited).toBe(true);
    expect(problems).toContain('SMTP_HOST');
    expect(problems).toContain('SMTP_USER');
    expect(problems).toContain('SMTP_PASSWORD');
  });

  it('accepts a complete Admin bootstrap configuration', async () => {
    const { exited } = await loadConfig({
      ...PRODUCTION_ENV,
      ADMIN_BOOTSTRAP_EMAIL: 'first.admin@vcet.edu.in',
      ADMIN_BOOTSTRAP_TOKEN: 'k7Qm2vXz9LpR4tWc8NbF1hJd6GsY3eAu0iOo5',
    });
    expect(exited).toBe(false);
  });

  it('refuses half an Admin bootstrap configuration, either half', async () => {
    const emailOnly = await loadConfig({
      ...PRODUCTION_ENV,
      ADMIN_BOOTSTRAP_EMAIL: 'first.admin@vcet.edu.in',
      ADMIN_BOOTSTRAP_TOKEN: undefined,
    });
    expect(emailOnly.exited).toBe(true);
    expect(emailOnly.problems).toContain('ADMIN_BOOTSTRAP_TOKEN');

    const tokenOnly = await loadConfig({
      ...PRODUCTION_ENV,
      ADMIN_BOOTSTRAP_EMAIL: undefined,
      ADMIN_BOOTSTRAP_TOKEN: 'k7Qm2vXz9LpR4tWc8NbF1hJd6GsY3eAu0iOo5',
    });
    expect(tokenOnly.exited).toBe(true);
    expect(tokenOnly.problems).toContain('ADMIN_BOOTSTRAP_EMAIL');
  });

  it('refuses a short Admin bootstrap token without echoing it', async () => {
    const weak = 'admin123';
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      ADMIN_BOOTSTRAP_EMAIL: 'first.admin@vcet.edu.in',
      ADMIN_BOOTSTRAP_TOKEN: weak,
    });

    expect(exited).toBe(true);
    expect(problems).toContain('ADMIN_BOOTSTRAP_TOKEN must be at least 32 characters');
    expect(problems).not.toContain(weak);
  });

  it('never echoes the offending value back into the log', async () => {
    const secret = 'replace-with-a-long-random-secret-at-least-32-chars';
    const { problems } = await loadConfig({ ...PRODUCTION_ENV, JWT_SECRET: secret });

    expect(problems).not.toContain(secret);
  });

  it('leaves development alone: a placeholder secret is a local convenience', async () => {
    const { exited } = await loadConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/ccc_dev',
      CLIENT_URL: 'http://localhost:5173',
      JWT_SECRET: 'replace-with-a-long-random-secret-at-least-32-chars',
      COLLEGE_EMAIL_DOMAINS: 'vcet.edu.in',
    });

    expect(exited).toBe(false);
  });
});

describe('cookie attributes by environment', () => {
  /** Capture the options passed to `res.cookie`. */
  function recordingResponse(): { calls: Array<Record<string, unknown>> } & {
    cookie: (name: string, value: string, options: Record<string, unknown>) => void;
  } {
    const calls: Array<Record<string, unknown>> = [];
    return {
      calls,
      cookie: (_name, _value, options) => {
        calls.push(options);
      },
    };
  }

  async function optionsFor(values: Record<string, string>): Promise<Record<string, unknown>> {
    vi.resetModules();
    applyEnv(values);

    const { setAuthCookie } = await import('../utils/cookies.js');
    const response = recordingResponse();

    setAuthCookie(response as never, 'a.token.value', 'session');
    return response.calls[0] ?? {};
  }

  it('sets Secure in production', async () => {
    const options = await optionsFor({ ...PRODUCTION_ENV });

    expect(options['secure']).toBe(true);
    expect(options['httpOnly']).toBe(true);
    expect(options['sameSite']).toBe('lax');
    expect(options['path']).toBe('/');
  });

  it('omits Secure in development, so local http still works', async () => {
    const options = await optionsFor({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/ccc_dev',
      CLIENT_URL: 'http://localhost:5173',
      JWT_SECRET: 'a-local-development-secret-of-sufficient-length',
      COLLEGE_EMAIL_DOMAINS: 'vcet.edu.in',
    });

    // HttpOnly is never relaxed — only the transport requirement is.
    expect(options['secure']).toBe(false);
    expect(options['httpOnly']).toBe(true);
  });
});

describe('image storage configuration (docs/PRD.md §15.3)', () => {
  it('defaults to uploads switched off in production, so existing deployments still start', async () => {
    const { exited } = await loadConfig({ ...PRODUCTION_ENV, MEDIA_STORAGE: undefined });
    expect(exited).toBe(false);
    const { mediaStorageMode } = await import('./env.js');
    expect(mediaStorageMode()).toBe('none');
  });

  it('refuses local-disk image storage in production', async () => {
    const { exited, problems } = await loadConfig({ ...PRODUCTION_ENV, MEDIA_STORAGE: 'local' });
    expect(exited).toBe(true);
    expect(problems).toContain('MEDIA_STORAGE');
  });

  it('refuses Cloudinary storage without its credentials, in any environment', async () => {
    const { exited, problems } = await loadConfig({
      ...PRODUCTION_ENV,
      MEDIA_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'ccc-college',
      CLOUDINARY_API_KEY: undefined,
      CLOUDINARY_API_SECRET: undefined,
    });
    expect(exited).toBe(true);
    expect(problems).toContain('CLOUDINARY_API_KEY');
    expect(problems).toContain('CLOUDINARY_API_SECRET');
  });

  it('starts with complete Cloudinary credentials', async () => {
    const { exited } = await loadConfig({
      ...PRODUCTION_ENV,
      MEDIA_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'ccc-college',
      CLOUDINARY_API_KEY: 'test-key',
      CLOUDINARY_API_SECRET: 'test-secret-value',
    });
    expect(exited).toBe(false);
  });
});
