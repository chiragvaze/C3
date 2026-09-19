import type {
  ArticleAuthor,
  ArticleStatus,
  Category,
  Featured,
  Publication,
} from '../articles/article.types';

/**
 * A row in the administrator's publishing queue and in the featured
 * nominations list (docs/UI-UX.md §9).
 *
 * Carries no article body: both screens are lists, not readers.
 */
export interface AdminArticle {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: Category | null;
  author: ArticleAuthor | null;
  publication: Publication;
  featured: Featured;
  updatedAt: string;
}

export interface AdminArticleListResponse {
  articles: AdminArticle[];
  total: number;
  page: number;
  limit: number;
}
