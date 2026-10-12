import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../features/articles/article.api';
import * as discoveryApi from '../features/discovery/discovery.api';
import { ArticleCard } from '../features/articles/ArticleCard';
import { ArticleRow } from '../features/articles/ArticleRow';
import { ArticleTile } from '../features/articles/ArticleTile';
import { useAuth } from '../features/auth/useAuth';
import type { Category, PublicArticleSummary } from '../features/articles/article.types';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon, type IconName } from '../components/ui/Icon';
import { EmptyState } from '../components/ui/EmptyState';
import {
  ArticleFeedSkeleton,
  ArticleTileSkeleton,
  Skeleton,
  SkeletonText,
} from '../components/ui/Skeleton';
import { LazyCampusScene } from '../components/brand/LazyCampusScene';
import { HomeDashboard } from './home/HomeDashboard';
import { SectionHeading } from './home/SectionHeading';

/**
 * The landing page and the signed-in home (docs/UI-UX.md §3, §4, docs/PRD.md §9, §10).
 *
 * One route serves both: an anonymous visitor gets the introduction to Core
 * Coding Club and how publishing works; a signed-in reader gets their own
 * overview first. Then the public archive: topics, Featured, and Latest with
 * Trending beside it — and, for visitors, an invitation to write.
 *
 * Everything below the overview is public data.
 */

const LATEST_LIMIT = 6;
const SIDE_LIMIT = 5;

interface HomeData {
  featured: PublicArticleSummary[];
  trending: PublicArticleSummary[];
  latest: PublicArticleSummary[];
  publishedTotal: number;
  categories: Category[];
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: HomeData }
  | { status: 'error'; message: string };

export function HomePage() {
  const { status: authStatus, user } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    // One pass for the whole page. A section that fails degrades to empty
    // rather than taking the page down with it.
    Promise.all([
      discoveryApi
        .fetchFeatured({ limit: 3 }, controller.signal)
        .then((result) => result.articles)
        .catch(() => []),
      discoveryApi
        .fetchTrending({ limit: SIDE_LIMIT }, controller.signal)
        .then((result) => result.articles)
        .catch(() => []),
      articleApi.fetchPublishedArticles({ limit: LATEST_LIMIT }, controller.signal),
      articleApi
        .fetchCategories(controller.signal)
        .then((result) => result.categories)
        .catch(() => []),
    ])
      .then(([featured, trending, latest, categories]) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'ready',
          data: {
            featured,
            trending,
            latest: latest.articles,
            publishedTotal: latest.total,
            categories,
          },
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            'Could not load the latest articles. The banner above will retry the connection.',
        });
      });

    return () => {
      controller.abort();
    };
  }, []);

  const signedIn = authStatus === 'authenticated' && user !== null;
  const data = state.status === 'ready' ? state.data : null;

  return (
    <div className="space-y-14 sm:space-y-16">
      {signedIn ? <HomeDashboard user={user} /> : <Hero data={data} />}

      {state.status === 'loading' && <HomeSkeleton />}

      {state.status === 'error' && (
        <EmptyState
          icon="alert"
          title="Nothing to show right now"
          description={state.message}
          action={
            <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
              Go to Explore
            </Link>
          }
        />
      )}

      {data && (
        <>
          {data.categories.length > 0 && <Topics categories={data.categories} />}

          {data.featured.length > 0 && <FeaturedSection articles={data.featured} />}

          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
            <section aria-labelledby="latest-heading" className="min-w-0">
              <SectionHeading
                id="latest-heading"
                eyebrow="Latest"
                title="Fresh from the archive"
                to="/articles"
                linkLabel="All articles"
              />

              {data.latest.length === 0 ? (
                <EmptyState
                  icon="bookOpen"
                  title="No articles published yet"
                  description="Work is published here once it has been reviewed. Check back soon — or write the first one."
                  action={
                    <Link
                      to={signedIn ? '/write' : '/register'}
                      className={buttonClass({ variant: 'primary', size: 'sm' })}
                    >
                      {signedIn ? 'Write an article' : 'Create an account'}
                    </Link>
                  }
                />
              ) : (
                <div className="divide-y divide-line">
                  {data.latest.map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              )}
            </section>

            <aside aria-labelledby="trending-heading" className="lg:sticky lg:top-24 lg:self-start">
              <SectionHeading
                id="trending-heading"
                eyebrow="Trending"
                title="Most read this fortnight"
                to="/trending"
                linkLabel="See all"
                compact
              />

              {data.trending.length === 0 ? (
                <p className="py-4 text-sm text-muted">
                  Nothing is trending yet. Trending follows reading and engagement over the last two
                  weeks.
                </p>
              ) : (
                <ol className="divide-y divide-line">
                  {data.trending.map((article, index) => (
                    <ArticleRow key={article.id} article={article} rank={index + 1} />
                  ))}
                </ol>
              )}
            </aside>
          </div>
        </>
      )}

      {!signedIn && <CallToAction />}
    </div>
  );
}

