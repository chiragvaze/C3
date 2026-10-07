import { C3Mark } from '../components/brand/Logo';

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
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4" aria-busy="true">
      <span className="sr-only" role="status">
        Loading…
      </span>
      {/* The brand mark draws itself in — and on a fast connection this never
          has time to appear at all. */}
      <C3Mark animated className="h-10 w-10 text-ink" />
      <span aria-hidden="true" className="relative h-px w-24 overflow-hidden rounded-full bg-line">
        <span className="absolute inset-0 animate-shimmer bg-linear-to-r from-transparent via-accent to-transparent" />
      </span>
    </div>
  );
}
