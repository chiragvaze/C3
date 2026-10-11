import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Unit coverage of the production SMTP transport (Phase 16, docs/PRD.md §50).
 *
 * `nodemailer` is mocked here deliberately — it is the external boundary
 * (an actual network send). What this proves is that the transport wires the
 * documented configuration through correctly and never leaks the message
 * body or link/token into an error log, matching `FileOutboxTransport`'s
 * established discipline (docs/CODING-RULES.md §18).
 */

const sendMail = vi.fn();
const createTransport = vi.fn((_options: unknown) => ({ sendMail }));

vi.mock('nodemailer', () => ({
  default: { createTransport: (options: unknown) => createTransport(options) },
}));

beforeEach(() => {
  vi.resetModules();
  sendMail.mockReset();
  createTransport.mockClear();

  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('MONGODB_URI', 'mongodb://127.0.0.1:27017/ccc_test');
  vi.stubEnv('CLIENT_URL', 'http://localhost:5173');
  vi.stubEnv('JWT_SECRET', 'test-only-secret-value-at-least-32-characters-long');
  vi.stubEnv('COLLEGE_EMAIL_DOMAINS', 'vcet.edu.in');
  vi.stubEnv('MAIL_TRANSPORT', 'smtp');
  vi.stubEnv('SMTP_HOST', 'smtp.example.com');
  vi.stubEnv('SMTP_PORT', '587');
  vi.stubEnv('SMTP_SECURE', 'false');
  vi.stubEnv('SMTP_USER', 'ccc-app');
  vi.stubEnv('SMTP_PASSWORD', 'a-smtp-password');
  vi.stubEnv('EMAIL_FROM', 'Core Coding Club <no-reply@vcet.edu.in>');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('SmtpTransport', () => {
  it('configures nodemailer from the SMTP_* environment variables', async () => {
    const { SmtpTransport } = await import('./smtpTransport.js');
    new SmtpTransport();

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'ccc-app', pass: 'a-smtp-password' },
      // Phase 3: bounded below the email job's 60 s limit (jobs/queues.ts).
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  });

  it('sends with the configured From address and the message content', async () => {
    sendMail.mockResolvedValue(undefined);
    const { SmtpTransport } = await import('./smtpTransport.js');
    const transport = new SmtpTransport();

    await transport.send({
      to: 'reader@vcet.edu.in',
      subject: 'Verify your Core Coding Club account',
      text: 'plain text body',
      html: '<p>html body</p>',
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: 'Core Coding Club <no-reply@vcet.edu.in>',
      to: 'reader@vcet.edu.in',
      subject: 'Verify your Core Coding Club account',
      text: 'plain text body',
      html: '<p>html body</p>',
    });
  });

  it('rethrows a send failure so the caller can decide how to handle it', async () => {
    sendMail.mockRejectedValue(new Error('connection refused'));
    const { SmtpTransport } = await import('./smtpTransport.js');
    const transport = new SmtpTransport();

    await expect(
      transport.send({ to: 'reader@vcet.edu.in', subject: 'x', text: 'x', html: 'x' }),
    ).rejects.toThrow('connection refused');
  });

  it('never logs the message body or a link/token on failure', async () => {
    sendMail.mockRejectedValue(new Error('connection refused'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { SmtpTransport } = await import('./smtpTransport.js');
    const transport = new SmtpTransport();

    const secretLink = 'https://ccc.example.edu/verify-email?token=super-secret-token-value';
    await expect(
      transport.send({
        to: 'reader@vcet.edu.in',
        subject: 'Verify your Core Coding Club account',
        text: `Open this link: ${secretLink}`,
        html: `<a href="${secretLink}">Verify</a>`,
      }),
    ).rejects.toThrow();

    const logged = errorSpy.mock.calls.flat().join(' ');
    expect(logged).not.toContain('super-secret-token-value');
    expect(logged).not.toContain(secretLink);
    // The recipient and the failure reason are fine to log — matching
    // FileOutboxTransport's "filename and recipient only" precedent.
    expect(logged).toContain('reader@vcet.edu.in');

    errorSpy.mockRestore();
  });

  it('is a distinct instance from the file transport, selected by MAIL_TRANSPORT', async () => {
    const { SmtpTransport } = await import('./smtpTransport.js');
    const { FileOutboxTransport } = await import('./fileTransport.js');

    expect(new SmtpTransport().name).toBe('smtp');
    expect(new FileOutboxTransport().name).toBe('file');
  });
});
