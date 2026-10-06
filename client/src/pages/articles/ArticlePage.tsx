import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import type { ArticleBySlugResponse, Tag } from '../../features/articles/article.types';
import { outlineOf, readingMinutes } from '../../features/articles/readingMeta';
import { ReadingProgress } from '../../features/articles/ReadingProgress';
import { TableOfContents } from '../../features/articles/TableOfContents';
import { RelatedArticles } from '../../features/articles/RelatedArticles';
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
import { useToast } from '../../components/ui/toast/useToast';

/**
 * The public article page (docs/UI-UX.md §6).
 *
 * Built for reading: a ~68-character measure, generous type, and the
 * engagement controls kept to one quiet rail — a sticky column beside the text
 * on desktop, a bottom bar on a phone. Each control is rendered exactly once,
 * because each holds the server-confirmed state of its own toggle.
 *
 * The body is rendered by `ArticleContent` from stored TipTap JSON — nothing
 * here uses `dangerouslySetInnerHTML`, so there is no HTML string for a
 * browser to execute (docs/SECURITY.md §9).
 */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: ArticleBySlugResponse }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export function ArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const articleRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const handleRequireSignIn = useCallback(() => {
    // An anonymous reader is prompted to sign in rather than shown a refused
    // request (docs/USER-FLOWS.md §1).
    setSignInPrompt(true);
    setActionError(null);
    toast.show('Sign in to like, repost or save', {
      tone: 'info',
      description: 'Reading is open to everyone; interacting needs a C3 account.',
    });
  }, [toast]);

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

  const content = loaded?.article.content ?? null;
  const outline = useMemo(() => outlineOf(content), [content]);
  const minutes = useMemo(() => readingMinutes(content), [content]);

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
  const showOutline = outline.length >= 2;

  return (
    <div className="pb-20 lg:pb-0">
      <ReadingProgress target={articleRef} />

      <div className="lg:grid lg:grid-cols-[3rem_minmax(0,42rem)_minmax(0,1fr)] lg:justify-center lg:gap-10 xl:grid-cols-[3rem_minmax(0,42rem)_14rem] xl:gap-14">
        {/* Engagement rail: a fixed bottom bar on phones, a sticky column on
            desktop. Like / repost / save / share (docs/UI-UX.md §6); every
            action is authorised again on the server. */}
        <div className="fixed inset-x-0 bottom-0 z-30 lg:static lg:z-auto lg:row-start-1">
          <div className="border-t border-glass-line bg-glass pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:sticky lg:top-28 lg:border-0 lg:bg-transparent lg:pb-0 lg:backdrop-blur-none">
            <div
              role="group"
              aria-label="Article actions"
              className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-2 lg:flex-col lg:justify-start lg:gap-2.5 lg:p-0"
            >
              <LikeButton
                articleId={article.id}
                likeCount={article.engagement.likeCount}
                liked={article.viewer?.liked ?? null}
                onRequireSignIn={handleRequireSignIn}
                onError={setActionError}
                variant="rail"
              />
              <a
                href="#discussion"
                aria-label={`Jump to the discussion (${String(article.engagement.commentCount)} comments)`}
                className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-muted transition-[border-color,color,transform] duration-150 hover:border-line-strong hover:text-ink active:scale-95 lg:h-auto lg:w-11 lg:flex-col lg:gap-1 lg:rounded-xl lg:px-0 lg:py-2.5"
              >
                <Icon name="comment" className="h-4 w-4" />
                <span className="tabular-nums">{article.engagement.commentCount}</span>
              </a>
              <RepostButton
                articleId={article.id}
                repostCount={article.engagement.repostCount}
                reposted={article.viewer?.reposted ?? null}
                onRequireSignIn={handleRequireSignIn}
                onError={setActionError}
                variant="rail"
              />
              <BookmarkButton
                articleId={article.id}
                bookmarked={article.viewer?.bookmarked ?? null}
                onRequireSignIn={handleRequireSignIn}
                onError={setActionError}
                variant="rail"
              />
              <span aria-hidden="true" className="hidden h-px w-6 bg-line lg:block" />
              <ShareMenu title={article.title} url={window.location.href} variant="rail" />
            </div>
          </div>
        </div>

        <article ref={articleRef} className="min-w-0 lg:col-start-2 lg:row-start-1">
          {/* Shown only to the author or an administrator: for anyone else the
              article is simply published, and `editorial` is absent. */}
          {editorial && editorial.status !== 'PUBLISHED' && (
            <div className="mb-6">
              <Alert tone="warning" title="Not publicly visible">
                This article is {statusLabel(editorial.status).toLowerCase()}. You can see it
                because it is yours or you are an administrator.
              </Alert>
            </div>
          )}

          <header className="animate-rise space-y-6 pb-8">
            <nav aria-label="Breadcrumb">
              <ol className="flex flex-wrap items-center gap-1.5 text-xs text-faint">
                <li>
                  <Link to="/articles" className="transition-colors hover:text-ink">
                    Articles
                  </Link>
                </li>
                {article.category && (
                  <>
                    <li aria-hidden="true">
                      <Icon name="chevronRight" className="h-3 w-3" />
                    </li>
                    <li>
                      <Link
                        to={`/categories/${encodeURIComponent(article.category.slug)}`}
                        className="font-mono text-[0.6875rem] font-medium tracking-[0.12em] text-accent uppercase transition-colors hover:text-accent-hover"
                      >
                        {article.category.name}
                      </Link>
                    </li>
                  </>
                )}
                {article.isFeatured && (
                  <li className="ml-1">
                    <Badge tone="highlight" icon="star">
                      Featured
                    </Badge>
                  </li>
                )}
                {editorial && (
                  <li className="ml-1">
                    <Badge tone={statusTone(editorial.status)} dot>
                      {statusLabel(editorial.status)}
                    </Badge>
                  </li>
                )}
              </ol>
            </nav>

            <h1 className="text-[2rem] leading-[1.1] font-bold tracking-[-0.04em] text-balance text-ink sm:text-[2.75rem]">
              {article.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              {article.author && (
                <Link
                  to={`/u/${encodeURIComponent(article.author.username)}`}
                  className="group flex items-center gap-3"
                >
                  <Avatar
                    name={article.author.fullName}
                    src={article.author.profilePhoto}
                    size="md"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                      {article.author.fullName}
                    </span>
                    <span className="block text-xs text-muted">@{article.author.username}</span>
                  </span>
                </Link>
              )}

              {article.author?.isFormerMember && <Badge tone="neutral">Former member</Badge>}

              <span aria-hidden="true" className="hidden h-8 w-px bg-line sm:block" />

              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                {publishedOn && (
                  <span className="flex items-center gap-1.5">
                    <Icon name="calendar" className="h-3.5 w-3.5 text-faint" />
                    <time dateTime={article.publishedAt ?? undefined}>
                      {publishedOn.toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </time>
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <Icon name="clock" className="h-3.5 w-3.5 text-faint" />
                  {minutes} min read
                </span>
              </p>
            </div>
          </header>

          <div
            aria-hidden="true"
            className="h-px bg-linear-to-r from-line-strong via-line to-transparent"
          />

          <div ref={bodyRef} className="py-10">
            <ArticleContent content={article.content} />
          </div>

          <footer className="space-y-6 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {article.tags.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {article.tags.map((tag: Tag) => (
                    <li key={tag.id}>
                      <Link
                        to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                        className="inline-flex rounded-lg border border-line bg-surface px-2.5 py-1 font-mono text-xs text-muted transition-[border-color,color] duration-150 hover:border-accent/40 hover:text-ink"
                      >
                        #{tag.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <span />
              )}

              {/* An author reporting their own article is refused by the
                  server, so the action is not offered to them. */}
              {article.viewer !== null && !isOwnArticle && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon="flag"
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

            {article.author && (
              <section
                aria-label="About the author"
                className="gradient-border relative flex flex-col gap-4 overflow-hidden rounded-2xl bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:p-6"
              >
                <Avatar
                  name={article.author.fullName}
                  src={article.author.profilePhoto}
                  size="lg"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
                    Written by
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight text-ink">
                    {article.author.fullName}
                    {article.author.isFormerMember && <Badge tone="neutral">Former member</Badge>}
                  </p>
                  <p className="text-sm text-muted">@{article.author.username}</p>
                </div>
                <Link
                  to={`/u/${encodeURIComponent(article.author.username)}`}
                  className={buttonClass({ variant: 'secondary', size: 'md' })}
                >
                  View profile
                  <Icon name="arrowRight" className="h-4 w-4" />
                </Link>
              </section>
            )}
          </footer>

          <div id="discussion" className="pt-14">
            <CommentList articleId={article.id} />
          </div>
        </article>

        {showOutline && (
          <aside className="hidden lg:col-start-3 lg:row-start-1 xl:block">
            <div className="sticky top-28">
              <TableOfContents headings={outline} container={bodyRef} />
            </div>
          </aside>
        )}
      </div>

      <div className="mx-auto mt-20 max-w-6xl border-t border-line pt-12">
        <RelatedArticles articleId={article.id} categorySlug={article.category?.slug ?? null} />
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
    <div className="mx-auto max-w-[42rem]" aria-busy="true">
      <span className="sr-only" role="status">
        Loading article…
      </span>
      <div className="space-y-6 pb-8">
        <Skeleton className="h-3.5 w-32" />
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/5" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
      </div>
      <div className="space-y-7 border-t border-line py-10">
        <SkeletonText lines={4} />
        <SkeletonText lines={5} />
        <Skeleton className="aspect-[16/9] w-full rounded-xl" />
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
