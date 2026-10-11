import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import * as profileApi from '../features/profile/profile.api';
import type { ProfileLookup } from '../features/profile/profile.types';
import { ApiRequestError } from '../services/apiClient';
import { Alert } from '../components/ui/Alert';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { buttonClass } from '../components/ui/buttonStyles';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { Icon, type IconName } from '../components/ui/Icon';
import { Reveal } from '../components/ui/Reveal';
import { ArticleFeedSkeleton, Skeleton } from '../components/ui/Skeleton';
import { Tabs } from '../components/ui/Tabs';
import { AnimatedNumber } from '../components/ui/AnimatedNumber';
import { ArticleCover } from '../features/articles/ArticleCover';
import { ArticleCard } from '../features/articles/ArticleCard';
import { useAuth } from '../features/auth/useAuth';
import { safeExternalUrl } from '../utils/safeUrl';
import { ContributionGraph } from '../features/profile/ContributionGraph';
import { topicsOf } from '../features/profile/contributions';

type LoadState =
  | { status: 'loading' }
  | { status: 'loaded'; lookup: ProfileLookup }
  | { status: 'missing' }
  | { status: 'error'; message: string };

type ProfileTab = 'articles' | 'reposts';

/**
 * Public profile at `/u/:username` (docs/PRD.md §29, docs/UI-UX.md §10).
 *
 * Readable without signing in. Email is never part of the payload, so it
 * cannot be shown here even by accident — the identity block carries name,
 * username, department and year, and nothing private.
 */
