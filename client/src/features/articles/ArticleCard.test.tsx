import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ToastProvider } from '../../components/ui/toast/ToastProvider';
import { ArticleCard } from './ArticleCard';
import type { PublicArticleSummary } from './article.types';

vi.mock('../engagement/engagement.api', () => ({
  toggleBookmark: vi.fn(),
}));

const article: PublicArticleSummary = {
  id: 'a1',
  title: 'Ownership in Rust',
  slug: 'ownership-in-rust',
  category: {
    id: 'c1',
    name: 'Technology',
    slug: 'technology',
    description: null,
    displayOrder: 0,
  },
  tags: [],
  author: {
    id: 'u1',
    fullName: 'Riya Desai',
    username: 'riya',
    profilePhoto: null,
    isFormerMember: false,
  },
  publishedAt: '2026-10-06T00:00:00.000Z',
  excerpt: 'A library card explains the borrow checker.',
  previewImageUrl: null,
  isFeatured: false,
  engagement: { likeCount: 5, commentCount: 3, repostCount: 0 },
  viewer: null,
};

function LoginProbe() {
  const location = useLocation();
  return <p>Sign-in page, from {(location.state as { from?: string } | null)?.from}</p>;
}

describe('ArticleCard', () => {
  it('names the article on its save button and sends a signed-out reader to sign in', async () => {
    const user = userEvent.setup();
    const { toggleBookmark } = await import('../engagement/engagement.api');

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/explore?tag=rust']}>
          <Routes>
            <Route path="/explore" element={<ArticleCard article={article} />} />
            <Route path="/login" element={<LoginProbe />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(screen.getByRole('link', { name: 'Ownership in Rust' })).toHaveAttribute(
      'href',
      '/articles/ownership-in-rust',
    );

    await user.click(screen.getByRole('button', { name: 'Save: Ownership in Rust' }));

    expect(screen.getByText('Sign-in page, from /explore?tag=rust')).toBeInTheDocument();
    expect(toggleBookmark).not.toHaveBeenCalled();
  });
});