/**
 * The anonymous visitor's first impression (docs/PRD.md §9).
 *
 * One composition, as in a publication's cover: the four verbs and one
 * sentence on the left, the campus scene filling the right, and a single row
 * beneath both — two real figures from the archive, then the three steps of
 * the publishing process (the documented "how it works", kept compact).
 */
function Hero({ data }: { data: HomeData | null }) {
  const steps: Array<{ icon: IconName; title: string; body: string }> = [
    { icon: 'pen', title: 'Write', body: 'Share what you learn' },
    { icon: 'check', title: 'Review', body: 'Peer reviewers help improve every piece' },
    { icon: 'bookOpen', title: 'Publish', body: 'Kept in the college archive' },
  ];

  return (
    <section aria-labelledby="hero-heading" className="border-b border-line pb-10 sm:pb-12">
      <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-4">
        <div className="relative z-10 min-w-0 pt-4 sm:pt-8 lg:pt-6 lg:pb-6">
          <p className="eyebrow">
            Students <span aria-hidden="true">×</span>
            <span className="sr-only">,</span> Faculty <span aria-hidden="true">×</span>
            <span className="sr-only">,</span> Open knowledge
          </p>

          <h1
            id="hero-heading"
            className="mt-5 text-[2.875rem] leading-[0.98] font-medium tracking-[-0.02em] text-ink xs:text-[3.5rem] sm:text-[4rem] lg:text-[4.25rem] xl:text-[4.75rem]"
          >
            <span className="block">Write.</span>
            <span className="block">Review.</span>
            <span className="block">Publish.</span>
            <span className="block text-warm">Grow.</span>
          </h1>

          <p className="mt-6 max-w-md text-base leading-relaxed text-muted sm:text-[1.0625rem]">
            The college's home for technical writing. Share what you know, get feedback from peer
            reviewers, and build a lasting archive for everyone.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/articles" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Start reading
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
            <Link to="/register" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              <Icon name="pen" className="h-4 w-4" />
              Write for C3
            </Link>
          </div>
        </div>

        {/* The scene is wider than its column on large screens, reaching
            under the text's right edge so the two read as one picture. */}
        <div className="-mx-4 aspect-[800/520] sm:mx-0 lg:-ml-16 xl:-ml-24">
          <LazyCampusScene variant="hero" className="h-full w-full" />
        </div>
      </div>

      <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-[auto_minmax(0,1fr)] md:gap-12">
        <dl className="flex gap-10">
          <HeroStat label="Published articles" value={data?.publishedTotal ?? null} />
          <HeroStat label="Categories" value={data?.categories.length ?? null} />
        </dl>

        <ol aria-label="How publishing works" className="grid gap-4 sm:grid-cols-3">
          {steps.map((step) => (
            <li key={step.title} className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Icon name={step.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{step.title}</span>
                <span className="block text-sm leading-snug text-muted">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** A real figure from the archive, or a placeholder while it loads. */
function HeroStat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[1.75rem] leading-none font-semibold tracking-tight text-ink tabular-nums">
        {value === null ? <Skeleton className="h-7 w-12" /> : value.toLocaleString()}
      </dd>
    </div>
  );
}

/** The real categories, as a compact row of topics to start from. */
function Topics({ categories }: { categories: Category[] }) {
  return (
    <section aria-labelledby="topics-heading">
      <SectionHeading
        id="topics-heading"
        eyebrow="Topics"
        title="Browse by topic"
        to="/categories"
        linkLabel="All categories"
      />
      <ul className="flex flex-wrap gap-2 pt-4">
        {categories.slice(0, 12).map((category) => (
          <li key={category.id}>
            <Link
              to={`/categories/${encodeURIComponent(category.slug)}`}
              className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:border-ink/40 hover:text-accent"
            >
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Featured is an editorial decision, so it gets the most prominent treatment. */
function FeaturedSection({ articles }: { articles: PublicArticleSummary[] }) {
  const [lead, ...rest] = articles;
  if (!lead) return null;

  return (
    <section aria-labelledby="featured-heading">
      <SectionHeading
        id="featured-heading"
        eyebrow="Editors' picks"
        title="Featured"
        to="/featured"
        linkLabel="All featured"
      />

      {/* Two picks sit side by side as equals; three get a lead and a column. */}
      {rest.length === 1 && rest[0] ? (
        <div className="grid gap-10 pt-6 md:grid-cols-2 md:gap-8">
          <ArticleTile article={lead} size="lead" />
          <ArticleTile article={rest[0]} size="lead" />
        </div>
      ) : (
        <div
          className={`grid gap-8 pt-6 ${
            rest.length > 0 ? 'lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-12' : ''
          }`}
        >
          <ArticleTile article={lead} size="lead" />

          {rest.length > 0 && (
            <ul className="divide-y divide-line border-t border-line lg:border-t-0">
              {rest.map((article) => (
                <li key={article.id}>
                  <FeaturedCompact article={article} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/** A featured article beside the lead: no cover, so the lead keeps the eye. */
function FeaturedCompact({ article }: { article: PublicArticleSummary }) {
  return (
    <article className="group relative space-y-2 py-6 lg:first:pt-0">
      {article.category && <p className="text-xs font-medium text-warm">{article.category.name}</p>}
      <h3 className="font-display text-[1.375rem] leading-[1.22] font-medium text-balance text-ink">
        <Link
          to={`/articles/${encodeURIComponent(article.slug)}`}
          className="transition-colors after:absolute after:inset-0 group-hover:text-accent"
        >
          {article.title}
        </Link>
      </h3>
      {article.excerpt && (
        <p className="line-clamp-2 text-sm leading-relaxed text-muted">{article.excerpt}</p>
      )}
      {article.author && <p className="text-xs text-faint">By {article.author.fullName}</p>}
    </article>
  );
}

function CallToAction() {
  return (
    <section
      aria-labelledby="cta-heading"
      className="grid gap-6 rounded-xl border border-line bg-surface px-6 py-10 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10"
    >
      <div className="max-w-xl space-y-3">
        <h2
          id="cta-heading"
          className="text-[1.75rem] leading-tight font-medium text-ink sm:text-[2rem]"
        >
          Have something worth explaining?
        </h2>
        <p className="text-[0.9375rem] leading-relaxed text-muted">
          Registration is open to anyone with a college email address. Write your first draft today
          — club reviewers will help you get it ready.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link to="/register" className={buttonClass({ variant: 'primary', size: 'lg' })}>
          Create an account
        </Link>
        <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
          Explore articles
        </Link>
      </div>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-16" aria-busy="true">
      <span className="sr-only" role="status">
        Loading articles…
      </span>
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid gap-10 lg:grid-cols-[1.45fr_1fr]">
          <ArticleTileSkeleton />
          <div className="space-y-6">
            <SkeletonText lines={4} />
            <SkeletonText lines={4} />
          </div>
        </div>
      </div>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-8 w-52" />
          <ArticleFeedSkeleton rows={3} />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-5 w-24" />
          <SkeletonText lines={5} />
        </div>
      </div>
    </div>
  );
}
