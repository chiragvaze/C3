import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor } from '@tiptap/react';
import * as reviewApi from '../../features/reviews/review.api';
import {
  INLINE_ERROR_TYPES,
  type ClaimedArticle,
  type InlineComment,
  type InlineErrorType,
  type ReviewDecision,
} from '../../features/reviews/review.types';
import { buildExtensions } from '../../features/articles/editor/editorExtensions';
import { VersionComparison } from '../../features/articles/VersionComparison';
import { ReviewFeedback } from '../../features/reviews/ReviewFeedback';
import { ApiRequestError } from '../../services/apiClient';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';
import { Badge } from '../../components/ui/Badge';
import { minutesRemaining, useNow } from '../../features/reviews/useNow';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; article: ClaimedArticle }
  | { status: 'error'; message: string };

/**
 * Reviewer view (docs/UI-UX.md §8).
 *
 * Article + version + author + deadline + inline feedback + overall feedback +
 * Request Changes / Reject / Approve.
 */
export function ReviewArticlePage() {
  const { articleId } = useParams<{ articleId: string }>();
  const navigate = useNavigate();
  const { errors, capture, clear } = useFormErrors();

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [inlineComments, setInlineComments] = useState<InlineComment[]>([]);
  const [overallFeedback, setOverallFeedback] = useState('');
  const [pending, setPending] = useState<ReviewDecision | null>(null);
  const [draftComment, setDraftComment] = useState('');
  const [draftErrorType, setDraftErrorType] = useState<InlineErrorType>('CLARITY');
  const [selection, setSelection] = useState<{ from: number; to: number; text: string } | null>(
    null,
  );
  const [comparing, setComparing] = useState(false);

  // The reviewed body is read-only; selection is used purely to anchor comments.
  const editor = useEditor(
    {
      extensions: buildExtensions({ editable: false }),
      content: load.status === 'ready' ? (load.article.content ?? undefined) : undefined,
      editable: false,
      editorProps: { attributes: { class: 'prose-editor text-ink leading-relaxed' } },
      onSelectionUpdate: ({ editor: instance }) => {
        const { from, to } = instance.state.selection;
        if (from === to) {
          setSelection(null);
          return;
        }
        setSelection({ from, to, text: instance.state.doc.textBetween(from, to, ' ') });
      },
    },
    [load.status === 'ready' ? load.article.articleId : null],
  );

  useEffect(() => {
    if (!articleId) return;
    const controller = new AbortController();

    reviewApi
      .fetchMine(controller.signal)
      .then((mine) => {
        if (controller.signal.aborted) return;
        const match = mine.current.find((item) => item.articleId === articleId);
        if (!match) {
          setLoad({
            status: 'error',
            message: 'You do not hold a review claim on this article. Claim it from the queue.',
          });
          return;
        }
        setLoad({ status: 'ready', article: match });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not open this review.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [articleId]);

  const now = useNow();
  const deadline = useMemo(() => {
    if (load.status !== 'ready') return null;
    const minutes = minutesRemaining(load.article.lockExpiresAt, now);
    return minutes > 0 ? `Lock expires in ${String(minutes)} min` : 'Lock has expired';
  }, [load, now]);

  function addInlineComment() {
    if (!selection || draftComment.trim() === '') return;

    setInlineComments((existing) => [
      ...existing,
      {
        from: selection.from,
        to: selection.to,
        selectedText: selection.text.slice(0, 2000),
        comment: draftComment.trim(),
        errorType: draftErrorType,
      },
    ]);
    setDraftComment('');
    setSelection(null);
  }

  async function decide(decision: ReviewDecision) {
    if (!articleId) return;
    clear();
    setPending(decision);

    try {
      await reviewApi.submitReview(articleId, { decision, overallFeedback, inlineComments });
      void navigate('/reviews', { replace: true });
    } catch (error) {
      capture(error);
    } finally {
      setPending(null);
    }
  }

  if (load.status === 'loading') {
    return (
      <div className="space-y-6" aria-busy="true">
        <span className="sr-only" role="status">
          Opening the review…
        </span>
        <Skeleton className="h-8 w-2/3" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card padding="lg">
            <SkeletonText lines={6} />
          </Card>
          <Card padding="md">
            <SkeletonText lines={4} />
          </Card>
        </div>
      </div>
    );
  }

  if (load.status === 'error') {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorState title="Could not open this review" message={load.message} />
        <div className="text-center">
          <Link to="/reviews" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            Back to the review queue
          </Link>
        </div>
      </div>
    );
  }

  const { article } = load;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <Link
          to="/reviews"
          className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-ink"
        >
          <Icon name="chevronLeft" className="h-3.5 w-3.5" />
          Back to queue
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Version {article.versionNumber}</Badge>
          <Badge tone="warning" icon="clock">
            {deadline}
          </Badge>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={comparing}
            onClick={() => {
              setComparing((value) => !value);
            }}
          >
            {comparing ? 'Hide comparison' : 'Compare versions'}
          </Button>
        </div>
      </div>

      <header className="space-y-2 border-b border-line pb-5">
        <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-3xl">
          {article.title}
        </h1>
        <p className="text-sm text-muted">
          {article.author ? `${article.author.fullName} (@${article.author.username})` : 'Unknown'}
          {' · '}
          {article.category?.name ?? 'No category'}
        </p>
      </header>

      {errors.message && <Alert tone="error">{errors.message}</Alert>}
      {errors.fields['overallFeedback'] && (
        <Alert tone="error">{errors.fields['overallFeedback']}</Alert>
      )}

      {comparing && <VersionComparison articleId={article.articleId} />}

      {/* Earlier decisions on this article, each against the version it judged
          (docs/PRD.md §20). Renders nothing on a first review. */}
      <ReviewFeedback articleId={article.articleId} heading="Previous reviews" />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article className="rounded-xl border border-line bg-surface p-5 shadow-card sm:p-7">
          <EditorContent editor={editor} />
        </article>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-ink">Inline feedback</h2>

            {selection ? (
              <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
                <p className="text-xs text-muted">Selected: “{selection.text.slice(0, 80)}”</p>
                <label htmlFor="errorType" className="block text-xs font-medium text-ink">
                  Issue type
                </label>
                <select
                  id="errorType"
                  value={draftErrorType}
                  onChange={(event) => {
                    setDraftErrorType(event.target.value as InlineErrorType);
                  }}
                  className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink"
                >
                  {INLINE_ERROR_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type.toLowerCase()}
                    </option>
                  ))}
                </select>
                <textarea
                  aria-label="Inline comment"
                  rows={3}
                  value={draftComment}
                  placeholder="What should change here?"
                  onChange={(event) => {
                    setDraftComment(event.target.value);
                  }}
                  className="w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm text-ink placeholder:text-faint"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  block
                  icon="plus"
                  onClick={addInlineComment}
                  disabled={draftComment.trim() === ''}
                >
                  Add comment
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted">
                Select text in the article to attach a comment to it.
              </p>
            )}

            {inlineComments.length > 0 && (
              <ul className="space-y-2">
                {inlineComments.map((comment, index) => (
                  <li
                    key={`${String(comment.from)}-${String(index)}`}
                    className="rounded-lg border border-line bg-subtle p-2.5 text-xs"
                  >
                    <p className="font-medium text-ink">{comment.errorType.toLowerCase()}</p>
                    <p className="text-muted">“{comment.selectedText.slice(0, 60)}”</p>
                    <p className="mt-1 text-ink">{comment.comment}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineComments((existing) => existing.filter((_, i) => i !== index));
                      }}
                      className="mt-1.5 font-medium text-danger underline-offset-2 hover:underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <label htmlFor="overall" className="block text-sm font-semibold text-ink">
              Overall feedback
            </label>
            <textarea
              id="overall"
              rows={5}
              maxLength={10000}
              value={overallFeedback}
              placeholder="Required when requesting changes or rejecting."
              onChange={(event) => {
                setOverallFeedback(event.target.value);
              }}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-faint"
            />
            <p className="text-xs text-muted">
              Required when requesting changes or rejecting; optional on approval.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-ink">Decision</h2>
            <Button
              variant="primary"
              size="md"
              block
              icon="check"
              disabled={pending !== null && pending !== 'APPROVE'}
              pending={pending === 'APPROVE'}
              onClick={() => void decide('APPROVE')}
            >
              Approve
            </Button>
            <Button
              variant="secondary"
              size="md"
              block
              icon="edit"
              disabled={pending !== null && pending !== 'REQUEST_CHANGES'}
              pending={pending === 'REQUEST_CHANGES'}
              onClick={() => void decide('REQUEST_CHANGES')}
            >
              Request changes
            </Button>
            <Button
              variant="danger"
              size="md"
              block
              icon="close"
              disabled={pending !== null && pending !== 'REJECT'}
              pending={pending === 'REJECT'}
              onClick={() => void decide('REJECT')}
            >
              Reject
            </Button>
          </section>
        </aside>
      </div>
    </div>
  );
}
