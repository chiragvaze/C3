import { useEffect, useRef, type RefObject } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { AppFooter } from './AppFooter';
import { MobileTabBar } from './MobileTabBar';
import { CommandPaletteProvider } from '../features/search/CommandPaletteProvider';
import { useApiHealth } from '../hooks/useApiHealth';
import { prefersReducedMotion } from '../hooks/motion';
import { Icon } from '../components/ui/Icon';

/**
 * Application shell: skip link, header, content region, footer, and the
 * mobile tab bar.
 *
 * The content column is capped at one width for the whole product; pages that
 * need a narrower measure (an article, a sign-in form) constrain themselves
 * inside it, which is what keeps page-to-page rhythm consistent.
 */
export function MainLayout() {
  const mainRef = useRef<HTMLElement>(null);
  usePageTransition(mainRef);

  return (
    <div className="flex min-h-screen flex-col text-ink">
      {/* First tab stop on every page (docs/UI-UX.md §15). */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-brand"
      >
        Skip to content
      </a>

      <CommandPaletteProvider>
        <AppHeader />
        <ApiOfflineBanner />

        <main
          ref={mainRef}
          id="main-content"
          className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-10 sm:px-6 sm:pt-10"
        >
          <Outlet />
        </main>

        <AppFooter />
        <MobileTabBar />
      </CommandPaletteProvider>
    </div>
  );
}

/**
 * A short fade-and-lift of the content region on every page change, plus
 * scroll-to-top on forward navigation.
 *
 * Done with the Web Animations API on the existing element rather than by
 * re-keying the route tree: re-keying would remount the page, and the editor
 * deliberately keeps one instance across its `/write` → `/write/:id` replace
 * (see `WriteArticleRoute`). Back/forward keeps the browser's own scroll
 * position, and replacements (which are corrections of the same page, not
 * new pages) are left alone entirely.
 */
function usePageTransition(ref: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (navigationType === 'REPLACE') return;

    if (navigationType === 'PUSH') {
      try {
        // `instant` overrides the stylesheet's smooth scrolling for a page change.
        window.scrollTo({ top: 0, behavior: 'instant' });
      } catch {
        // An engine that rejects the `instant` value still gets to the top.
        window.scrollTo(0, 0);
      }
    }

    const element = ref.current;
    if (!element || prefersReducedMotion() || typeof element.animate !== 'function') return;

    element.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [pathname, navigationType, ref]);
}

/**
 * Shown only when the API cannot be reached.
 *
 * The check is a quiet banner that appears exactly when something is wrong,
 * on every page rather than one.
 */
function ApiOfflineBanner() {
  const { state, refresh } = useApiHealth();

  if (state.status !== 'error') return null;

  return (
    <div className="px-2 pt-2 sm:px-4">
      <div
        role="alert"
        className="animate-pop mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-danger" />
        </span>
        <span className="font-medium text-ink">
          Core Coding Club is having trouble reaching its server.
        </span>
        <span className="text-muted">{state.message}</span>
        <button
          type="button"
          onClick={refresh}
          className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 font-medium text-accent hover:text-accent-hover"
        >
          <Icon name="refresh" className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    </div>
  );
}
