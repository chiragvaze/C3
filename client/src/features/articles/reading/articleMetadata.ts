import type { PageMetadata } from '../../../hooks/usePageMetadata';
import { statusLabel } from '../articleStatus';
import type { ArticleBySlugResponse } from '../article.types';

/**
 * Document metadata for an article page (docs/UI-UX.md §5).
 *
 * Only a published article describes itself to the outside world — title,
 * excerpt, canonical URL, preview image. Anything else the viewer can see
 * only because they are its author or an administrator, so it gets a tab
 * title for them and a `noindex`, and none of its text goes into the
 * description or sharing tags.
 */

export const DEFAULT_SHARE_IMAGE = '/og-image.png';
const DESCRIPTION_LIMIT = 160;

export type ArticlePageState =
  | { status: 'loading' }
  | { status: 'ready'; data: ArticleBySlugResponse }
  | { status: 'missing' }
  | { status: 'error' };

function clip(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= DESCRIPTION_LIMIT) return flat;
  const cut = flat.slice(0, DESCRIPTION_LIMIT - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function articleMetadata(state: ArticlePageState): PageMetadata {
  switch (state.status) {
    case 'loading':
      return { title: null };
    case 'missing':
      return { title: 'Article not found', noIndex: true };
    case 'error':
      return { title: 'Article unavailable', noIndex: true };
    case 'ready':
      break;
  }

  const { article, editorial } = state.data;
  const isPublished = editorial === null || editorial.status === 'PUBLISHED';

  if (!isPublished) {
    return { title: `${article.title} (${statusLabel(editorial.status)})`, noIndex: true };
  }

  const byline = article.author ? ` by ${article.author.fullName}` : '';
  const description = article.excerpt.trim()
    ? clip(article.excerpt)
    : clip(`${article.title}${byline}, on Core Coding Club.`);
  const image =
    article.previewImageUrl?.startsWith('https://') === true
      ? article.previewImageUrl
      : DEFAULT_SHARE_IMAGE;

  return {
    title: article.title,
    description,
    canonicalPath: `/articles/${encodeURIComponent(article.slug)}`,
    image,
    imageAlt: image === DEFAULT_SHARE_IMAGE ? 'Core Coding Club' : article.title,
    type: 'article',
  };
}
