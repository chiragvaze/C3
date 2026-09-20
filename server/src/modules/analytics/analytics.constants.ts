/**
 * Analytics configuration (docs/PRD.md §28, docs/ARCHITECTURE.md §12,
 * Phase 10 decisions BD-3, BD-4, BD-7).
 *
 * Constants rather than environment variables, for the same reason the
 * trending weights are (Phase 9 decision BD-4): these are product rules the
 * documentation fixes, not per-deployment tuning knobs. Nothing here is a
 * database field.
 */

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Deduplication window (BD-3).
 *
 * At most one recorded view per article per identity per rolling 24 hours.
 * This — not the rate limiter — is the documented anti-inflation mechanism
 * (docs/PRD.md §28: "rather than counting every browser refresh blindly").
 */
export const VIEW_DEDUP_WINDOW_HOURS = 24;
export const VIEW_DEDUP_WINDOW_MS = VIEW_DEDUP_WINDOW_HOURS * MS_PER_HOUR;

/**
 * Raw event retention (BD-7).
 *
 * Enforced by a MongoDB TTL index on `timestamp`, so the database prunes the
 * stream itself and `docs/DATABASE.md` §13's "raw events do not grow without
 * bound" needs no application code. Expiry never touches
 * `articles.viewStats.totalViews`, which is the lifetime figure.
 */
export const VIEW_EVENT_RETENTION_DAYS = 90;
export const VIEW_EVENT_RETENTION_SECONDS = (VIEW_EVENT_RETENTION_DAYS * MS_PER_DAY) / 1000;

/**
 * The anonymous analytics cookie (BD-4).
 *
 * An opaque random value with exactly one purpose: telling two anonymous
 * readers apart for deduplication. It is never an authentication credential,
 * never returned by any API, and carries no IP address or user-agent
 * fingerprint (docs/SECURITY.md §19).
 *
 * Its lifetime matches the event retention window: an identity that can no
 * longer collide with a stored event has no reason to persist.
 */
export const ANALYTICS_COOKIE_NAME = 'ccc_vid';
export const ANALYTICS_COOKIE_MAX_AGE_MS = VIEW_EVENT_RETENTION_DAYS * MS_PER_DAY;

/** Bytes of CSPRNG output behind each anonymous visitor key. */
export const ANALYTICS_COOKIE_BYTES = 16;
