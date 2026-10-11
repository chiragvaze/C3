import { useEffect, useState, type ReactNode } from 'react';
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
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { EmptyState } from '../components/ui/EmptyState';
import { Reveal } from '../components/ui/Reveal';
import {
  ArticleFeedSkeleton,
  ArticleTileSkeleton,
  Skeleton,
  SkeletonText,
} from '../components/ui/Skeleton';
import { C3Mark } from '../components/brand/Logo';
import { HeroVisual } from './home/HeroVisual';
import { IdentitySection } from './home/IdentitySection';
import { ECOSYSTEM } from './home/ecosystem';
import { HomeDashboard } from './home/HomeDashboard';
import { SectionHeading } from './home/SectionHeading';

/**
 * The landing page and the signed-in home (docs/UI-UX.md §3, §4, docs/PRD.md §9, §10).
 *
 * One route serves both: an anonymous visitor gets the introduction to Core Coding Club and
 * the work on offer; a signed-in reader gets their own overview first. The
 * section order is the documented one — Featured, Trending, Latest,
 * Categories — followed, for visitors, by how publishing works.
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
    <div className="space-y-16 sm:space-y-24">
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
          {data.featured.length > 0 && <FeaturedSection articles={data.featured} />}

          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-14">
            <section aria-labelledby="latest-heading" className="min-w-0">
              <SectionHeading
                id="latest-heading"
                eyebrow="Latest"
                title="Fresh from the archive"
                description="Newly published across the college."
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
                  {data.latest.map((article, index) => (
                    <Reveal key={article.id} delay={Math.min(index, 4) * 50}>
                      <ArticleCard article={article} />
                    </Reveal>
                  ))}
                </div>
              )}
            </section>

            <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
              <section
                aria-labelledby="trending-heading"
                className="rounded-xl border border-line bg-surface/70 p-4 shadow-card"
              >
                <SectionHeading
                  id="trending-heading"
                  title="Trending on Core Coding Club"
                  to="/trending"
                  linkLabel="See all"
                  compact
                />

                {data.trending.length === 0 ? (
                  <p className="py-3 text-sm text-muted">
                    Nothing is trending yet. Trending follows reading and engagement over the last
                    two weeks.
                  </p>
                ) : (
                  <ul>
                    {data.trending.map((article, index) => (
                      <ArticleRow key={article.id} article={article} rank={index + 1} />
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="categories-heading"
                className="rounded-xl border border-line bg-surface/70 p-4 shadow-card"
              >
                <SectionHeading
                  id="categories-heading"
                  title="Categories"
                  to="/categories"
                  linkLabel="Browse"
                  compact
                />

                {data.categories.length === 0 ? (
                  <p className="py-3 text-sm text-muted">Categories appear once they are set up.</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5 pt-2">
                    {data.categories.slice(0, 12).map((category) => (
                      <li key={category.id}>
                        <Link
                          to={`/categories/${encodeURIComponent(category.slug)}`}
                          className="inline-flex rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-[border-color,color,transform] duration-150 hover:-translate-y-px hover:border-accent/40 hover:text-ink"
                        >
                          {category.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </>
      )}

      {!signedIn && (
        <>
          <IdentitySection />
          <HowItWorks />
          <CallToAction />
        </>
      )}
    </div>
  );
}

/**
 * The anonymous visitor's first impression (docs/PRD.md §9).
 *
 * Built to be understood in a glance: what Core Coding Club is (the headline), who it is for
 * and what happens to your writing (one sentence), what to do next (two
 * buttons), and the ecosystem itself drawn beside it — or, on a phone, as a
 * single row of stages under the buttons.
 */
