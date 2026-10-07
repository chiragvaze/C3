/**
 * The filter/section control used by dashboards, moderation and article lists.
 *
 * One implementation so "Drafts / Published", "Reports / Removal requests" and
 * "Ready to publish / Scheduled" cannot each invent their own pill style. It
 * scrolls horizontally rather than wrapping on small screens, so a long set of
 * filters never pushes the page sideways (docs/UI-UX.md §16).
 */

export interface TabItem<T extends string> {
  value: T;
  label: string;
  /** Optional count shown after the label. */
  count?: number;
}

interface TabsProps<T extends string> {
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  /** Names the group for assistive technology, e.g. "Filter by status". */
  label: string;
}

export function Tabs<T extends string>({ items, value, onChange, label }: TabsProps<T>) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="inline-flex w-max gap-1 rounded-xl border border-line bg-surface/70 p-1 shadow-card">
        {items.map((item) => {
          const active = item.value === value;

          return (
            <button
              key={item.value}
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => {
                onChange(item.value);
              }}
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 pointer-coarse:h-11 pointer-coarse:px-4 text-xs font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-out-quint ${
                active
                  ? 'bg-brand text-on-brand shadow-[inset_0_1px_0_0_rgb(255_255_255/0.16)]'
                  : 'text-muted hover:bg-subtle hover:text-ink'
              }`}
            >
              {item.label}
              {item.count !== undefined && (
                <span
                  className={`rounded-md px-1.5 py-px text-[0.6875rem] tabular-nums ${
                    active ? 'bg-white/15 text-on-brand' : 'bg-subtle text-muted'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
