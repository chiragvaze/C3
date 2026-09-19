import { useEffect, useState } from 'react';
import * as reviewApi from './review.api';
import type { Review } from './review.types';
import { ApiRequestError } from '../../services/apiClient';
import { StatusPill } from '../../components/ui/StatusPill';

type LoadState =
  { status: 'loading' } | { status: 'ready'; reviews: Review[] } | { status: 'hidden' };

/**
 * Reviewer feedback shown to the author of an article.
 *
 * The endpoint restricts itself to the author, the assigned reviewer and
 * admins, so a 403 here simply means there is nothing this viewer may see.
 *
 * Each review is labelled with the version it judged: inline comments point
 * into that version's text and are never re-anchored onto a later one
 * (docs/DATABASE.md §5).
 */
export function ReviewFeedback({
  articleId,
  heading = 'Reviewer feedback',
}: {
  articleId: string;
  heading?: string;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    reviewApi
      .fetchArticleReviews(articleId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState(
          result.reviews.length > 0
            ? { status: 'ready', reviews: result.reviews }
            : { status: 'hidden' },
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiRequestError && error.code === 'FORBIDDEN') {
          setState({ status: 'hidden' });
          return;
        }
        setState({ status: 'hidden' });
      });

    return () => {
      controller.abort();
    };
  }, [articleId]);

  if (state.status !== 'ready') return null;

  return (
    <section className="space-y-3" aria-labelledby="reviewer-feedback">
      <h2 id="reviewer-feedback" className="text-lg font-semibold tracking-tight">
        {heading}
      </h2>

      {state.reviews.map((review) => (
        <article key={review.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone={review.decision === 'APPROVE' ? 'positive' : 'negative'}>
              {review.decision.replace(/_/g, ' ').toLowerCase()}
            </StatusPill>
            <StatusPill tone="neutral">Version {review.articleVersionNumber}</StatusPill>
            <span className="text-xs text-slate-500">
              {review.reviewer ? review.reviewer.fullName : 'A reviewer'} ·{' '}
              {new Date(review.createdAt).toLocaleString()}
            </span>
          </div>

          {review.overallFeedback && (
            <p className="whitespace-pre-line text-sm text-slate-800">{review.overallFeedback}</p>
          )}

          {review.inlineComments.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-700">
                Inline comments on version {review.articleVersionNumber}
              </h3>
              <ul className="space-y-2">
                {review.inlineComments.map((comment, index) => (
                  <li
                    key={`${review.id}-${String(index)}`}
                    className="rounded-md bg-slate-50 p-2 text-xs"
                  >
                    <p className="font-medium text-slate-700">{comment.errorType.toLowerCase()}</p>
                    <p className="text-slate-500">“{comment.selectedText}”</p>
                    <p className="mt-1 text-slate-800">{comment.comment}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
