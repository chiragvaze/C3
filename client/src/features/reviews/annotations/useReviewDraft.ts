import { useCallback, useEffect, useState } from 'react';
import { INLINE_ERROR_TYPES, type InlineErrorType } from '../review.types';

/**
 * A reviewer's work in progress: annotations and overall feedback that have
 * not been submitted yet.
 *
 * Reviews are append-only once submitted (docs/PRD.md §20), so until then
 * this is the only copy. It is kept in `sessionStorage` — it survives a
 * reload or an accidental navigation in this tab, and is gone when the tab
 * closes, so unpublished review notes do not linger on a shared computer.
 * Keyed by reviewer, article and version: a draft can never be applied to
 * different text. Cleared once the decision is submitted.
 */

export interface DraftAnnotation {
  id: string;
  from: number;
  to: number;
  selectedText: string;
  quotePrefix: string;
  quoteSuffix: string;
  comment: string;
  errorType: InlineErrorType;
}

interface StoredDraft {
  annotations: DraftAnnotation[];
  overallFeedback: string;
}

const EMPTY: StoredDraft = { annotations: [], overallFeedback: '' };

export function reviewDraftKey(userId: string, articleId: string, versionNumber: number): string {
  return `c3:review-draft:${userId}:${articleId}:v${String(versionNumber)}`;
}

/** Storage is untrusted input: keep only well-formed annotations. */
function parse(raw: string | null): StoredDraft {
  if (!raw) return EMPTY;
  try {
    const value = JSON.parse(raw) as unknown;
    if (typeof value !== 'object' || value === null) return EMPTY;
    const record = value as Record<string, unknown>;
    const annotations = Array.isArray(record['annotations'])
      ? (record['annotations'] as unknown[]).filter((item): item is DraftAnnotation => {
          if (typeof item !== 'object' || item === null) return false;
          const a = item as Record<string, unknown>;
          return (
            typeof a['id'] === 'string' &&
            Number.isInteger(a['from']) &&
            Number.isInteger(a['to']) &&
            typeof a['selectedText'] === 'string' &&
            typeof a['quotePrefix'] === 'string' &&
            typeof a['quoteSuffix'] === 'string' &&
            typeof a['comment'] === 'string' &&
            (INLINE_ERROR_TYPES as readonly unknown[]).includes(a['errorType'])
          );
        })
      : [];
    const overallFeedback =
      typeof record['overallFeedback'] === 'string' ? record['overallFeedback'] : '';
    return { annotations: annotations.slice(0, 200), overallFeedback };
  } catch {
    return EMPTY;
  }
}

function read(key: string | null): StoredDraft {
  if (!key) return EMPTY;
  try {
    return parse(window.sessionStorage.getItem(key));
  } catch {
    return EMPTY;
  }
}

export function useReviewDraft(key: string | null) {
  const [draft, setDraft] = useState<StoredDraft>(() => read(key));
  const [loadedKey, setLoadedKey] = useState(key);

  // A different article or version: load its own draft.
  if (key !== loadedKey) {
    setLoadedKey(key);
    setDraft(read(key));
  }

  useEffect(() => {
    if (!key) return;
    try {
      if (draft.annotations.length === 0 && draft.overallFeedback === '') {
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, JSON.stringify(draft));
      }
    } catch {
      // Storage full or unavailable: the draft still lives in memory.
    }
  }, [key, draft]);

  const addAnnotation = useCallback((annotation: Omit<DraftAnnotation, 'id'>) => {
    const id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    setDraft((current) => ({
      ...current,
      annotations: [...current.annotations, { ...annotation, id }],
    }));
    return id;
  }, []);

  const updateAnnotation = useCallback(
    (id: string, patch: Pick<DraftAnnotation, 'comment' | 'errorType'>) => {
      setDraft((current) => ({
        ...current,
        annotations: current.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
    },
    [],
  );

  const removeAnnotation = useCallback((id: string) => {
    setDraft((current) => ({
      ...current,
      annotations: current.annotations.filter((a) => a.id !== id),
    }));
  }, []);

  const setOverallFeedback = useCallback((overallFeedback: string) => {
    setDraft((current) => ({ ...current, overallFeedback }));
  }, []);

  const clearDraft = useCallback(() => {
    setDraft(EMPTY);
    if (key) {
      try {
        window.sessionStorage.removeItem(key);
      } catch {
        // Nothing to clear.
      }
    }
  }, [key]);

  return {
    annotations: draft.annotations,
    overallFeedback: draft.overallFeedback,
    addAnnotation,
    updateAnnotation,
    removeAnnotation,
    setOverallFeedback,
    clearDraft,
  };
}
