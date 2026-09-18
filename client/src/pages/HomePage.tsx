import { useApiHealth } from '../hooks/useApiHealth';
import { StatusPill } from '../components/ui/StatusPill';

/**
 * Phase 0 placeholder.
 *
 * This is the app shell entry point, not the public landing page — that is
 * built in Phase 12 once there is published content to show.
 */
export function HomePage() {
  const { state, refresh } = useApiHealth();

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">CCC</h1>
        <p className="max-w-2xl text-slate-600">
          The college-wide digital publication platform. The project foundation is in place;
          features are being implemented phase by phase.
        </p>
      </section>

      <section aria-labelledby="system-status" className="rounded-lg border border-slate-200 p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="system-status" className="text-sm font-semibold text-slate-900">
            API connection
          </h2>
          <button
            type="button"
            onClick={refresh}
            disabled={state.status === 'loading'}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {state.status === 'loading' ? 'Checking…' : 'Check again'}
          </button>
        </div>

        <div className="mt-4">
          {state.status === 'loading' && (
            <p className="text-sm text-slate-500" role="status">
              Contacting the CCC API…
            </p>
          )}

          {state.status === 'error' && (
            <div role="alert" className="space-y-2">
              <StatusPill tone="negative">Unavailable</StatusPill>
              <p className="text-sm text-slate-600">{state.message}</p>
            </div>
          )}

          {state.status === 'success' && (
            <dl className="space-y-2 text-sm">
              <div className="flex items-center gap-3">
                <dt className="w-28 text-slate-500">Status</dt>
                <dd>
                  <StatusPill tone="positive">{state.report.status}</StatusPill>
                </dd>
              </div>
              <div className="flex items-center gap-3">
                <dt className="w-28 text-slate-500">Database</dt>
                <dd>
                  <StatusPill tone="positive">{state.report.database}</StatusPill>
                </dd>
              </div>
              <div className="flex items-center gap-3">
                <dt className="w-28 text-slate-500">Environment</dt>
                <dd className="text-slate-700">{state.report.environment}</dd>
              </div>
              <div className="flex items-center gap-3">
                <dt className="w-28 text-slate-500">Uptime</dt>
                <dd className="text-slate-700">{state.report.uptimeSeconds}s</dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </div>
  );
}
