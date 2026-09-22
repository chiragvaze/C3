/**
 * Loading placeholders (docs/UI-UX.md §12 — "use skeletons for feeds and tables").
 *
 * Each skeleton is shaped like the content it stands in for, so the page does
 * not jump when real data arrives. Everything here is `aria-hidden`: the
 * surrounding region announces "Loading…" once, rather than a screen reader
 * reading out a wall of empty boxes.
 */

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-shimmer rounded-lg bg-subtle ${className}`} />;
}

/** A paragraph-shaped run of lines, the last one short like real text. */
export function SkeletonText({
  lines = 2,
  className = '',
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          className={`h-3.5 ${index === lines - 1 ? 'w-2/5' : index % 2 === 0 ? 'w-full' : 'w-11/12'}`}
        />
      ))}
    </div>
  );
}

/** Matches `ArticleCard`'s layout. */
export function ArticleCardSkeleton() {
  return (
    <div className="flex gap-4 border-b border-line py-5 last:border-b-0">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-6 w-6 rounded-full" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-5 w-4/5" />
        <SkeletonText lines={2} />
        <div className="flex gap-3">
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-3 w-10" />
        </div>
      </div>
      <Skeleton className="hidden h-24 w-32 rounded-lg sm:block" />
    </div>
  );
}

export function ArticleFeedSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <ArticleCardSkeleton key={index} />
      ))}
    </div>
  );
}

/** A stack of rows inside a bordered list — moderation queues, article lists. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <SkeletonText lines={2} />
        </div>
      ))}
    </div>
  );
}

/** A table body, for analytics and the audit log. */
export function TableSkeleton({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex gap-4 border-b border-line bg-subtle/60 p-3">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-3 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div key={rowIndex} className="flex gap-4 border-b border-line p-3 last:border-b-0">
          {Array.from({ length: columns }, (_, columnIndex) => (
            <Skeleton key={columnIndex} className="h-3.5 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The stat row above analytics tables. */
export function StatGridSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: cards }, (_, index) => (
        <div key={index} className="space-y-3 rounded-xl border border-line bg-surface p-5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-16" />
        </div>
      ))}
    </div>
  );
}
