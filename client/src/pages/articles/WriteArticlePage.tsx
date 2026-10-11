import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Editor, JSONContent } from '@tiptap/react';
import * as articleApi from '../../features/articles/article.api';
import type {
  ArticleDetail,
  ArticleStatus,
  Category,
  Tag,
} from '../../features/articles/article.types';
import {
  canStartRevision,
  canSubmit,
  canWithdraw,
  isEditable,
  readOnlyReason,
  statusLabel,
  statusTone,
  submitLabel,
} from '../../features/articles/articleStatus';
import * as reviewApi from '../../features/reviews/review.api';
import type { Review } from '../../features/reviews/review.types';
import type { AnnotationSpec } from '../../features/reviews/annotations/annotationHighlights';
import type { AnnotationItem } from '../../features/reviews/annotations/annotationItems';
import {
  useAnnotationLayer,
  useAnnotationSync,
} from '../../features/reviews/annotations/useAnnotationLayer';
import { AnnotationPopover } from '../../features/reviews/annotations/AnnotationPopover';
import { AuthorAnnotationPanel } from '../../features/reviews/annotations/AuthorAnnotationPanel';
import { Badge } from '../../components/ui/Badge';
import { ReviewFeedback } from '../../features/reviews/ReviewFeedback';
import { VersionComparison } from '../../features/articles/VersionComparison';
import { ArticleEditor } from '../../features/articles/editor/ArticleEditor';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { describeSaveState, useAutosave } from '../../features/articles/useAutosave';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClass, controlClass } from '../../components/ui/buttonStyles';
import { Card } from '../../components/ui/Card';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { SelectField } from '../../components/ui/FormField';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; article: ArticleDetail }
  | { status: 'error'; message: string };

/**
 * The article editor (docs/UI-UX.md §7).
 *
 * Layout follows the documented order: Back, Title, editor, Category, Tags,
 * Save Draft, Preview, Submit.
 *
 * Which workflow actions appear depends on the article's status; the server
 * re-validates every transition, so the UI can only ever hide a legal action,
 * never authorise an illegal one.
 *
 * `editorSession` identifies this editing session; the route keys the page on
 * it so each visit to `/write` starts clean (see AppRoutes).
 */
