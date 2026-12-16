import { isObjectValue, readOwnDataValue } from './data-descriptors.js';
import { finiteNumber } from './numbers.js';

/** Shared score-tier thresholds for retrieval relevance and grounding confidence. */
export interface LyraScoreThresholds {
  readonly high: number;
  readonly medium: number;
}

/** Default relevance boundaries shared by the retrieval components. */
export const DEFAULT_SCORE_THRESHOLDS: LyraScoreThresholds = { high: 0.75, medium: 0.5 };

/**
 * Merges a partial threshold input over the defaults; non-finite values fall back and an inverted pair is reordered.
 * Only own data properties are read, so an accessor-backed, throwing or revoked-proxy input falls back to the
 * defaults instead of running caller code during render.
 */
export function resolveScoreTiers(
  defaults: LyraScoreThresholds,
  input: Partial<LyraScoreThresholds> | null | undefined
): LyraScoreThresholds {
  const source: object | undefined = isObjectValue(input) ? input : undefined;
  const high = finiteNumber(source ? readOwnDataValue(source, 'high') as number : Number.NaN, defaults.high);
  const medium = finiteNumber(source ? readOwnDataValue(source, 'medium') as number : Number.NaN, defaults.medium);
  return high >= medium ? { high, medium } : { high: medium, medium: high };
}