function Hero({ data }: { data: HomeData | null }) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative grid items-center gap-10 pt-2 sm:pt-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pt-8"
    >
      <div className="min-w-0 space-y-7">
        <p className="animate-rise inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 py-1 pr-3 pl-1 text-xs text-muted shadow-card">
          <span className="flex items-center gap-1.5 rounded-full bg-accent-soft py-0.5 pr-2 pl-1 font-mono text-[0.625rem] font-medium tracking-[0.12em] text-accent uppercase">
            <C3Mark animated className="h-4 w-4 text-ink" />
            C3
          </span>
          Core Coding Club
        </p>

        <div className="space-y-5">
          <h1
            id="hero-heading"
            className="animate-blur-in text-[2.6rem] leading-[1.02] font-bold tracking-[-0.045em] text-ink [animation-delay:60ms] [animation-fill-mode:both] xs:text-5xl sm:text-6xl lg:text-[4.1rem]"
          >
            Write. Review.
            <br />
            Publish. <span className="text-gradient">Grow.</span>
          </h1>
          <p className="animate-blur-in max-w-xl text-base leading-relaxed text-muted [animation-delay:160ms] [animation-fill-mode:both] sm:text-lg">
            The college's home for technical writing. Students and faculty publish what they build —
            every article is peer-reviewed by club reviewers, then kept in an open archive anyone
            can read.
          </p>
        </div>

        <div className="animate-rise flex flex-wrap gap-3 [animation-delay:240ms] [animation-fill-mode:both]">
          <Link
            to="/articles"
            className={buttonClass({ variant: 'primary', size: 'lg', className: 'group' })}
          >
            Start reading
            <Icon
              name="arrowRight"
              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </Link>
          <Link to="/register" className={buttonClass({ variant: 'glass', size: 'lg' })}>
            <Icon name="pen" className="h-4 w-4" />
            Write for C3
          </Link>
        </div>

        <PipelineStrip />

        <dl className="animate-rise grid max-w-md grid-cols-3 gap-4 border-t border-line pt-6 [animation-delay:320ms] [animation-fill-mode:both]">
          <HeroStat label="Published articles">
            {data ? (
              <AnimatedNumber value={data.publishedTotal} />
            ) : (
              <Skeleton className="h-7 w-10" />
            )}
          </HeroStat>
          <HeroStat label="Categories">
            {data ? (
              <AnimatedNumber value={data.categories.length} />
            ) : (
              <Skeleton className="h-7 w-10" />
            )}
          </HeroStat>
          <HeroStat label="Peer-reviewed">100%</HeroStat>
        </dl>

        <p className="text-sm text-faint">
          Already a member?{' '}
          <Link to="/login" className="link-underline font-medium text-accent">
            Sign in
          </Link>
        </p>
      </div>

      <div className="hidden lg:block">
        <HeroVisual latest={data?.latest[0] ?? null} />
      </div>
    </section>
  );
}

/**
 * The ecosystem as one line of stages, for screens without room for the
 * orbit. Scrolls sideways on the narrowest phones rather than shrinking the
 * labels below legibility.
 */
function PipelineStrip() {
  return (
    <ol
      aria-label="How Core Coding Club works"
      className="animate-rise no-scrollbar -mx-4 flex snap-x scroll-px-4 items-center gap-1.5 overflow-x-auto px-4 [animation-delay:280ms] [animation-fill-mode:both] lg:hidden"
    >
      {ECOSYSTEM.map((stage, index) => (
        <li key={stage.key} className="flex shrink-0 snap-start items-center gap-1.5">
          <span className="flex items-center gap-1.5 rounded-lg border border-line bg-surface/80 py-1 pr-2.5 pl-1 text-xs font-medium text-ink shadow-card">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent-soft text-accent">
              <Icon name={stage.icon} className="h-3.5 w-3.5" />
            </span>
            {stage.label}
          </span>
          {index < ECOSYSTEM.length - 1 && (
            <span aria-hidden="true" className="h-px w-3 bg-line-strong" />
          )}
        </li>
      ))}
    </ol>
  );
}

