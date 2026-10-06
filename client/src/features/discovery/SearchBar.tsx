import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';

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

      <div className="relative">
        <Icon
          name="search"
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-faint"
        />
        <input
          id="discovery-search"
          type="search"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          placeholder="Search articles, authors, tags, categories…"
          aria-describedby={draft.trim().length === 1 ? 'discovery-search-hint' : undefined}
          className="h-11 w-full rounded-xl border border-line bg-surface pr-3 pl-10 text-[0.9375rem] text-ink shadow-card transition-[border-color,box-shadow] duration-150 placeholder:text-faint hover:border-line-strong focus:border-accent/70 focus:ring-4 focus:ring-accent-soft focus:outline-none focus-visible:outline-none"
        />
      </div>

      {draft.trim().length === 1 && (
        <p id="discovery-search-hint" className="mt-1.5 text-xs text-muted">
          Keep typing — at least 2 characters.
        </p>
      )}
    </div>
  );
}
