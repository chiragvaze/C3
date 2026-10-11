import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as analyticsApi from '../../features/analytics/analytics.api';
import * as discoveryApi from '../../features/discovery/discovery.api';
import * as categoryFollowApi from '../../features/categories/categoryFollow.api';
import type { AuthUser } from '../../features/auth/auth.types';
import type { ArticleSummary, PublicArticleSummary } from '../../features/articles/article.types';
import type { AnalyticsTotals } from '../../features/analytics/analytics.types';
import { openArticleLabel, statusLabel, statusTone } from '../../features/articles/articleStatus';
import { ArticleTile } from '../../features/articles/ArticleTile';
import { StatCard } from '../../features/analytics/StatCard';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Icon, type IconName } from '../../components/ui/Icon';
import { Reveal } from '../../components/ui/Reveal';
import { Skeleton, StatGridSkeleton } from '../../components/ui/Skeleton';
import { buttonClass } from '../../components/ui/buttonStyles';
import { isAdminRole, isReviewerRole, profilePath } from '../../layouts/navigation';
import { SectionHeading } from './SectionHeading';
import { ContinueReading } from './ContinueReading';
import { InterestsOnboarding } from './InterestsOnboarding';

/**
 * The signed-in reader's overview at the top of the home page
 * (docs/UI-UX.md §4, §9 — "Overview").
 *
 * Everything here is the reader's own data from existing endpoints: their
 * articles (`GET /me/articles`), their private readership totals
 * (`GET /me/analytics` — views are visible only to the owner, docs/PRD.md §28)
 * and their rule-based feed (`GET /me/feed`). Each request degrades on its own,
 * so one failing never blanks the page.
 */

const IN_REVIEW = new Set(['SUBMITTED', 'UNDER_REVIEW', 'RESUBMITTED']);
const NEEDS_ATTENTION = new Set(['DRAFT', 'CHANGES_REQUESTED']);

interface Overview {
  mine: { articles: ArticleSummary[]; total: number } | null;
  totals: AnalyticsTotals | null;
  feed: PublicArticleSummary[];
  /**
   * How many categories the reader follows. With none, the server's feed is
   * simply Latest (Phase 9 decision BD-7), and the section says so.
   */
  following: number;
}

