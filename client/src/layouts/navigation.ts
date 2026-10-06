import type { IconName } from '../components/ui/Icon';
import type { UserRole } from '../features/auth/auth.types';

/**
 * The product's navigation, declared once (docs/UI-UX.md §2).
 *
 * The desktop header, the mobile drawer, the bottom tab bar, the account menu
 * and the command palette all read from here, so a link cannot exist in one
 * and be forgotten in another. Role-gated groups are a convenience only:
 * every one of these routes is authorised again on the server
 * (docs/SECURITY.md §1).
 */

export interface NavLinkItem {
  to: string;
  label: string;
  icon: IconName;
}

/** Public discovery — in the header bar itself. */
export const DISCOVER_LINKS: readonly NavLinkItem[] = [
  { to: '/explore', label: 'Explore', icon: 'compass' },
  { to: '/trending', label: 'Trending', icon: 'trending' },
  { to: '/featured', label: 'Featured', icon: 'star' },
  { to: '/categories', label: 'Categories', icon: 'layers' },
];

/** The signed-in reader's own feed, shown beside discovery. */
export const FEED_LINK: NavLinkItem = { to: '/feed', label: 'My feed', icon: 'home' };

/** Everything personal, behind the account menu. */
export const ACCOUNT_LINKS: readonly NavLinkItem[] = [
  { to: '/dashboard/articles', label: 'My articles', icon: 'fileText' },
  { to: '/saved', label: 'Saved', icon: 'bookmark' },
  { to: '/dashboard/analytics', label: 'Analytics', icon: 'barChart' },
  { to: '/settings/profile', label: 'Settings', icon: 'sliders' },
];

export const REVIEWER_LINKS: readonly NavLinkItem[] = [
  { to: '/reviews', label: 'Review queue', icon: 'check' },
];

export const ADMIN_LINKS: readonly NavLinkItem[] = [
  { to: '/admin/publishing', label: 'Publishing', icon: 'send' },
  { to: '/admin/analytics', label: 'Platform analytics', icon: 'barChart' },
  { to: '/admin/moderation', label: 'Moderation', icon: 'shield' },
  { to: '/admin/users', label: 'User management', icon: 'users' },
];

export function isReviewerRole(role: UserRole): boolean {
  return role === 'REVIEWER' || role === 'ADMIN';
}

export function isAdminRole(role: UserRole): boolean {
  return role === 'ADMIN';
}

export function profilePath(username: string): string {
  return `/u/${encodeURIComponent(username)}`;
}
