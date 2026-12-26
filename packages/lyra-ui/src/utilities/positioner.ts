/**
 * Anchored positioning over Floating UI: `place()`, `trackRect()`, and virtual anchors.
 */
export { place, trackRect } from '../internal/positioner.js';
export { virtualAnchorFromRect } from '../internal/positioner-geometry.js';
export type {
  PlacementResult,
  PlaceAutoSize,
  PlaceBoundary,
  PlaceFlipFallbackStrategy,
  PlaceOptions,
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
} from '../internal/positioner.js';
