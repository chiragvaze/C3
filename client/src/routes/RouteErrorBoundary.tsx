import { Component, type ReactNode } from 'react';
import { ErrorState } from '../components/ui/ErrorState';

interface RouteErrorBoundaryProps {
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  failed: boolean;
}

/**
 * Catches a lazy route chunk that fails to load (Phase 15).
 *
 * Splitting routes with `React.lazy()` turns "the app didn't work" into two
 * distinct failure modes: the API call inside a page (already handled by
 * that page's own `ErrorState`), and the page's *code* failing to arrive at
 * all — a stale chunk hash after a new deploy, or a dropped connection mid
 * navigation. Only an error boundary can catch the second kind; a
 * `try/catch` around a `<Suspense>` cannot, because the throw happens during
 * React's own render pass.
 *
 * Must be a class component — React has no hook equivalent for
 * `getDerivedStateFromError` yet.
 */
export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  override state: RouteErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    // No stack trace or internal detail is shown to the reader
    // (docs/SECURITY.md §1); this is strictly a developer-console breadcrumb.
    // eslint-disable-next-line no-console
    console.error('Route failed to load:', error);
  }

  private reload = (): void => {
    // A full reload, not a state reset: the stale reference to a chunk that
    // no longer exists on the server lives in already-loaded JavaScript, and
    // only a fresh page load fetches the current one.
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="mx-auto max-w-lg py-16">
          <ErrorState
            title="This page couldn't load"
            message="Something interrupted loading this page — often a connection hiccup, or a new version having just gone out. Reloading usually fixes it."
            onRetry={this.reload}
            retryLabel="Reload the page"
          />
        </div>
      );
    }

    return this.props.children;
  }
}
