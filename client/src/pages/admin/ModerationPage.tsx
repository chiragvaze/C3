import { useState } from 'react';
import { ReportsTab } from '../../features/moderation/ReportsTab';
import { RemovalRequestsTab } from '../../features/moderation/RemovalRequestsTab';
import { AuditLogTab } from '../../features/moderation/AuditLogTab';

/**
 * Admin moderation (docs/DEVELOPMENT-PLAN.md Phase 11, docs/UI-UX.md §9).
 *
 * Covers the report queue and resolution, removal requests, and the
 * read-only audit-log viewer — the moderation surface deferred from
 * Phases 8–10. Platform-wide user/category/tag management is a separate,
 * undocumented-in-detail surface and is not part of this page.
 */

type Tab = 'reports' | 'removals' | 'audit';

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'reports', label: 'Reports' },
  { id: 'removals', label: 'Removal requests' },
  { id: 'audit', label: 'Audit log' },
];

export function ModerationPage() {
  const [tab, setTab] = useState<Tab>('reports');

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Moderation</h1>
        <p className="text-sm text-slate-600">
          Review reports, decide on removal requests, and inspect the administrative audit log.
        </p>
      </header>

      <nav aria-label="Moderation sections" className="flex flex-wrap gap-2">
        {TABS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={tab === option.id}
            onClick={() => {
              setTab(option.id);
            }}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
              tab === option.id
                ? 'bg-slate-900 text-white ring-slate-900'
                : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {option.label}
          </button>
        ))}
      </nav>

      {tab === 'reports' && <ReportsTab />}
      {tab === 'removals' && <RemovalRequestsTab />}
      {tab === 'audit' && <AuditLogTab />}
    </div>
  );
}
