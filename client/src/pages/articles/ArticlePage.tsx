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
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';

/**
 * The public article page (docs/UI-UX.md §6).
 *
 * Built for reading: a narrow measure, serif body type, and the engagement
 * controls kept out of the way until the end of the piece. The body is
 * rendered by `ArticleContent` from stored TipTap JSON — nothing here uses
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
  const [reloadToken, setReloadToken] = useState(0);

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
  }, [slug, reloadToken]);

  /**
   * Report the read (docs/API.md §7, Phase 10 decision BD-2).
   *
   * Fired once the article has loaded, and only for a published one. Nothing
   * about this is visible — no view count is displayed here (docs/UI-UX.md §5).
   */
  const loaded = state.status === 'ready' ? state.data : null;
  useArticleView(
    loaded?.article.id,
    loaded !== null && (loaded.editorial === null || loaded.editorial.status === 'PUBLISHED'),
  );

  // A route with no slug cannot resolve to an article.
  if (!slug) return <ArticleNotFound />;

  if (state.status === 'loading') return <ArticleSkeleton />;

  if (state.status === 'error') {
    return (
      <div className="mx-auto max-w-2xl">
        <ErrorState
          title="Could not load this article"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      </div>
    );
  }

  if (state.status === 'missing') return <ArticleNotFound />;

  const { article, editorial } = state.data;
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;
  const isOwnArticle = article.author?.id === user?.id;

  return (
    <div className="mx-auto max-w-2xl">
      {/* Shown only to the author or an administrator: for anyone else the
          article is simply published, and `editorial` is absent. */}
      {editorial && editorial.status !== 'PUBLISHED' && (
        <div className="mb-6">
          <Alert tone="warning" title="Not publicly visible">
            This article is {statusLabel(editorial.status).toLowerCase()}. You can see it because it
            is yours or you are an administrator.
          </Alert>
        </div>
      )}

      <article>
        <header className="space-y-5 border-b border-line pb-7">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {article.category && (
              <Link
                to={`/categories/${encodeURIComponent(article.category.slug)}`}
                className="font-medium text-accent hover:underline"
              >
                {article.category.name}
              </Link>
            )}
            {article.isFeatured && (
              <Badge tone="highlight" icon="star">
                Featured
              </Badge>
            )}
            {editorial && (
              <Badge tone={statusTone(editorial.status)}>{statusLabel(editorial.status)}</Badge>
            )}
          </div>

          <h1 className="font-serif text-3xl leading-[1.15] font-semibold tracking-tight text-balance text-ink sm:text-4xl">
            {article.title}
          </h1>

          <div className="flex flex-wrap items-center gap-3">
            {article.author && (
              <Link
                to={`/u/${encodeURIComponent(article.author.username)}`}
                className="group flex items-center gap-2.5"
              >
                <Avatar
                  name={article.author.fullName}
                  src={article.author.profilePhoto}
                  size="md"
                />
                <span>
                  <span className="block text-sm font-medium text-ink transition-colors group-hover:text-accent">
                    {article.author.fullName}
                  </span>
                  <span className="block text-xs text-muted">@{article.author.username}</span>
                </span>
              </Link>
            )}

            {article.author?.isFormerMember && <Badge tone="neutral">Former member</Badge>}

            {publishedOn && (
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <Icon name="calendar" className="h-3.5 w-3.5" />
                <time dateTime={article.publishedAt ?? undefined}>
                  {publishedOn.toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </time>
              </span>
            )}
          </div>
        </header>

        <div className="prose-editor py-8">
          <ArticleContent content={article.content} />
        </div>

        {article.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 pb-6">
            {article.tags.map((tag: Tag) => (
              <li key={tag.id}>
                <Link
                  to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                  className="inline-flex rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  #{tag.name}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* Like / repost / save / share (docs/UI-UX.md §6). Every action is
            authorised again on the server. */}
        <footer className="space-y-3 border-y border-line py-4">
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
              <Button
                variant="ghost"
                size="md"
                icon="flag"
                className="ml-auto"
                onClick={() => {
                  setReporting(true);
                }}
              >
                Report
              </Button>
            )}
          </div>

          {signInPrompt && (
            <Alert tone="info">
              <Link to="/login" className="font-medium text-accent hover:underline">
                Sign in
              </Link>{' '}
              to like, repost or save this article.
            </Alert>
          )}

          {actionError && <Alert tone="error">{actionError}</Alert>}
        </footer>
      </article>

      <div className="pt-8">
        <CommentList articleId={article.id} />
      </div>

      {reporting && (
        <ReportDialog
          target={{ kind: 'article', id: article.id, label: article.title }}
          onClose={() => {
            setReporting(false);
          }}
        />
      )}
    </div>
  );
}

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-2xl" aria-busy="true">
      <span className="sr-only" role="status">
        Loading article…
      </span>
      <div className="space-y-5 border-b border-line pb-7">
        <Skeleton className="h-4 w-24" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-3/5" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      </div>
      <div className="space-y-6 py-8">
        <SkeletonText lines={4} />
        <SkeletonText lines={5} />
        <SkeletonText lines={3} />
      </div>
    </div>
  );
}

/**
 * An unpublished article and a genuinely missing one are indistinguishable
 * here — the server returns the same 404 for both, so unpublished slugs cannot
 * be enumerated (docs/SECURITY.md §7).
 */
function ArticleNotFound() {
  return (
    <div className="mx-auto max-w-2xl">
      <EmptyState
        icon="bookOpen"
        title="Article not found"
        description="This article does not exist, or it is not currently published. Published work stays in the archive, so a link that once worked may have been withdrawn."
        action={
          <>
            <Link to="/articles" className={buttonClass({ variant: 'primary', size: 'sm' })}>
              Browse articles
            </Link>
            <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
              Search
            </Link>
          </>
        }
      />
    </div>
  );
}
