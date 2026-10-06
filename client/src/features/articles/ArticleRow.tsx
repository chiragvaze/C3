import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import type { PublicArticleSummary } from './article.types';

/**
 * A compact article line for the home page's side sections.
 *
 * Deliberately thinner than `ArticleCard`: in a ranked list — Trending,
 * Featured — the position and the title are the information, and repeating the
 * excerpt for every row would flatten the hierarchy (docs/UI-UX.md §4).
 */
interface ArticleRowProps {
  article: PublicArticleSummary;
  /** Shows a ranked numeral, for Trending. */
  rank?: number;
}

export function ArticleRow({ article, rank }: ArticleRowProps) {
  return (
    <li className="group relative -mx-2 flex gap-3 rounded-lg px-2 py-3 transition-colors duration-150 hover:bg-subtle/70">
      {rank !== undefined && (
        <span
          aria-hidden="true"
          className="mt-px w-6 shrink-0 font-mono text-sm font-semibold text-faint tabular-nums transition-colors group-hover:text-accent"
        >
          {String(rank).padStart(2, '0')}
        </span>
      )}

      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-sm leading-snug font-medium text-ink">
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="transition-colors after:absolute after:inset-0 after:rounded-lg group-hover:text-accent"
          >
            {article.title}
          </Link>
        </h3>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-faint">
          {article.author && <span className="truncate">{article.author.fullName}</span>}
          {article.category && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{article.category.name}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1">
            <Icon name="heart" className="h-3 w-3" />
            <span className="tabular-nums">{article.engagement.likeCount}</span>
            <span className="sr-only">likes</span>
          </span>
        </div>
      </div>
    </li>
  );
}
