import { describe, expect, it } from 'vitest';
import { ApiError } from '../../utils/ApiError.js';
import { ARTICLE_STATUSES, type ArticleStatus } from './article.types.js';
import {
  assertTransition,
  canTransition,
  FEATURABLE_STATUSES,
  humanStatus,
  isSubmittable,
  isVersionMutable,
  PUBLIC_STATUS,
  PUBLISHABLE_STATUSES,
  SCHEDULABLE_STATUSES,
  STATUS_TRANSITIONS,
  SUBMISSION_TARGET,
  SUBMITTABLE_STATUSES,
  UNPUBLISHABLE_STATUSES,
  VERSIONABLE_STATUSES,
  WITHDRAWABLE_STATUSES,
} from './articleState.js';

/**
 * Unit coverage of the article state machine (docs/ARCHITECTURE.md §8,
 * docs/PRD.md §17; Phase 14).
 *
 * This is pure, dependency-free logic — no HTTP, no database — so the cheapest
 * reliable way to prove the *whole graph* is a direct unit test, exhaustively,
 * rather than relying on the HTTP suites (`articleWorkflow.test.ts`,
 * `articlePublishing.test.ts`, `articleRevision.test.ts`) to each exercise one
 * edge of it. Those suites still own "does the HTTP layer enforce this"; this
 * file owns "is the graph itself correct."
 */

