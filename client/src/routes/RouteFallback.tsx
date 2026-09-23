import { Spinner } from '../components/ui/Spinner';

/**
 * `<Suspense>` fallback for a lazily-loaded route (Phase 15).
 *
 * Shown only while a route's own chunk downloads — on a warm cache or a fast
 * connection this never has time to render at all. Deliberately generic
 * rather than shaped like the destination page: the page itself renders its
 * own skeleton once its code has actually arrived.
 */
export function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center" aria-busy="true">
      <span className="sr-only" role="status">
        Loading…
      </span>
      <Spinner className="h-6 w-6 text-muted" />
    </div>
  );
}
