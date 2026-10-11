import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { reviewDraftKey, useReviewDraft } from './useReviewDraft';

/**
 * A reviewer's unsubmitted annotations survive a reload of the tab, can be
 * edited and deleted, and are scoped to one reviewer, article and version.
 */

const KEY = reviewDraftKey('reviewer1', 'article1', 2);

const PASSAGE = {
  from: 15,
  to: 33,
  selectedText: 'changing the world',
  quotePrefix: 'Technology is',
  quoteSuffix: 'very fast.',
  comment: 'Please provide a credible source.',
  errorType: 'FACTUAL' as const,
};

afterEach(() => {
  window.sessionStorage.clear();
});

describe('useReviewDraft', () => {
  it('saves annotations to session storage and restores them on the next mount', () => {
    const first = renderHook(() => useReviewDraft(KEY));
    act(() => {
      first.result.current.addAnnotation(PASSAGE);
      first.result.current.setOverallFeedback('Needs sources.');
    });
    first.unmount();

    const second = renderHook(() => useReviewDraft(KEY));
    expect(second.result.current.annotations).toHaveLength(1);
    expect(second.result.current.annotations[0]).toMatchObject(PASSAGE);
    expect(second.result.current.overallFeedback).toBe('Needs sources.');
  });

  it('edits and deletes an annotation', () => {
    const { result } = renderHook(() => useReviewDraft(KEY));
    let id = '';
    act(() => {
      id = result.current.addAnnotation(PASSAGE);
    });
    act(() => {
      result.current.updateAnnotation(id, { comment: 'Cite the survey.', errorType: 'CONTENT' });
    });
    expect(result.current.annotations[0]).toMatchObject({
      comment: 'Cite the survey.',
      errorType: 'CONTENT',
      selectedText: 'changing the world',
    });

    act(() => {
      result.current.removeAnnotation(id);
    });
    expect(result.current.annotations).toEqual([]);
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('keeps drafts for another version separate', () => {
    const v2 = renderHook(() => useReviewDraft(KEY));
    act(() => {
      v2.result.current.addAnnotation(PASSAGE);
    });

    const v3 = renderHook(() => useReviewDraft(reviewDraftKey('reviewer1', 'article1', 3)));
    expect(v3.result.current.annotations).toEqual([]);
  });

  it('ignores malformed or tampered storage', () => {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({
        annotations: [
          PASSAGE, // no id
          { ...PASSAGE, id: 'ok' },
          { ...PASSAGE, id: 'bad-type', errorType: 'SARCASM' },
          { ...PASSAGE, id: 'bad-offset', from: 'zero' },
        ],
        overallFeedback: 42,
      }),
    );
    const { result } = renderHook(() => useReviewDraft(KEY));
    expect(result.current.annotations.map((a) => a.id)).toEqual(['ok']);
    expect(result.current.overallFeedback).toBe('');

    window.sessionStorage.setItem(KEY, '{not json');
    const again = renderHook(() => useReviewDraft(KEY));
    expect(again.result.current.annotations).toEqual([]);
  });

  it('clears everything once the decision is submitted', () => {
    const { result } = renderHook(() => useReviewDraft(KEY));
    act(() => {
      result.current.addAnnotation(PASSAGE);
    });
    act(() => {
      result.current.clearDraft();
    });
    expect(result.current.annotations).toEqual([]);
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });
});
