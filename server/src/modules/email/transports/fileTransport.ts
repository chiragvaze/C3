import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { env } from '../../../config/env.js';
import { logger } from '../../../utils/logger.js';
import type { EmailTransport, OutgoingEmail } from '../email.types.js';

/**
 * Local development outbox.
 *
 * Messages are written to a git-ignored directory so verification and reset
 * links can be opened during development without an email provider.
 *
 * These files contain live single-use tokens. They are deliberately written to
 * disk rather than to the logs, because `docs/SECURITY.md` §4 and
 * `docs/CODING-RULES.md` §18 forbid logging raw tokens — the log line below
 * records only the filename and recipient.
 */
export class FileOutboxTransport implements EmailTransport {
  readonly name = 'file';

  private readonly outboxDir: string;

  constructor(outboxDir = path.resolve(process.cwd(), env.MAIL_OUTBOX_DIR)) {
    this.outboxDir = outboxDir;
  }

  async send(email: OutgoingEmail): Promise<void> {
    await mkdir(this.outboxDir, { recursive: true });

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${timestamp}-${randomUUID().slice(0, 8)}.html`;
    const filePath = path.join(this.outboxDir, filename);

    const document = [
      '<!doctype html>',
      '<meta charset="utf-8">',
      `<!-- To: ${email.to} -->`,
      `<!-- From: ${env.EMAIL_FROM} -->`,
      `<!-- Subject: ${email.subject} -->`,
      `<title>${email.subject}</title>`,
      email.html,
      '<hr><pre>',
      escapeHtml(email.text),
      '</pre>',
    ].join('\n');

    await writeFile(filePath, document, 'utf8');

    // Filename and recipient only — never the token or the link.
    logger.info(`Email written to local outbox for ${email.to} (${filename}).`);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
