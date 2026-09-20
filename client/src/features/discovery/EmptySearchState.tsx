/** Shown when a search/filter combination matches nothing (docs/UI-UX.md §12). */
export function EmptySearchState({ query }: { query?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
      {query ? (
        <p>
          No results for <span className="font-medium">“{query}”</span>. Try a different search or
          clear your filters.
        </p>
      ) : (
        <p>Nothing matches these filters yet. Try widening your search.</p>
      )}
    </div>
  );
}
