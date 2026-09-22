import { useEffect, useState } from 'react';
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
import { Icon } from '../components/ui/Icon';
import { ArticleFeedSkeleton, Skeleton } from '../components/ui/Skeleton';
import { Tabs } from '../components/ui/Tabs';
import { ArticleCard } from '../features/articles/ArticleCard';
import { useAuth } from '../features/auth/useAuth';
import { safeExternalUrl } from '../utils/safeUrl';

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
      <div className="mx-auto max-w-3xl space-y-8" aria-busy="true">
        <span className="sr-only" role="status">
          Loading profile…
        </span>
        <div className="flex gap-4">
          <Skeleton className="h-16 w-16 rounded-full" />
          <div className="flex-1 space-y-2.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3.5 w-64" />
          </div>
        </div>
        <ArticleFeedSkeleton rows={2} />
      </div>
    );
  }

  if (state.status === 'missing') {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState
          icon="user"
          title="Profile not found"
          description="No CCC member uses that username. It may have been changed — old profile links redirect automatically, so this one was probably never in use."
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
      <div className="mx-auto max-w-3xl">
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

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex gap-4">
            <Avatar name={profile.fullName} src={profile.profilePhoto} size="lg" />

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                  {profile.fullName}
                </h1>
                {isFormerMember && <Badge tone="neutral">Former member</Badge>}
              </div>

              <p className="text-sm text-muted">@{profile.username}</p>

              <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <li className="flex items-center gap-1.5">
                  <Icon name="user" className="h-3.5 w-3.5" />
                  {role === 'TEACHER' ? 'Teacher' : 'Student'}
                </li>
                <li className="flex items-center gap-1.5">
                  <Icon name="layers" className="h-3.5 w-3.5" />
                  {profile.department}
                </li>
                {profile.year !== null && (
                  <li className="flex items-center gap-1.5">
                    <Icon name="calendar" className="h-3.5 w-3.5" />
                    Year {profile.year}
                  </li>
                )}
              </ul>
            </div>
          </div>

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

        {profile.bio && (
          <p className="max-w-2xl text-sm leading-relaxed whitespace-pre-line text-muted">
            {profile.bio}
          </p>
        )}

        {socialEntries.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {socialEntries.map(([label, url]) => (
              <li key={label}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-ink"
                >
                  <Icon name="externalLink" className="h-3 w-3" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}

        {isFormerMember && (
          <Alert tone="info">
            This account has been archived. Published articles remain available under their original
            author.
          </Alert>
        )}
      </header>

      <div className="space-y-5 border-t border-line pt-6">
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
          <h2 className="font-serif text-lg font-semibold text-ink">
            Published articles
            {articleTotal > 0 && (
              <span className="ml-2 text-sm font-normal text-muted tabular-nums">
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
                    ? 'Articles appear here once the committee reviews and publishes them.'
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
              <div>
                {articles.map((article) => (
                  <ArticleCard key={article.id} article={article} />
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'reposts' && (
          <section aria-label="Reposted articles">
            {reposts.map((article) => (
              <ArticleCard key={`repost-${article.id}`} article={article} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
