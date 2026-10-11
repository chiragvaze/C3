import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import type { ArticleBySlugResponse, Tag } from '../../features/articles/article.types';
import { outlineOf, readingMinutes } from '../../features/articles/readingMeta';
import { TableOfContents } from '../../features/articles/TableOfContents';
import { RelatedArticles } from '../../features/articles/RelatedArticles';
import { ArticleBodyTools } from '../../features/articles/reading/ArticleBodyTools';
import { bodyImages } from '../../features/articles/reading/bodyElements';
import { ImageLightbox, type LightboxImage } from '../../features/articles/reading/ImageLightbox';
import { QuoteShare } from '../../features/articles/reading/QuoteShare';
import { useQuoteShare } from '../../features/articles/reading/useQuoteShare';
import { ReadingBar } from '../../features/articles/reading/ReadingBar';
import {
  ReadingControls,
  ReadingModeButton,
} from '../../features/articles/reading/ReadingControls';
import { recordReading } from '../../features/articles/reading/readingHistory';
import { useReadingPrefs } from '../../features/articles/reading/useReadingPrefs';
import { useReadingProgress } from '../../features/articles/reading/useReadingProgress';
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
import { usePageMetadata } from '../../hooks/usePageMetadata';
import { articleMetadata } from '../../features/articles/reading/articleMetadata';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * The public article page (docs/UI-UX.md §6).
 *
 * Built for reading: a ~68-character measure, generous type, and controls
 * that appear only when they are relevant —
 *
 * - at the top, the full header: category, reading time, author, date, and a
 *   quiet text-size / reading-mode pair;
 * - once the reader is into the text, a compact bar replaces the site header
 *   with the way back, the title and how far through they are;
 * - selecting a passage offers "Share quote" (and the Share menu's "Share a
 *   quote" does the same from the keyboard); hovering an image offers to
 *   expand it; every code block carries its language and a copy button;
 * - reading mode hides everything but the text.
 *
 * Engagement stays on one quiet rail — a sticky column beside the text on
 * desktop, a bottom bar on a phone. Each control is rendered exactly once,
 * because each holds the server-confirmed state of its own toggle.
 *
 * The body is rendered by `ArticleContent` from stored TipTap JSON — nothing
 * here uses `dangerouslySetInnerHTML`, so there is no HTML string for a
 * browser to execute (docs/SECURITY.md §9). The reading tools overlay the
 * rendered body; they never write into it.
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
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);
  const articleRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const prefs = useReadingPrefs();
  const { percent, engaged } = useReadingProgress(articleRef, headerRef);
  const quoteShare = useQuoteShare(
    bodyRef,
    state.status === 'ready' ? state.data.article.title : '',
  );
  const shareQuote = quoteShare.share;
  const handleShareQuote = useCallback(() => {
    void shareQuote();
  }, [shareQuote]);

  const handleRequireSignIn = useCallback(() => {
    // An anonymous reader is prompted to sign in rather than shown a refused
    // request (docs/USER-FLOWS.md §1).
    setSignInPrompt(true);
    setActionError(null);
    toast.show('Sign in to like, repost or save', {
      tone: 'info',
      description: 'Reading is open to everyone; interacting needs a Core Coding Club account.',
    });
  }, [toast]);

  const openImage = useCallback((index: number) => {
    const images = bodyImages(bodyRef.current).map((image) => ({
      src: image.currentSrc || image.src,
      alt: image.alt,
    }));
    if (images[index]) setLightbox({ images, index });
  }, []);

  const closeLightbox = useCallback(() => {
    setLightbox(null);
  }, []);

  const changeLightboxIndex = useCallback((index: number) => {
    setLightbox((current) => (current ? { ...current, index } : current));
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
  const isPublic =
    loaded !== null && (loaded.editorial === null || loaded.editorial.status === 'PUBLISHED');
  useArticleView(loaded?.article.id, isPublic);
  // Tab title, description, canonical URL and sharing tags — public ones only
  // for a published article.
  usePageMetadata(useMemo(() => articleMetadata(state), [state]));

  const content = loaded?.article.content ?? null;
  const outline = useMemo(() => outlineOf(content), [content]);
  const minutes = useMemo(() => readingMinutes(content), [content]);

  // Escape leaves reading mode (the lightbox handles its own Escape first).
  const { readingMode, setReadingMode } = prefs;

  // Entering or leaving reading mode hides one copy of the toggle (the
  // article header's, or the reading bar's). If that took keyboard focus with
  // it, hand focus to the copy that is now visible rather than dropping it to
  // the top of the page. Runs only on an actual change, so loading (or a
  // StrictMode re-run) never moves focus.
  const previousReadingMode = useRef(readingMode);
  useEffect(() => {
    if (previousReadingMode.current === readingMode) return;
    previousReadingMode.current = readingMode;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement as HTMLElement | null;
      const lost =
        !active ||
        active === document.body ||
        active.closest('[inert]') !== null ||
        active.getClientRects().length === 0;
      if (!lost) return;
      const visible = [...document.querySelectorAll<HTMLElement>('[data-reading-toggle]')].find(
        (toggle) => toggle.getClientRects().length > 0 && toggle.closest('[inert]') === null,
      );
      visible?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [readingMode]);
  useEffect(() => {
    if (!readingMode || lightbox) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setReadingMode(false);
    }
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
    };
  }, [readingMode, lightbox, setReadingMode]);

  // "Continue reading" on the signed-in home: where this reader left off, on
  // this device only (see `readingHistory`). Recorded in 10% steps.
  const progressStep = Math.floor(percent / 10);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId || !loaded || !isPublic) return;
    const { article } = loaded;
    recordReading(userId, {
      slug: article.slug,
      title: article.title,
      category: article.category?.name ?? null,
      authorName: article.author?.fullName ?? null,
      progress: Math.min(100, progressStep * 10),
      readAt: new Date().toISOString(),
    });
  }, [userId, loaded, isPublic, progressStep]);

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
  const minuteLabel = String(minutes).padStart(2, '0');
  const technicalMeta = ['C3', article.category?.name ?? 'Article', `${minuteLabel} min`].join(
    ' / ',
  );

  return (
    <div
      className={`pb-24 lg:pb-0 ${readingMode ? 'pt-12' : ''}`}
      style={{ '--c3-read-scale': prefs.scale } as CSSProperties}
    >
      <ReadingBar
        title={article.title}
        meta={technicalMeta}
        percent={percent}
        visible={engaged || readingMode}
        prefs={prefs}
      />

      <div
        className={`lg:grid lg:justify-center lg:gap-10 xl:gap-14 ${
          readingMode
            ? 'lg:grid-cols-[minmax(0,42rem)]'
            : 'lg:grid-cols-[3rem_minmax(0,42rem)_minmax(0,1fr)] xl:grid-cols-[3rem_minmax(0,42rem)_14rem]'
        }`}
      >
        {/* Engagement rail: a fixed bottom bar on phones, a sticky column on
            desktop. Like / comment / repost / save / share (docs/UI-UX.md §6);
            every action is authorised again on the server. The column sits
            above the article (z-20) so the Share menu, which opens sideways
            over the text, is never painted beneath it. */}
        <div
          data-reading-aside
          className="fixed inset-x-0 bottom-0 z-30 lg:relative lg:z-20 lg:row-start-1"
        >
          <div className="border-t border-glass-line bg-glass pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgb(0_0_0/0.25)] backdrop-blur-xl lg:sticky lg:top-28 lg:border-0 lg:bg-transparent lg:pb-0 lg:shadow-none lg:backdrop-blur-none">
            <div
              role="group"
              aria-label="Article actions"
              className="mx-auto flex max-w-md items-center justify-between gap-1.5 px-3 py-1.5 lg:flex-col lg:justify-start lg:gap-2.5 lg:p-0"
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
                className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium text-muted transition-[border-color,color,transform] duration-150 hover:border-line-strong hover:text-ink active:scale-95 lg:h-auto lg:w-11 lg:flex-col lg:gap-1 lg:rounded-xl lg:px-0 lg:py-2.5"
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
              <ShareMenu
                title={article.title}
                url={window.location.href}
                variant="rail"
                quote={{ text: quoteShare.quote, onShare: handleShareQuote }}
              />
            </div>
          </div>
        </div>

        <article
          ref={articleRef}
          className={`min-w-0 lg:row-start-1 ${readingMode ? 'lg:col-start-1' : 'lg:col-start-2'}`}
        >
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

          <header ref={headerRef} className="space-y-6 pb-8">
            <nav aria-label="Breadcrumb" className="animate-rise">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5 font-mono text-[0.6875rem] font-medium tracking-[0.12em] text-faint uppercase">
                <li>
                  <Link
                    to="/articles"
                    aria-label="Core Coding Club articles"
                    className="transition-colors hover:text-ink"
                  >
                    C3
                  </Link>
                </li>
                <li aria-hidden="true" className="text-line-strong">
                  /
                </li>
                <li>
                  {article.category ? (
                    <Link
                      to={`/categories/${encodeURIComponent(article.category.slug)}`}
                      className="text-accent transition-colors hover:text-accent-hover"
                    >
                      {article.category.name}
                    </Link>
                  ) : (
                    <Link to="/articles" className="transition-colors hover:text-ink">
                      Articles
                    </Link>
                  )}
                </li>
                <li aria-hidden="true" className="text-line-strong">
                  /
                </li>
                <li>
                  <span className="sr-only">Reading time: </span>
                  {minuteLabel} min read
                </li>
                {article.isFeatured && (
                  <li className="ml-1 font-sans tracking-normal normal-case">
                    <Badge tone="highlight" icon="star">
                      Featured
                    </Badge>
                  </li>
                )}
                {editorial && (
                  <li className="ml-1 font-sans tracking-normal normal-case">
                    <Badge tone={statusTone(editorial.status)} dot>
                      {statusLabel(editorial.status)}
                    </Badge>
                  </li>
                )}
              </ol>
            </nav>

            <h1 className="animate-rise text-[2rem] leading-[1.1] font-bold tracking-[-0.04em] text-balance text-ink [animation-delay:50ms] [animation-fill-mode:both] sm:text-[2.75rem]">
              {article.title}
            </h1>

            <div className="animate-rise flex items-start justify-between gap-3 [animation-delay:100ms] [animation-fill-mode:both] sm:items-center">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
                {article.author && (
                  <Link
                    to={`/u/${encodeURIComponent(article.author.username)}`}
                    className="group flex min-w-0 items-center gap-3"
                  >
                    <Avatar
                      name={article.author.fullName}
                      src={article.author.profilePhoto}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                        {article.author.fullName}
                      </span>
                      <span className="block truncate text-xs text-muted">
                        @{article.author.username}
                      </span>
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

              {/* Quiet until wanted: text size and reading mode. In reading
                  mode the reading bar carries these, so this copy steps aside. */}
              <div
                data-reading-aside
                className="flex shrink-0 items-center rounded-lg border border-line bg-surface/60 p-0.5"
              >
                <ReadingControls prefs={prefs} layout="menu" />
              </div>
            </div>
          </header>

          <div
            aria-hidden="true"
            className="h-px bg-linear-to-r from-line-strong via-line to-transparent"
          />

          <div className="relative py-10" data-reading-body>
            <div ref={bodyRef}>
              <ArticleContent content={article.content} />
            </div>
            <ArticleBodyTools body={bodyRef} onOpenImage={openImage} />
          </div>

          {readingMode && (
            <div className="flex flex-col items-center gap-3 border-t border-line py-10 text-center">
              <p className="font-mono text-[0.6875rem] tracking-[0.14em] text-faint uppercase">
                End of article
              </p>
              <ReadingModeButton prefs={prefs} withLabel />
            </div>
          )}

          <footer data-reading-aside className="space-y-6 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {article.tags.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {article.tags.map((tag: Tag) => (
                    <li key={tag.id}>
                      <Link
                        to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                        className="inline-flex rounded-lg border border-line bg-surface px-2.5 py-1 font-mono text-xs text-muted transition-[border-color,color] duration-150 hover:border-accent/40 hover:text-ink pointer-coarse:py-2"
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
                  <p className="font-mono text-xs text-muted">@{article.author.username}</p>
                </div>
                <Link
                  to={`/u/${encodeURIComponent(article.author.username)}`}
                  className={buttonClass({ variant: 'secondary', size: 'md', className: 'group' })}
                >
                  View profile
                  <Icon
                    name="arrowRight"
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  />
                </Link>
              </section>
            )}
          </footer>

          <div id="discussion" data-reading-aside className="pt-14">
            <CommentList articleId={article.id} />
          </div>
        </article>

        {showOutline && (
          <aside data-reading-aside className="hidden lg:col-start-3 lg:row-start-1 xl:block">
            <div className="sticky top-24">
              <TableOfContents headings={outline} container={bodyRef} percent={percent} />
            </div>
          </aside>
        )}
      </div>

      <div data-reading-aside className="mx-auto mt-20 max-w-6xl border-t border-line pt-12">
        <RelatedArticles articleId={article.id} categorySlug={article.category?.slug ?? null} />
      </div>

      <QuoteShare selection={quoteShare.live} onShare={handleShareQuote} />

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onIndexChange={changeLightboxIndex}
          onClose={closeLightbox}
        />
      )}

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
        <Skeleton className="h-3.5 w-40" />
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/5" />
        </div>
        <Skeleton className="h-5 w-4/5" />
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
