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
import { StatusPill } from '../../components/ui/StatusPill';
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
      editorProps: { attributes: { class: 'prose-editor text-slate-800 leading-relaxed' } },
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
      <p className="text-sm text-slate-500" role="status">
        Opening the review…
      </p>
    );
  }

  if (load.status === 'error') {
    return (
      <div className="space-y-4">
        <Alert tone="error">{load.message}</Alert>
        <Link to="/reviews" className="text-sm underline hover:text-slate-900">
          Back to the review queue
        </Link>
      </div>
    );
  }

  const { article } = load;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/reviews" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to queue
        </Link>
        <div className="flex items-center gap-3">
          <StatusPill tone="neutral">Version {article.versionNumber}</StatusPill>
          <button
            type="button"
            aria-pressed={comparing}
            onClick={() => {
              setComparing((value) => !value);
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {comparing ? 'Hide comparison' : 'Compare versions'}
          </button>
          <span className="text-sm text-slate-600">{deadline}</span>
        </div>
      </div>

      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">{article.title}</h1>
        <p className="text-sm text-slate-600">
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
        <article className="rounded-lg border border-slate-200 p-5">
          <EditorContent editor={editor} />
        </article>

        <aside className="space-y-6">
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Inline feedback</h2>

            {selection ? (
              <div className="space-y-2 rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Selected: “{selection.text.slice(0, 80)}”</p>
                <label htmlFor="errorType" className="block text-xs font-medium text-slate-700">
                  Issue type
                </label>
                <select
                  id="errorType"
                  value={draftErrorType}
                  onChange={(event) => {
                    setDraftErrorType(event.target.value as InlineErrorType);
                  }}
                  className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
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
                  className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
                />
                <button
                  type="button"
                  onClick={addInlineComment}
                  disabled={draftComment.trim() === ''}
                  className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Add comment
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select text in the article to attach a comment to it.
              </p>
            )}

            {inlineComments.length > 0 && (
              <ul className="space-y-2">
                {inlineComments.map((comment, index) => (
                  <li
                    key={`${String(comment.from)}-${String(index)}`}
                    className="rounded-md bg-slate-50 p-2 text-xs"
                  >
                    <p className="font-medium text-slate-700">{comment.errorType.toLowerCase()}</p>
                    <p className="text-slate-500">“{comment.selectedText.slice(0, 60)}”</p>
                    <p className="mt-1 text-slate-800">{comment.comment}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineComments((existing) => existing.filter((_, i) => i !== index));
                      }}
                      className="mt-1 text-rose-700 underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <label htmlFor="overall" className="block text-sm font-semibold text-slate-900">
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
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Decision</h2>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void decide('APPROVE')}
              className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {pending === 'APPROVE' ? 'Approving…' : 'Approve'}
            </button>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void decide('REQUEST_CHANGES')}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {pending === 'REQUEST_CHANGES' ? 'Sending…' : 'Request changes'}
            </button>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void decide('REJECT')}
              className="w-full rounded-md border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
            >
              {pending === 'REJECT' ? 'Rejecting…' : 'Reject'}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
