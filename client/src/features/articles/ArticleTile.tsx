import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { ArticleCover } from './ArticleCover';
import { EngagementCounts } from './ArticleCard';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article as a grid card. Used where articles are shown side by
 * side (the home page, related reading) rather than as a reading list.
 *
 * Reading order is the editorial hierarchy: cover, category, title,
 * description, author, then the quiet metadata — date and public counts.
 *
 * On a desktop the card answers the pointer: the cover eases in a few
 * percent, the card lifts a pixel or two, its edge picks up the accent and
 * the title shifts colour with a small arrow arriving beside it. The lead
 * card also carries a soft highlight that follows the pointer. All of it is
 * `hover:`-only — Tailwind applies those only on hover-capable devices — so a
 * phone gets a still, fully tappable card.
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
  const cardRef = useRef<HTMLElement>(null);
  usePointerGlow(lead ? cardRef : NO_REF);

  return (
    <article
      ref={cardRef}
      className={`group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card transition-[transform,border-color,box-shadow] duration-300 ease-out-quint hover:-translate-y-[3px] hover:border-accent/30 hover:shadow-raised ${
        lead ? 'pointer-glow' : ''
      }`}
    >
      <div className={`relative overflow-hidden ${lead ? 'aspect-[16/8.5]' : 'aspect-[16/9]'}`}>
        {article.previewImageUrl ? (
          <img
            src={article.previewImageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full bg-subtle object-cover transition-transform duration-700 ease-out-quint group-hover:scale-[1.04]"
          />
        ) : (
          <ArticleCover
            seed={article.id}
            label={article.category?.name ?? null}
            className="h-full w-full"
          />
        )}
        {/* A faint shade at the cover's foot, so the card body reads as one
            surface with it rather than a photo pasted on top. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-black/15 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        />
        {article.isFeatured && (
          // A solid pill rather than a tinted badge: it has to stay legible
          // over any photograph, in either theme.
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-surface/90 px-2 py-0.5 text-xs leading-4 font-medium text-highlight shadow-card ring-1 ring-line backdrop-blur-md">
            <Icon name="star" className="h-3 w-3" fill="currentColor" />
            Featured
          </span>
        )}
      </div>

      <div className={`flex flex-1 flex-col gap-2.5 ${lead ? 'p-5 sm:p-6' : 'p-5'}`}>
        {article.category && (
          <Link
            to={`/categories/${encodeURIComponent(article.category.slug)}`}
            className="hit-area relative z-10 self-start font-mono text-[0.6875rem] font-medium tracking-[0.12em] text-accent uppercase transition-colors hover:text-accent-hover"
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
            className="transition-colors duration-200 after:absolute after:inset-0 group-hover:text-accent focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {article.title}
            <Icon
              name="arrowUpRight"
              className="ml-1 inline-block h-[0.8em] w-[0.8em] -translate-x-1 align-[-0.05em] opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100"
            />
          </Link>
        </h3>

        {article.excerpt && (
          <p
            className={`text-sm leading-relaxed text-muted ${lead ? 'line-clamp-3' : 'line-clamp-2'}`}
          >
            {article.excerpt}
          </p>
        )}

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-line pt-3.5">
          {article.author ? (
            <Link
              to={`/u/${encodeURIComponent(article.author.username)}`}
              className="relative z-10 flex min-w-0 items-center gap-2.5 text-xs"
            >
              <Avatar name={article.author.fullName} src={article.author.profilePhoto} size="sm" />
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink transition-colors hover:text-accent">
                  {article.author.fullName}
                </span>
                {publishedOn && (
                  <time
                    dateTime={article.publishedAt ?? undefined}
                    className="block font-mono text-[0.625rem] tracking-[0.06em] text-faint uppercase"
                  >
                    {publishedOn.toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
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

/** A ref that is never attached, for cards that do not track the pointer. */
const NO_REF = { current: null };
