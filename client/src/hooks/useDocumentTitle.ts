import { usePageMetadata } from './usePageMetadata';

/**
 * Set the browser tab title for a page: "Page · Core Coding Club", or just
 * the product name. Restores the previous title when the page unmounts.
 */
export function useDocumentTitle(page: string | null): void {
  usePageMetadata({ title: page });
}
