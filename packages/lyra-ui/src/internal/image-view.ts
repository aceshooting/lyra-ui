import { literalSetConverter } from './converters.js';
import { finiteRange } from './numbers.js';

/** Shared image fit vocabulary used by pan/zoom and image viewer frames. */
export type LyraImageFit = 'contain' | 'width' | 'actual';

/** Runtime values for {@linkcode LyraImageFit}. */
export const IMAGE_FIT_VALUES: readonly LyraImageFit[] = ['contain', 'width', 'actual'] as const;

/** Shared closed-set converter for `fit` attributes defaulting to `'contain'`. */
export const imageFitConverter = /* @__PURE__ */ literalSetConverter<LyraImageFit>(
  IMAGE_FIT_VALUES,
  'contain',
);

/** Resolves the image scale against the same finite limits used by the pan/zoom frame. */
export function normalizeImageZoom(zoom: number, minZoom: number, maxZoom: number): number {
  const min = finiteRange(minZoom, 0.5, 0.01, 1000);
  const max = finiteRange(maxZoom, 4, min, 1000);
  return finiteRange(zoom, 1, min, max);
}
