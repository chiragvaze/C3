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
 * The title link is stretched over the whole card, so the entire row is a
 * click target; author, category and tag links sit above it (`relative z-10`)
 * and keep their own destinations.
 *
 * Everything that can be missing — author, category, image, excerpt, tags —
 * is optional in the layout too, so a sparse article does not leave a hole.
 */
export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  return (
    <article className="group relative -mx-3 flex gap-4 rounded-xl px-3 py-5 transition-colors duration-200 hover:bg-surface/80 sm:gap-6">
      <div className="min-w-0 flex-1 space-y-2.5">
        <ArticleMeta article={article} />

        <h3 className="text-[1.0625rem] leading-snug font-semibold tracking-[-0.015em] text-balance text-ink sm:text-xl">
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="transition-colors duration-150 after:absolute after:inset-0 after:rounded-xl group-hover:text-accent focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {article.title}
          </Link>
        </h3>

        {article.excerpt && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted">{article.excerpt}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
          <EngagementCounts article={article} />

          {article.tags.length > 0 && (
            <ul className="hidden flex-wrap gap-1.5 sm:flex">
              {article.tags.slice(0, 3).map((tag) => (
                <li key={tag.id}>
                  <Link
                    to={`/explore?tag=${encodeURIComponent(tag.slug)}`}
                    className="hit-area relative z-10 rounded-md px-1.5 py-0.5 font-mono text-[0.6875rem] text-faint transition-colors hover:bg-subtle hover:text-ink"
                  >
                    #{tag.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {article.previewImageUrl && (
        <div className="relative aspect-[4/3] w-24 shrink-0 self-start overflow-hidden rounded-lg border border-line bg-subtle sm:aspect-[16/10] sm:w-44">
          <img
            src={article.previewImageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 ease-out-quint group-hover:scale-[1.04]"
          />
        </div>
      )}
    </article>
  );
}

/** Author · category · date, with the featured and former-member markers. */
export function ArticleMeta({ article }: { article: PublicArticleSummary }) {
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      {article.author && (
        <Link
          to={`/u/${encodeURIComponent(article.author.username)}`}
          className="hit-area relative z-10 flex items-center gap-2 font-medium text-ink transition-colors hover:text-accent"
        >
          <Avatar name={article.author.fullName} src={article.author.profilePhoto} size="xs" />
          {article.author.fullName}
        </Link>
      )}
      {article.author?.isFormerMember && <Badge tone="neutral">Former member</Badge>}

      {article.category && (
        <>
          <span aria-hidden="true" className="text-line-strong">
            /
          </span>
          <Link
            to={`/categories/${encodeURIComponent(article.category.slug)}`}
            className="hit-area relative z-10 transition-colors hover:text-ink"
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
          <time dateTime={article.publishedAt ?? undefined} className="text-faint">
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
  );
}

/** Public counts only — likes, comments, reposts. Never views. */
export function EngagementCounts({ article }: { article: PublicArticleSummary }) {
  return (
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
        <li className="flex items-center gap-1 font-medium text-accent">
          <Icon name="bookmark" className="h-3.5 w-3.5" fill="currentColor" />
          Saved
        </li>
      )}
    </ul>
  );
}
