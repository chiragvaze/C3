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

const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * Parse the comma-separated college email allow-list.
 *
 * The domain itself is never hardcoded in application code — it is deployment
 * configuration (docs/PRD.md §7.1, §50).
 */
const collegeDomainsSchema = z
  .string()
  .min(1, 'COLLEGE_EMAIL_DOMAINS is required.')
  .transform((value) =>
    value
      .split(',')
      .map((domain) => domain.trim().toLowerCase())
      .filter((domain) => domain.length > 0),
  )
  .refine((domains) => domains.length > 0, 'COLLEGE_EMAIL_DOMAINS must list at least one domain.')
  .refine(
    (domains) => domains.every((domain) => DOMAIN_PATTERN.test(domain)),
    'COLLEGE_EMAIL_DOMAINS must be a comma-separated list of bare domains (e.g. "vcet.edu.in").',
  );

/**
 * Accept the usual spellings of a boolean flag from a `.env` file, where every
 * value arrives as a string.
 */
const booleanFlagSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'yes', 'no'])])
  .transform((value) =>
    typeof value === 'boolean' ? value : value === 'true' || value === '1' || value === 'yes',
  );

/**
 * Environment contract for the server.
 *
 * Phase 0 (runtime/database) and Phase 1 (authentication) variables are
 * declared here. Secrets for later phases (Cloudinary) remain listed in
 * `.env.example` but are intentionally not read until their phase.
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

  // --- Horizontal scaling (docs/SCALABILITY.md) ---------------------------

  // Upper bound on the MongoDB connections this one process opens. Unset keeps
  // the driver default (100). With several API instances the total is
  // instances × this value, which must stay under the cluster's limit.
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(500).optional(),

  // How many identical API instances share the traffic. Only consulted when
  // rate-limit counters are per process — Redis not configured, or Redis
  // unreachable — where every instance then enforces 1/N of each ceiling so N
  // instances never allow N times the documented limit. With Redis available
  // the counters are shared and this value plays no part.
  RATE_LIMIT_INSTANCE_COUNT: z.coerce.number().int().min(1).max(64).default(1),

  // --- Phase 2: Redis (docs/SCALABILITY.md) --------------------------------

  // Optional. Unset: rate limits are per process (as above) and nothing is
  // cached. Set: rate-limit counters are shared by every instance and a few
  // public reads are cached. MongoDB stays the source of truth either way.
  // May embed a password; it is never logged.
  REDIS_URL: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
      'REDIS_URL must start with "redis://" or "rediss://".',
    )
    .optional(),

  // Namespace for every key this application writes, so one Redis can be
  // shared with other applications or environments without collisions.
  REDIS_KEY_PREFIX: z
    .string()
    .regex(/^[a-z0-9_:-]{1,32}$/i, 'REDIS_KEY_PREFIX may contain letters, digits, "_", "-", ":".')
    .default('ccc:'),

  // How long one connection attempt may take before it counts as failed.
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5_000),

  // --- Phase 3: background jobs (docs/SCALABILITY.md) -----------------------

  // Off (the default): emails are sent inside the request and every API
  // process runs the publication scheduler — the pre-Phase-3 behaviour, which
  // needs no worker. On: the API queues emails in Redis and runs no scheduler;
  // a separate worker process (`npm run worker`) must be deployed to send
  // them and to run scheduled jobs. Requires REDIS_URL.
  JOB_QUEUE_ENABLED: booleanFlagSchema.default(false),

  // Worker-only: loopback port for the worker's health endpoint (0 disables).
  WORKER_HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(5001),

  // Worker-only: scheduled engagement-counter reconciliation
  // (modules/analytics/reconciliation.service.ts).
  ENGAGEMENT_RECONCILE_ENABLED: booleanFlagSchema.default(true),
  ENGAGEMENT_RECONCILE_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(10_080).default(60),
  // Measuring drift is always safe; writing the measured values back stays
  // opt-in, exactly as the reconciliation service was designed (Phase 10 BD-9).
  ENGAGEMENT_RECONCILE_APPLY: booleanFlagSchema.default(false),

  // How long SIGTERM/SIGINT waits for in-flight requests before closing the
  // remaining connections. Keep it below the platform's kill timeout (Docker
  // sends SIGKILL 10 seconds after SIGTERM by default).
  SHUTDOWN_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(300).default(8),

  // --- Phase 1: authentication -------------------------------------------

  // No default. A predictable signing key would let anyone mint valid
  // sessions (docs/SECURITY.md §17).
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters.'),

  // "Remember Me" is implemented purely as a longer cookie/JWT lifetime — there
  // is no refresh-token rotation, so these values *are* the session length.
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().max(10_080).default(15),
  REMEMBER_ME_TTL_DAYS: z.coerce.number().int().positive().max(365).default(30),

  COLLEGE_EMAIL_DOMAINS: collegeDomainsSchema,

  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().max(168).default(24),

  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().max(1440).default(30),

  // `file` is the local development outbox; `smtp` is the production
  // transport, added in Phase 16 once "final email provider" (docs/PRD.md
  // §50) had an answer: any SMTP-compatible provider, so the college is never
  // locked into one vendor's proprietary API.
  MAIL_TRANSPORT: z.enum(['file', 'smtp']).default('file'),

  // Relative to the server package root. Git-ignored. Only used by `file`.
  MAIL_OUTBOX_DIR: z.string().min(1).default('.mail'),

  EMAIL_FROM: z.string().min(1).default('Core Coding Club <no-reply@localhost>'),

  // --- Phase 16: SMTP transport --------------------------------------------
  // Required only when MAIL_TRANSPORT=smtp (enforced below, not by `.default`,
  // so a misconfigured production deployment fails at startup rather than
  // silently sending nothing).
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
  // STARTTLS on 587 is the common case; SMTPS on 465 needs this true.
  SMTP_SECURE: booleanFlagSchema.default(false),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),

  // --- Phase 5: reviewer workflow ----------------------------------------

  // How long a reviewer holds an article before the lock expires and it
  // returns to the queue (docs/PRD.md §19.3). The exact production value is
  // still an open decision (docs/PRD.md §50), so it is configuration, never a
  // constant in business logic.
  REVIEW_LOCK_TIMEOUT_MINUTES: z.coerce.number().int().positive().max(10_080).default(30),

  // --- Phase 7: publishing -----------------------------------------------

  // The scheduler that turns SCHEDULED articles into PUBLISHED ones
  // (docs/ARCHITECTURE.md §10). It polls MongoDB, which is the only source of
  // truth, so disabling it never loses a schedule — it only postpones it.
  PUBLISH_SCHEDULER_ENABLED: booleanFlagSchema.default(true),

  // Poll interval. Publication is therefore accurate to within one interval,
  // which is why the schedule endpoint refuses times in the past.
  PUBLISH_SCHEDULER_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(3600).default(60),

  // How far ahead an article may be scheduled. A ceiling stops a mistyped year
  // from parking an approved article indefinitely.
  PUBLISH_MAX_SCHEDULE_DAYS: z.coerce.number().int().positive().max(3650).default(365),

  // --- Article images (docs/PRD.md §15.3, docs/SECURITY.md §10) -----------
  // Where uploaded images are stored:
  //   cloudinary — production storage (docs/PRD.md §35); needs the three
  //                CLOUDINARY_* credentials below.
  //   local      — files on this machine's disk under MEDIA_LOCAL_DIR, served
  //                by the API. Development only: refused in production,
  //                where a platform disk is ephemeral and not shared between
  //                instances.
  //   none       — uploads are switched off (the endpoint answers 503).
  // Unset: `local` in development and test, `none` in production, so an
  // existing production deployment keeps starting until storage is chosen.
  MEDIA_STORAGE: z.enum(['none', 'local', 'cloudinary']).optional(),
  // Largest accepted upload. 4 MiB by default — under the ~4.5 MB request
  // ceiling of common serverless proxies in front of the API.
  MEDIA_MAX_IMAGE_BYTES: z.coerce
    .number()
    .int()
    .min(64 * 1024)
    .max(10 * 1024 * 1024)
    .default(4 * 1024 * 1024),
  // Decoded-size ceilings, so a small file cannot claim an enormous canvas.
  MEDIA_MAX_IMAGE_DIMENSION: z.coerce.number().int().min(256).max(20_000).default(8000),
  MEDIA_MAX_IMAGE_PIXELS: z.coerce.number().int().min(65_536).max(100_000_000).default(40_000_000),
  // `local` only. Directory relative to the server package root; git-ignored.
  MEDIA_LOCAL_DIR: z.string().min(1).default('.uploads'),
  // The address browsers use for this API's /api/media routes; article
  // content stores `<this>/images/<id>`. Unset: `<CLIENT_URL>/api/media` in
  // production (the documented same-origin /api rewrite) and
  // `http://localhost:<PORT>/api/media` otherwise. Set it when the browser
  // reaches the API on another origin. Must be https in production.
  MEDIA_PUBLIC_BASE_URL: z
    .url('MEDIA_PUBLIC_BASE_URL must be an absolute URL.')
    .transform((value) => value.replace(/\/+$/, ''))
    .optional(),
  // `cloudinary` only. Never logged, never sent to the client. Trimmed, so a
  // value pasted with a stray space does not break request signing.
  CLOUDINARY_CLOUD_NAME: z
    .string()
    .trim()
    .regex(/^[a-z0-9_-]{1,64}$/i, 'CLOUDINARY_CLOUD_NAME looks malformed.')
    .optional(),
  CLOUDINARY_API_KEY: z.string().trim().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().trim().min(1).optional(),
  // `authenticated` (default): images can only be fetched through signed URLs
  // the API hands to permitted viewers, so draft images stay private.
  // `upload`: plain public delivery URLs (the API still controls who learns
  // them). Applies to new uploads; existing ones keep the type they have.
  CLOUDINARY_DELIVERY_TYPE: z.enum(['authenticated', 'upload']).default('authenticated'),
  CLOUDINARY_FOLDER: z
    .string()
    .regex(/^[a-z0-9_/-]{1,100}$/i, 'CLOUDINARY_FOLDER may use letters, digits, _ - /.')
    .default('c3/articles'),
  // Uploads never referenced by any saved article are deleted after this many
  // hours by `npm run media:cleanup`.
  MEDIA_ABANDONED_UPLOAD_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .default(48),

  // --- One-time production Admin bootstrap (docs/SECURITY.md §6.1) --------
  // Both unset in normal operation. Set together, in production only, to let
  // the named — already registered and verified — account promote itself to
  // ADMIN while no administrator exists. Remove both afterwards.
  ADMIN_BOOTSTRAP_EMAIL: z
    .email('ADMIN_BOOTSTRAP_EMAIL must be an email address.')
    .max(254)
    .transform((value) => value.trim().toLowerCase())
    .optional(),
  ADMIN_BOOTSTRAP_TOKEN: z
    .string()
    .min(32, 'ADMIN_BOOTSTRAP_TOKEN must be at least 32 characters.')
    .max(512)
    .optional(),
});

/**
 * Placeholder secrets that must never reach production (docs/SECURITY.md §17).
 *
 * These are the exact values shipped in `server/.env.example` and used by the
 * test bootstrap. They are public by construction, so a deployment still
 * carrying one has no session integrity at all: anyone reading the repository
 * can mint a valid cookie for any user id.
 */
