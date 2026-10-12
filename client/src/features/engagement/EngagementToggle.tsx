import { Icon, type IconName } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';

/**
 * The shared look of like / repost / save (docs/UI-UX.md §6).
 *
 * The three controls behave identically — a pressed state, an optional count,
 * a pending state — so they share one presentation and differ only in their
 * glyph and wording. Each keeps its own `aria-pressed` and accessible label,
 * because "Liked 3" and "Like 3" are different announcements.
 */
interface EngagementToggleProps {
  active: boolean;
  /** `null` when nobody is signed in: no pressed state is announced. */
  pressed: boolean | null;
  pending: boolean;
  /**
   * The new state is already on screen and the server is confirming it in the
   * background: no spinner and no disabled flash, only `aria-busy`. The owner
   * ignores further clicks until the request settles, and rolls back if it
   * fails.
   */
  optimistic?: boolean;
  icon: IconName;
  label: string;
  ariaLabel: string;
  count?: number;
  /** Solid glyph when pressed — right for a heart or a bookmark, wrong for arrows. */
  fillWhenActive?: boolean;
  /**
   * `pill`: icon, label and count in a row.
   * `rail`: icon and count only — a thumb-sized button in the phone action
   *   bar, a quiet inline control in the article byline on desktop.
   * `icon`: the glyph alone, for a row in an article list.
   * The accessible name is unchanged in every variant.
   */
  variant?: 'pill' | 'rail' | 'icon';
  onClick: () => void;
}

const VARIANT_CLASSES = {
  pill: 'h-9 gap-1.5 rounded-full border px-3.5 text-sm pointer-coarse:h-11',
  // 44px on a phone's action bar — a thumb target, not a cursor target. On
  // desktop it sits in the byline row, so it loses its border and box.
  rail: 'h-11 min-w-11 justify-center gap-1.5 rounded-full border px-3 text-xs lg:h-9 lg:min-w-9 lg:rounded-lg lg:border-transparent lg:bg-transparent lg:px-2 lg:text-sm lg:hover:bg-subtle',
  icon: 'h-9 w-9 justify-center rounded-lg border-transparent bg-transparent pointer-coarse:h-11 pointer-coarse:w-11 hover:bg-subtle',
} as const;

export function EngagementToggle({
  active,
  pressed,
  pending,
  optimistic = false,
  icon,
  label,
  ariaLabel,
  count,
  fillWhenActive = false,
  variant = 'pill',
  onClick,
}: EngagementToggleProps) {
  const blocking = pending && !optimistic;

  return (
    <button
      type="button"
      aria-pressed={pressed === null ? undefined : active}
      aria-label={ariaLabel}
      aria-busy={pending || undefined}
      disabled={blocking}
      onClick={onClick}
      className={`group/toggle inline-flex cursor-pointer items-center font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quint not-disabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_CLASSES[variant]} ${
        active
          ? 'border-accent/40 bg-accent-soft text-accent'
          : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
      }`}
    >
      {blocking ? (
        <Spinner className="h-4 w-4" />
      ) : (
        <Icon
          // Re-keyed on activation so the confirmation bump plays each time
          // the toggle turns on, and never when it turns off.
          key={active ? 'on' : 'off'}
          name={icon}
          className={`h-4 w-4 transition-transform duration-300 ease-spring ${
            active ? 'animate-bump scale-110' : 'group-hover/toggle:scale-110'
          }`}
          {...(active && fillWhenActive ? { fill: 'currentColor' } : {})}
        />
      )}
      {variant === 'pill' && <span>{label}</span>}
      {count !== undefined && <span className="tabular-nums">{count}</span>}
    </button>
  );
}
