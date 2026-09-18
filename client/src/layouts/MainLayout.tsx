import { Link, Outlet } from 'react-router-dom';

/**
 * Application shell: header, main content region, footer.
 *
 * Navigation is intentionally minimal for Phase 0 — the documented nav items
 * (Explore, Trending, Saved, Dashboard, ...) are added by the phases that
 * build those pages.
 */
export function MainLayout() {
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
          <span className="text-sm text-slate-500">Core Coding Committee</span>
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
