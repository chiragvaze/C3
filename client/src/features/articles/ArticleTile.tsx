import { Link } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { ArticleCover } from './ArticleCover';
import { EngagementCounts } from './ArticleCard';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article as a grid card — cover on top, then category, title,
 * excerpt and byline. Used where articles are shown side by side (the home
 * page, related reading) rather than as a reading list.
 *
 * Same content rules as `ArticleCard`: no view counts, every field optional,
 * the title link stretched over the card with secondary links above it.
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
    <article className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition-[transform,border-color,box-shadow] duration-300 ease-out-quint hover:-translate-y-[3px] hover:border-line-strong hover:shadow-raised">
      <div className="relative aspect-[16/9] overflow-hidden">
        {article.previewImageUrl ? (
          <img
            src={article.previewImageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full bg-subtle object-cover transition-transform duration-700 ease-out-quint group-hover:scale-[1.03]"
          />
        ) : (
          <ArticleCover
            seed={article.id}
            label={article.category?.name ?? null}
            className="h-full w-full"
          />
        )}
        {article.isFeatured && (
          <div className="absolute top-3 left-3">
            <Badge tone="highlight" icon="star" className="glass border-0">
              Featured
            </Badge>
          </div>
        )}
      </div>

      <div className={`flex flex-1 flex-col gap-2.5 ${lead ? 'p-5 sm:p-6' : 'p-5'}`}>
        {article.category && (
          <Link
            to={`/categories/${encodeURIComponent(article.category.slug)}`}
            className="relative z-10 self-start font-mono text-[0.6875rem] font-medium tracking-[0.12em] text-accent uppercase transition-colors hover:text-accent-hover"
          >
            {article.category.name}
          </Link>
        )}

        <h3
          className={`leading-snug font-semibold tracking-[-0.02em] text-balance text-ink ${
            lead ? 'text-xl sm:text-2xl' : 'text-[1.0625rem]'
          }`}
        >
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="transition-colors duration-150 after:absolute after:inset-0 group-hover:text-accent focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {article.title}
          </Link>
        </h3>

        {article.excerpt && (
          <p
            className={`text-sm leading-relaxed text-muted ${lead ? 'line-clamp-3' : 'line-clamp-2'}`}
          >
            {article.excerpt}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          {article.author ? (
            <Link
              to={`/u/${encodeURIComponent(article.author.username)}`}
              className="relative z-10 flex min-w-0 items-center gap-2 text-xs"
            >
              <Avatar name={article.author.fullName} src={article.author.profilePhoto} size="xs" />
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink transition-colors hover:text-accent">
                  {article.author.fullName}
                </span>
                {publishedOn && (
                  <time dateTime={article.publishedAt ?? undefined} className="block text-faint">
                    {publishedOn.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </time>
                )}
              </span>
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
