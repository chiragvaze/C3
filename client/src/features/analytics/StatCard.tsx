import { Icon, type IconName } from '../../components/ui/Icon';

/**
 * A single headline figure on an analytics page (docs/UI-UX.md §9).
 *
 * Numbers are the point, so the figure is the largest thing in the card and
 * the label sits quietly above it. The glyph is decoration — it is hidden from
 * assistive technology and the label carries the meaning.
 *
 * Rendered as a `<div>` holding `<dt>`/`<dd>`, so a row of these goes inside a
 * `<dl>`.
 */
interface StatCardProps {
  label: string;
  value: number;
  icon?: IconName;
  /** A short line under the figure, e.g. what the number covers. */
  hint?: string;
  /**
   * A real, computed change — e.g. "2 in the last 30 days". Shown with an up
   * arrow. Only pass one that the data actually supports; there is no
   * historical series behind most figures, so most cards have none.
   */
  trend?: string;
}

export function StatCard({ label, value, icon, hint, trend }: StatCardProps) {
  return (
    <div className="relative min-w-0 rounded-xl border border-line bg-surface p-5">
      <div className="relative flex items-start justify-between gap-3">
        <dt className="pt-1 text-xs font-medium text-muted">{label}</dt>
        {icon && (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted"
          >
            <Icon name={icon} className="h-4 w-4" />
          </span>
        )}
      </div>
      <dd className="relative mt-2 font-display text-[2rem] leading-none font-medium text-ink tabular-nums">
        {value.toLocaleString()}
      </dd>
      {trend && (
        <p className="relative mt-2 flex items-center gap-1 text-xs font-medium text-positive">
          <Icon name="arrowUp" className="h-3 w-3" strokeWidth={2.2} />
          {trend}
        </p>
      )}
      {hint && <p className="relative mt-2 text-xs text-faint">{hint}</p>}
    </div>
  );
}