function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeDashboard({ user }: { user: AuthUser }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [now] = useState(() => new Date());
  // Bumped after onboarding follows topics, so the feed reflects them at once.
  const [feedToken, setFeedToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      articleApi
        .fetchMyArticles(undefined, controller.signal)
        .then((result) => ({ articles: result.articles, total: result.total }))
        .catch(() => null),
      analyticsApi
        .fetchOwnAnalytics({ limit: 1 }, controller.signal)
        .then((result) => result.totals)
        .catch(() => null),
      discoveryApi
        .fetchFeed({ limit: 3 }, controller.signal)
        .then((result) => result.articles)
        .catch(() => []),
      categoryFollowApi
        .fetchFollowedCategories(controller.signal)
        .then((result) => result.categories.length)
        .catch(() => 0),
    ])
      .then(([mine, totals, feed, following]) => {
        if (controller.signal.aborted) return;
        setOverview({ mine, totals, feed, following });
      })
      .catch(() => {
        // Each request already degrades to empty above.
      });

    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (feedToken === 0) return;
    const controller = new AbortController();
    discoveryApi
      .fetchFeed({ limit: 3 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setOverview((current) =>
          current
            ? { ...current, feed: result.articles, following: Math.max(1, current.following) }
            : current,
        );
      })
      .catch(() => {
        // The previous feed stays on screen.
      });
    return () => {
      controller.abort();
    };
  }, [feedToken]);

  const firstName = user.profile.fullName.split(' ')[0] ?? user.profile.fullName;

  const actions: Array<{ to: string; label: string; icon: IconName }> = [
    { to: '/dashboard/articles', label: 'My articles', icon: 'fileText' },
    { to: '/saved', label: 'Saved', icon: 'bookmark' },
    { to: '/feed', label: 'My feed', icon: 'home' },
    { to: '/dashboard/analytics', label: 'Analytics', icon: 'barChart' },
    ...(isReviewerRole(user.role)
      ? [{ to: '/reviews', label: 'Review queue', icon: 'check' as IconName }]
      : []),
    ...(isAdminRole(user.role)
      ? [{ to: '/admin/publishing', label: 'Publishing', icon: 'send' as IconName }]
      : []),
  ];

  const mine = overview?.mine ?? null;
  // Status counts are only exact when the list holds every article.
  const complete = mine !== null && mine.articles.length >= mine.total;
  const inReview = mine?.articles.filter((article) => IN_REVIEW.has(article.status)).length ?? 0;
  const drafts = mine?.articles.filter((article) => article.status === 'DRAFT').length ?? 0;
  const attention = (mine?.articles ?? [])
    .filter((article) => NEEDS_ATTENTION.has(article.status))
    .slice(0, 3);

  return (
    <div className="space-y-12">
      <section
        aria-labelledby="welcome-heading"
        className="gradient-border relative overflow-hidden rounded-2xl bg-surface/70 p-5 shadow-card sm:p-8"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-accent/15 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-4">
            <Link to={profilePath(user.profile.username)} className="shrink-0 rounded-full">
              <Avatar
                name={user.profile.fullName}
                src={user.profile.profilePhoto}
                size="lg"
                className="ring-4 ring-surface"
              />
            </Link>
            <div className="min-w-0 space-y-1">
              <p className="font-mono text-[0.6875rem] tracking-[0.14em] text-faint uppercase">
                {now.toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
              <h1
                id="welcome-heading"
                className="text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl"
              >
                {greeting(now)}, {firstName}
              </h1>
              <p className="truncate text-sm text-muted">
                @{user.profile.username} · {user.profile.department}
              </p>
            </div>
          </div>

          <Link to="/write" className={buttonClass({ variant: 'primary', size: 'lg' })}>
            <Icon name="pen" className="h-4 w-4" />
            Write an article
          </Link>
        </div>

        <nav
          aria-label="Quick actions"
          className="no-scrollbar relative -mx-5 mt-6 overflow-x-auto px-5 sm:mx-0 sm:px-0"
        >
          <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
            {actions.map((action) => (
              <li key={action.to}>
                <Link
                  to={action.to}
                  className={buttonClass({ variant: 'secondary', size: 'sm', className: 'group' })}
                >
                  <Icon
                    name={action.icon}
                    className="h-3.5 w-3.5 text-faint transition-colors group-hover:text-accent"
                  />
                  {action.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      <InterestsOnboarding
        userId={user.id}
        onFollowed={() => {
          setFeedToken((token) => token + 1);
        }}
      />

      <section aria-labelledby="overview-heading">
        <SectionHeading
          id="overview-heading"
          eyebrow="Your activity"
          title="Your writing"
          to="/dashboard/analytics"
          linkLabel="Full analytics"
        />

        {overview === null ? (
          <StatGridSkeleton cards={4} />
        ) : (
          // A sideways-scrolling strip on phones, a grid from `sm`.
          <dl className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4 [&>*]:w-[70%] [&>*]:shrink-0 [&>*]:snap-start sm:[&>*]:w-auto">
            <StatCard
              label="Published"
              value={overview.totals?.publishedArticles ?? 0}
              icon="send"
            />
            {complete ? (
              <>
                <StatCard label="In review" value={inReview} icon="check" />
                <StatCard label="Drafts" value={drafts} icon="pen" />
              </>
            ) : (
              <>
                <StatCard label="All articles" value={mine?.total ?? 0} icon="fileText" />
                <StatCard label="Likes" value={overview.totals?.totalLikes ?? 0} icon="heart" />
              </>
            )}
            <StatCard
              label="Views"
              value={overview.totals?.totalViews ?? 0}
              icon="eye"
              hint="Only you can see this"
            />
          </dl>
        )}
      </section>

      {overview !== null && attention.length > 0 && (
        <section aria-labelledby="attention-heading">
          <SectionHeading
            id="attention-heading"
            eyebrow="Pick up where you left off"
            title="Continue writing"
            to="/dashboard/articles"
            linkLabel="All my articles"
          />
          <ul className="grid gap-3 md:grid-cols-3">
            {attention.map((article, index) => (
              <Reveal as="li" key={article.id} delay={index * 60}>
                <Link
                  to={`/write/${article.id}`}
                  className="group flex h-full flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-card transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-raised"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={statusTone(article.status)} dot>
                      {statusLabel(article.status)}
                    </Badge>
                    <span className="font-mono text-[0.6875rem] text-faint">
                      {new Date(article.updatedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                  <p className="line-clamp-2 font-semibold tracking-tight text-ink transition-colors group-hover:text-accent">
                    {article.title.trim() === '' ? 'Untitled draft' : article.title}
                  </p>
                  <p className="mt-auto flex items-center gap-1 text-xs font-medium text-muted">
                    {openArticleLabel(article.status)}
                    <Icon
                      name="arrowRight"
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    />
                  </p>
                </Link>
              </Reveal>
            ))}
          </ul>
        </section>
      )}

      <ContinueReading userId={user.id} />

      {overview === null ? (
        <div className="space-y-4">
          <Skeleton className="h-7 w-40" />
          <div className="grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-56 rounded-xl" />
            ))}
          </div>
        </div>
      ) : (
        overview.feed.length > 0 && (
          <section aria-labelledby="for-you-heading">
            <SectionHeading
              id="for-you-heading"
              eyebrow={
                overview.following > 0 ? 'Recommended for you' : 'Latest on Core Coding Club'
              }
              title={overview.following > 0 ? 'From the topics you follow' : 'Freshly published'}
              to="/feed"
              linkLabel="Open my feed"
            />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {overview.feed.map((article, index) => (
                <Reveal key={article.id} delay={index * 70}>
                  <ArticleTile article={article} />
                </Reveal>
              ))}
            </div>
          </section>
        )
      )}
    </div>
  );
}