export function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user: currentUser } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [tab, setTab] = useState<ProfileTab>('articles');
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!username) return;

    const controller = new AbortController();

    profileApi
      .fetchPublicProfile(username, controller.signal)
      .then((lookup) => {
        if (controller.signal.aborted) return;
        setState({ status: 'loaded', lookup });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiRequestError && error.code === 'NOT_FOUND') {
          setState({ status: 'missing' });
          return;
        }
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load this profile.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [username, reloadToken]);

  if (state.status === 'loading') {
    return (
      <div className="mx-auto max-w-4xl space-y-10" aria-busy="true">
        <span className="sr-only" role="status">
          Loading profile…
        </span>
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <Skeleton className="h-32 w-full rounded-none sm:h-40" />
          <div className="space-y-3 px-5 pb-6 sm:px-8">
            <Skeleton className="-mt-12 h-24 w-24 rounded-full ring-4 ring-surface sm:h-28 sm:w-28" />
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
        </div>
        <ArticleFeedSkeleton rows={2} />
      </div>
    );
  }

  if (state.status === 'missing') {
    return (
      <div className="mx-auto max-w-4xl">
        <EmptyState
          icon="user"
          title="Profile not found"
          description="No Core Coding Club member uses that username. It may have been changed — old profile links redirect automatically, so this one was probably never in use."
          action={
            <Link to="/explore" className={buttonClass({ variant: 'primary', size: 'sm' })}>
              Search for people
            </Link>
          }
        />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="mx-auto max-w-4xl">
        <ErrorState
          title="Could not load this profile"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      </div>
    );
  }

  const { lookup } = state;

  // The profile was reached through a previous username: move to the canonical
  // URL. The path is rebuilt from the server-supplied username, never from a
  // caller-supplied URL, so this cannot become an open redirect.
  if (lookup.isRedirect) {
    return <Navigate to={`/u/${encodeURIComponent(lookup.canonicalUsername)}`} replace />;
  }

  const { profile, isFormerMember, role } = lookup.user;
  const { articles, articleTotal, reposts, repostTotal } = lookup;
  const isOwnProfile = currentUser?.profile.username === profile.username;
  // Re-checked at the point of rendering rather than trusted from the API:
  // an entry whose URL is not http(s) is dropped, not rendered as a link.
  const socialEntries = Object.entries(profile.socialLinks)
    .map(([label, url]) => [label, safeExternalUrl(url)] as const)
    .filter((entry): entry is readonly [string, string] => entry[1] !== undefined);

  // Sums over the listed articles are only the author's real totals when the
  // list is the whole archive; otherwise they are not shown at all.
  const complete = articles.length >= articleTotal;
  const likesReceived = articles.reduce((sum, article) => sum + article.engagement.likeCount, 0);
  const commentsReceived = articles.reduce(
    (sum, article) => sum + article.engagement.commentCount,
    0,
  );
  const { categories: topCategories, tags: topTags } = topicsOf(articles);
  const roleLabel = role === 'TEACHER' ? 'Teacher' : 'Student';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="animate-rise overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        {/* A cover band personalised from the username: the same person
            always gets the same hues, nobody else's choice is involved. */}
        <ArticleCover seed={profile.username} className="h-28 sm:h-36" />

        <div className="relative px-5 pb-6 sm:px-8 sm:pb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Avatar
              name={profile.fullName}
              src={profile.profilePhoto}
              size="xl"
              className="-mt-12 shadow-raised ring-4 ring-surface sm:-mt-14"
            />

            {isOwnProfile && (
              <Link
                to="/settings/profile"
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
              >
                <Icon name="edit" className="h-3.5 w-3.5" />
                Edit profile
              </Link>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
                  {profile.fullName}
                </h1>
                <Badge tone={role === 'TEACHER' ? 'accent' : 'neutral'}>{roleLabel}</Badge>
                {isFormerMember && <Badge tone="neutral">Former member</Badge>}
              </div>
              <p className="font-mono text-sm text-muted">
                @{profile.username}
                <span className="text-faint">
                  {' '}
                  · {profile.department}
                  {profile.year !== null ? ` · Year ${String(profile.year)}` : ''}
                </span>
              </p>
            </div>

            {profile.bio && (
              <p className="max-w-2xl text-[0.9375rem] leading-relaxed whitespace-pre-line text-ink/85">
                {profile.bio}
              </p>
            )}
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
            <ProfileStat label="Published" value={articleTotal} />
            <ProfileStat label="Reposts" value={repostTotal} />
            {complete ? (
              <>
                <ProfileStat label="Likes received" value={likesReceived} />
                <ProfileStat label="Comments received" value={commentsReceived} />
              </>
            ) : (
              <>
                <ProfileStat label="Topics" value={topCategories.length} />
                <ProfileStat label="Tags used" value={topTags.length} />
              </>
            )}
          </dl>

          {isFormerMember && (
            <div className="mt-5">
              <Alert tone="info">
                This account has been archived. Published articles remain available under their
                original author.
              </Alert>
            </div>
          )}
        </div>
      </header>

      <Reveal>
        <section
          aria-labelledby="contributions-heading"
          className="rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
        >
          <SectionLabel id="contributions-heading" icon="activity">
            Contributions
          </SectionLabel>
          <ContributionGraph
            publishedAt={articles.map((article) => article.publishedAt)}
            total={articleTotal}
          />
        </section>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-5">
          {/* Reposts reference the original articles and keep their authors'
              attribution (docs/PRD.md §23.2), so they get their own tab rather
              than being mixed into this author's own work. */}
          {reposts.length > 0 ? (
            <Tabs
              label="Profile sections"
              value={tab}
              onChange={setTab}
              items={[
                { value: 'articles', label: 'Articles', count: articleTotal },
                { value: 'reposts', label: 'Reposts', count: repostTotal },
              ]}
            />
          ) : (
            <h2 className="flex items-baseline gap-2 text-lg font-semibold tracking-tight text-ink">
              Articles
              {articleTotal > 0 && (
                <span className="font-mono text-sm font-normal text-faint tabular-nums">
                  {articleTotal}
                </span>
              )}
            </h2>
          )}

          {tab === 'articles' && (
            <section aria-label="Published articles">
              {articles.length === 0 ? (
                <EmptyState
                  icon="bookOpen"
                  size="compact"
                  title={
                    isFormerMember
                      ? 'No published articles'
                      : isOwnProfile
                        ? 'You have not published anything yet'
                        : 'Nothing published yet'
                  }
                  description={
                    isOwnProfile
                      ? 'Articles appear here once they have been reviewed and published.'
                      : 'This author has no published work in the archive yet.'
                  }
                  {...(isOwnProfile
                    ? {
                        action: (
                          <Link
                            to="/write"
                            className={buttonClass({ variant: 'primary', size: 'sm' })}
                          >
                            Write an article
                          </Link>
                        ),
                      }
                    : {})}
                />
              ) : (
                <div className="divide-y divide-line">
                  {articles.map((article) => (
                    <ArticleCard key={article.id} article={article} />
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'reposts' && (
            <section aria-label="Reposted articles" className="divide-y divide-line">
              {reposts.map((article) => (
                <ArticleCard key={`repost-${article.id}`} article={article} />
              ))}
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <ProfilePanel id="about-heading" title="About" icon="user">
            <dl className="space-y-2.5 text-sm">
              <ProfileFact label="Role">{roleLabel}</ProfileFact>
              <ProfileFact label="Department">{profile.department}</ProfileFact>
              {profile.year !== null && <ProfileFact label="Year">{profile.year}</ProfileFact>}
              <ProfileFact label="Status">
                {isFormerMember ? 'Former member' : 'Active member'}
              </ProfileFact>
            </dl>
            {socialEntries.length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-line pt-3">
                {socialEntries.map(([label, url]) => (
                  <li key={label}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="group -mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-subtle hover:text-ink pointer-coarse:py-2.5"
                    >
                      <span className="truncate">{label}</span>
                      <Icon
                        name="arrowUpRight"
                        className="h-3.5 w-3.5 shrink-0 text-faint transition-transform group-hover:translate-x-px group-hover:-translate-y-px"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </ProfilePanel>

          {(topCategories.length > 0 || topTags.length > 0) && (
            <ProfilePanel id="expertise-heading" title="Writes about" icon="layers">
              {topCategories.length > 0 && (
                <ul className="space-y-2.5">
                  {topCategories.slice(0, 4).map((category) => (
                    <li key={category.slug}>
                      <Link
                        to={`/categories/${encodeURIComponent(category.slug)}`}
                        className="group block space-y-1"
                      >
                        <span className="flex items-center justify-between text-sm">
                          <span className="text-ink transition-colors group-hover:text-accent">
                            {category.name}
                          </span>
                          <span className="font-mono text-xs text-faint tabular-nums">
                            {category.count}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="block h-1 overflow-hidden rounded-full bg-subtle"
                        >
                          <span
                            className="block h-full origin-left rounded-full bg-linear-to-r from-accent to-signal"
                            style={{
                              transform: `scaleX(${String(category.count / (topCategories[0]?.count ?? 1))})`,
                            }}
                          />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {topTags.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                  {topTags.slice(0, 10).map((tag) => (
                    <li key={tag.slug}>
                      <Link
                        to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                        className="inline-flex rounded-md border border-line bg-subtle/50 px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted transition-colors hover:border-accent/40 hover:text-ink pointer-coarse:py-1.5"
                      >
                        #{tag.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </ProfilePanel>
          )}

          {articles.length > 0 && (
            <ProfilePanel id="activity-heading" title="Activity" icon="clock">
              <ol className="relative space-y-4 border-l border-line pl-4">
                {articles.slice(0, 5).map((article) => (
                  <li key={`activity-${article.id}`} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 -left-[1.3rem] h-2 w-2 rounded-full border-2 border-surface bg-accent"
                    />
                    {article.publishedAt && (
                      <time
                        dateTime={article.publishedAt}
                        className="block font-mono text-[0.625rem] tracking-[0.08em] text-faint uppercase"
                      >
                        {new Date(article.publishedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </time>
                    )}
                    <p className="text-sm text-muted">
                      Published{' '}
                      <Link
                        to={`/articles/${encodeURIComponent(article.slug)}`}
                        className="font-medium text-ink transition-colors hover:text-accent"
                      >
                        {article.title}
                      </Link>
                    </p>
                  </li>
                ))}
              </ol>
            </ProfilePanel>
          )}
        </aside>
      </div>
    </div>
  );
}

function ProfileStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse gap-0.5 bg-surface px-4 py-3">
      <dt className="text-xs text-faint">{label}</dt>
      <dd className="text-xl font-semibold tracking-tight text-ink tabular-nums">
        <AnimatedNumber value={value} />
      </dd>
    </div>
  );
}

function SectionLabel({ id, icon, children }: { id: string; icon: IconName; children: string }) {
  return (
    <h2
      id={id}
      className="mb-4 flex items-center gap-2 font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-faint uppercase"
    >
      <Icon name={icon} className="h-3.5 w-3.5 text-accent" />
      {children}
    </h2>
  );
}

function ProfilePanel({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-xl border border-line bg-surface p-4 shadow-card"
    >
      <SectionLabel id={id} icon={icon}>
        {title}
      </SectionLabel>
      {children}
    </section>
  );
}

function ProfileFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-faint">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}