function HeroStat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="text-2xl font-semibold tracking-[-0.03em] text-ink tabular-nums">
        {children}
      </dd>
    </div>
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
        eyebrow="Editor's picks"
        title="Featured"
        description="Nominated by reviewers, chosen by the editors."
        to="/featured"
        linkLabel="All featured"
      />

      {/* Two picks sit side by side as equals; three get a lead and a stack. */}
      {rest.length === 1 && rest[0] ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Reveal variant="scale">
            <ArticleTile article={lead} size="lead" />
          </Reveal>
          <Reveal variant="scale" delay={80}>
            <ArticleTile article={rest[0]} size="lead" />
          </Reveal>
        </div>
      ) : (
        <div className={`grid gap-4 ${rest.length > 0 ? 'lg:grid-cols-[1.35fr_1fr]' : ''}`}>
          <Reveal variant="scale">
            <ArticleTile article={lead} size="lead" />
          </Reveal>

          {rest.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              {rest.map((article, index) => (
                <Reveal key={article.id} delay={(index + 1) * 80}>
                  <FeaturedCompact article={article} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** A featured article beside the lead: no cover, so the lead keeps the eye. */
function FeaturedCompact({ article }: { article: PublicArticleSummary }) {
  return (
    <article className="group relative flex h-full flex-col justify-between gap-4 rounded-xl border border-line bg-surface p-5 shadow-card transition-[transform,border-color,box-shadow] duration-300 ease-out-quint hover:-translate-y-[3px] hover:border-line-strong hover:shadow-raised">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Icon name="star" className="h-3.5 w-3.5 text-highlight" fill="currentColor" />
          {article.category && (
            <span className="font-mono text-[0.6875rem] font-medium tracking-[0.12em] text-accent uppercase">
              {article.category.name}
            </span>
          )}
        </div>
        <h3 className="text-lg leading-snug font-semibold tracking-[-0.02em] text-balance text-ink">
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
      </div>
      {article.author && (
        <p className="flex items-center justify-between text-xs text-muted">
          <span className="truncate">{article.author.fullName}</span>
          <Icon
            name="arrowUpRight"
            className="h-4 w-4 text-faint transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
          />
        </p>
      )}
    </article>
  );
}

/** The documented "How the publication process works" section (docs/PRD.md §9). */
function HowItWorks() {
  const steps: Array<{ icon: IconName; title: string; body: string }> = [
    {
      icon: 'pen',
      title: 'Write and submit',
      body: 'Draft in the editor, add a category and tags, then submit when it is ready. Drafts autosave as you type.',
    },
    {
      icon: 'check',
      title: 'Peer review',
      body: 'A reviewer claims your article and responds with inline notes, a decision, and room to revise.',
    },
    {
      icon: 'bookOpen',
      title: 'Published to the archive',
      body: 'Approved work is published — immediately or on a schedule — and stays part of the college archive.',
    },
  ];

  return (
    <section aria-labelledby="how-it-works" className="space-y-8">
      <div className="mx-auto max-w-2xl space-y-3 text-center">
        <p className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
          How it works
        </p>
        <h2
          id="how-it-works"
          className="text-3xl font-semibold tracking-[-0.035em] text-balance text-ink sm:text-4xl"
        >
          An editorial platform, not a blog host.
        </h2>
        <p className="text-sm leading-relaxed text-muted sm:text-base">
          Every published article has been through the same review process — so what you read here
          has been read carefully before.
        </p>
      </div>

      <ol className="relative grid gap-4 md:grid-cols-3">
        {/* The connecting line between the three steps on wide screens. */}
        <span
          aria-hidden="true"
          className="absolute top-[2.6rem] right-[16%] left-[16%] hidden h-px bg-linear-to-r from-transparent via-line-strong to-transparent md:block"
        />
        {steps.map((step, index) => (
          <Reveal as="li" key={step.title} delay={index * 90}>
            <div className="group relative h-full rounded-xl border border-line bg-surface p-6 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-line-strong hover:shadow-raised">
              <div className="flex items-center justify-between">
                <span className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-elevated text-accent shadow-card transition-transform duration-300 ease-spring group-hover:-rotate-6">
                  <Icon name={step.icon} className="h-4.5 w-4.5" />
                </span>
                <span className="font-mono text-xs text-faint tabular-nums">0{index + 1}</span>
              </div>
              <h3 className="mt-5 font-semibold tracking-tight text-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.body}</p>
            </div>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

function CallToAction() {
  return (
    <Reveal variant="blur">
      <section
        aria-labelledby="cta-heading"
        className="gradient-border relative overflow-hidden rounded-2xl bg-surface/70 px-6 py-12 text-center shadow-raised sm:px-12 sm:py-16"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full bg-accent/20 blur-3xl"
        />
        <div className="relative mx-auto max-w-xl space-y-5">
          <h2
            id="cta-heading"
            className="text-3xl font-semibold tracking-[-0.035em] text-balance text-ink sm:text-4xl"
          >
            Have something worth explaining?
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            Registration is open to anyone with a college email address. Write your first draft
            today — club reviewers will help you get it ready.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link to="/register" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Create an account
            </Link>
            <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              Explore articles
            </Link>
          </div>
        </div>
      </section>
    </Reveal>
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
        <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <ArticleTileSkeleton />
          <div className="grid gap-4">
            <Skeleton className="h-full min-h-40 rounded-xl" />
            <Skeleton className="h-full min-h-40 rounded-xl" />
          </div>
        </div>
      </div>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_19rem]">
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
