import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import * as reviewApi from '../../features/reviews/review.api';
import type {
  ClaimedArticle,
  InlineErrorType,
  Review,
  ReviewDecision,
} from '../../features/reviews/review.types';
import { buildExtensions } from '../../features/articles/editor/editorExtensions';
import { VersionComparison } from '../../features/articles/VersionComparison';
import { ReviewFeedback } from '../../features/reviews/ReviewFeedback';
import { ApiRequestError } from '../../services/apiClient';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { useAuth } from '../../features/auth/useAuth';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';
import { Badge } from '../../components/ui/Badge';
import { minutesRemaining, useNow } from '../../features/reviews/useNow';
import {
  QUOTE_CONTEXT_LENGTH,
  buildTextMap,
  selectionText,
} from '../../features/reviews/annotations/anchoring';
import type { AnnotationSpec } from '../../features/reviews/annotations/annotationHighlights';
import {
  useAnnotationLayer,
  useAnnotationSync,
} from '../../features/reviews/annotations/useAnnotationLayer';
import { reviewDraftKey, useReviewDraft } from '../../features/reviews/annotations/useReviewDraft';
import {
  AnnotationList,
  AnnotationSummary,
} from '../../features/reviews/annotations/AnnotationList';
import type { AnnotationItem } from '../../features/reviews/annotations/annotationItems';
import { AnnotationPopover } from '../../features/reviews/annotations/AnnotationPopover';
import {
  AnnotationDialog,
  MAX_COMMENT_LENGTH,
} from '../../features/reviews/annotations/AnnotationDialog';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; article: ClaimedArticle }
  | { status: 'error'; message: string };

/** Longest passage one comment may quote — the server's `selectedText` limit. */
const MAX_PASSAGE_LENGTH = 2000;

interface Selection {
  from: number;
  to: number;
  text: string;
  /** Where to float the "Add comment" action, relative to the article. */
  top: number;
  left: number;
}

type DialogState =
  | {
      mode: 'create';
      from: number;
      to: number;
      text: string;
      comment?: string;
      errorType?: InlineErrorType;
    }
  | { mode: 'edit'; id: string };

/** Context either side of a passage, in the same form the server derives. */
function contextFor(editor: Editor, from: number, to: number) {
  const map = buildTextMap(editor.state.doc);
  const start = map.positions.findIndex((pos) => pos >= from);
  let end = -1;
  for (let i = map.positions.length - 1; i >= 0; i -= 1) {
    if ((map.positions[i] as number) < to) {
      end = i;
      break;
    }
  }
  if (start === -1 || end === -1) return { quotePrefix: '', quoteSuffix: '' };
  return {
    quotePrefix: map.text.slice(Math.max(0, start - QUOTE_CONTEXT_LENGTH - 1), start).trim(),
    quoteSuffix: map.text.slice(end + 1, end + 2 + QUOTE_CONTEXT_LENGTH).trim(),
  };
}

/**
 * Reviewer view (docs/UI-UX.md §8).
 *
 * Article + version + author + deadline + inline annotations + overall
 * feedback + Request Changes / Reject / Approve.
 *
 * Inline annotations: select a passage, choose "Add comment", and the passage
 * is highlighted with a numbered marker. Annotations can be edited or deleted
 * until the decision is submitted — after that the review is part of the
 * permanent, append-only history (docs/PRD.md §20). Comments from the
 * previous review are re-located in this version and shown alongside, marked
 * when their passage has changed.
 */
