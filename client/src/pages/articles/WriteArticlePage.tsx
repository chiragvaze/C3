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
import { StatusPill } from '../../components/ui/StatusPill';
import { ReviewFeedback } from '../../features/reviews/ReviewFeedback';
import { VersionComparison } from '../../features/articles/VersionComparison';
import { ArticleEditor } from '../../features/articles/editor/ArticleEditor';
import { ArticleContent } from '../../features/articles/editor/ArticleContent';
import { describeSaveState, useAutosave } from '../../features/articles/useAutosave';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { FormField } from '../../components/ui/FormField';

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
 */
export function WriteArticlePage() {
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
  // Snapshot taken when Preview is opened. Rendering must not read the live
  // content ref directly, and a snapshot is also what "preview" means.
  const [previewContent, setPreviewContent] = useState<JSONContent | null>(null);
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
        // Replace so Back does not return to an empty /write.
        void navigate(`/write/${created.article.id}`, { replace: true });
        return;
      }

      await articleApi.updateArticle(currentId, payload, signal);
    },
    [title, categoryId, tagIds, navigate],
  );

  const { state: saveState, schedule, saveNow } = useAutosave(save);

  // Load metadata lists and, when editing, the existing draft.
  useEffect(() => {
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
      <p className="text-sm text-slate-500" role="status">
        Opening the editor…
      </p>
    );
  }

  if (load.status === 'error') {
    return (
      <div className="space-y-4">
        <Alert tone="error">{load.message}</Alert>
        <Link to="/dashboard/articles" className="text-sm underline hover:text-slate-900">
          Back to my articles
        </Link>
      </div>
    );
  }

  const editable = isEditable(status, hasOpenRevision);
  const isDraft = status === 'DRAFT';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/dashboard/articles" className="text-sm text-slate-600 hover:text-slate-900">
            ← Back
          </Link>
          <StatusPill tone={statusTone(status)}>{statusLabel(status)}</StatusPill>
          {versionNumber > 0 && <StatusPill tone="neutral">Version {versionNumber}</StatusPill>}
        </div>

        <div className="flex items-center gap-3">
          <span
            role="status"
            aria-live="polite"
            className={`text-sm ${saveState.status === 'error' ? 'text-rose-700' : 'text-slate-500'}`}
          >
            {editable ? saveLabel : ''}
          </span>

          <button
            type="button"
            onClick={() => {
              setPreviewing((value) => {
                if (!value) setPreviewContent(contentRef.current);
                return !value;
              });
            }}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {previewing ? 'Back to editing' : 'Preview'}
          </button>

          {!isDraft && articleIdRef.current !== null && (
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
          )}

          {editable && (
            <button
              type="button"
              onClick={() => void handleManualSave()}
              disabled={saveState.status === 'saving'}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Save Draft
            </button>
          )}

          {canStartRevision(status, hasOpenRevision) && (
            <button
              type="button"
              onClick={() => void handleStartRevision()}
              disabled={workflowPending || articleIdRef.current === null}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {workflowPending ? 'Starting…' : 'Start a revision'}
            </button>
          )}

          {canSubmit(status, hasOpenRevision) && (
            <button
              type="button"
              onClick={() =>
                void runTransition(
                  articleApi.submitArticle,
                  status === 'CHANGES_REQUESTED'
                    ? 'Resubmitted for review.'
                    : 'Submitted for review.',
                )
              }
              disabled={workflowPending || articleIdRef.current === null}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {workflowPending ? 'Sending…' : submitLabel(status)}
            </button>
          )}

          {canWithdraw(status) && (
            <button
              type="button"
              onClick={() =>
                void runTransition(
                  articleApi.withdrawArticle,
                  'Withdrawn. This article is a draft again.',
                )
              }
              disabled={workflowPending}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {workflowPending ? 'Withdrawing…' : 'Withdraw'}
            </button>
          )}
        </div>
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
        <article className="max-w-2xl space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight">
            {title.trim() === '' ? 'Untitled draft' : title}
          </h1>
          {/* Once the article leaves DRAFT the body is frozen, so it is shown
              read-only rather than in an editor that could not save. */}
          <ArticleContent content={previewing ? previewContent : initialContent} />
        </article>
      ) : (
        <div className="space-y-6">
          <FormField
            id="title"
            label="Title"
            value={title}
            error={errors.fields['title']}
            placeholder="Article title"
            onChange={(event) => {
              setTitle(event.target.value);
              schedule();
            }}
          />

          <ArticleEditor initialContent={initialContent} onChange={handleContentChange} />

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="category" className="block text-sm font-medium text-slate-800">
                Category
              </label>
              <select
                id="category"
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  schedule();
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {errors.fields['categoryId'] && (
                <p className="text-xs text-rose-700">{errors.fields['categoryId']}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-slate-800">Tags</span>

              <div className="flex gap-2">
                <input
                  aria-label="New tag"
                  value={newTag}
                  placeholder="Add a tag"
                  onChange={(event) => {
                    setNewTag(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void handleAddTag();
                    }
                  }}
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleAddTag()}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Add
                </button>
              </div>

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
                          ? 'bg-slate-900 text-white ring-slate-900'
                          : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {tag.name}
                    </button>
                  </li>
                ))}
              </ul>
              {errors.fields['tagIds'] && (
                <p className="text-xs text-rose-700">{errors.fields['tagIds']}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
