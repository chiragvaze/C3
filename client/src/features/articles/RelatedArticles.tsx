import { useEffect, useState } from 'react';
import * as discoveryApi from '../discovery/discovery.api';
import { ArticleTile } from './ArticleTile';
import type { PublicArticleSummary } from './article.types';
import { Reveal } from '../../components/ui/Reveal';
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
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-accent uppercase">
            Keep reading
          </p>
          <h2 id="related-heading" className="text-xl font-semibold tracking-[-0.025em] text-ink">
            More like this
          </h2>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {articles === null
          ? Array.from({ length: SHOWN }, (_, index) => <ArticleTileSkeleton key={index} />)
          : articles.map((article, index) => (
              <Reveal key={article.id} delay={index * 70}>
                <ArticleTile article={article} />
              </Reveal>
            ))}
      </div>
    </section>
  );
}
