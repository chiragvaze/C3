import { useCallback, useEffect, useState } from 'react';
import { fetchHealth, type HealthReport } from '../services/health.service';
import { ApiRequestError } from '../services/apiClient';

export type ApiHealthState =
  | { status: 'loading' }
  | { status: 'success'; report: HealthReport }
  | { status: 'error'; message: string };

const LOADING_STATE: ApiHealthState = { status: 'loading' };

/**
 * Reports backend reachability for the Phase 0 app shell.
 *
 * Phase 0 deliberately uses plain state here. A shared server-state layer
 * (TanStack Query is the documented recommendation) is introduced when the
 * first real data feature needs it.
 */
export function useApiHealth(): { state: ApiHealthState; refresh: () => void } {
  const [state, setState] = useState<ApiHealthState>(LOADING_STATE);
  const [reloadToken, setReloadToken] = useState(0);

  // Reset to loading here rather than inside the effect, so the effect body
  // never triggers a cascading render.
  const refresh = useCallback(() => {
    setState(LOADING_STATE);
    setReloadToken((token) => token + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchHealth(controller.signal)
      .then((report) => {
        if (controller.signal.aborted) return;
        setState({ status: 'success', report });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof ApiRequestError
            ? error.message
            : 'An unexpected error occurred while contacting the API.';
        setState({ status: 'error', message });
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  return { state, refresh };
}
