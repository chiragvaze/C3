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
  onClick: () => void;
}

export function EngagementToggle({
  active,
  pressed,
  pending,
  icon,
  label,
  ariaLabel,
  count,
  fillWhenActive = false,
  onClick,
}: EngagementToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed === null ? undefined : active}
      aria-label={ariaLabel}
      disabled={pending}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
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
          className="h-4 w-4"
          {...(active && fillWhenActive ? { fill: 'currentColor' } : {})}
        />
      )}
      <span>{label}</span>
      {count !== undefined && <span className="tabular-nums">{count}</span>}
    </button>
  );
}
