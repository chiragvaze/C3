import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../features/articles/article.api';
import * as discoveryApi from '../features/discovery/discovery.api';
import { ArticleCard } from '../features/articles/ArticleCard';
import { ArticleRow } from '../features/articles/ArticleRow';
import { useAuth } from '../features/auth/useAuth';
import type { Category, PublicArticleSummary } from '../features/articles/article.types';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon, type IconName } from '../components/ui/Icon';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { ArticleFeedSkeleton, Skeleton, SkeletonText } from '../components/ui/Skeleton';

/**
 * The landing page and the signed-in home (docs/UI-UX.md §3, §4, docs/PRD.md §9, §10).
 *
 * One route serves both: an anonymous visitor gets the introduction to CCC and
 * the work on offer; a signed-in reader gets straight to the content with
 * their own entry points. The section order is the documented one — Featured,
 * Trending, Latest, Categories.
 *
 * Everything here is public data. The health panel that used to live on this
 * page is now a banner in the shell, shown only when the API is unreachable.
 */

const LATEST_LIMIT = 6;
const SIDE_LIMIT = 5;

interface HomeData {
  featured: PublicArticleSummary[];
  trending: PublicArticleSummary[];
  latest: PublicArticleSummary[];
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
          data: { featured, trending, latest: latest.articles, categories },
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: 'Could not load the latest articles. The shell above will retry the connection.',
        });
      });

    return () => {
      controller.abort();
    };
  }, []);

  const signedIn = authStatus === 'authenticated' && user !== null;

  return (
    <div className="space-y-12 sm:space-y-16">
      {signedIn ? (
        <SignedInWelcome
          name={user.profile.fullName}
          username={user.profile.username}
          photo={user.profile.profilePhoto}
        />
      ) : (
        <Hero />
      )}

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

      {state.status === 'ready' && (
        <>
          {state.data.featured.length > 0 && <FeaturedSection articles={state.data.featured} />}

          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
            <section aria-labelledby="latest-heading" className="min-w-0">
              <SectionHeading
                id="latest-heading"
                title="Latest"
                description="Newly published across the college."
                to="/articles"
                linkLabel="All articles"
              />

              {state.data.latest.length === 0 ? (
                <EmptyState
                  icon="bookOpen"
                  title="No articles published yet"
                  description="The committee publishes work here once it has been reviewed. Check back soon — or write the first one."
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
                <div>
                  {state.data.latest.map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              )}
            </section>

            <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
              <section aria-labelledby="trending-heading">
                <SectionHeading
                  id="trending-heading"
                  title="Trending"
                  to="/trending"
                  linkLabel="See all"
                  compact
                />

                {state.data.trending.length === 0 ? (
                  <p className="py-3 text-sm text-muted">
                    Nothing is trending yet. Trending follows reading and engagement over the last
                    two weeks.
                  </p>
                ) : (
                  <ul>
                    {state.data.trending.map((article, index) => (
                      <ArticleRow key={article.id} article={article} rank={index + 1} />
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="categories-heading">
                <SectionHeading
                  id="categories-heading"
                  title="Categories"
                  to="/categories"
                  linkLabel="Browse"
                  compact
                />

                {state.data.categories.length === 0 ? (
                  <p className="py-3 text-sm text-muted">Categories appear once they are set up.</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5 pt-1">
                    {state.data.categories.slice(0, 10).map((category) => (
                      <li key={category.id}>
                        <Link
                          to={`/categories/${encodeURIComponent(category.slug)}`}
                          className="inline-flex rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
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

      {!signedIn && <HowItWorks />}
    </div>
  );
}

/** The anonymous visitor's first impression (docs/PRD.md §9). */
function Hero() {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.1fr_0.9fr] lg:p-12">
        <div className="space-y-6">
          <Badge tone="accent">Core Coding Committee</Badge>

          <div className="space-y-4">
            <h1 className="font-serif text-3xl leading-[1.1] font-semibold tracking-tight text-balance text-ink sm:text-4xl lg:text-5xl">
              The college's writing, reviewed and published in one place.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted">
              Students and faculty write, the committee reviews, and the best work is published for
              everyone to read — no account needed.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link to="/articles" className={buttonClass({ variant: 'primary', size: 'lg' })}>
              Start reading
            </Link>
            <Link to="/register" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              Write for CCC
            </Link>
          </div>

          <p className="text-sm text-faint">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        </div>

        {/* A quiet illustration of the workflow rather than stock decoration:
            it explains the product while filling the space. */}
        <div className="hidden rounded-xl border border-line bg-canvas p-6 lg:block">
          <p className="text-xs font-medium tracking-wide text-faint uppercase">
            How an article gets here
          </p>
          <ol className="mt-4 space-y-4">
            {[
              {
                icon: 'pen' as IconName,
                label: 'Written',
                detail: 'A student or teacher drafts it.',
              },
              {
                icon: 'check' as IconName,
                label: 'Reviewed',
                detail: 'A committee reviewer reads and responds.',
              },
              {
                icon: 'send' as IconName,
                label: 'Published',
                detail: 'An admin publishes it to the archive.',
              },
            ].map((step, index, steps) => (
              <li key={step.label} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent">
                    <Icon name={step.icon} className="h-4 w-4" />
                  </span>
                  {index < steps.length - 1 && <span className="mt-1 h-6 w-px bg-line" />}
                </div>
                <div className="pt-1">
                  <p className="text-sm font-medium text-ink">{step.label}</p>
                  <p className="text-xs text-muted">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function SignedInWelcome({
  name,
  username,
  photo,
}: {
  name: string;
  username: string;
  photo: string | null;
}) {
  const firstName = name.split(' ')[0] ?? name;

  return (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <Avatar name={name} src={photo} size="lg" />
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Welcome back, {firstName}
          </h1>
          <p className="truncate text-sm text-muted">
            Signed in as{' '}
            <Link to={`/u/${encodeURIComponent(username)}`} className="hover:text-ink">
              @{username}
            </Link>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link to="/feed" className={buttonClass({ variant: 'secondary', size: 'md' })}>
          <Icon name="home" className="h-4 w-4" />
          My feed
        </Link>
        <Link to="/write" className={buttonClass({ variant: 'primary', size: 'md' })}>
          <Icon name="pen" className="h-4 w-4" />
          Write
        </Link>
      </div>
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
        title="Featured"
        description="Chosen by the committee."
        to="/featured"
        linkLabel="All featured"
      />

      <div className="grid gap-4 md:grid-cols-2">
        <FeaturedLead article={lead} />

        {rest.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1">
            {rest.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${encodeURIComponent(article.slug)}`}
                className="group flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-subtle/50"
              >
                <div className="space-y-2">
                  {article.category && (
                    <p className="text-xs font-medium text-accent">{article.category.name}</p>
                  )}
                  <h3 className="font-serif text-base leading-snug font-semibold text-ink transition-colors group-hover:text-accent">
                    {article.title}
                  </h3>
                </div>
                {article.author && (
                  <p className="flex items-center gap-2 text-xs text-muted">
                    <Avatar
                      name={article.author.fullName}
                      src={article.author.profilePhoto}
                      size="xs"
                    />
                    {article.author.fullName}
                  </p>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function FeaturedLead({ article }: { article: PublicArticleSummary }) {
  return (
    <Link
      to={`/articles/${encodeURIComponent(article.slug)}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition-colors hover:border-line-strong"
    >
      {article.previewImageUrl ? (
        <img
          src={article.previewImageUrl}
          alt=""
          className="h-48 w-full object-cover sm:h-56"
          loading="lazy"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-28 items-center justify-center bg-accent-soft/60 sm:h-32"
        >
          <Icon name="star" className="h-8 w-8 text-accent/50" />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge tone="highlight" icon="star">
            Featured
          </Badge>
          {article.category && <span>{article.category.name}</span>}
        </div>

        <h3 className="font-serif text-xl leading-snug font-semibold text-balance text-ink transition-colors group-hover:text-accent sm:text-2xl">
          {article.title}
        </h3>

        {article.excerpt && (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted">{article.excerpt}</p>
        )}

        {article.author && (
          <p className="mt-auto flex items-center gap-2 pt-1 text-xs text-muted">
            <Avatar name={article.author.fullName} src={article.author.profilePhoto} size="xs" />
            {article.author.fullName}
          </p>
        )}
      </div>
    </Link>
  );
}

function SectionHeading({
  id,
  title,
  description,
  to,
  linkLabel,
  compact = false,
}: {
  id: string;
  title: string;
  description?: string;
  to: string;
  linkLabel: string;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex items-end justify-between gap-4 border-b border-line ${compact ? 'pb-2' : 'mb-5 pb-3'}`}
    >
      <div className="space-y-0.5">
        <h2
          id={id}
          className={`font-serif font-semibold tracking-tight text-ink ${compact ? 'text-base' : 'text-xl'}`}
        >
          {title}
        </h2>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>

      <Link
        to={to}
        className="group flex shrink-0 items-center gap-1 pb-0.5 text-xs font-medium text-muted transition-colors hover:text-accent"
      >
        {linkLabel}
        <Icon
          name="arrowRight"
          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}

/** The documented "How the publication process works" section (docs/PRD.md §9). */
function HowItWorks() {
  const steps = [
    {
      icon: 'pen' as IconName,
      title: 'Write and submit',
      body: 'Draft in the editor, add a category and tags, then submit when it is ready. Drafts autosave.',
    },
    {
      icon: 'check' as IconName,
      title: 'Committee review',
      body: 'A reviewer claims your article and responds with inline notes, a decision, and room to revise.',
    },
    {
      icon: 'bookOpen' as IconName,
      title: 'Published to the archive',
      body: 'Approved work is published — immediately or on a schedule — and stays part of the college archive.',
    },
  ];

  return (
    <section aria-labelledby="how-it-works" className="space-y-6 border-t border-line pt-10">
      <div className="max-w-2xl space-y-2">
        <h2 id="how-it-works" className="font-serif text-2xl font-semibold tracking-tight text-ink">
          How publishing works
        </h2>
        <p className="text-sm text-muted">
          CCC is an editorial platform, not a blog host. Every published article has been through
          the same review process.
        </p>
      </div>

      <ol className="grid gap-4 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Icon name={step.icon} className="h-4 w-4" />
              </span>
              <span className="text-xs font-medium text-faint tabular-nums">Step {index + 1}</span>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-ink">{step.title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted">{step.body}</p>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-subtle/50 p-5">
        <p className="min-w-0 flex-1 text-sm text-muted">
          Registration is open to anyone with a college email address.
        </p>
        <Link to="/register" className={buttonClass({ variant: 'primary', size: 'md' })}>
          Create an account
        </Link>
      </div>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
      <div className="space-y-4">
        <Skeleton className="h-6 w-32" />
        <ArticleFeedSkeleton rows={3} />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-5 w-24" />
        <SkeletonText lines={4} />
      </div>
    </div>
  );
}
