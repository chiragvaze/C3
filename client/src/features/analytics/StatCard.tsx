/** A single headline figure on an analytics page (docs/UI-UX.md §9). */
export function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-slate-200 px-4 py-3">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
        {value.toLocaleString()}
      </dd>
    </div>
  );
}