const PLACEHOLDER_SECRETS = new Set([
  'replace-with-a-long-random-secret-at-least-32-chars',
  'test-only-secret-value-at-least-32-characters-long',
]);

/**
 * Substrings that identify a loopback host. A heuristic, not a full URI
 * parse — good enough to catch "forgot to point at the real database," which
 * is the actual failure mode this guards against, without the complexity of
 * parsing a `mongodb+srv://` connection string properly.
 */
const LOOPBACK_HOST_PATTERNS = ['localhost', '127.0.0.1', '::1'];

/**
 * Configuration guards (docs/SECURITY.md §21, Phase 16).
 *
 * Refusing to boot is the only enforcement that works here: a warning in a log
 * nobody reads is not a control, and every mistake caught below is silent —
 * the application behaves perfectly while being wide open, undeliverable, or
 * pointed at the wrong database.
 */
const productionGuards = (value: z.infer<typeof envSchema>, ctx: z.RefinementCtx): void => {
  // Required whenever SMTP is selected, in any environment — a developer
  // testing the transport locally deserves the same clear failure as
  // production does, not a mysterious send failure at the first email.
  if (value.MAIL_TRANSPORT === 'smtp') {
    for (const field of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'] as const) {
      if (!value[field]) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} is required when MAIL_TRANSPORT=smtp.`,
        });
      }
    }
  }

  // Half a bootstrap configuration is always a mistake: the endpoint would
  // stay closed while the operator believes it is open, or the reverse.
  // A queue with nowhere to live would silently swallow every email and
  // scheduled publication.
  if (value.JOB_QUEUE_ENABLED && value.REDIS_URL === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['JOB_QUEUE_ENABLED'],
      message: 'JOB_QUEUE_ENABLED=true requires REDIS_URL.',
    });
  }

  // Cloudinary without credentials would fail every upload at request time.
  if (value.MEDIA_STORAGE === 'cloudinary') {
    for (const field of [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ] as const) {
      if (!value[field]) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} is required when MEDIA_STORAGE=cloudinary.`,
        });
      }
    }
  }

  if (Boolean(value.ADMIN_BOOTSTRAP_EMAIL) !== Boolean(value.ADMIN_BOOTSTRAP_TOKEN)) {
    const missing = value.ADMIN_BOOTSTRAP_EMAIL ? 'ADMIN_BOOTSTRAP_TOKEN' : 'ADMIN_BOOTSTRAP_EMAIL';
    ctx.addIssue({
      code: 'custom',
      path: [missing],
      message: 'ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_TOKEN must be set together.',
    });
  }

  if (value.NODE_ENV !== 'production') return;

  if (PLACEHOLDER_SECRETS.has(value.JWT_SECRET)) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_SECRET'],
      message: 'JWT_SECRET is still the example placeholder. Generate a real secret.',
    });
  }

  // Session and analytics cookies are sent with `Secure` in production, so a
  // plain-http client origin could never receive one — the deployment would
  // appear to lose every session rather than report a misconfiguration.
  if (!value.CLIENT_URL.startsWith('https://')) {
    ctx.addIssue({
      code: 'custom',
      path: ['CLIENT_URL'],
      message: 'CLIENT_URL must use https in production (docs/SECURITY.md §21).',
    });
  }

  // The file outbox writes to local disk, which most production hosts either
  // do not persist or do not expose to an operator — verification and reset
  // links would be sent successfully and then be unreachable by anyone
  // (docs/PRD.md §50 — "final email provider").
  if (value.MAIL_TRANSPORT === 'file') {
    ctx.addIssue({
      code: 'custom',
      path: ['MAIL_TRANSPORT'],
      message:
        'MAIL_TRANSPORT=file writes to local disk and must not be used in production. Set MAIL_TRANSPORT=smtp with real SMTP credentials.',
    });
  }

  if (value.MEDIA_PUBLIC_BASE_URL && !value.MEDIA_PUBLIC_BASE_URL.startsWith('https://')) {
    ctx.addIssue({
      code: 'custom',
      path: ['MEDIA_PUBLIC_BASE_URL'],
      message: 'MEDIA_PUBLIC_BASE_URL must use https in production.',
    });
  }

  // A platform disk is ephemeral and per-instance: images would vanish on the
  // next deploy, or exist on one replica and 404 on the others.
  if (value.MEDIA_STORAGE === 'local') {
    ctx.addIssue({
      code: 'custom',
      path: ['MEDIA_STORAGE'],
      message:
        'MEDIA_STORAGE=local stores images on this machine and must not be used in production. Use MEDIA_STORAGE=cloudinary (or none).',
    });
  }

  // A production deployment pointed at a loopback database is either still
  // wired to a developer's laptop or was never updated after copying
  // `.env.example` — either way it is not talking to the real database.
  if (LOOPBACK_HOST_PATTERNS.some((host) => value.MONGODB_URI.includes(host))) {
    ctx.addIssue({
      code: 'custom',
      path: ['MONGODB_URI'],
      message: 'MONGODB_URI points at a loopback address, not a production database.',
    });
  }
};

const guardedEnvSchema = envSchema.superRefine(productionGuards);

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = guardedEnvSchema.safeParse(process.env);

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

/** The effective image storage mode (see `MEDIA_STORAGE`). */
export function mediaStorageMode(): 'none' | 'local' | 'cloudinary' {
  return env.MEDIA_STORAGE ?? (isProduction ? 'none' : 'local');
}

/** Base of the image URLs placed in article content (see `MEDIA_PUBLIC_BASE_URL`). */
export function mediaPublicBaseUrl(): string {
  if (env.MEDIA_PUBLIC_BASE_URL) return env.MEDIA_PUBLIC_BASE_URL;
  return isProduction
    ? `${new URL(env.CLIENT_URL).origin}/api/media`
    : `http://localhost:${String(env.PORT)}/api/media`;
}
