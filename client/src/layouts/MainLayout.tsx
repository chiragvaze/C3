import { Outlet } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { AppFooter } from './AppFooter';
import { useApiHealth } from '../hooks/useApiHealth';
import { Icon } from '../components/ui/Icon';

/**
 * Application shell: skip link, header, content region, footer.
 *
 * The content column is capped at one width for the whole product; pages that
 * need a narrower measure (an article, a sign-in form) constrain themselves
 * inside it, which is what keeps page-to-page rhythm consistent.
 */
export function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* First tab stop on every page (docs/UI-UX.md §15). */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-brand"
      >
        Skip to content
      </a>

      <AppHeader />
      <ApiOfflineBanner />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10"
      >
        <Outlet />
      </main>

      <AppFooter />
    </div>
  );
}

/**
 * Shown only when the API cannot be reached.
 *
 * The Phase 0 home page carried a health panel; the check is more useful as a
 * quiet banner that appears exactly when something is wrong, on every page
 * rather than one.
 */
function ApiOfflineBanner() {
  const { state, refresh } = useApiHealth();

  if (state.status !== 'error') return null;

  return (
    <div role="alert" className="border-b border-danger/30 bg-danger-soft/70">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-6">
        <Icon name="alert" className="h-4 w-4 shrink-0 text-danger" />
        <span className="font-medium text-ink">CCC is having trouble reaching its server.</span>
        <span className="text-muted">{state.message}</span>
        <button
          type="button"
          onClick={refresh}
          className="ml-auto shrink-0 font-medium text-accent underline-offset-2 hover:underline"
        >
          Retry
        </button>
      </div>
    </div>
  );
}