export function ReviewArticlePage() {
  const { articleId } = useParams<{ articleId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { errors, capture, clear } = useFormErrors();

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [history, setHistory] = useState<Review[] | null>(null);
  const [pending, setPending] = useState<ReviewDecision | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [reuse, setReuse] = useState<{ comment: string; errorType: InlineErrorType } | null>(null);
  const [comparing, setComparing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const article = load.status === 'ready' ? load.article : null;
  const draft = useReviewDraft(
    article && user ? reviewDraftKey(user.id, article.articleId, article.versionNumber) : null,
  );
  const layer = useAnnotationLayer();

  // The reviewed body is read-only; selection is used purely to anchor comments.
  const editor = useEditor(
    {
      extensions: buildExtensions({ editable: false, extra: [layer.extension] }),
      content: article?.content ?? undefined,
      editable: false,
      editorProps: { attributes: { class: 'prose-editor text-ink leading-relaxed' } },
      onSelectionUpdate: ({ editor: instance }) => {
        const { from, to } = instance.state.selection;
        const text = from === to ? '' : selectionText(instance.state.doc, from, to);
        const container = containerRef.current;
        if (text === '' || !container) {
          setSelection(null);
          return;
        }
        // Float the action just under the end of the selection; if the
        // browser cannot measure it, fall back to the top of the article.
        let top = 8;
        let left = 8;
        try {
          const end = instance.view.coordsAtPos(to, -1);
          const box = container.getBoundingClientRect();
          top = end.bottom - box.top + 6;
          left = Math.min(Math.max(end.left - box.left - 60, 8), Math.max(box.width - 150, 8));
        } catch {
          // Keep the fallback position.
        }
        setSelection({ from, to, text, top, left });
      },
    },
    [article?.articleId ?? null],
  );

  useEffect(() => {
    if (!articleId) return;
    const controller = new AbortController();
    let opened = false;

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
        opened = true;
        return reviewApi.fetchArticleReviews(articleId, controller.signal).then((result) => {
          if (!controller.signal.aborted) setHistory(result.reviews);
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (opened) {
          // The article opened; only the review history failed.
          setHistory([]);
          return;
        }
        setLoad({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not open this review.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [articleId]);

  // The most recent earlier review that left inline comments.
  const previous = useMemo(
    () => history?.find((review) => review.inlineComments.length > 0) ?? null,
    [history],
  );

  const draftItems: AnnotationItem[] = useMemo(
    () =>
      draft.annotations.map((annotation, index) => ({
        id: annotation.id,
        number: index + 1,
        selectedText: annotation.selectedText,
        comment: annotation.comment,
        errorType: annotation.errorType,
        tone: 'draft',
      })),
    [draft.annotations],
  );

  const previousItems: AnnotationItem[] = useMemo(
    () =>
      previous?.inlineComments.map((comment, index) => ({
        id: `prev-${String(index)}`,
        number: index + 1,
        selectedText: comment.selectedText,
        comment: comment.comment,
        errorType: comment.errorType,
        tone: 'previous',
      })) ?? [],
    [previous],
  );

  const specs: AnnotationSpec[] = useMemo(() => {
    const own = draft.annotations.map((annotation) => ({
      id: annotation.id,
      from: annotation.from,
      to: annotation.to,
      selectedText: annotation.selectedText,
      quotePrefix: annotation.quotePrefix,
      quoteSuffix: annotation.quoteSuffix,
      tone: 'draft' as const,
      // Drafts are written on this very version, which is immutable.
      exact: true,
    }));
    const earlier =
      previous?.inlineComments.map((comment, index) => ({
        id: `prev-${String(index)}`,
        from: comment.from,
        to: comment.to,
        selectedText: comment.selectedText,
        quotePrefix: comment.quotePrefix,
        quoteSuffix: comment.quoteSuffix,
        tone: 'previous' as const,
        exact: previous.articleVersionNumber === article?.versionNumber,
      })) ?? [];
    return [...own, ...earlier];
  }, [draft.annotations, previous, article?.versionNumber]);

  const { focusAnnotation } = useAnnotationSync(editor, specs, layer);

  const allItems = useMemo(() => [...draftItems, ...previousItems], [draftItems, previousItems]);
  const activeItem = allItems.find((item) => item.id === layer.activeId) ?? null;
  const anchoredItems = allItems.filter(
    (item) => layer.positions.get(item.id)?.status === 'anchored',
  );

  const stepActive = useCallback(
    (direction: 1 | -1) => {
      if (anchoredItems.length === 0) return;
      const index = anchoredItems.findIndex((item) => item.id === layer.activeId);
      const next = (index + direction + anchoredItems.length) % anchoredItems.length;
      focusAnnotation((anchoredItems[next] as AnnotationItem).id);
    },
    [anchoredItems, layer.activeId, focusAnnotation],
  );

  // Server field errors (`inlineComments.N`) shown against the right draft.
  const draftErrors = useMemo(() => {
    const mapped: Record<string, string> = {};
    draft.annotations.forEach((annotation, index) => {
      const message = errors.fields[`inlineComments.${String(index)}`];
      if (message) mapped[annotation.id] = message;
    });
    return mapped;
  }, [draft.annotations, errors.fields]);

  const now = useNow();
  const deadline = useMemo(() => {
    if (!article) return null;
    const minutes = minutesRemaining(article.lockExpiresAt, now);
    return minutes > 0 ? `Lock expires in ${String(minutes)} min` : 'Lock has expired';
  }, [article, now]);

  function openCreate() {
    if (!selection || selection.text.length > MAX_PASSAGE_LENGTH) return;
    setDialog({
      mode: 'create',
      from: selection.from,
      to: selection.to,
      text: selection.text,
      ...(reuse ? { comment: reuse.comment, errorType: reuse.errorType } : {}),
    });
  }

  function saveDialog(value: { comment: string; errorType: InlineErrorType }) {
    if (!dialog) return;
    if (dialog.mode === 'create') {
      if (!editor) return;
      const id = draft.addAnnotation({
        from: dialog.from,
        to: dialog.to,
        selectedText: dialog.text,
        ...contextFor(editor, dialog.from, dialog.to),
        comment: value.comment.slice(0, MAX_COMMENT_LENGTH),
        errorType: value.errorType,
      });
      setReuse(null);
      setSelection(null);
      layer.setActiveId(id);
    } else {
      draft.updateAnnotation(dialog.id, value);
    }
    setDialog(null);
  }

  function removeDraft(id: string) {
    draft.removeAnnotation(id);
    if (layer.activeId === id) layer.setActiveId(null);
  }

  async function decide(decision: ReviewDecision) {
    if (!articleId) return;
    clear();
    setPending(decision);

    try {
      await reviewApi.submitReview(articleId, {
        decision,
        overallFeedback: draft.overallFeedback,
        inlineComments: draft.annotations.map(({ from, to, selectedText, comment, errorType }) => ({
          from,
          to,
          selectedText,
          comment,
          errorType,
        })),
      });
      draft.clearDraft();
      // A reviewer who may publish lands on the publishing queue after an
      // approval, where the article is now waiting.
      const toPublishing =
        decision === 'APPROVE' &&
        user?.role === 'REVIEWER' &&
        user.permissions?.canPublish === true;
      void navigate('/reviews', { replace: true, state: toPublishing ? { tab: 'publish' } : null });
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

  if (load.status === 'error' || !article) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorState
          title="Could not open this review"
          message={load.status === 'error' ? load.message : 'Could not open this review.'}
        />
        <div className="text-center">
          <Link to="/reviews" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            Back to the review queue
          </Link>
        </div>
      </div>
    );
  }

  const selectionTooLong = selection !== null && selection.text.length > MAX_PASSAGE_LENGTH;
  const editing =
    dialog?.mode === 'edit' ? draft.annotations.find((a) => a.id === dialog.id) : undefined;
  const activeIsDraft = activeItem?.tone === 'draft';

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
      <ReviewFeedback
        articleId={article.articleId}
        heading="Previous reviews"
        reviews={history}
        annotatedReviewId={previous?.id ?? null}
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <article
          ref={containerRef}
          aria-label="Article under review"
          className="relative rounded-xl border border-line bg-surface p-5 shadow-card sm:p-7"
        >
          <EditorContent editor={editor} />

          {selection && dialog === null && (
            <div
              className="absolute z-20"
              style={{ top: selection.top, left: selection.left }}
              // Keep the text selection while the button is pressed.
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <Button
                variant="primary"
                size="sm"
                icon="comment"
                disabled={selectionTooLong}
                title={
                  selectionTooLong
                    ? `Select at most ${MAX_PASSAGE_LENGTH.toLocaleString()} characters`
                    : undefined
                }
                onClick={openCreate}
              >
                {reuse ? 'Attach comment here' : 'Add comment'}
              </Button>
            </div>
          )}

          <AnnotationPopover
            editor={editor}
            containerRef={containerRef}
            item={dialog === null ? activeItem : null}
            position={activeItem ? layer.positions.get(activeItem.id) : undefined}
            total={anchoredItems.length}
            onClose={() => {
              layer.setActiveId(null);
            }}
            onStep={stepActive}
            actions={
              activeItem && activeIsDraft ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="edit"
                    onClick={() => {
                      setDialog({ mode: 'edit', id: activeItem.id });
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    onClick={() => {
                      removeDraft(activeItem.id);
                    }}
                  >
                    Delete
                  </Button>
                </>
              ) : activeItem ? (
                <span className="text-xs text-faint">From the previous review</span>
              ) : null
            }
          />
        </article>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <section className="space-y-3" aria-labelledby="inline-annotations">
            <h2 id="inline-annotations" className="text-sm font-semibold text-ink">
              Inline comments
            </h2>

            {reuse && (
              <Alert tone="info">
                Select the passage this comment now applies to, then choose “Attach comment here”.{' '}
                <button
                  type="button"
                  className="font-medium underline"
                  onClick={() => {
                    setReuse(null);
                  }}
                >
                  Cancel
                </button>
              </Alert>
            )}

            {selection ? (
              <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
                <p className="text-xs text-muted">
                  Selected: “{selection.text.slice(0, 80)}
                  {selection.text.length > 80 ? '…' : ''}”
                </p>
                {selectionTooLong ? (
                  <p className="text-xs font-medium text-danger">
                    Select a shorter passage — at most {MAX_PASSAGE_LENGTH.toLocaleString()}{' '}
                    characters.
                  </p>
                ) : (
                  <Button variant="secondary" size="sm" block icon="comment" onClick={openCreate}>
                    Comment on selection
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted">
                Select text in the article, then choose “Add comment” to attach a note to that exact
                passage.
              </p>
            )}

            {draftItems.length > 0 && (
              <div className="space-y-2">
                <AnnotationSummary
                  items={draftItems}
                  positions={layer.positions}
                  activeId={layer.activeId}
                  onNavigate={focusAnnotation}
                />
                <AnnotationList
                  label="Your comments"
                  items={draftItems}
                  positions={layer.positions}
                  activeId={layer.activeId}
                  onSelect={focusAnnotation}
                  errors={draftErrors}
                  renderActions={(item) => (
                    <>
                      <button
                        type="button"
                        className="font-medium text-accent underline-offset-2 hover:underline"
                        onClick={() => {
                          setDialog({ mode: 'edit', id: item.id });
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="font-medium text-danger underline-offset-2 hover:underline"
                        onClick={() => {
                          removeDraft(item.id);
                        }}
                      >
                        Delete
                      </button>
                    </>
                  )}
                />
                <p className="text-xs text-faint">
                  Drafts stay in this browser tab and are sent with your decision. After that the
                  review is final.
                </p>
              </div>
            )}

            {previous && previousItems.length > 0 && (
              <div className="space-y-2 border-t border-line pt-3">
                <h3 className="text-xs font-semibold text-ink">
                  From the review of version {previous.articleVersionNumber}
                </h3>
                <AnnotationList
                  label="Comments from the previous review"
                  items={previousItems}
                  positions={layer.positions}
                  activeId={layer.activeId}
                  onSelect={focusAnnotation}
                  renderActions={(item) =>
                    layer.positions.get(item.id)?.status !== 'anchored' ? (
                      <button
                        type="button"
                        className="font-medium text-accent underline-offset-2 hover:underline"
                        onClick={() => {
                          setReuse({ comment: item.comment, errorType: item.errorType });
                        }}
                      >
                        Re-anchor as a new comment
                      </button>
                    ) : null
                  }
                />
              </div>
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
              value={draft.overallFeedback}
              placeholder="Required when requesting changes or rejecting."
              onChange={(event) => {
                draft.setOverallFeedback(event.target.value);
              }}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink placeholder:text-faint"
            />
            <p className="text-xs text-muted">
              Required when requesting changes or rejecting; optional on approval. General feedback
              is kept separate from the inline comments.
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

      {dialog?.mode === 'create' && (
        <AnnotationDialog
          mode="create"
          passage={dialog.text}
          {...(dialog.comment !== undefined ? { initialComment: dialog.comment } : {})}
          {...(dialog.errorType !== undefined ? { initialErrorType: dialog.errorType } : {})}
          onSave={saveDialog}
          onCancel={() => {
            setDialog(null);
          }}
        />
      )}

      {dialog?.mode === 'edit' && editing && (
        <AnnotationDialog
          mode="edit"
          passage={editing.selectedText}
          initialComment={editing.comment}
          initialErrorType={editing.errorType}
          onSave={saveDialog}
          onCancel={() => {
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
