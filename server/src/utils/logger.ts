/**
 * Minimal leveled logger.
 *
 * Deliberately dependency-free for Phase 0; a structured logger can replace
 * this later behind the same interface.
 *
 * NEVER pass passwords, JWTs, cookies, reset/verification tokens, connection
 * strings or other secrets to these functions (`docs/CODING-RULES.md` §18).
 */

import { INSTANCE_ID } from './instance.js';

const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

/** Resolved lazily so the logger can be imported before env validation runs. */
function activeLevelIndex(): number {
  const configured = process.env['LOG_LEVEL'] as LogLevel | undefined;
  const index = configured ? LOG_LEVELS.indexOf(configured) : -1;
  return index === -1 ? LOG_LEVELS.indexOf('info') : index;
}

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS.indexOf(level) <= activeLevelIndex();
}

function format(level: LogLevel, message: string): string {
  // The instance tag tells replicas apart in aggregated output.
  return `[${new Date().toISOString()}] ${level.toUpperCase()} [${INSTANCE_ID}] ${message}`;
}

export const logger = {
  error(message: string, ...meta: unknown[]): void {
    if (shouldLog('error')) console.error(format('error', message), ...meta);
  },
  warn(message: string, ...meta: unknown[]): void {
    if (shouldLog('warn')) console.warn(format('warn', message), ...meta);
  },
  info(message: string, ...meta: unknown[]): void {
    if (shouldLog('info')) console.info(format('info', message), ...meta);
  },
  debug(message: string, ...meta: unknown[]): void {
    if (shouldLog('debug')) console.debug(format('debug', message), ...meta);
  },
};
