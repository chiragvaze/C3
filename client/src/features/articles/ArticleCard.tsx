import { Link } from 'react-router-dom';
import { StatusPill } from '../../components/ui/StatusPill';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article in a list (docs/UI-UX.md §5).
 *
 * Shows author, category, title, excerpt, publication date and — where the
 * body has one — a preview image. It deliberately shows no view count
 * (docs/PRD.md §10, §28). The engagement row arrives with the social phase.
 */
export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  return (
    <article className="flex gap-4 border-b border-slate-200 py-5 last:border-b-0">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {article.author && (
            <Link
              to={`/u/${encodeURIComponent(article.author.username)}`}
              className="font-medium text-slate-700 hover:text-slate-900"
            >
              {article.author.fullName}
            </Link>
          )}
          {article.author?.isFormerMember && <StatusPill tone="neutral">Former member</StatusPill>}
          {article.category && (
            <>
              <span aria-hidden="true">·</span>
              <span>{article.category.name}</span>
            </>
          )}
          {publishedOn && (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={article.publishedAt ?? undefined}>
                {publishedOn.toLocaleDateString()}
              </time>
            </>
          )}
          {article.isFeatured && <StatusPill tone="positive">Featured</StatusPill>}
        </div>

        <h2 className="text-lg font-semibold leading-snug text-slate-900">
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            {article.title}
          </Link>
        </h2>

        {article.excerpt && (
          <p className="line-clamp-2 text-sm text-slate-600">{article.excerpt}</p>
        )}

        {article.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {article.tags.map((tag) => (
              <li
                key={tag.id}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
              >
                {tag.name}
              </li>
            ))}
          </ul>
        )}

        {/* Likes, comments and reposts (docs/UI-UX.md §5). Counts only —
            the actions themselves live on the article page, and no view
            count is ever shown publicly (docs/PRD.md §10). */}
        <ul className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <li>
            <span aria-hidden="true">♡</span>{' '}
            <span className="tabular-nums">{article.engagement.likeCount}</span>
            <span className="sr-only"> likes</span>
          </li>
          <li>
            <span aria-hidden="true">💬</span>{' '}
            <span className="tabular-nums">{article.engagement.commentCount}</span>
            <span className="sr-only"> comments</span>
          </li>
          <li>
            <span aria-hidden="true">⇄</span>{' '}
            <span className="tabular-nums">{article.engagement.repostCount}</span>
            <span className="sr-only"> reposts</span>
          </li>
          {article.viewer?.bookmarked && <li className="text-slate-600">★ Saved</li>}
        </ul>
      </div>

      {article.previewImageUrl && (
        <img
          src={article.previewImageUrl}
          alt=""
          loading="lazy"
          className="h-24 w-32 shrink-0 rounded-md object-cover"
        />
      )}
    </article>
  );
}
