import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';

/**
 * Application shell: header, main content region, footer.
 *
 * Navigation shows only what the current phase provides. The documented items
 * (Explore, Trending, Saved, Dashboard, ...) are added by the phases that
 * build those pages.
 */
export function MainLayout() {
  const { status, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      void navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link
            to="/"
            className="text-lg font-semibold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-900"
          >
            CCC
          </Link>

          <nav aria-label="Account" className="flex items-center gap-4 text-sm">
            {/* Published articles and Discovery are public, so these are
                shown to everyone (docs/PRD.md §8, docs/UI-UX.md §2). */}
            <Link to="/articles" className="text-slate-700 hover:text-slate-900">
              Articles
            </Link>
            <Link to="/explore" className="text-slate-700 hover:text-slate-900">
              Explore
            </Link>
            <Link to="/categories" className="text-slate-700 hover:text-slate-900">
              Categories
            </Link>
            <Link to="/trending" className="text-slate-700 hover:text-slate-900">
              Trending
            </Link>
            <Link to="/featured" className="text-slate-700 hover:text-slate-900">
              Featured
            </Link>

            {status === 'loading' && <span className="text-slate-400">…</span>}

            {status === 'anonymous' && (
              <>
                <Link to="/login" className="text-slate-700 hover:text-slate-900">
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
                >
                  Register
                </Link>
              </>
            )}

            {status === 'authenticated' && user && (
              <>
                <Link to="/feed" className="text-slate-700 hover:text-slate-900">
                  Feed
                </Link>
                <Link to="/write" className="text-slate-700 hover:text-slate-900">
                  Write
                </Link>
                <Link to="/dashboard/articles" className="text-slate-700 hover:text-slate-900">
                  My articles
                </Link>
                <Link to="/dashboard/analytics" className="text-slate-700 hover:text-slate-900">
                  Analytics
                </Link>
                <Link to="/saved" className="text-slate-700 hover:text-slate-900">
                  Saved
                </Link>
                {(user.role === 'REVIEWER' || user.role === 'ADMIN') && (
                  <Link to="/reviews" className="text-slate-700 hover:text-slate-900">
                    Review
                  </Link>
                )}
                {user.role === 'ADMIN' && (
                  <>
                    <Link to="/admin/publishing" className="text-slate-700 hover:text-slate-900">
                      Publishing
                    </Link>
                    <Link to="/admin/analytics" className="text-slate-700 hover:text-slate-900">
                      Platform
                    </Link>
                    <Link to="/admin/moderation" className="text-slate-700 hover:text-slate-900">
                      Moderation
                    </Link>
                  </>
                )}
                <Link
                  to={`/u/${encodeURIComponent(user.profile.username)}`}
                  className="text-slate-700 hover:text-slate-900"
                >
                  {user.profile.username}
                </Link>
                <Link to="/settings/profile" className="text-slate-700 hover:text-slate-900">
                  Settings
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto max-w-5xl px-6 py-6 text-sm text-slate-500">
          CCC — college publication platform.
        </div>
      </footer>
    </div>
  );
}
