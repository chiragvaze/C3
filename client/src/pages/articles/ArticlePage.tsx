import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import type { ArticleBySlugResponse, Tag } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

/**
 * The public article page (docs/UI-UX.md §6).
 *
 * The body is rendered by `ArticleContent`, which builds it from the stored
 * TipTap JSON through the editor's own read-only renderer. Nothing here uses
 * `dangerouslySetInnerHTML`, so there is no HTML string for a browser to
 * execute (docs/SECURITY.md §9).
 */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: ArticleBySlugResponse }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export function ArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // A route without a slug cannot match this page; the render path below
    // handles it, so the effect simply does not run.
    if (!slug) return;

    const controller = new AbortController();

    articleApi
      .fetchArticleBySlug(slug, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        // An unpublished article is indistinguishable from a missing one, by
        // design — the server returns the same 404 either way.
        if (error instanceof ApiRequestError && error.status === 404) {
          setState({ status: 'missing' });
          return;
        }

        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load the article.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [slug]);

  // A route with no slug cannot resolve to an article.
  if (!slug) return <ArticleNotFound />;

  if (state.status === 'loading') {
    return (
      <p className="text-sm text-slate-500" role="status">
        Loading article…
      </p>
    );
  }

  if (state.status === 'error') {
    return <Alert tone="error">{state.message}</Alert>;
  }

  if (state.status === 'missing') return <ArticleNotFound />;

  const { article, editorial } = state.data;
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Clipboard access can be refused; the URL is visible in the address bar
      // either way, so this is not worth an error banner.
      setCopied(false);
    }
  }

  return (
    <article className="mx-auto max-w-2xl space-y-6">
      {/* Shown only to the author or an administrator: for anyone else the
          article is simply published, and `editorial` is absent. */}
      {editorial && editorial.status !== 'PUBLISHED' && (
        <Alert tone="info">
          This article is {statusLabel(editorial.status).toLowerCase()} and is not publicly visible.
          You can see it because it is yours or you are an administrator.
        </Alert>
      )}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
          {article.category && <span>{article.category.name}</span>}
          {article.isFeatured && <StatusPill tone="positive">Featured</StatusPill>}
          {editorial && (
            <StatusPill tone={statusTone(editorial.status)}>
              {statusLabel(editorial.status)}
            </StatusPill>
          )}
        </div>

        <h1 className="text-3xl font-semibold leading-tight tracking-tight text-slate-900">
          {article.title}
        </h1>

        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
          {article.author && (
            <Link
              to={`/u/${encodeURIComponent(article.author.username)}`}
              className="font-medium text-slate-800 hover:underline"
            >
              {article.author.fullName}
            </Link>
          )}
          {article.author?.isFormerMember && <StatusPill tone="neutral">Former member</StatusPill>}
          {publishedOn && (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={article.publishedAt ?? undefined}>
                {publishedOn.toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </time>
            </>
          )}
        </div>
      </header>

      <div className="prose-editor text-slate-800">
        <ArticleContent content={article.content} />
      </div>

      {article.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 border-t border-slate-200 pt-4">
          {article.tags.map((tag: Tag) => (
            <li
              key={tag.id}
              className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
            >
              {tag.name}
            </li>
          ))}
        </ul>
      )}

      <footer className="border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </footer>
    </article>
  );
}

/**
 * An unpublished article and a genuinely missing one are indistinguishable
 * here — the server returns the same 404 for both, so unpublished slugs cannot
 * be enumerated (docs/SECURITY.md §7).
 */
function ArticleNotFound() {
  return (
    <div className="space-y-4 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Article not found</h1>
      <p className="text-slate-600">
        This article does not exist, or it is not currently published.
      </p>
      <Link
        to="/articles"
        className="inline-block rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
      >
        Browse published articles
      </Link>
    </div>
  );
}
