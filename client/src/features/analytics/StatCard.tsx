import { Icon, type IconName } from '../../components/ui/Icon';

/**
 * A single headline figure on an analytics page (docs/UI-UX.md §9).
 *
 * Numbers are the point, so the figure is the largest thing in the card and
 * the label sits quietly above it. The glyph is decoration — it is hidden from
 * assistive technology and the label carries the meaning.
 */
interface StatCardProps {
  label: string;
  value: number;
  icon?: IconName;
  /** A short line under the figure, e.g. what the number covers. */
  hint?: string;
}

export function StatCard({ label, value, icon, hint }: StatCardProps) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
      <dt className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted uppercase">
        {icon && <Icon name={icon} className="h-3.5 w-3.5 text-faint" />}
        {label}
      </dt>
      <dd className="mt-2 font-serif text-3xl font-semibold text-ink tabular-nums">
        {value.toLocaleString()}
      </dd>
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}
