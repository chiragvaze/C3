import { lazy, Suspense, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout';
import { AdminLayout } from '../layouts/AdminLayout';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ForbiddenPage } from '../pages/ForbiddenPage';
import { AccountPage } from '../pages/AccountPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ProfileSettingsPage } from '../pages/settings/ProfileSettingsPage';
import { MyArticlesPage } from '../pages/articles/MyArticlesPage';
import { ArticleListPage } from '../pages/articles/ArticleListPage';
import { SavedArticlesPage } from '../pages/SavedArticlesPage';
import { ExplorePage } from '../pages/discovery/ExplorePage';
import { TrendingPage } from '../pages/discovery/TrendingPage';
import { FeaturedPage } from '../pages/discovery/FeaturedPage';
import { CategoriesPage } from '../pages/discovery/CategoriesPage';
import { CategoryPage } from '../pages/discovery/CategoryPage';
import { FeedPage } from '../pages/discovery/FeedPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { VerifyEmailPage } from '../pages/auth/VerifyEmailPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { ProtectedRoute } from './ProtectedRoute';
import { RouteFallback } from './RouteFallback';
import { RouteErrorBoundary } from './RouteErrorBoundary';

/**
 * Lazy-loaded routes (Phase 15, docs/PRD.md §43).
 *
 * Two groups, chosen from measurement (`docs/ARCHITECTURE.md` §18), not
 * guesswork:
 *
 * - The three routes that render article content pull in TipTap/ProseMirror,
 *   which a bundle analysis showed at ~865 kB pre-gzip — the single largest
 *   dependency in the app, larger than React itself. Every anonymous visit
 *   to the landing page, Explore, or Trending previously paid for that
 *   regardless of whether the visitor ever read or wrote an article.
 * - The admin, moderation and reviewer surfaces are visited by a small
 *   fraction of users (Admin/Reviewer roles only) and were explicitly named
 *   as lazy-loading candidates.
 *
 * Deliberately NOT lazy: auth screens, profile/settings, discovery listings,
 * Saved and My Articles — small components with no heavy dependency, where a
 * second network round-trip would cost more than it saves (docs/PRD.md §43 —
 * "fast initial page load" applies to these too, and they're already fast).
 */
