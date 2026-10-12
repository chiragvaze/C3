import { useLocation, useNavigate, Link } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Avatar } from '../../components/ui/Avatar';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/toast/useToast';
import { BookmarkButton } from '../engagement/BookmarkButton';
import { ArticleCover } from './ArticleCover';
import type { PublicArticleSummary } from './article.types';

/**
 * A published article in a list (docs/UI-UX.md §5).
 *
 * A thumbnail on the left — the article's own first image, or its tinted
 * cover — and beside it the category, the title, the excerpt, and one line of
 * byline and public counts ending in a save action. View counts are never
 * shown (docs/PRD.md §10, §28).
 *
 * The title link is stretched over the whole row, so the entire row is a
 * click target; the category, author and save controls sit above it
 * (`relative z-10`) and keep their own behaviour.
 */
export function ArticleCard({ article }: { article: PublicArticleSummary }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const publishedOn = article.publishedAt ? new Date(article.publishedAt) : null;

  return (
    <article className="group relative flex gap-4 py-5 sm:gap-6">
      <div className="relative aspect-[4/3] w-24 shrink-0 self-start overflow-hidden rounded-lg border border-line bg-subtle xs:w-32 sm:aspect-[16/10] sm:w-48">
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
            size="sm"
            className="h-full w-full"
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {article.category && (
            <Link
              to={`/categories/${encodeURIComponent(article.category.slug)}`}
              className="hit-area relative z-10 inline-flex rounded-md bg-subtle px-2 py-0.5 text-xs font-medium text-muted transition-colors hover:bg-sunken hover:text-ink"
            >
              {article.category.name}
            </Link>
          )}
          {article.isFeatured && (
            <Badge tone="highlight" icon="star">
              Featured
            </Badge>
          )}
        </div>

        <h3 className="text-[1.0625rem] leading-snug font-semibold tracking-[-0.01em] text-balance text-ink sm:text-lg">
          <Link
            to={`/articles/${encodeURIComponent(article.slug)}`}
            className="transition-colors duration-150 after:absolute after:inset-0 after:rounded-lg group-hover:text-accent focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            {article.title}
          </Link>
        </h3>

        {article.excerpt && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted max-xs:hidden">
            {article.excerpt}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted">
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
          {publishedOn && (
            <time dateTime={article.publishedAt ?? undefined} className="text-faint">
              {publishedOn.toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </time>
          )}

          <span className="ml-auto flex items-center gap-1">
            <EngagementCounts article={article} />
            <span className="relative z-10">
              <BookmarkButton
                articleId={article.id}
                articleTitle={article.title}
                bookmarked={article.viewer ? article.viewer.bookmarked : null}
                variant="icon"
                onRequireSignIn={() => {
                  void navigate('/login', { state: { from: location.pathname + location.search } });
                }}
                onError={(message) => {
                  toast.show(message, { tone: 'error' });
                }}
              />
            </span>
          </span>
        </div>
      </div>
    </article>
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
    </ul>
  );
}
