export const EXPLORE_SORTS = ['latest', 'popular', 'discussed'] as const;
export type ExploreSort = (typeof EXPLORE_SORTS)[number];
