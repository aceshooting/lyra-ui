import {
  buildSceneRenderInput,
  snapshotScenePresentation,
  snapshotSceneViewport,
} from './map-scene-render-input.js';
import {
  createMapSceneOwnerCore,
  nextPaintFrameSerial,
  type SceneAcceptedSnapshot,
  type SceneOwnerView,
  type SceneRenderInputHelpers,
} from './map-scene-owner-core.js';

/** @internal */
export { nextPaintFrameSerial };
export type { SceneAcceptedSnapshot, SceneOwnerView };

const EAGER_RENDER_INPUT: SceneRenderInputHelpers = {
  buildSceneRenderInput,
  snapshotScenePresentation,
  snapshotSceneViewport,
};

/** Owns accepted descriptors and geographic state independently from native rendering. */
export function createMapSceneOwner(options: {
  readonly element: Element;
  readonly connection: object;
  readonly isCurrentConnection: () => boolean;
  readonly changed: () => void;
}) {
  return createMapSceneOwnerCore({
    ...options,
    getRenderInput: () => EAGER_RENDER_INPUT,
  });
}
