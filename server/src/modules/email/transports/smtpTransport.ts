import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../../config/env.js';
import { logger } from '../../../utils/logger.js';
import type { EmailTransport, OutgoingEmail } from '../email.types.js';

/**
 * Production email delivery (Phase 16, docs/PRD.md §50 — "final email
 * provider").
 *
 * Plain SMTP rather than a provider-specific SDK: every mainstream
 * transactional-email service (SendGrid, Mailgun, Postmark, AWS SES, a
 * college's own mail relay) exposes an SMTP endpoint, so this transport works
 * with any of them through configuration alone — nothing in the application
 * is written against one vendor's API (docs/CODING-RULES.md §21).
 *
 * Credentials come entirely from `SMTP_*` environment variables; `env.ts`
 * refuses to start if they are missing while this transport is selected.
 */
export class SmtpTransport implements EmailTransport {
  readonly name = 'smtp';

  private readonly transporter: Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
      // Bounded well below the email job's 60 s limit (jobs/queues.ts), so a
      // stuck server fails the attempt — and the queue retries it — instead
      // of hanging. Nodemailer's defaults allow up to 10 minutes.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  }

  async send(email: OutgoingEmail): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: env.EMAIL_FROM,
        to: email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
    } catch (error) {
      // Recipient only, matching `FileOutboxTransport` — never the message
      // body, which carries the single-use link/token (docs/CODING-RULES.md
      // §18). The caller (`sendQuietly`) already decides whether this is
      // fatal to the request.
      logger.error(
        `SMTP delivery to ${email.to} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    }
  }
}
