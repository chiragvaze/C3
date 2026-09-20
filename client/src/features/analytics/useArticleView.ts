import { useEffect, useRef } from 'react';
import * as analyticsApi from './analytics.api';

/**
 * Report that this article was opened (docs/API.md §7, Phase 10 decision
 * BD-2).
 *
 * One ping per page mount, with no dwell threshold: the server's 24-hour
 * deduplication window is what stops a refresh from counting twice
 * (docs/PRD.md §28), so the client does not need to guess what a "real" read
 * is.
 *
 * The ref guard means a re-render — or React's development double-invoke —
 * cannot fire a second request for the same article. The request is
 * deliberately not aborted on unmount: it is fire-and-forget telemetry, and
 * cancelling it would drop the very event it exists to record.
 */
export function useArticleView(articleId: string | undefined, enabled: boolean): void {
  const pingedArticleId = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !articleId) return;
    if (pingedArticleId.current === articleId) return;

    pingedArticleId.current = articleId;

    // Telemetry only: a failed ping must never disturb reading, so the
    // outcome is ignored.
    void analyticsApi.recordView(articleId).catch(() => undefined);
  }, [articleId, enabled]);
}
