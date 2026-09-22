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
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1 pb-1">
      <div className="flex w-max min-w-full gap-1.5">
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
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-brand text-on-brand'
                  : 'bg-surface text-muted ring-1 ring-line ring-inset hover:bg-subtle hover:text-ink'
              }`}
            >
              {item.label}
              {item.count !== undefined && (
                <span className={`tabular-nums ${active ? 'text-on-brand/70' : 'text-faint'}`}>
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
