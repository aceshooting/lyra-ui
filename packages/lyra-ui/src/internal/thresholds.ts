import { isRuntimeArray, isSafeNonArrayObject } from './object-guards.js';
import { LYRA_VARIANT_VALUES } from './variant-values.js';
import type { LyraVariant } from './variants.js';

const THRESHOLD_VARIANTS: ReadonlySet<string> = new Set(LYRA_VARIANT_VALUES);

/** Entries read per call: the library-wide collection admission bound. */
const MAX_THRESHOLD_ENTRIES = 10_000;

/**
 * The variant of the last `{ at, variant }` entry (by `at`) with `at <= value`, else `fallback`.
 * Invalid or throwing entries are skipped; equal boundaries keep the last authored one. `visit`
 * sees every valid `at`.
 */
export function resolveThresholdVariant(
  thresholds: unknown,
  value: number,
  fallback: LyraVariant,
  visit?: (at: number) => void,
): LyraVariant {
  const hasValue = Number.isFinite(value);
  if (!isRuntimeArray(thresholds) || (!hasValue && !visit)) return fallback;
  let length = 0;
  try {
    length = Math.min(thresholds.length, MAX_THRESHOLD_ENTRIES);
  } catch {
    // A hostile collection whose length cannot be read contributes no entries.
  }
  let matchedAt = Number.NEGATIVE_INFINITY;
  let matched = fallback;
  for (let index = 0; index < length; index++) {
    let at: unknown;
    let variant: unknown;
    try {
      const threshold: unknown = thresholds[index];
      if (!isSafeNonArrayObject(threshold)) continue;
      at = threshold['at'];
      variant = threshold['variant'];
    } catch {
      continue;
    }
    if (typeof at !== 'number' || !Number.isFinite(at) || typeof variant !== 'string' || !THRESHOLD_VARIANTS.has(variant)) continue;
    visit?.(at);
    if (hasValue && at <= value && at >= matchedAt) {
      matchedAt = at;
      matched = variant as LyraVariant;
    }
  }
  return matched;
}
