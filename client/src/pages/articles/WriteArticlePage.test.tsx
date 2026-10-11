import { Suspense } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import type {
  ArticleBySlugResponse,
  ArticleDetail,
  ArticleListResponse,
  Category,
  Tag,
} from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { WriteArticleRoute } from '../../routes/AppRoutes';

/**
 * The article editor's state across Preview, autosave and navigation.
 *
 * Only the network boundary is mocked. The real TipTap editor, the real
 * preview renderer and the real route wrapper run, because the bugs these
 * pin down lived precisely in how those pieces mount and unmount:
 *
 * - Preview → Back to editing remounted the editor with the body the page was
 *   *opened* with, so everything typed was lost.
 * - The first autosave re-fetched the draft over newer edits.
 * - The header's "Write" link reused the open article's page instance.
 */

vi.mock('../../features/articles/article.api', () => ({
  fetchCategories: vi.fn(),
  fetchTags: vi.fn(),
  createTag: vi.fn(),
  createArticle: vi.fn(),
  updateArticle: vi.fn(),
  fetchMyArticles: vi.fn(),
  fetchArticleBySlug: vi.fn(),
  submitArticle: vi.fn(),
  withdrawArticle: vi.fn(),
  createVersion: vi.fn(),
}));

vi.mock('../../features/reviews/review.api', () => ({
  fetchArticleReviews: vi.fn().mockResolvedValue({ reviews: [] }),
}));

const api = vi.mocked(articleApi);

/*
 * jsdom has no layout engine. ProseMirror asks for geometry when it scrolls the
 * cursor into view or maps a click to a position; an empty answer is enough
 * for it to carry on, and nothing here depends on real coordinates.
 */
const NO_RECT = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => NO_RECT as DOMRect;
document.elementFromPoint = () => null;

const CATEGORIES: Category[] = [
  { id: 'cat-tech', name: 'Technology', slug: 'technology', description: null, displayOrder: 0 },
  { id: 'cat-ai', name: 'AI & Machine Learning', slug: 'ai', description: null, displayOrder: 1 },
];

const AI_TAG: Tag = { id: 'tag-ai', name: 'AI', slug: 'ai', usageCount: 0 };

function draft(id: string, overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    id,
    title: '',
    slug: `slug-${id}`,
    status: 'DRAFT',
    category: null,
    tags: [],
    publication: { scheduledAt: null, publishedAt: null, unpublishedAt: null },
    featured: { isFeatured: false, featuredAt: null, nominationStatus: 'NONE', nominatedAt: null },
    createdAt: '2026-09-25T00:00:00.000Z',
    updatedAt: '2026-09-25T00:00:00.000Z',
    authorId: 'author-1',
    currentVersionId: 'v1',
    versionNumber: 1,
    content: null,
    ...overrides,
  };
}

function paragraph(text: string) {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderEditor(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      {/* Stands in for the header's "Write" link. */}
      <Link to="/write">Write</Link>
      <CurrentPath />
      <Suspense fallback={<p>Loading page…</p>}>
        <Routes>
          <Route path="/write" element={<WriteArticleRoute />} />
          <Route path="/write/:id" element={<WriteArticleRoute />} />
        </Routes>
      </Suspense>
    </MemoryRouter>,
  );
}

async function editorBody(): Promise<HTMLElement> {
  return screen.findByLabelText('Article body');
}

// The route lazy-loads the page, and with it TipTap. Import it once up front
// so the first test's one-second `findBy` budget measures the page rather than
// a cold module load — which, on a busy machine, sometimes took longer.
//
// Then mount the page once and throw it away. The first ProseMirror editor and
// the first React render in a file cost ~1.5 s of one-time warm-up, which used
// to be charged to whichever test ran first and occasionally pushed it past
// the 5 s per-test limit. Hooks have their own time budget; the tests now time
// only their own work.
beforeAll(async () => {
  await import('./WriteArticlePage');
  api.fetchCategories.mockResolvedValue({ categories: CATEGORIES });
  api.fetchTags.mockResolvedValue({ tags: [] });
  const warmUp = renderEditor('/write');
  await editorBody();
  warmUp.unmount();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchCategories.mockResolvedValue({ categories: CATEGORIES });
  api.fetchTags.mockResolvedValue({ tags: [] });
  api.createTag.mockResolvedValue({ tag: AI_TAG });
  api.createArticle.mockResolvedValue({ article: draft('new-1') });
  api.updateArticle.mockImplementation((id) => Promise.resolve({ article: draft(id) }));
});

