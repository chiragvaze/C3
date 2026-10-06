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
  icon: IconName;
  label: string;
  ariaLabel: string;
  count?: number;
  /** Solid glyph when pressed — right for a heart or a bookmark, wrong for arrows. */
  fillWhenActive?: boolean;
  /**
   * `pill`: icon, label and count in a row.
   * `rail`: icon and count only — a row in the phone action bar, a stacked
   * column in the desktop side rail. The accessible name is unchanged.
   */
  variant?: 'pill' | 'rail';
  onClick: () => void;
}

const VARIANT_CLASSES = {
  pill: 'h-9 gap-1.5 rounded-full border px-3.5 text-sm',
  rail: 'h-10 min-w-10 justify-center gap-1.5 rounded-full border px-3 text-xs lg:h-auto lg:w-11 lg:flex-col lg:gap-1 lg:rounded-xl lg:px-0 lg:py-2.5',
} as const;

export function EngagementToggle({
  active,
  pressed,
  pending,
  icon,
  label,
  ariaLabel,
  count,
  fillWhenActive = false,
  variant = 'pill',
  onClick,
}: EngagementToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed === null ? undefined : active}
      aria-label={ariaLabel}
      disabled={pending}
      onClick={onClick}
      className={`group/toggle inline-flex cursor-pointer items-center font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-quint not-disabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT_CLASSES[variant]} ${
        active
          ? 'border-accent/40 bg-accent-soft text-accent'
          : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
      }`}
    >
      {pending ? (
        <Spinner className="h-4 w-4" />
      ) : (
        <Icon
          name={icon}
          className={`h-4 w-4 transition-transform duration-300 ease-spring ${active ? 'scale-110' : 'group-hover/toggle:scale-110'}`}
          {...(active && fillWhenActive ? { fill: 'currentColor' } : {})}
        />
      )}
      {variant === 'pill' && <span>{label}</span>}
      {count !== undefined && <span className="tabular-nums">{count}</span>}
    </button>
  );
}
