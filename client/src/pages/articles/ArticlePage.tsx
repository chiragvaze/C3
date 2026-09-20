import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import type { ArticleBySlugResponse, Tag } from '../../features/articles/article.types';
import { LikeButton } from '../../features/engagement/LikeButton';
import { RepostButton } from '../../features/engagement/RepostButton';
import { BookmarkButton } from '../../features/engagement/BookmarkButton';
import { ShareMenu } from '../../features/engagement/ShareMenu';
import { ReportDialog } from '../../features/engagement/ReportDialog';
import { CommentList } from '../../features/comments/CommentList';
import { useArticleView } from '../../features/analytics/useArticleView';
import { useAuth } from '../../features/auth/useAuth';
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
  const { user } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [reporting, setReporting] = useState(false);

  const handleRequireSignIn = useCallback(() => {
    // An anonymous reader is prompted to sign in rather than shown a refused
    // request (docs/USER-FLOWS.md §1).
    setSignInPrompt(true);
    setActionError(null);
  }, []);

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

  /**
   * Report the read (docs/API.md §7, Phase 10 decision BD-2).
   *
   * Fired once the article has loaded, and only for a published one: an
   * author previewing their own unpublished draft has `editorial.status`
   * saying so, and the server would refuse the ping anyway. Nothing about
   * this is visible — no view count is displayed here (docs/UI-UX.md §5).
   */
  const loaded = state.status === 'ready' ? state.data : null;
  useArticleView(
    loaded?.article.id,
    loaded !== null && (loaded.editorial === null || loaded.editorial.status === 'PUBLISHED'),
  );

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
  const isOwnArticle = article.author?.id === user?.id;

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

      {/* Like / repost / save / share (docs/UI-UX.md §6). Every action is
          authorised again on the server. */}
      <footer className="space-y-3 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <LikeButton
            articleId={article.id}
            likeCount={article.engagement.likeCount}
            liked={article.viewer?.liked ?? null}
            onRequireSignIn={handleRequireSignIn}
            onError={setActionError}
          />
          <RepostButton
            articleId={article.id}
            repostCount={article.engagement.repostCount}
            reposted={article.viewer?.reposted ?? null}
            onRequireSignIn={handleRequireSignIn}
            onError={setActionError}
          />
          <BookmarkButton
            articleId={article.id}
            bookmarked={article.viewer?.bookmarked ?? null}
            onRequireSignIn={handleRequireSignIn}
            onError={setActionError}
          />
          <ShareMenu title={article.title} url={window.location.href} />

          {/* An author reporting their own article is refused by the server,
              so the action is not offered to them. */}
          {article.viewer !== null && !isOwnArticle && (
            <button
              type="button"
              onClick={() => {
                setReporting(true);
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Report
            </button>
          )}
        </div>

        {signInPrompt && (
          <Alert tone="info">
            <Link to="/login" className="font-medium underline">
              Sign in
            </Link>{' '}
            to like, repost or save this article.
          </Alert>
        )}

        {actionError && <Alert tone="error">{actionError}</Alert>}
      </footer>

      <CommentList articleId={article.id} />

      {reporting && (
        <ReportDialog
          target={{ kind: 'article', id: article.id, label: article.title }}
          onClose={() => {
            setReporting(false);
          }}
        />
      )}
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
