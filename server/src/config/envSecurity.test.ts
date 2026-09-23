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

function applyEnv(values: Record<string, string>): void {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

/** Load `config/env.ts` fresh, reporting whether it refused to start. */
async function loadConfig(values: Record<string, string>): Promise<{
  exited: boolean;
  problems: string;
}> {
  vi.resetModules();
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
      // SMTP_HOST/SMTP_USER/SMTP_PASSWORD deliberately omitted.
    });

    expect(exited).toBe(true);
    expect(problems).toContain('SMTP_HOST');
    expect(problems).toContain('SMTP_USER');
    expect(problems).toContain('SMTP_PASSWORD');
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
