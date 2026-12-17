import { chartEnumerableKeys, chartRecordValue, isSafeChartConfigurationRecord, UNSAFE_KEYS } from './chart-input-projection.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';

// Merges a caller's Chart.js configuration over the generated one.

/**
 * Recursively merges `override` onto `base`, matching JSON-merge semantics:
 * plain objects are merged key-by-key at every depth; arrays, functions, and
 * any other value type are replaced wholesale by `override`'s value. Used to
 * deep-merge the raw `config` passthrough over the `LyraChartSeries`-generated
 * config in `buildConfig()` so a nested key (e.g. `config.options.scales.y`) only
 * overrides the keys it sets, rather than clobbering the whole generated
 * sibling object (e.g. the rest of the generated `y` axis config).
 */
// `seen` guards against a circular `override` (e.g. `override.self = override`) recursing forever --
// it must only cover the *active* recursion stack, not every override object ever merged. Entries
// are removed once a call's own subtree finishes (see the `finally` below), so the guard only fires
// while `override` is genuinely an ancestor of itself in the current call. Without that removal, the
// same override object legitimately reused at two unrelated, already-finished config positions (e.g.
// a shared axis-options object applied to both the x and y scale) would incorrectly reuse the first
// position's merged result for the second, even though each was merged against a different base.
export function deepMerge<T>(base: T, override: unknown, seen = new WeakMap<object, unknown>()): T {
  // Every plain record that reaches here from `projectChartConfiguration()` was copied through
  // own data descriptors. Anything else is an intentional opaque Chart.js leaf (such as a
  // gradient, plugin instance, or consumer object) and must replace the generated value without
  // enumerating keys or reading a property: a class instance can look plain to the broad rendering
  // predicate while still own an accessor that throws on a later merge.
  if (!isSafeChartConfigurationRecord(base) || !isSafeChartConfigurationRecord(override)) {
    return (override === undefined ? base : (override as T)) as T;
  }
  const baseRecord = base as unknown as Record<string, unknown>;
  const overrideRecord = override;
  const baseKeys = chartEnumerableKeys(baseRecord);
  const overrideKeys = chartEnumerableKeys(overrideRecord);
  // A record that turns hostile between the prototype check and enumeration is an opaque leaf.
  // Replacing it preserves the raw-config contract without reflecting a getter or proxy trap.
  if (!baseKeys || !overrideKeys) return override as T;
  const previous = seen.get(overrideRecord);
  if (previous !== undefined) return previous as T;
  const result: Record<string, unknown> = {};
  for (const key of baseKeys) {
    if (UNSAFE_KEYS.has(key)) continue;
    const descriptor = chartRecordValue(baseRecord, key);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !descriptor.enumerable
    )
      continue;
    result[key] = descriptor.value;
  }
  seen.set(overrideRecord, result);
  try {
    for (const key of overrideKeys) {
      if (UNSAFE_KEYS.has(key)) continue;
      const descriptor = chartRecordValue(overrideRecord, key);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      const baseDescriptor = chartRecordValue(baseRecord, key);
      const baseValue =
        baseDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        baseDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR
          ? undefined
          : baseDescriptor.value;
      result[key] = deepMerge(baseValue, descriptor.value, seen);
    }
  } finally {
    seen.delete(overrideRecord);
  }
  return result as T;
}
