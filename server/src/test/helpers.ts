import type { Express } from 'express';
import type { EmailTransport, OutgoingEmail } from '../modules/email/email.types.js';

/**
 * Captures outgoing mail so tests can read the one-time token that would
 * otherwise only exist in the user's inbox.
 */
export class CapturingEmailTransport implements EmailTransport {
  readonly name = 'capture';
  readonly sent: OutgoingEmail[] = [];

  send(email: OutgoingEmail): Promise<void> {
    this.sent.push(email);
    return Promise.resolve();
  }

  get last(): OutgoingEmail {
    const email = this.sent.at(-1);
    if (!email) throw new Error('No email was sent.');
    return email;
  }

  /** Pull the `token` query parameter out of the link in the message body. */
  tokenFromLast(): string {
    const match = /https?:\/\/\S+/.exec(this.last.text);
    if (!match) throw new Error('No link found in the email body.');
    const token = new URL(match[0]).searchParams.get('token');
    if (!token) throw new Error('No token found in the email link.');
    return token;
  }

  reset(): void {
    this.sent.length = 0;
  }
}

export async function buildTestApp(): Promise<Express> {
  const { createApp } = await import('../app.js');
  return createApp();
}

export const STUDENT_REGISTRATION = {
  role: 'STUDENT',
  email: 'asha.patil@vcet.edu.in',
  password: 'CorrectHorse123',
  fullName: 'Asha Patil',
  username: 'asha.patil',
  collegeId: 'S2024001',
  department: 'Computer Engineering',
  year: 2,
} as const;

export const TEACHER_REGISTRATION = {
  role: 'TEACHER',
  email: 'ravi.kulkarni@vcet.edu.in',
  password: 'CorrectHorse123',
  fullName: 'Ravi Kulkarni',
  username: 'ravi.kulkarni',
  collegeId: 'T9001',
  department: 'Computer Engineering',
} as const;

/** Extract a named cookie from a Set-Cookie header list. */
export function findCookie(setCookie: string[] | undefined, name: string): string | undefined {
  return setCookie?.find((cookie) => cookie.startsWith(`${name}=`));
}

export function cookieValue(cookie: string): string {
  return cookie.split(';')[0]?.split('=')[1] ?? '';
}
