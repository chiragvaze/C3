import dotenv from 'dotenv';
import { z } from 'zod';

// `quiet` suppresses dotenv's own startup banner so our log output stays clean.
dotenv.config({ quiet: true });

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Environment contract for the server.
 *
 * Only Phase 0 variables are declared. Secrets for later phases (JWT,
 * Cloudinary, email) are listed in `.env.example` but intentionally not read
 * here until the phase that needs them is implemented.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  PORT: z.coerce.number().int().positive().max(65535).default(5000),

  // No default: refusing to start is safer than silently connecting to an
  // unintended database.
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required.')
    .refine(
      (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with "mongodb://" or "mongodb+srv://".',
    ),

  // Exact frontend origin for the CORS allow-list. Wildcards are rejected
  // because credentialed requests may not use them (docs/SECURITY.md §13).
  CLIENT_URL: z
    .string()
    .min(1, 'CLIENT_URL is required.')
    .refine(isAbsoluteHttpUrl, 'CLIENT_URL must be an absolute http(s) URL.'),

  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    // Report every problem at once, without echoing the offending values —
    // they may contain credentials.
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');

    console.error(
      `Invalid environment configuration:\n${details}\n\n` +
        'Copy server/.env.example to server/.env and provide the required values.',
    );
    process.exit(1);
  }

  return parsed.data;
}

export const env: Env = loadEnv();

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
