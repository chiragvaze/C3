import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import * as profileApi from '../features/profile/profile.api';
import type { ProfileLookup } from '../features/profile/profile.types';
import { ApiRequestError } from '../services/apiClient';
import { Alert } from '../components/ui/Alert';
import { StatusPill } from '../components/ui/StatusPill';
import { ArticleCard } from '../features/articles/ArticleCard';
import { useAuth } from '../features/auth/useAuth';

type LoadState =
  | { status: 'loading' }
  | { status: 'loaded'; lookup: ProfileLookup }
  | { status: 'missing' }
  | { status: 'error'; message: string };

/**
 * Public profile at `/u/:username` (docs/PRD.md §29).
 *
 * Readable without signing in. Email is never part of the payload, so it
 * cannot be shown here even by accident.
 */
export function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user: currentUser } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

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
  }, [username]);

  if (state.status === 'loading') {
    return (
      <p className="text-sm text-slate-500" role="status">
        Loading profile…
      </p>
    );
  }

  if (state.status === 'missing') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Profile not found</h1>
        <p className="text-slate-600">No CCC member uses that username.</p>
        <Link to="/" className="text-sm underline hover:text-slate-900">
          Back to home
        </Link>
      </div>
    );
  }

  if (state.status === 'error') {
    return <Alert tone="error">{state.message}</Alert>;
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
  const socialEntries = Object.entries(profile.socialLinks);

  return (
    <article className="max-w-2xl space-y-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{profile.fullName}</h1>
          {isFormerMember && <StatusPill tone="neutral">Former member</StatusPill>}
        </div>

        <p className="text-slate-500">@{profile.username}</p>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
          <span>{role === 'TEACHER' ? 'Teacher' : 'Student'}</span>
          <span>{profile.department}</span>
          {profile.year !== null && <span>Year {profile.year}</span>}
        </div>

        {isOwnProfile && (
          <Link
            to="/settings/profile"
            className="inline-block rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Edit profile
          </Link>
        )}
      </header>

      {isFormerMember && (
        <Alert tone="info">
          This account has been archived. Published articles remain available under their original
          author.
        </Alert>
      )}

      {profile.bio && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">About</h2>
          <p className="whitespace-pre-line text-slate-700">{profile.bio}</p>
        </section>
      )}

      {socialEntries.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">Links</h2>
          <ul className="space-y-1 text-sm">
            {socialEntries.map(([label, url]) => (
              <li key={label}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="underline hover:text-slate-900"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">
          Published articles
          {articles.length > 0 && (
            <span className="ml-2 font-normal text-slate-500">({articleTotal})</span>
          )}
        </h2>

        {articles.length === 0 ? (
          <p className="text-sm text-slate-500">
            {isFormerMember
              ? 'This former member has no published articles.'
              : 'This author has not published anything yet.'}
          </p>
        ) : (
          <div>
            {articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        )}
      </section>

      {/* Reposts reference the original articles and keep their authors'
          attribution (docs/PRD.md §23.2). */}
      {reposts.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Reposts
            <span className="ml-2 font-normal text-slate-500">({repostTotal})</span>
          </h2>
          <div>
            {reposts.map((article) => (
              <ArticleCard key={`repost-${article.id}`} article={article} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
