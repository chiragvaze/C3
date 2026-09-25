import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { JSONContent } from '@tiptap/react';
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
import { buttonClass } from '../../components/ui/buttonStyles';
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

        if (editorial.status === 'CHANGES_REQUESTED') {
          // A revision is open when no review points at the current version —
          // the same rule the server enforces before accepting an edit.
          const history = await reviewApi.fetchArticleReviews(id, controller.signal);
          if (controller.signal.aborted) return;
          setHasOpenRevision(
            !history.reviews.some(
              (review) => review.articleVersionId === editorial.currentVersionId,
            ),
          );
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
      <div className="mx-auto max-w-3xl space-y-6" aria-busy="true">
        <span className="sr-only" role="status">
          Opening the editor…
        </span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-10 w-full" />
        <Card padding="lg" className="space-y-4">
          <SkeletonText lines={4} />
          <SkeletonText lines={3} />
        </Card>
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

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* The action bar follows the author down a long draft, so Save and
          Submit are never a scroll away (docs/UI-UX.md §7). */}
      <div className="sticky top-16 z-30 -mx-4 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/dashboard/articles"
              aria-label="Back to my articles"
              className={buttonClass({ variant: 'ghost', size: 'sm', iconOnly: true })}
            >
              <Icon name="chevronLeft" className="h-4 w-4" />
            </Link>
            <Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>
            {versionNumber > 0 && <Badge tone="neutral">Version {versionNumber}</Badge>}
            <span
              role="status"
              aria-live="polite"
              className={`hidden text-xs sm:inline ${
                saveState.status === 'error' ? 'text-danger' : 'text-faint'
              }`}
            >
              {editable ? saveLabel : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

        {/* On a phone the save state moves under the buttons rather than
            competing with them for the same row. */}
        <p
          role="status"
          aria-live="polite"
          className={`mt-1 text-xs sm:hidden ${
            saveState.status === 'error' ? 'text-danger' : 'text-faint'
          }`}
        >
          {editable ? saveLabel : ''}
        </p>
      </div>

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
        <ReviewFeedback articleId={articleIdRef.current} />
      )}

      {articleIdRef.current !== null && comparing && (
        <VersionComparison articleId={articleIdRef.current} />
      )}

      {previewing || !editable ? (
        <article className="prose-editor max-w-2xl">
          <h1 className="mt-0 font-serif text-3xl leading-tight font-semibold tracking-tight text-balance text-ink">
            {title.trim() === '' ? 'Untitled draft' : title}
          </h1>
          {/* Once the article leaves DRAFT the body is frozen, so it is shown
              read-only rather than in an editor that could not save. */}
          <ArticleContent content={initialContent} />
        </article>
      ) : (
        <div className="space-y-6">
          <div className="space-y-1.5">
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
              className={`w-full border-0 bg-transparent px-0 font-serif text-3xl leading-tight font-semibold tracking-tight text-ink placeholder:text-faint focus:outline-none ${
                errors.fields['title'] ? 'underline decoration-danger decoration-2' : ''
              }`}
            />
            {errors.fields['title'] && (
              <p id="title-error" className="text-xs font-medium text-danger">
                {errors.fields['title']}
              </p>
            )}
          </div>

          <ArticleEditor initialContent={initialContent} onChange={handleContentChange} />

          <Card padding="md" className="grid gap-6 md:grid-cols-2">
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
                  className="h-10 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink transition-colors placeholder:text-faint hover:border-line-strong"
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

              <ul className="flex flex-wrap gap-2 pt-1">
                {tags.map((tag) => (
                  <li key={tag.id}>
                    <button
                      type="button"
                      aria-pressed={tagIds.includes(tag.id)}
                      onClick={() => {
                        toggleTag(tag.id);
                      }}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                        tagIds.includes(tag.id)
                          ? 'bg-brand text-on-brand ring-brand'
                          : 'bg-surface text-ink ring-line hover:bg-subtle'
                      }`}
                    >
                      {tag.name}
                    </button>
                  </li>
                ))}
              </ul>
              {errors.fields['tagIds'] && (
                <p className="text-xs font-medium text-danger">{errors.fields['tagIds']}</p>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