export function WriteArticlePage({ editorSession }: { editorSession: string }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { errors, capture, clear } = useFormErrors();

  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [newTag, setNewTag] = useState('');
  const [previewing, setPreviewing] = useState(false);
  // Lazy initialiser: reading the clock during render would be impure.
  const [now, setNow] = useState(() => Date.now());
  // Workflow state, kept separate from `load` so transitions re-render without
  // re-fetching the whole article.
  const [status, setStatus] = useState<ArticleStatus>('DRAFT');
  const [workflowPending, setWorkflowPending] = useState(false);
  const [workflowMessage, setWorkflowMessage] = useState<string | null>(null);
  // True once the author has cut a version no reviewer has seen. The server is
  // the authority; this only decides whether to offer the editor.
  const [hasOpenRevision, setHasOpenRevision] = useState(false);
  const [versionNumber, setVersionNumber] = useState(0);
  const [comparing, setComparing] = useState(false);
  // Review history, when this page fetched it; `undefined` lets the feedback
  // section fetch its own.
  const [reviews, setReviews] = useState<Review[] | undefined>(undefined);
  const [bodyEditor, setBodyEditor] = useState<Editor | null>(null);
  const annotationContainerRef = useRef<HTMLDivElement>(null);
  const annotationLayer = useAnnotationLayer();
  const annotationExtensions = useMemo(
    () => [annotationLayer.extension],
    [annotationLayer.extension],
  );

  // Held in a ref so autosave always sends the newest body without making the
  // save callback change identity on every keystroke.
  const contentRef = useRef<JSONContent | null>(null);
  const articleIdRef = useRef<string | null>(id ?? null);
  // The id of an article this page created itself. Its URL then changes to
  // `/write/:id`, but the page already holds everything the server has — and
  // possibly newer, unsaved edits — so it must not reload over them.
  const createdHereRef = useRef<string | null>(null);
  // The body the editor mounts with, and what the preview and read-only views
  // render. The editor unmounts whenever one of those views is shown, so this
  // is brought up to date with the live body each time that happens —
  // otherwise returning to the editor would remount it with stale text.
  const [initialContent, setInitialContent] = useState<JSONContent | null>(null);

  const save = useCallback(
    async (signal: AbortSignal): Promise<void> => {
      const payload = {
        title,
        categoryId: categoryId === '' ? null : categoryId,
        tagIds,
        ...(contentRef.current ? { content: contentRef.current } : {}),
      };

      const currentId = articleIdRef.current;

      if (currentId === null) {
        const created = await articleApi.createArticle(payload);
        articleIdRef.current = created.article.id;
        createdHereRef.current = created.article.id;
        // Replace so Back does not return to an empty /write. Carrying the
        // editing session keeps this same page instance (see AppRoutes).
        void navigate(`/write/${created.article.id}`, {
          replace: true,
          state: { editorSession },
        });
        return;
      }

      await articleApi.updateArticle(currentId, payload, signal);
    },
    [title, categoryId, tagIds, navigate, editorSession],
  );

  const { state: saveState, schedule, saveNow } = useAutosave(save);

  // Load metadata lists and, when editing, the existing draft.
  useEffect(() => {
    if (id !== undefined && id === createdHereRef.current) return;

    const controller = new AbortController();

    async function bootstrap(): Promise<void> {
      try {
        const [categoryResult, tagResult] = await Promise.all([
          articleApi.fetchCategories(controller.signal),
          articleApi.fetchTags(controller.signal),
        ]);

        if (controller.signal.aborted) return;
        setCategories(categoryResult.categories);
        setTags(tagResult.tags);

        if (!id) {
          setInitialContent(null);
          setLoad({
            status: 'ready',
            article: {
              id: '',
              title: '',
              slug: '',
              status: 'DRAFT',
              category: null,
              tags: [],
              publication: { scheduledAt: null, publishedAt: null, unpublishedAt: null },
              featured: {
                isFeatured: false,
                featuredAt: null,
                nominationStatus: 'NONE',
                nominatedAt: null,
              },
              createdAt: '',
              updatedAt: '',
              authorId: '',
              currentVersionId: null,
              versionNumber: 0,
              content: null,
            },
          });
          return;
        }

        const list = await articleApi.fetchMyArticles(undefined, controller.signal);
        const summary = list.articles.find((item) => item.id === id);

        if (!summary) {
          setLoad({ status: 'error', message: 'This draft could not be found.' });
          return;
        }

        const detail = await articleApi.fetchArticleBySlug(summary.slug, controller.signal);
        if (controller.signal.aborted) return;

        // `editorial` is present because this is the author's own article; the
        // server omits it on a public read.
        const editorial = detail.editorial;

        if (!editorial) {
          setLoad({ status: 'error', message: 'This draft could not be found.' });
          return;
        }

        setTitle(detail.article.title);
        setCategoryId(detail.article.category?.id ?? '');
        setTagIds(detail.article.tags.map((tag) => tag.id));
        setStatus(editorial.status);
        setVersionNumber(editorial.versionNumber);
        contentRef.current = detail.article.content;
        setInitialContent(detail.article.content);
        setLoad({
          status: 'ready',
          article: {
            ...summary,
            authorId: '',
            currentVersionId: editorial.currentVersionId,
            versionNumber: editorial.versionNumber,
            content: detail.article.content,
            status: editorial.status,
            publication: editorial.publication,
            featured: editorial.featured,
          },
        });

        if (editorial.status !== 'DRAFT') {
          const history = await reviewApi.fetchArticleReviews(id, controller.signal);
          if (controller.signal.aborted) return;
          setReviews(history.reviews);
          if (editorial.status === 'CHANGES_REQUESTED') {
            // A revision is open when no review points at the current version —
            // the same rule the server enforces before accepting an edit.
            setHasOpenRevision(
              !history.reviews.some(
                (review) => review.articleVersionId === editorial.currentVersionId,
              ),
            );
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoad({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not open the editor.',
        });
      }
    }

    void bootstrap();
    return () => {
      controller.abort();
    };
  }, [id]);

  // Refreshes the "Saved N seconds ago" label.
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 5000);
    return () => {
      clearInterval(timer);
    };
  }, []);

  const saveLabel = useMemo(() => describeSaveState(saveState, now), [saveState, now]);

  // The most recent review's inline comments, highlighted in the body
  // (docs/USER-FLOWS.md §9). Earlier reviews stay listed as text only.
  const annotatedReview = useMemo(() => {
    const latest = reviews?.[0];
    return latest && latest.inlineComments.length > 0 ? latest : null;
  }, [reviews]);
  const currentVersionId = load.status === 'ready' ? load.article.currentVersionId : null;

  const annotationItems: AnnotationItem[] = useMemo(
    () =>
      annotatedReview?.inlineComments.map((comment, index) => ({
        id: `review-${String(index)}`,
        number: index + 1,
        selectedText: comment.selectedText,
        comment: comment.comment,
        errorType: comment.errorType,
        tone: 'review',
      })) ?? [],
    [annotatedReview],
  );

  const annotationSpecs: AnnotationSpec[] = useMemo(
    () =>
      annotatedReview?.inlineComments.map((comment, index) => ({
        id: `review-${String(index)}`,
        from: comment.from,
        to: comment.to,
        selectedText: comment.selectedText,
        quotePrefix: comment.quotePrefix,
        quoteSuffix: comment.quoteSuffix,
        tone: 'review' as const,
        // The reviewed version itself: its stored offsets are authoritative
        // (and still re-checked). A revision is searched by text and context.
        exact: annotatedReview.articleVersionId === currentVersionId && !hasOpenRevision,
      })) ?? [],
    [annotatedReview, currentVersionId, hasOpenRevision],
  );

  const { focusAnnotation } = useAnnotationSync(bodyEditor, annotationSpecs, annotationLayer);

  const anchoredAnnotations = annotationItems.filter(
    (item) => annotationLayer.positions.get(item.id)?.status === 'anchored',
  );
  const activeAnnotation =
    annotationItems.find((item) => item.id === annotationLayer.activeId) ?? null;

  const stepAnnotation = useCallback(
    (direction: 1 | -1) => {
      if (anchoredAnnotations.length === 0) return;
      const index = anchoredAnnotations.findIndex((item) => item.id === annotationLayer.activeId);
      const next = (index + direction + anchoredAnnotations.length) % anchoredAnnotations.length;
      focusAnnotation((anchoredAnnotations[next] as AnnotationItem).id);
    },
    [anchoredAnnotations, annotationLayer.activeId, focusAnnotation],
  );

  const annotationPopover =
    annotationItems.length > 0 ? (
      <AnnotationPopover
        editor={bodyEditor}
        containerRef={annotationContainerRef}
        item={activeAnnotation}
        position={activeAnnotation ? annotationLayer.positions.get(activeAnnotation.id) : undefined}
        total={anchoredAnnotations.length}
        onClose={() => {
          annotationLayer.setActiveId(null);
        }}
        onStep={stepAnnotation}
      />
    ) : undefined;

  function handleContentChange(content: JSONContent) {
    contentRef.current = content;
    clear();
    schedule();
  }

  async function handleManualSave() {
    clear();
    try {
      await saveNow();
    } catch (error) {
      capture(error);
    }
  }

  async function handleAddTag() {
    const name = newTag.trim();
    if (name === '') return;

    try {
      const created = await articleApi.createTag(name);
      setTags((existing) =>
        existing.some((tag) => tag.id === created.tag.id) ? existing : [...existing, created.tag],
      );
      setTagIds((existing) =>
        existing.includes(created.tag.id) ? existing : [...existing, created.tag.id],
      );
      setNewTag('');
      schedule();
    } catch (error) {
      capture(error);
    }
  }

  /**
   * Run a workflow transition.
   *
   * Any pending autosave is flushed first, so the reviewer receives the
   * author's latest text rather than whatever the last debounce happened to
   * persist.
   */
  async function runTransition(
    action: (articleId: string) => Promise<{ article: ArticleDetail }>,
    successMessage: string,
  ) {
    const articleId = articleIdRef.current;
    if (articleId === null) return;

    clear();
    setWorkflowMessage(null);
    setWorkflowPending(true);

    try {
      if (isEditable(status, hasOpenRevision)) await saveNow();
      const result = await action(articleId);
      setStatus(result.article.status);
      setVersionNumber(result.article.versionNumber);
      // The editor closes on this transition and the page falls back to the
      // read-only view, which must show what was just sent rather than the
      // body this page was opened with.
      setInitialContent(result.article.content);
      contentRef.current = result.article.content;
      // Whatever was open is now with a reviewer again.
      setHasOpenRevision(false);
      setWorkflowMessage(successMessage);
    } catch (error) {
      capture(error);
    } finally {
      setWorkflowPending(false);
    }
  }

  /**
   * Start a revision (docs/PRD.md §18).
   *
   * Appends a new version carrying the current content forward and leaves
   * every earlier version untouched, which is what reopens the editor.
   */
  async function handleStartRevision() {
    const articleId = articleIdRef.current;
    if (articleId === null) return;

    clear();
    setWorkflowMessage(null);
    setWorkflowPending(true);

    try {
      const result = await articleApi.createVersion(articleId);
      setVersionNumber(result.version.versionNumber);
      setHasOpenRevision(true);
      setComparing(false);
      setWorkflowMessage(
        `Version ${String(result.version.versionNumber)} started. Earlier versions are kept as they were.`,
      );
    } catch (error) {
      capture(error);
    } finally {
      setWorkflowPending(false);
    }
  }

  function toggleTag(tagId: string) {
    setTagIds((existing) =>
      existing.includes(tagId) ? existing.filter((id) => id !== tagId) : [...existing, tagId],
    );
    schedule();
  }

  if (load.status === 'loading') {
    return (
      <div className="mx-auto max-w-6xl space-y-6" aria-busy="true">
        <span className="sr-only" role="status">
          Opening the editor…
        </span>
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="space-y-5">
            <Skeleton className="h-11 w-2/3" />
            <Card padding="lg" className="space-y-4">
              <SkeletonText lines={4} />
              <SkeletonText lines={3} />
            </Card>
          </div>
          <Skeleton className="hidden h-72 rounded-xl xl:block" />
        </div>
      </div>
    );
  }

  if (load.status === 'error') {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <ErrorState title="Could not open the editor" message={load.message} />
        <div className="text-center">
          <Link
            to="/dashboard/articles"
            className={buttonClass({ variant: 'secondary', size: 'sm' })}
          >
            Back to my articles
          </Link>
        </div>
      </div>
    );
  }

  const editable = isEditable(status, hasOpenRevision);
  const isDraft = status === 'DRAFT';
  const saveTone =
    saveState.status === 'error'
      ? 'bg-danger'
      : saveState.status === 'saving'
        ? 'animate-pulse bg-warning'
        : saveState.status === 'saved'
          ? 'bg-positive'
          : 'bg-line-strong';

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* The action bar follows the author down a long draft, so Save and
          Submit are never a scroll away (docs/UI-UX.md §7). It is always one
          row: on a phone the actions scroll sideways under the status rather
          than stacking into a bar that eats half the screen. */}
      <div className="glass sticky top-[4.5rem] z-30 -mx-2 rounded-xl border px-2 py-2 sm:mx-0 sm:px-3">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/dashboard/articles"
              aria-label="Back to my articles"
              className={buttonClass({
                variant: 'ghost',
                size: 'sm',
                iconOnly: true,
                className: 'pointer-coarse:h-11 pointer-coarse:w-11',
              })}
            >
              <Icon name="chevronLeft" className="h-4 w-4" />
            </Link>
            <Badge tone={statusTone(status)} dot>
              {statusLabel(status)}
            </Badge>
            {versionNumber > 0 && (
              <Badge tone="neutral" className="font-mono">
                v{versionNumber}
              </Badge>
            )}
            {editable && (
              <span
                role="status"
                aria-live="polite"
                className={`flex items-center gap-1.5 text-xs ${
                  saveState.status === 'error' ? 'text-danger' : 'text-faint'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300 ${saveTone} ${
                    saveState.status === 'saving' ? 'animate-pulse' : ''
                  }`}
                />
                {/* On a phone the dot alone carries the state; the words are
                    still announced. */}
                <span className="max-md:sr-only">
                  {saveLabel || 'All changes save automatically'}
                </span>
              </span>
            )}
          </div>

          <div className="no-scrollbar -my-1 flex min-w-0 items-center gap-2 overflow-x-auto py-1 [mask-image:linear-gradient(to_right,transparent,#000_0.75rem,#000_calc(100%-0.75rem),transparent)] sm:[mask-image:none]">
            <span aria-hidden="true" className="w-1 shrink-0 sm:hidden" />
            {editable && !previewing && (
              <a
                href="#article-details"
                className={`xl:hidden ${buttonClass({ variant: 'ghost', size: 'sm' })}`}
              >
                <Icon name="sliders" className="h-3.5 w-3.5" />
                Details
              </a>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={previewing ? 'edit' : 'eye'}
              onClick={() => {
                // Entering preview unmounts the editor: capture the live body
                // so the preview shows it and the editor remounts with it.
                if (!previewing) setInitialContent(contentRef.current);
                setPreviewing(!previewing);
              }}
            >
              {previewing ? 'Back to editing' : 'Preview'}
            </Button>

            {!isDraft && articleIdRef.current !== null && (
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
            )}

            {editable && (
              <Button
                variant="secondary"
                size="sm"
                pending={saveState.status === 'saving'}
                onClick={() => void handleManualSave()}
              >
                Save draft
              </Button>
            )}

            {canStartRevision(status, hasOpenRevision) && (
              <Button
                variant="primary"
                size="sm"
                pending={workflowPending}
                disabled={articleIdRef.current === null}
                onClick={() => void handleStartRevision()}
              >
                Start a revision
              </Button>
            )}

            {canSubmit(status, hasOpenRevision) && (
              <Button
                variant="primary"
                size="sm"
                icon="send"
                pending={workflowPending}
                disabled={articleIdRef.current === null}
                onClick={() =>
                  void runTransition(
                    articleApi.submitArticle,
                    status === 'CHANGES_REQUESTED'
                      ? 'Resubmitted for review.'
                      : 'Submitted for review.',
                  )
                }
              >
                {submitLabel(status)}
              </Button>
            )}

            {canWithdraw(status) && (
              <Button
                variant="secondary"
                size="sm"
                pending={workflowPending}
                onClick={() =>
                  void runTransition(
                    articleApi.withdrawArticle,
                    'Withdrawn. This article is a draft again.',
                  )
                }
              >
                Withdraw
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {errors.message && <Alert tone="error">{errors.message}</Alert>}
        {errors.fields['title'] && <Alert tone="error">{errors.fields['title']}</Alert>}
        {errors.fields['content'] && <Alert tone="error">{errors.fields['content']}</Alert>}
        {workflowMessage && <Alert tone="success">{workflowMessage}</Alert>}
        {!editable && <Alert tone="info">{readOnlyReason(status)}</Alert>}
        {editable && status === 'CHANGES_REQUESTED' && (
          <Alert tone="info">
            You are editing version {versionNumber}. Resubmit when you are ready — the versions a
            reviewer has already read stay exactly as they were.
          </Alert>
        )}

        {/* Reviewer feedback, once there is any. Renders nothing otherwise. */}
        {articleIdRef.current !== null && !isDraft && (
          <ReviewFeedback
            articleId={articleIdRef.current}
            reviews={reviews}
            annotatedReviewId={previewing ? null : (annotatedReview?.id ?? null)}
          />
        )}

        {annotatedReview && !previewing && (
          <AuthorAnnotationPanel
            review={annotatedReview}
            items={annotationItems}
            positions={annotationLayer.positions}
            activeId={annotationLayer.activeId}
            onNavigate={focusAnnotation}
          />
        )}

        {articleIdRef.current !== null && comparing && (
          <VersionComparison articleId={articleIdRef.current} />
        )}
      </div>

      {previewing || !editable ? (
        <article className="mx-auto max-w-[42rem] py-4">
          <p className="mb-4 font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
            {previewing ? 'Preview' : 'Read-only'}
          </p>
          <h1 className="mb-8 text-[2rem] leading-[1.1] font-bold tracking-[-0.04em] text-balance text-ink sm:text-[2.75rem]">
            {title.trim() === '' ? 'Untitled draft' : title}
          </h1>
          {/* Once the article leaves DRAFT the body is frozen, so it is shown
              read-only rather than in an editor that could not save. */}
          {previewing ? (
            <ArticleContent content={initialContent} />
          ) : (
            <ArticleContent
              content={initialContent}
              extensions={annotationExtensions}
              onEditor={setBodyEditor}
              overlayRef={annotationContainerRef}
              overlay={annotationPopover}
            />
          )}
        </article>
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-5">
            {/* The visible title is an input, so the page needs its own heading. */}
            <h1 className="sr-only">Article editor</h1>
            <div className="space-y-1.5 px-1">
              <label htmlFor="title" className="sr-only">
                Title
              </label>
              <input
                id="title"
                value={title}
                placeholder="Article title"
                aria-invalid={errors.fields['title'] ? true : undefined}
                aria-describedby={errors.fields['title'] ? 'title-error' : undefined}
                onChange={(event) => {
                  setTitle(event.target.value);
                  schedule();
                }}
                className={`w-full border-0 bg-transparent px-0 text-[1.875rem] leading-tight font-bold tracking-[-0.035em] text-ink placeholder:text-faint/70 focus:outline-none focus-visible:outline-none sm:text-[2.5rem] ${
                  errors.fields['title'] ? 'underline decoration-danger decoration-2' : ''
                }`}
              />
              {errors.fields['title'] && (
                <p id="title-error" className="text-xs font-medium text-danger">
                  {errors.fields['title']}
                </p>
              )}
            </div>

            <ArticleEditor
              initialContent={initialContent}
              onChange={handleContentChange}
              extensions={annotationExtensions}
              onEditor={setBodyEditor}
              overlayRef={annotationContainerRef}
              overlay={annotationPopover}
            />
          </div>

          <aside
            id="article-details"
            className="scroll-mt-36 space-y-4 xl:sticky xl:top-[9.5rem] xl:self-start"
          >
            <Card padding="md" className="space-y-6">
              <div className="space-y-1">
                <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
                  Details
                </p>
                <p className="text-xs text-muted">
                  How readers will find this article once it is published.
                </p>
              </div>

              <SelectField
                id="category"
                label="Category"
                value={categoryId}
                error={errors.fields['categoryId']}
                hint="Categories drive Explore, the category pages and readers' feeds."
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  schedule();
                }}
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </SelectField>

              <div className="space-y-1.5">
                <label htmlFor="new-tag" className="block text-sm font-medium text-ink">
                  Tags
                </label>

                <div className="flex gap-2">
                  <input
                    id="new-tag"
                    value={newTag}
                    placeholder="Add a tag"
                    aria-invalid={errors.fields['name'] ? true : undefined}
                    aria-describedby={errors.fields['name'] ? 'new-tag-error' : undefined}
                    onChange={(event) => {
                      setNewTag(event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handleAddTag();
                      }
                    }}
                    className={controlClass(Boolean(errors.fields['name']), 'h-9 min-w-0 flex-1')}
                  />
                  <Button
                    variant="secondary"
                    size="md"
                    icon="plus"
                    onClick={() => void handleAddTag()}
                  >
                    Add
                  </Button>
                </div>
                {/* The tag endpoint reports its rule under `name`; without this
                    the only feedback was the generic banner at the top. */}
                {errors.fields['name'] && (
                  <p id="new-tag-error" className="text-xs font-medium text-danger">
                    {errors.fields['name']}
                  </p>
                )}

                <ul className="flex flex-wrap gap-1.5 pt-1.5">
                  {tags.map((tag) => {
                    const selected = tagIds.includes(tag.id);
                    return (
                      <li key={tag.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            toggleTag(tag.id);
                          }}
                          className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-xs transition-[background-color,color,box-shadow] duration-150 ring-1 ring-inset pointer-coarse:py-2 ${
                            selected
                              ? 'bg-accent-soft text-accent ring-accent/40'
                              : 'bg-surface text-muted ring-line hover:bg-subtle hover:text-ink'
                          }`}
                        >
                          {tag.name}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {errors.fields['tagIds'] && (
                  <p className="text-xs font-medium text-danger">{errors.fields['tagIds']}</p>
                )}
              </div>
            </Card>

            <Card variant="outline" padding="md" className="space-y-3 bg-surface/40">
              <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
                Writing tips
              </p>
              <ul className="space-y-2.5 text-xs leading-relaxed text-muted">
                <li className="flex gap-2">
                  <Icon name="image" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  The first image in the article becomes its cover in lists.
                </li>
                <li className="flex gap-2">
                  <Icon name="list" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  Headings build the reader's table of contents.
                </li>
                <li className="flex gap-2">
                  <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                  Submit when it is ready — a club reviewer reads every article.
                </li>
              </ul>
            </Card>
          </aside>
        </div>
      )}
    </div>
  );
}
