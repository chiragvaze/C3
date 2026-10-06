import { Link } from 'react-router-dom';
import * as engagementApi from '../features/engagement/engagement.api';
import { ArticleFeed } from '../features/articles/ArticleFeed';
import { usePagedArticles } from '../features/articles/usePagedArticles';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { buttonClass } from '../components/ui/buttonStyles';

/**
 * Saved Articles (docs/PRD.md §24, docs/UI-UX.md §2).
 *
 * Private to the signed-in reader. An article that is no longer published
 * drops out of this list even though the save itself survives — a private list
 * must not become a way to keep reading withdrawn content.
 *
 * Folders and collections are excluded from the MVP.
 */

const PAGE_SIZE = 10;

export function SavedArticlesPage() {
  const { state, page, goToPage, retry } = usePagedArticles(
    (params, signal) => engagementApi.fetchSavedArticles(params, signal),
    { pageSize: PAGE_SIZE, errorMessage: 'Could not load your saved articles.' },
  );

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="Your space"
        title="Saved"
        description="Articles you have saved for later. Only you can see this list."
      />

      <ArticleFeed
        state={state}
        label="Saved articles"
        onRetry={retry}
        pagination={{ page, pageSize: PAGE_SIZE, onChange: goToPage }}
        empty={
          <EmptyState
            icon="bookmark"
            title="Nothing saved yet"
            description="Use the Save button on any article to keep it here. Saves are private — nobody else can see them."
            action={
              <Link to="/articles" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                Find something to read
              </Link>
            }
          />
        }
      />
    </div>
  );
}
