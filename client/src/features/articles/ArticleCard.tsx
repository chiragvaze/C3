import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article in a list (docs/UI-UX.md §5).
 *
 * Reading order is the hierarchy the documentation asks for: who wrote it and
 * where it sits, then the title, then the excerpt, then the quiet metadata.
 * View counts are never shown (docs/PRD.md §10, §28).
 *
 * Everything that can be missing — author, category, image, excerpt, tags —
 * is optional in the layout too, so a sparse article does not leave a hole.
 */
export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  return (
    <article className="group border-b border-line py-5 last:border-b-0">
      <div className="flex gap-4 sm:gap-5">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {article.author && (
              <>
                <Avatar
                  name={article.author.fullName}
                  src={article.author.profilePhoto}
                  size="xs"
                />
                <Link
                  to={`/u/${encodeURIComponent(article.author.username)}`}
                  className="font-medium text-ink transition-colors hover:text-accent"
                >
                  {article.author.fullName}
                </Link>
              </>
            )}
            {article.author?.isFormerMember && <Badge tone="neutral">Former member</Badge>}

            {article.category && (
              <>
                <span aria-hidden="true" className="text-line-strong">
                  ·
                </span>
                <Link
                  to={`/categories/${encodeURIComponent(article.category.slug)}`}
                  className="transition-colors hover:text-ink"
                >
                  {article.category.name}
                </Link>
              </>
            )}

            {publishedOn && (
              <>
                <span aria-hidden="true" className="text-line-strong">
                  ·
                </span>
                <time dateTime={article.publishedAt ?? undefined}>
                  {publishedOn.toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </time>
              </>
            )}

            {article.isFeatured && (
              <Badge tone="highlight" icon="star">
                Featured
              </Badge>
            )}
          </div>

          <h3 className="font-serif text-lg leading-snug font-semibold text-balance text-ink sm:text-xl">
            <Link
              to={`/articles/${encodeURIComponent(article.slug)}`}
              className="transition-colors group-hover:text-accent"
            >
              {article.title}
            </Link>
          </h3>

          {article.excerpt && (
            <p className="line-clamp-2 text-sm leading-relaxed text-muted">{article.excerpt}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
            <ul className="flex items-center gap-3.5 text-xs text-faint">
              <li className="flex items-center gap-1">
                <Icon name="heart" className="h-3.5 w-3.5" />
                <span className="tabular-nums">{article.engagement.likeCount}</span>
                <span className="sr-only">likes</span>
              </li>
              <li className="flex items-center gap-1">
                <Icon name="comment" className="h-3.5 w-3.5" />
                <span className="tabular-nums">{article.engagement.commentCount}</span>
                <span className="sr-only">comments</span>
              </li>
              <li className="flex items-center gap-1">
                <Icon name="repost" className="h-3.5 w-3.5" />
                <span className="tabular-nums">{article.engagement.repostCount}</span>
                <span className="sr-only">reposts</span>
              </li>
              {article.viewer?.bookmarked && (
                <li className="flex items-center gap-1 text-accent">
                  <Icon name="bookmark" className="h-3.5 w-3.5" />
                  Saved
                </li>
              )}
            </ul>

            {article.tags.length > 0 && (
              <ul className="hidden flex-wrap gap-1.5 sm:flex">
                {article.tags.slice(0, 3).map((tag) => (
                  <li
                    key={tag.id}
                    className="rounded-full bg-subtle px-2 py-0.5 text-xs text-muted"
                  >
                    {tag.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {article.previewImageUrl && (
          <img
            src={article.previewImageUrl}
            alt=""
            loading="lazy"
            className="h-20 w-24 shrink-0 rounded-lg border border-line object-cover sm:h-28 sm:w-40"
          />
        )}
      </div>
    </article>
  );
}
