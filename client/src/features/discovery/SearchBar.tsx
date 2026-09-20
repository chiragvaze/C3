import { useEffect, useRef, useState } from 'react';

/**
 * Debounced search input (docs/PRD.md §43).
 *
 * A query under 2 characters is treated as "not searching yet" client-side
 * too, so the reader never sees the server's `SEARCH_QUERY_INVALID` for a
 * query still being typed.
 */

const DEBOUNCE_MS = 350;
const MIN_LENGTH = 2;

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  const [draft, setDraft] = useState(value);
  // The last value actually sent to the parent, so a debounce tick that fires
  // without the reader having changed anything (e.g. right after mount)
  // never calls `onChange` again — that would reset the parent back to its
  // loading state for no reason (docs/PRD.md §43).
  const lastEmitted = useRef(value);

  useEffect(() => {
    setDraft(value);
    lastEmitted.current = value;
  }, [value]);

  useEffect(() => {
    const trimmed = draft.trim();
    if (trimmed.length > 0 && trimmed.length < MIN_LENGTH) return;
    if (draft === lastEmitted.current) return;

    const timeout = setTimeout(() => {
      lastEmitted.current = draft;
      onChange(draft);
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timeout);
    };
    // `onChange` is expected to be stable enough for this effect's purpose;
    // including it would re-run the debounce on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return (
    <div>
      <label htmlFor="discovery-search" className="sr-only">
        Search articles, authors, tags and categories
      </label>
      <input
        id="discovery-search"
        type="search"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        placeholder="Search articles, authors, tags, categories…"
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      />
      {draft.trim().length === 1 && (
        <p className="mt-1 text-xs text-slate-500">Keep typing — at least 2 characters.</p>
      )}
    </div>
  );
}
