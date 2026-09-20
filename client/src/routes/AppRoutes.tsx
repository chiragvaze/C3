import { Route, Routes } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ForbiddenPage } from '../pages/ForbiddenPage';
import { AccountPage } from '../pages/AccountPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ProfileSettingsPage } from '../pages/settings/ProfileSettingsPage';
import { WriteArticlePage } from '../pages/articles/WriteArticlePage';
import { MyArticlesPage } from '../pages/articles/MyArticlesPage';
import { ArticleListPage } from '../pages/articles/ArticleListPage';
import { ArticlePage } from '../pages/articles/ArticlePage';
import { PublishingPage } from '../pages/admin/PublishingPage';
import { AdminAnalyticsPage } from '../pages/admin/AnalyticsPage';
import { ModerationPage } from '../pages/admin/ModerationPage';
import { MyAnalyticsPage } from '../pages/analytics/MyAnalyticsPage';
import { SavedArticlesPage } from '../pages/SavedArticlesPage';
import { ExplorePage } from '../pages/discovery/ExplorePage';
import { TrendingPage } from '../pages/discovery/TrendingPage';
import { FeaturedPage } from '../pages/discovery/FeaturedPage';
import { CategoriesPage } from '../pages/discovery/CategoriesPage';
import { CategoryPage } from '../pages/discovery/CategoryPage';
import { FeedPage } from '../pages/discovery/FeedPage';
import { ReviewQueuePage } from '../pages/reviews/ReviewQueuePage';
import { ReviewArticlePage } from '../pages/reviews/ReviewArticlePage';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { VerifyEmailPage } from '../pages/auth/VerifyEmailPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { ProtectedRoute } from './ProtectedRoute';

/**
 * Route table for the application.
 *
 * Role-restricted route groups use `<ProtectedRoute allowedRoles={...}>`; they
 * arrive with the phases that add reviewer and admin functionality.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<HomePage />} />

        {/* Public auth flows */}
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />

        {/* Public profiles (docs/PRD.md §29) */}
        <Route path="u/:username" element={<ProfilePage />} />

        {/* Published articles are readable without an account
            (docs/PRD.md §8, docs/API.md §3) */}
        <Route path="articles" element={<ArticleListPage />} />
        <Route path="articles/:slug" element={<ArticlePage />} />

        {/* Discovery (docs/UI-UX.md §2, docs/API.md §15) — all public */}
        <Route path="explore" element={<ExplorePage />} />
        <Route path="trending" element={<TrendingPage />} />
        <Route path="featured" element={<FeaturedPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="categories/:slug" element={<CategoryPage />} />

        {/* Requires a valid session */}
        <Route element={<ProtectedRoute />}>
          <Route path="account" element={<AccountPage />} />
          <Route path="settings/profile" element={<ProfileSettingsPage />} />

          {/* Article editor (docs/UI-UX.md §7) */}
          <Route path="dashboard/articles" element={<MyArticlesPage />} />

          {/* Saved Articles is private to its owner (docs/PRD.md §24) */}
          <Route path="saved" element={<SavedArticlesPage />} />
          <Route path="write" element={<WriteArticlePage />} />
          <Route path="write/:id" element={<WriteArticlePage />} />

          {/* The personalized feed (docs/PRD.md §14, Phase 9 decision BD-7).
              `HomePage` at `/` is untouched. */}
          <Route path="feed" element={<FeedPage />} />

          {/* The author's own readership figures (docs/PRD.md §32.1).
              Private: the server resolves the owner from the session. */}
          <Route path="dashboard/analytics" element={<MyAnalyticsPage />} />
        </Route>

        {/* Reviewer workflow (docs/UI-UX.md §8, §9) */}
        <Route element={<ProtectedRoute allowedRoles={['REVIEWER', 'ADMIN']} />}>
          <Route path="reviews" element={<ReviewQueuePage />} />
          <Route path="reviews/:articleId" element={<ReviewArticlePage />} />
        </Route>

        {/* Publishing (docs/DEVELOPMENT-PLAN.md Phase 7). Administrators only;
            the server authorises every action again. */}
        <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
          <Route path="admin/publishing" element={<PublishingPage />} />
          {/* Platform analytics only (docs/PRD.md §32.3, Phase 10 decision
              BD-11). */}
          <Route path="admin/analytics" element={<AdminAnalyticsPage />} />
          {/* Reports, removal requests and the audit-log viewer
              (docs/DEVELOPMENT-PLAN.md Phase 11). */}
          <Route path="admin/moderation" element={<ModerationPage />} />
        </Route>

        <Route path="forbidden" element={<ForbiddenPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
