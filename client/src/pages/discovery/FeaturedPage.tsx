import { Link } from 'react-router-dom';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleFeed } from '../../features/articles/ArticleFeed';
import { usePagedArticles } from '../../features/articles/usePagedArticles';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { buttonClass } from '../../components/ui/buttonStyles';

/** Public Featured browsing (docs/PRD.md §21, docs/UI-UX.md §2). */

const PAGE_SIZE = 10;

export function FeaturedPage() {
  const { state, page, goToPage, retry } = usePagedArticles(
    (params, signal) => discoveryApi.fetchFeatured(params, signal),
    { pageSize: PAGE_SIZE, errorMessage: 'Could not load Featured.' },
  );

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader
        eyebrow="Editor's picks"
        title="Featured"
        description="Articles nominated by reviewers and approved by the editorial team."
      />

      <ArticleFeed
        state={state}
        label="Featured articles"
        onRetry={retry}
        pagination={{ page, pageSize: PAGE_SIZE, onChange: goToPage }}
        empty={
          <EmptyState
            icon="star"
            title="Nothing is featured yet"
            description="Featuring is a deliberate editorial choice: a reviewer nominates an article and an administrator approves it."
            action={
              <Link to="/articles" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
                Browse latest articles
              </Link>
            }
          />
        }
      />
    </div>
  );
}
