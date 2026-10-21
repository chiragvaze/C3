import { Link } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { ArticleCover } from './ArticleCover';
import { EngagementCounts } from './ArticleCard';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article as a grid entry. Used where articles are shown side by
 * side (the home page, related reading) rather than as a reading list.
 *
 * Laid out like a story on a publication's front page rather than a floating
 * card: the cover, then the category, the title in the editorial serif, the
 * description, and a byline — no box, no lift, no shadow. The page's own
 * spacing and rules separate one entry from the next. On hover only the title
 * changes colour.
 *
 * Same content rules as `ArticleCard`: no view counts, every field optional,
 * the title link stretched over the entry with secondary links above it.
 */
interface ArticleTileProps {
  article: PublicArticleSummary;
  /** The lead story in a featured block: larger title, taller cover. */
  size?: 'default' | 'lead';
}

export function ArticleTile({ article, size = 'default' }: ArticleTileProps) {
  const lead = size === 'lead';
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  return (
    <article className="group relative flex h-full flex-col">
      <div
        className={`relative overflow-hidden rounded-lg border border-line bg-subtle ${
          lead ? 'aspect-[16/9]' : 'aspect-[3/2]'
        }`}
      >
        {article.previewImageUrl ? (
          <img
            src={article.previewImageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <ArticleCover
            seed={article.id}
            label={article.category?.name ?? null}
            className="h-full w-full"
          />
        )}
      </div>

      <div className={`flex flex-1 flex-col gap-2 ${lead ? 'pt-5' : 'pt-4'}`}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {article.category && (
            <Link
              to={`/categories/${encodeURIComponent(article.category.slug)}`}
              className="hit-area relative z-10 text-xs font-medium text-warm transition-colors hover:text-ink"
            >
              {article.category.name}
            </Link>
          )}
          {article.isFeatured && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-highlight">
              <Icon name="star" className="h-3 w-3" fill="currentColor" />
              Featured
            </span>
          )}
        </div>

        <h3
          className={`font-display leading-[1.2] font-medium text-balance text-ink ${
            lead ? 'text-[1.625rem] sm:text-[2rem]' : 'text-[1.3125rem]'
          }`}
        >
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="transition-colors duration-150 after:absolute after:inset-0 group-hover:text-accent focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {article.title}
          </Link>
        </h3>

        {article.excerpt && (
          <p
            className={`leading-relaxed text-muted ${
              lead ? 'line-clamp-3 text-base' : 'line-clamp-2 text-sm'
            }`}
          >
            {article.excerpt}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3">
          {article.author ? (
            <Link
              to={`/u/${encodeURIComponent(article.author.username)}`}
              className="relative z-10 flex min-w-0 items-center gap-2 text-xs"
            >
              <Avatar name={article.author.fullName} src={article.author.profilePhoto} size="xs" />
              <span className="truncate font-medium text-ink transition-colors hover:text-accent">
                {article.author.fullName}
              </span>
              {publishedOn && (
                <time dateTime={article.publishedAt ?? undefined} className="shrink-0 text-faint">
                  {publishedOn.toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </time>
              )}
            </Link>
          ) : (
            <span />
          )}
          <EngagementCounts article={article} />
        </div>
      </div>
    </article>
  );
}
