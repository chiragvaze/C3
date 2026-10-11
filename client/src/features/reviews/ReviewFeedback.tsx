import { useEffect, useState } from 'react';
import * as reviewApi from './review.api';
import type { Review } from './review.types';
import { ApiRequestError } from '../../services/apiClient';
import { Badge } from '../../components/ui/Badge';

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
  reviews: preloaded,
  annotatedReviewId = null,
}: {
  articleId: string;
  heading?: string;
  /** Already fetched by the page; skips this component's own request. */
  reviews?: Review[] | null;
  /**
   * A review whose inline comments the page shows as highlights in the
   * article. Its comments are summarised here rather than listed twice.
   */
  annotatedReviewId?: string | null;
}) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    if (preloaded !== undefined) return;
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
  }, [articleId, preloaded]);

  const effective: LoadState =
    preloaded === undefined
      ? state
      : preloaded === null
        ? { status: 'loading' }
        : preloaded.length > 0
          ? { status: 'ready', reviews: preloaded }
          : { status: 'hidden' };

  if (effective.status !== 'ready') return null;

  return (
    <section className="space-y-3" aria-labelledby="reviewer-feedback">
      <h2 id="reviewer-feedback" className="text-lg font-semibold tracking-tight">
        {heading}
      </h2>

      {effective.reviews.map((review) => (
        <article
          key={review.id}
          className="space-y-3 rounded-xl border border-line bg-surface p-4 shadow-card"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={review.decision === 'APPROVE' ? 'positive' : 'negative'}>
              {review.decision.replace(/_/g, ' ').toLowerCase()}
            </Badge>
            <Badge tone="neutral">Version {review.articleVersionNumber}</Badge>
            <span className="text-xs text-muted">
              {review.reviewer ? review.reviewer.fullName : 'A reviewer'} ·{' '}
              {new Date(review.createdAt).toLocaleString()}
            </span>
          </div>

          {review.overallFeedback && (
            <p className="whitespace-pre-line text-sm text-ink">{review.overallFeedback}</p>
          )}

          {review.inlineComments.length > 0 && review.id === annotatedReviewId && (
            <p className="text-xs text-muted">
              {review.inlineComments.length} inline{' '}
              {review.inlineComments.length === 1 ? 'comment is' : 'comments are'} highlighted in
              the article.
            </p>
          )}

          {review.inlineComments.length > 0 && review.id !== annotatedReviewId && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-ink">
                Inline comments on version {review.articleVersionNumber}
              </h3>
              <ul className="space-y-2">
                {review.inlineComments.map((comment, index) => (
                  <li
                    key={`${review.id}-${String(index)}`}
                    className="rounded-lg bg-subtle p-2 text-xs"
                  >
                    <p className="font-medium text-ink">{comment.errorType.toLowerCase()}</p>
                    <p className="text-muted">“{comment.selectedText}”</p>
                    <p className="mt-1 text-ink">{comment.comment}</p>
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
