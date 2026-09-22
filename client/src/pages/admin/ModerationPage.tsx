import { useState } from 'react';
import { ReportsTab } from '../../features/moderation/ReportsTab';
import { RemovalRequestsTab } from '../../features/moderation/RemovalRequestsTab';
import { AuditLogTab } from '../../features/moderation/AuditLogTab';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';

/**
 * Admin moderation (docs/DEVELOPMENT-PLAN.md Phase 11, docs/UI-UX.md §9).
 *
 * Covers the report queue and resolution, removal requests, and the
 * read-only audit-log viewer — the moderation surface deferred from
 * Phases 8–10. Platform-wide user/category/tag management is a separate,
 * undocumented-in-detail surface and is not part of this page.
 */

type Tab = 'reports' | 'removals' | 'audit';

const TABS = [
  { value: 'reports' as const, label: 'Reports' },
  { value: 'removals' as const, label: 'Removal requests' },
  { value: 'audit' as const, label: 'Audit log' },
];

export function ModerationPage() {
  const [tab, setTab] = useState<Tab>('reports');

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="Moderation"
        description="Review reports, decide on removal requests, and inspect the administrative audit log."
      />

      <Tabs label="Moderation sections" items={TABS} value={tab} onChange={setTab} />

      {tab === 'reports' && <ReportsTab />}
      {tab === 'removals' && <RemovalRequestsTab />}
      {tab === 'audit' && <AuditLogTab />}
    </div>
  );
}
