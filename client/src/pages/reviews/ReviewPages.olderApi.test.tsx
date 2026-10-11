import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import * as reviewApi from '../../features/reviews/review.api';
import type { ClaimedArticle } from '../../features/reviews/review.types';
import { AuthContext, type AuthContextValue } from '../../features/auth/AuthContext';
import type { AuthUser } from '../../features/auth/auth.types';
import { ReviewQueuePage } from './ReviewQueuePage';
import { ReviewArticlePage } from './ReviewArticlePage';

/**
 * The review pages paired with an API that predates reviewer publishing
 * permission: `/auth/me` has no `permissions` object. That happens for a few
 * minutes when the frontend is deployed before the backend. Nothing may crash,
 * and a reviewer must be treated as not permitted to publish.
 */

vi.mock('../../features/reviews/review.api', () => ({
  fetchAvailable: vi.fn(),
  fetchMine: vi.fn(),
  claimArticle: vi.fn(),
  releaseArticle: vi.fn(),
  fetchArticleReviews: vi.fn(),
  submitReview: vi.fn(),
}));

const api = vi.mocked(reviewApi);

/** A reviewer as an older API returns it: no `permissions`. */
const LEGACY_REVIEWER = {
  id: 'r1',
  email: 'reviewer@vcet.edu.in',
  role: 'REVIEWER',
  accountStatus: 'ACTIVE',
  teacherApprovalStatus: 'NOT_APPLICABLE',
  emailVerified: true,
  profile: {
    fullName: 'Legacy Reviewer',
    username: 'legacy.reviewer',
    profilePhoto: null,
    collegeId: 'R1',
    department: 'Computing',
    year: null,
    bio: null,
    socialLinks: {},
  },
  createdAt: '2026-09-01T00:00:00.000Z',
} as unknown as AuthUser;

function authValue(user: AuthUser): AuthContextValue {
  return { status: 'authenticated', user, signIn: vi.fn(), signOut: vi.fn(), refresh: vi.fn() };
}

const CLAIMED: ClaimedArticle = {
  articleId: 'a1',
  title: 'An Article Under Review',
  slug: 'an-article-under-review',
  status: 'UNDER_REVIEW',
  category: null,
  author: { id: 'u1', fullName: 'Ada Author', username: 'ada' },
  submittedAt: '2026-10-10T08:00:00.000Z',
  lockExpiredAt: null,
  claimedAt: '2026-10-11T08:00:00.000Z',
  lockExpiresAt: '2099-01-01T00:00:00.000Z',
  versionNumber: 1,
  content: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A body to review.' }] }],
  },
};

/** Where the review page sends the reviewer after a decision. */
function Destination() {
  const location = useLocation();
  return <output data-testid="landed">{JSON.stringify(location.state)}</output>;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.fetchAvailable.mockResolvedValue({ articles: [] });
  api.fetchMine.mockResolvedValue({ current: [CLAIMED], reviews: [] });
  api.fetchArticleReviews.mockResolvedValue({ reviews: [] });
  api.submitReview.mockResolvedValue({} as Awaited<ReturnType<typeof reviewApi.submitReview>>);
});

describe('ReviewQueuePage with no permissions object', () => {
  it('renders, offers no publishing tab and explains who publishes', async () => {
    render(
      <AuthContext.Provider value={authValue(LEGACY_REVIEWER)}>
        <MemoryRouter initialEntries={[{ pathname: '/reviews', state: { tab: 'publish' } }]}>
          <ReviewQueuePage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(await screen.findByRole('heading', { name: 'Review dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ready to publish' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Ready to publish' })).toBeNull();
    expect(
      screen.getByText(/published by an administrator or a reviewer with publishing permission/),
    ).toBeInTheDocument();
  });
});

describe('ReviewArticlePage with no permissions object', () => {
  it('approves and returns to the ordinary queue, not the publishing tab', async () => {
    const user = userEvent.setup();
    render(
      <AuthContext.Provider value={authValue(LEGACY_REVIEWER)}>
        <MemoryRouter initialEntries={['/reviews/a1']}>
          <Routes>
            <Route path="/reviews/:articleId" element={<ReviewArticlePage />} />
            <Route path="/reviews" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    await screen.findByText('A body to review.');
    await user.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() => {
      expect(screen.getByTestId('landed')).toHaveTextContent('null');
    });
    expect(api.submitReview).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({ decision: 'APPROVE' }),
    );
  });
});
