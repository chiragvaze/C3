import { useEffect, useState } from 'react';
import * as discoveryApi from '../discovery/discovery.api';
import { ArticleTile } from './ArticleTile';
import type { PublicArticleSummary } from './article.types';
import { ArticleTileSkeleton } from '../../components/ui/Skeleton';

/**
 * "Keep reading" under an article: other published work in the same
 * category, from the public Explore endpoint (docs/API.md §15) — popular
 * first, the current article excluded. Silent when there is nothing to show
 * or the request fails; related reading is never worth an error message.
 */
interface RelatedArticlesProps {
  articleId: string;
  categorySlug: string | null;
}

const SHOWN = 3;

export function RelatedArticles({ articleId, categorySlug }: RelatedArticlesProps) {
  const [articles, setArticles] = useState<PublicArticleSummary[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    discoveryApi
      .fetchExplore(
        { ...(categorySlug ? { category: categorySlug } : {}), sort: 'popular', limit: SHOWN + 1 },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setArticles(result.articles.filter((article) => article.id !== articleId).slice(0, SHOWN));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setArticles([]);
      });

    return () => {
      controller.abort();
    };
  }, [articleId, categorySlug]);

  if (articles !== null && articles.length === 0) return null;

  return (
    <section aria-labelledby="related-heading" className="space-y-5">
      <div className="space-y-1 border-b border-line pb-4">
        <p className="eyebrow">Keep reading</p>
        <h2 id="related-heading" className="text-[1.75rem] leading-tight font-medium text-ink">
          More like this
        </h2>
      </div>

      <div className="grid gap-10 sm:grid-cols-2 sm:gap-8 lg:grid-cols-3">
        {articles === null
          ? Array.from({ length: SHOWN }, (_, index) => <ArticleTileSkeleton key={index} />)
          : articles.map((article) => <ArticleTile key={article.id} article={article} />)}
      </div>
    </section>
  );
}
