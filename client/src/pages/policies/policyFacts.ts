/**
 * Facts the policy pages depend on (docs/PRD.md — policy pages, Phase F).
 *
 * Two kinds, kept apart on purpose:
 *
 * - VERIFIED: read from this codebase's configuration defaults. If a
 *   deployment changes the matching environment variable, update the value
 *   here too.
 * - PLACEHOLDER: facts only the organisation can supply — its legal name,
 *   jurisdiction, contacts, providers, retention decisions. They render as a
 *   visibly highlighted "[…]" so an unconfirmed fact can never pass for a
 *   decided one.
 *
 * These pages are drafts and must be reviewed by someone qualified before
 * they are adopted.
 */

/** When the text of these drafts was last changed. */
export const POLICIES_LAST_UPDATED = '10 October 2026';

export const PLACEHOLDERS = {
  organization: 'Organisation legal name',
  college: 'College name',
  jurisdiction: 'Governing law and jurisdiction',
  effectiveDate: 'Effective date — set on adoption',
  contactEmail: 'General contact email',
  privacyContact: 'Privacy contact email',
  copyrightContact: 'Copyright contact email',
  postalAddress: 'Postal address, if required',
} as const;

/** Values taken from the server's configuration defaults. */
export const VERIFIED = {
  /** `REMEMBER_ME_TTL_DAYS` */
  rememberMeDays: 30,
  /** `EMAIL_VERIFICATION_TTL_HOURS` */
  verificationLinkHours: 24,
  /** `PASSWORD_RESET_TTL_MINUTES` */
  resetLinkMinutes: 30,
  /** `VIEW_EVENT_RETENTION_DAYS` (and the `ccc_vid` cookie lifetime) */
  viewEventDays: 90,
  /** `MEDIA_ABANDONED_UPLOAD_HOURS` */
  abandonedUploadHours: 48,
  /** `MEDIA_MAX_IMAGE_BYTES` */
  maxImageMegabytes: 4,
  /** `REVIEW_LOCK_TIMEOUT_MINUTES` */
  reviewLockMinutes: 30,
} as const;