describe('STATUS_TRANSITIONS: the documented graph, exhaustively', () => {
  // The exact edges docs/ARCHITECTURE.md §8 draws. If this table and the
  // implementation table drift, this test — not a discovery about a single
  // endpoint — is what should catch it.
  const DOCUMENTED_GRAPH: Record<ArticleStatus, readonly ArticleStatus[]> = {
    DRAFT: ['SUBMITTED'],
    SUBMITTED: ['UNDER_REVIEW', 'DRAFT'],
    UNDER_REVIEW: ['CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'DRAFT'],
    CHANGES_REQUESTED: ['RESUBMITTED'],
    RESUBMITTED: ['UNDER_REVIEW'],
    REJECTED: [],
    APPROVED: ['SCHEDULED', 'PUBLISHED'],
    SCHEDULED: ['PUBLISHED', 'APPROVED'],
    PUBLISHED: ['UNPUBLISHED'],
    UNPUBLISHED: [],
  };

  it('declares an entry for every status and nothing else', () => {
    expect(Object.keys(STATUS_TRANSITIONS).sort()).toEqual([...ARTICLE_STATUSES].sort());
  });

  it.each(ARTICLE_STATUSES)('matches the documented edges from %s', (status) => {
    expect([...STATUS_TRANSITIONS[status]].sort()).toEqual([...DOCUMENTED_GRAPH[status]].sort());
  });

  it('has two terminal states: REJECTED and UNPUBLISHED', () => {
    const terminal = ARTICLE_STATUSES.filter((status) => STATUS_TRANSITIONS[status].length === 0);
    expect(terminal.sort()).toEqual(['REJECTED', 'UNPUBLISHED']);
  });

  it('never declares a self-loop', () => {
    for (const status of ARTICLE_STATUSES) {
      expect(STATUS_TRANSITIONS[status]).not.toContain(status);
    }
  });

  it("only ever targets a real status — no typo'd edge", () => {
    for (const status of ARTICLE_STATUSES) {
      for (const target of STATUS_TRANSITIONS[status]) {
        expect(ARTICLE_STATUSES).toContain(target);
      }
    }
  });
});

describe('canTransition / assertTransition', () => {
  it('allows every documented edge', () => {
    for (const from of ARTICLE_STATUSES) {
      for (const to of STATUS_TRANSITIONS[from]) {
        expect(canTransition(from, to)).toBe(true);
        expect(() => assertTransition(from, to)).not.toThrow();
      }
    }
  });

  it('rejects every pair that is not a documented edge', () => {
    let checked = 0;
    for (const from of ARTICLE_STATUSES) {
      for (const to of ARTICLE_STATUSES) {
        if (STATUS_TRANSITIONS[from].includes(to)) continue;
        checked += 1;
        expect(canTransition(from, to)).toBe(false);
        expect(() => assertTransition(from, to)).toThrow(ApiError);
      }
    }
    // A sanity floor: most of the 10×10 grid is *not* a valid edge, so this
    // loop should have actually exercised a meaningful number of rejections.
    expect(checked).toBeGreaterThan(80);
  });

  it('throws a 409 ARTICLE_INVALID_STATE with a human-readable message', () => {
    try {
      assertTransition('DRAFT', 'PUBLISHED');
      expect.unreachable('assertTransition should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiError = error as ApiError;
      expect(apiError.statusCode).toBe(409);
      expect(apiError.code).toBe('ARTICLE_INVALID_STATE');
      expect(apiError.message).toBe('An article that is draft cannot become published.');
    }
  });

  it('reflects UNDER_REVIEW → DRAFT as the documented withdrawal edge', () => {
    expect(canTransition('UNDER_REVIEW', 'DRAFT')).toBe(true);
  });

  it('reflects SCHEDULED → APPROVED as the documented cancellation edge', () => {
    expect(canTransition('SCHEDULED', 'APPROVED')).toBe(true);
  });
});

describe('SUBMISSION_TARGET / isSubmittable', () => {
  it('sends a first-time DRAFT submission to SUBMITTED', () => {
    expect(SUBMISSION_TARGET.DRAFT).toBe('SUBMITTED');
  });

  it('sends a CHANGES_REQUESTED revision to RESUBMITTED, not SUBMITTED', () => {
    expect(SUBMISSION_TARGET.CHANGES_REQUESTED).toBe('RESUBMITTED');
  });

  it('every submission target is itself a valid edge in the graph', () => {
    for (const [from, to] of Object.entries(SUBMISSION_TARGET) as [
      ArticleStatus,
      ArticleStatus,
    ][]) {
      expect(canTransition(from, to)).toBe(true);
    }
  });

  it('recognises exactly the two submittable statuses', () => {
    expect([...SUBMITTABLE_STATUSES].sort()).toEqual(['CHANGES_REQUESTED', 'DRAFT']);
    for (const status of ARTICLE_STATUSES) {
      expect(isSubmittable(status)).toBe(SUBMITTABLE_STATUSES.includes(status));
    }
  });
});

describe('workflow status sets are consistent with the graph', () => {
  it('WITHDRAWABLE_STATUSES matches PRD.md §27: Submitted and Under Review only', () => {
    expect([...WITHDRAWABLE_STATUSES].sort()).toEqual(['SUBMITTED', 'UNDER_REVIEW']);
  });

  it('every withdrawable status has a DRAFT edge available', () => {
    for (const status of WITHDRAWABLE_STATUSES) {
      expect(canTransition(status, 'DRAFT')).toBe(true);
    }
  });

  it('VERSIONABLE_STATUSES is exactly CHANGES_REQUESTED', () => {
    expect(VERSIONABLE_STATUSES).toEqual(['CHANGES_REQUESTED']);
  });

  it('PUBLISHABLE_STATUSES is exactly APPROVED and SCHEDULED, both edging to PUBLISHED', () => {
    expect([...PUBLISHABLE_STATUSES].sort()).toEqual(['APPROVED', 'SCHEDULED']);
    for (const status of PUBLISHABLE_STATUSES) {
      expect(canTransition(status, 'PUBLISHED')).toBe(true);
    }
  });

  it('SCHEDULABLE_STATUSES includes SCHEDULED itself, for rescheduling', () => {
    expect(SCHEDULABLE_STATUSES).toContain('SCHEDULED');
    expect(SCHEDULABLE_STATUSES).toContain('APPROVED');
  });

  it('UNPUBLISHABLE_STATUSES is exactly PUBLISHED', () => {
    expect(UNPUBLISHABLE_STATUSES).toEqual(['PUBLISHED']);
  });

  it('FEATURABLE_STATUSES covers the whole post-approval lifecycle', () => {
    expect([...FEATURABLE_STATUSES].sort()).toEqual(['APPROVED', 'PUBLISHED', 'SCHEDULED']);
    // Explicitly excludes pre-review and rejected/unpublished work.
    for (const excluded of [
      'DRAFT',
      'SUBMITTED',
      'UNDER_REVIEW',
      'REJECTED',
      'UNPUBLISHED',
    ] as const) {
      expect(FEATURABLE_STATUSES).not.toContain(excluded);
    }
  });

  it('PUBLIC_STATUS is PUBLISHED, and is the only status in every other terminal set that is not also gated some other way', () => {
    expect(PUBLIC_STATUS).toBe('PUBLISHED');
  });
});

describe('isVersionMutable', () => {
  it('is true only for DRAFT and CHANGES_REQUESTED', () => {
    for (const status of ARTICLE_STATUSES) {
      const expected = status === 'DRAFT' || status === 'CHANGES_REQUESTED';
      expect(isVersionMutable(status)).toBe(expected);
    }
  });

  it('is false once a version has been submitted, so a reviewer sees a frozen copy', () => {
    expect(isVersionMutable('SUBMITTED')).toBe(false);
    expect(isVersionMutable('UNDER_REVIEW')).toBe(false);
    expect(isVersionMutable('RESUBMITTED')).toBe(false);
  });

  it('is false for every post-decision status', () => {
    for (const status of [
      'APPROVED',
      'REJECTED',
      'SCHEDULED',
      'PUBLISHED',
      'UNPUBLISHED',
    ] as const) {
      expect(isVersionMutable(status)).toBe(false);
    }
  });
});

describe('humanStatus', () => {
  it('lower-cases and replaces underscores with spaces', () => {
    expect(humanStatus('UNDER_REVIEW')).toBe('under review');
    expect(humanStatus('CHANGES_REQUESTED')).toBe('changes requested');
  });

  it('is a no-op transformation for a single-word status', () => {
    expect(humanStatus('DRAFT')).toBe('draft');
    expect(humanStatus('PUBLISHED')).toBe('published');
  });

  it('produces a readable form for every documented status', () => {
    for (const status of ARTICLE_STATUSES) {
      expect(humanStatus(status)).toBe(status.toLowerCase().replace(/_/g, ' '));
      expect(humanStatus(status)).not.toMatch(/[A-Z_]/);
    }
  });
});