const ArticlePage = lazy(() =>
  import('../pages/articles/ArticlePage').then((m) => ({ default: m.ArticlePage })),
);
const WriteArticlePage = lazy(() =>
  import('../pages/articles/WriteArticlePage').then((m) => ({ default: m.WriteArticlePage })),
);
const ReviewArticlePage = lazy(() =>
  import('../pages/reviews/ReviewArticlePage').then((m) => ({ default: m.ReviewArticlePage })),
);
const ReviewQueuePage = lazy(() =>
  import('../pages/reviews/ReviewQueuePage').then((m) => ({ default: m.ReviewQueuePage })),
);
const PublishingPage = lazy(() =>
  import('../pages/admin/PublishingPage').then((m) => ({ default: m.PublishingPage })),
);
const AdminAnalyticsPage = lazy(() =>
  import('../pages/admin/AnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })),
);
const ModerationPage = lazy(() =>
  import('../pages/admin/ModerationPage').then((m) => ({ default: m.ModerationPage })),
);
const UsersPage = lazy(() =>
  import('../pages/admin/UsersPage').then((m) => ({ default: m.UsersPage })),
);
// Policy pages: public, rarely visited, and mostly text.
const PolicyPage = lazy(() =>
  import('../pages/policies/PolicyPage').then((m) => ({ default: m.PolicyPage })),
);
const PoliciesIndexPage = lazy(() =>
  import('../pages/policies/PolicyPage').then((m) => ({ default: m.PoliciesIndexPage })),
);
const MyAnalyticsPage = lazy(() =>
  import('../pages/analytics/MyAnalyticsPage').then((m) => ({ default: m.MyAnalyticsPage })),
);

/**
 * One editor page instance per editing session.
 *
 * `/write` and `/write/:id` render the same component in the same place, so
 * React would otherwise keep one instance — and its title, body and article
 * id — across every visit. Following the header's "Write" link from inside
 * article A then kept A's text on screen and kept autosaving into A.
 *
 * Keying on the navigation entry gives every visit a fresh page. The one
 * navigation that must *not* reset it — the editor replacing `/write` with
 * `/write/:id` after creating the draft — carries the session forward in its
 * history state.
 */
export function WriteArticleRoute() {
  const location = useLocation();
  const state = location.state as { editorSession?: unknown } | null;
  const session = typeof state?.editorSession === 'string' ? state.editorSession : location.key;
  return <WriteArticlePage key={session} editorSession={session} />;
}

/**
 * Explore reads its filters from the URL once, on mount. Keying it on the
 * query string means a new `/explore?q=…` (from a tag link or the command
 * palette) while already on Explore starts a fresh, correctly filtered page.
 */
function ExploreRoute() {
  const { search } = useLocation();
  return <ExplorePage key={search} />;
}

/** Wraps one lazy element with the shared fallback and failure handling. */
function lazyRoute(element: ReactNode) {
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<RouteFallback />}>{element}</Suspense>
    </RouteErrorBoundary>
  );
}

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
        <Route path="articles/:slug" element={lazyRoute(<ArticlePage />)} />

        {/* Discovery (docs/UI-UX.md §2, docs/API.md §15) — all public */}
        <Route path="explore" element={<ExploreRoute />} />
        <Route path="trending" element={<TrendingPage />} />
        <Route path="featured" element={<FeaturedPage />} />
        <Route path="categories" element={<CategoriesPage />} />
        <Route path="categories/:slug" element={<CategoryPage />} />

        {/* Policies and legal information — public, no sign-in needed. */}
        <Route path="policies" element={lazyRoute(<PoliciesIndexPage />)} />
        <Route path="privacy-policy" element={lazyRoute(<PolicyPage slug="privacy-policy" />)} />
        <Route
          path="terms-of-service"
          element={lazyRoute(<PolicyPage slug="terms-of-service" />)}
        />
        <Route
          path="community-guidelines"
          element={lazyRoute(<PolicyPage slug="community-guidelines" />)}
        />
        <Route path="content-policy" element={lazyRoute(<PolicyPage slug="content-policy" />)} />
        <Route
          path="copyright-policy"
          element={lazyRoute(<PolicyPage slug="copyright-policy" />)}
        />
        <Route path="cookie-policy" element={lazyRoute(<PolicyPage slug="cookie-policy" />)} />
        <Route path="contact" element={lazyRoute(<PolicyPage slug="contact" />)} />

        {/* Requires a valid session */}
        <Route element={<ProtectedRoute />}>
          <Route path="account" element={<AccountPage />} />
          <Route path="settings/profile" element={<ProfileSettingsPage />} />

          {/* Article editor (docs/UI-UX.md §7) */}
          <Route path="dashboard/articles" element={<MyArticlesPage />} />

          {/* Saved Articles is private to its owner (docs/PRD.md §24) */}
          <Route path="saved" element={<SavedArticlesPage />} />
          <Route path="write" element={lazyRoute(<WriteArticleRoute />)} />
          <Route path="write/:id" element={lazyRoute(<WriteArticleRoute />)} />

          {/* The personalized feed (docs/PRD.md §14, Phase 9 decision BD-7).
              `HomePage` at `/` is untouched. */}
          <Route path="feed" element={<FeedPage />} />

          {/* The author's own readership figures (docs/PRD.md §32.1).
              Private: the server resolves the owner from the session. */}
          <Route path="dashboard/analytics" element={lazyRoute(<MyAnalyticsPage />)} />
        </Route>

        {/* Reviewer workflow (docs/UI-UX.md §8, §9) */}
        <Route element={<ProtectedRoute allowedRoles={['REVIEWER', 'ADMIN']} />}>
          <Route path="reviews" element={lazyRoute(<ReviewQueuePage />)} />
          <Route path="reviews/:articleId" element={lazyRoute(<ReviewArticlePage />)} />
        </Route>

        {/* Publishing (docs/DEVELOPMENT-PLAN.md Phase 7). Administrators only;
            the server authorises every action again. */}
        <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
          {/* The console frame: shared sub-navigation and system status. */}
          <Route element={<AdminLayout />}>
            <Route path="admin/publishing" element={lazyRoute(<PublishingPage />)} />
            {/* Platform analytics only (docs/PRD.md §32.3, Phase 10 decision
              BD-11). */}
            <Route path="admin/analytics" element={lazyRoute(<AdminAnalyticsPage />)} />
            {/* Reports, removal requests and the audit-log viewer
              (docs/DEVELOPMENT-PLAN.md Phase 11). */}
            <Route path="admin/moderation" element={lazyRoute(<ModerationPage />)} />
            {/* Teacher approval, reviewer grant/revoke, archive/restore
              (docs/API.md §13). */}
            <Route path="admin/users" element={lazyRoute(<UsersPage />)} />
          </Route>
        </Route>

        <Route path="forbidden" element={<ForbiddenPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
