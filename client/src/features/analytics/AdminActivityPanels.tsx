import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../articles/article.api';
import * as reviewApi from '../reviews/review.api';
import type { PublicArticleSummary } from '../articles/article.types';
import type { ReviewQueueItem } from '../reviews/review.types';
import { ArticleCover } from '../articles/ArticleCover';
import { Icon } from '../../components/ui/Icon';
import { Skeleton } from '../../components/ui/Skeleton';

/**
 * "Recently published" and "Review queue" on the admin dashboard.
 *
 * Both are real lists from existing endpoints — the public archive
 * (`GET /articles`) and the reviewers' available queue (`GET /reviews/available`,
 * which administrators may read) — showing the newest few with a link to the
 * full screen. Each loads on its own and degrades to a short message, so one
 * failing never blanks the other or the figures above.
 */

const SHOWN = 4;

type Load<T> = { status: 'loading' } | { status: 'ready'; items: T[] } | { status: 'error' };

export function AdminActivityPanels() {
  const [published, setPublished] = useState<Load<PublicArticleSummary>>({ status: 'loading' });
  const [queue, setQueue] = useState<Load<ReviewQueueItem>>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    articleApi
      .fetchPublishedArticles({ limit: SHOWN }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPublished({ status: 'ready', items: result.articles });
      })
      .catch(() => {
        if (!controller.signal.aborted) setPublished({ status: 'error' });
      });
    reviewApi
      .fetchAvailable(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          setQueue({ status: 'ready', items: result.articles.slice(0, SHOWN) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setQueue({ status: 'error' });
      });
    return () => {
      controller.abort();
    };
  }, []);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel id="recent-heading" title="Recently published" to="/articles">
        {published.status === 'loading' && <PanelSkeleton />}
        {published.status === 'error' && <PanelNote>Could not load recent articles.</PanelNote>}
        {published.status === 'ready' &&
          (published.items.length === 0 ? (
            <PanelNote>Nothing has been published yet.</PanelNote>
          ) : (
            <ul className="divide-y divide-line">
              {published.items.map((article) => (
                <li key={article.id} className="flex items-center gap-3 py-2.5">
                  <span className="h-10 w-14 shrink-0 overflow-hidden rounded-md border border-line bg-subtle">
                    {article.previewImageUrl ? (
                      <img
                        src={article.previewImageUrl}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ArticleCover seed={article.id} className="h-full w-full" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <Link
                      to={`/articles/${encodeURIComponent(article.slug)}`}
                      className="block truncate text-sm font-medium text-ink hover:text-accent"
                    >
                      {article.title}
                    </Link>
                    <span className="block text-xs text-muted">
                      {article.author?.fullName ?? 'Former member'}
                      {article.publishedAt &&
                        ` · ${new Date(article.publishedAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </Panel>

      <Panel id="queue-heading" title="Review queue" to="/reviews">
        {queue.status === 'loading' && <PanelSkeleton />}
        {queue.status === 'error' && <PanelNote>Could not load the review queue.</PanelNote>}
        {queue.status === 'ready' &&
          (queue.items.length === 0 ? (
            <PanelNote>No submissions are waiting for a reviewer.</PanelNote>
          ) : (
            <ul className="divide-y divide-line">
              {queue.items.map((item) => (
                <li key={item.articleId} className="flex items-center gap-3 py-2.5">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"
                  >
                    <Icon name="fileText" className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">
                      {item.title.trim() === '' ? 'Untitled' : item.title}
                    </span>
                    <span className="block text-xs text-muted">
                      {item.author?.fullName ?? 'Former member'} · submitted{' '}
                      {new Date(item.submittedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </Panel>
    </div>
  );
}

function Panel({
  id,
  title,
  to,
  children,
}: {
  id: string;
  title: string;
  to: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5"
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={id} className="font-sans text-sm font-semibold text-ink">
          {title}
        </h2>
        <Link
          to={to}
          className="hit-area flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover"
        >
          View all
          <Icon name="arrowRight" className="h-3.5 w-3.5" />
        </Link>
      </div>
      {children}
    </section>
  );
}

function PanelNote({ children }: { children: ReactNode }) {
  return <p className="py-3 text-sm text-muted">{children}</p>;
}

function PanelSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-10 w-full rounded-md" />
      ))}
    </div>
  );
}
