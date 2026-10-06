/**
 * A number with a proportional bar beside it, for ranking columns in the
 * analytics tables. The bar is relative to the largest value on the page and
 * is decoration — the figure itself is the data, and the only thing read out.
 */
interface MetricBarProps {
  value: number;
  max: number;
}

export function MetricBar({ value, max }: MetricBarProps) {
  const ratio = max > 0 ? Math.max(0.02, value / max) : 0;

  return (
    <span className="flex items-center justify-end gap-2.5">
      <span
        aria-hidden="true"
        className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-subtle sm:block"
      >
        <span
          className="block h-full w-full origin-left rounded-full bg-linear-to-r from-accent to-signal transition-transform duration-700 ease-out-quint"
          style={{ transform: `scaleX(${ratio.toFixed(3)})` }}
        />
      </span>
      <span className="min-w-8 font-medium text-ink tabular-nums">{value.toLocaleString()}</span>
    </span>
  );
}
