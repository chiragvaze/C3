import { Types } from 'mongoose';
import { ArticleModel } from '../modules/articles/article.model.js';
import { UserModel } from '../modules/users/user.model.js';
import { AuditLogModel } from '../modules/audit/auditLog.model.js';
import { CapturingEmailTransport } from './helpers.js';
import type { OutgoingEmail } from '../modules/email/email.types.js';

/** Shared fixtures for the Phase 3 job tests. */

/** An administrator to stand as `publication.scheduledBy`. */
export async function schedulingAdmin(): Promise<Types.ObjectId> {
  const suffix = new Types.ObjectId().toString().slice(-8);
  const admin = await UserModel.create({
    email: `admin.${suffix}@vcet.edu.in`,
    passwordHash: 'not-a-real-hash',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    teacherApprovalStatus: 'NOT_APPLICABLE',
    emailVerified: true,
    profile: {
      fullName: 'Scheduling Admin',
      username: `admin.${suffix}`,
      collegeId: 'A99',
      department: 'Computer Engineering',
    },
  });
  return admin._id;
}

/** A SCHEDULED article whose time has passed, inserted directly. */
export async function dueArticle(title: string, scheduledBy: Types.ObjectId): Promise<string> {
  const article = await ArticleModel.create({
    authorId: new Types.ObjectId(),
    title,
    slug: `${title.toLowerCase().replace(/\s+/g, '-')}-${new Types.ObjectId().toString().slice(-8)}`,
    status: 'SCHEDULED',
    publication: { scheduledAt: new Date(Date.now() - 60_000), scheduledBy },
  });
  return article.id as string;
}

export function publishAuditCount(articleId: string): Promise<number> {
  return AuditLogModel.countDocuments({
    action: 'ARTICLE_PUBLISHED',
    targetId: new Types.ObjectId(articleId),
  }).exec();
}

/**
 * Captures mail like `CapturingEmailTransport`, but fails the next
 * `failures` sends with the given error first — an SMTP outage on demand.
 */
export class FlakyEmailTransport extends CapturingEmailTransport {
  attempts = 0;
  failures = 0;
  error: Error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:587'), {
    code: 'ESOCKET',
  });
  delayMs = 0;

  override async send(email: OutgoingEmail): Promise<void> {
    this.attempts += 1;
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failures > 0) {
      this.failures -= 1;
      throw this.error;
    }
    await super.send(email);
  }
}
