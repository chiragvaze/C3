import { lazy, Suspense } from 'react';
import type { CampusSceneVariant } from './CampusScene';

/**
 * The campus scene, loaded on demand: it is decoration, so it travels in its
 * own small chunk instead of the main bundle. The caller gives the container
 * a fixed aspect ratio or height, so nothing shifts when it arrives.
 */
const CampusScene = lazy(() => import('./CampusScene'));

export function LazyCampusScene(props: { variant?: CampusSceneVariant; className?: string }) {
  return (
    <Suspense fallback={null}>
      <CampusScene {...props} />
    </Suspense>
  );
}