describe('Preview → Back to editing', () => {
  it('keeps the title, body, category and tags', async () => {
    const user = userEvent.setup();
    renderEditor('/write');

    await user.type(await screen.findByPlaceholderText('Article title'), 'My first article');
    await user.click(await editorBody());
    await user.keyboard('Hello from the body');
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-ai');
    await user.type(screen.getByLabelText('Tags'), 'AI');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await screen.findByRole('button', { name: 'AI', pressed: true });

    await user.click(screen.getByRole('button', { name: 'Preview' }));

    // The preview renders what was just written.
    expect(screen.getByRole('heading', { name: 'My first article' })).toBeInTheDocument();
    expect(await screen.findByText('Hello from the body')).toBeInTheDocument();
    expect(screen.queryByLabelText('Article body')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back to editing' }));

    expect(screen.getByPlaceholderText('Article title')).toHaveValue('My first article');
    expect(await editorBody()).toHaveTextContent('Hello from the body');
    expect(screen.getByLabelText('Category')).toHaveValue('cat-ai');
    expect(screen.getByRole('button', { name: 'AI', pressed: true })).toBeInTheDocument();
  });

  it('keeps an existing draft’s edits, not the body it was opened with', async () => {
    const user = userEvent.setup();
    api.fetchMyArticles.mockResolvedValue({
      articles: [draft('a1', { title: 'Saved title' })],
    } as unknown as ArticleListResponse);
    api.fetchArticleBySlug.mockResolvedValue({
      article: {
        ...draft('a1', { title: 'Saved title', category: CATEGORIES[0] ?? null, tags: [AI_TAG] }),
        content: paragraph('Saved body.'),
      },
      editorial: {
        status: 'DRAFT',
        currentVersionId: 'v1',
        versionNumber: 1,
        publication: { scheduledAt: null, publishedAt: null, unpublishedAt: null },
        featured: {
          isFeatured: false,
          featuredAt: null,
          nominationStatus: 'NONE',
          nominatedAt: null,
        },
      },
    } as unknown as ArticleBySlugResponse);
    api.fetchTags.mockResolvedValue({ tags: [AI_TAG] });

    renderEditor('/write/a1');

    const body = await editorBody();
    await waitFor(() => {
      expect(body).toHaveTextContent('Saved body.');
    });
    await user.click(body);
    await user.keyboard('Added after opening. ');

    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Added after opening\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to editing' }));

    const reopened = await editorBody();
    expect(reopened).toHaveTextContent('Added after opening.');
    expect(reopened).toHaveTextContent('Saved body.');
    expect(screen.getByPlaceholderText('Article title')).toHaveValue('Saved title');
    expect(screen.getByLabelText('Category')).toHaveValue('cat-tech');
    expect(screen.getByRole('button', { name: 'AI', pressed: true })).toBeInTheDocument();
  });
});

describe('Tags', () => {
  it('adds a new tag, selects it and clears the input', async () => {
    const user = userEvent.setup();
    renderEditor('/write');

    const input = await screen.findByLabelText('Tags');
    await user.type(input, 'AI');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('button', { name: 'AI', pressed: true })).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(api.createTag).toHaveBeenCalledWith('AI');
  });

  it('adds a tag with Enter', async () => {
    const user = userEvent.setup();
    renderEditor('/write');

    await user.type(await screen.findByLabelText('Tags'), 'AI{Enter}');

    expect(await screen.findByRole('button', { name: 'AI', pressed: true })).toBeInTheDocument();
  });

  it('shows the server’s reason next to the tag input when a tag is rejected', async () => {
    const user = userEvent.setup();
    api.createTag.mockRejectedValue(
      new ApiRequestError('VALIDATION_ERROR', 'Please correct the highlighted fields.', 400, {
        name: 'Tags must be at least 2 characters.',
      }),
    );
    renderEditor('/write');

    const input = await screen.findByLabelText('Tags');
    await user.type(input, 'A');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('Tags must be at least 2 characters.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue('A');
  });

  it('reports a signed-out session instead of silently doing nothing', async () => {
    const user = userEvent.setup();
    api.createTag.mockRejectedValue(
      new ApiRequestError('AUTH_REQUIRED', 'You must be signed in to do that.', 401),
    );
    renderEditor('/write');

    await user.type(await screen.findByLabelText('Tags'), 'AI');
    await user.click(screen.getByRole('button', { name: 'Add' }));

    expect(await screen.findByText('You must be signed in to do that.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'AI' })).not.toBeInTheDocument();
  });
});

describe('Creating the draft', () => {
  it('does not reload the new draft over edits made after the first save', async () => {
    const user = userEvent.setup();
    renderEditor('/write');

    const title = await screen.findByPlaceholderText('Article title');
    await user.type(title, 'First words');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/write/new-1');
    });
    await user.type(screen.getByPlaceholderText('Article title'), ' and more');

    // Same page, same input, nothing re-fetched.
    expect(screen.getByPlaceholderText('Article title')).toHaveValue('First words and more');
    expect(api.fetchMyArticles).not.toHaveBeenCalled();
    expect(api.fetchArticleBySlug).not.toHaveBeenCalled();

    // The next save goes to the draft just created, not a second new one.
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(api.createArticle).toHaveBeenCalledTimes(1);
    expect(api.updateArticle).toHaveBeenLastCalledWith(
      'new-1',
      expect.objectContaining({ title: 'First words and more' }),
      expect.any(AbortSignal),
    );
  });
});

describe('Opening "Write" from inside another article', () => {
  it('starts a clean new article and never writes into the open one', async () => {
    const user = userEvent.setup();
    api.fetchMyArticles.mockResolvedValue({
      articles: [draft('a1', { title: 'Article A' })],
    } as unknown as ArticleListResponse);
    api.fetchArticleBySlug.mockResolvedValue({
      article: { ...draft('a1', { title: 'Article A' }), content: paragraph('Body of A.') },
      editorial: {
        status: 'DRAFT',
        currentVersionId: 'v1',
        versionNumber: 1,
        publication: { scheduledAt: null, publishedAt: null, unpublishedAt: null },
        featured: {
          isFeatured: false,
          featuredAt: null,
          nominationStatus: 'NONE',
          nominatedAt: null,
        },
      },
    } as unknown as ArticleBySlugResponse);

    renderEditor('/write/a1');
    expect(await screen.findByDisplayValue('Article A')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Write' }));

    const title = await screen.findByPlaceholderText('Article title');
    await waitFor(() => {
      expect(title).toHaveValue('');
    });
    expect(within(await editorBody()).queryByText('Body of A.')).not.toBeInTheDocument();

    await user.type(title, 'A different article');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => {
      expect(api.createArticle).toHaveBeenCalledTimes(1);
    });
    expect(api.updateArticle).not.toHaveBeenCalled();
  });
});
