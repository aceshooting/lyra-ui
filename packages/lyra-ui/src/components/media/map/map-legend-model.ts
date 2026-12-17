import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, readOwnDataValue, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { boundedLegendText, boundedOwnArrayLength, isRuntimeArray, isUnsafeDescriptor, optionalDescriptorValue, projectIconPaint } from './map-descriptor-values.js';
import type { LyraMapLegendEntry, LyraMapLegendGradientTick, LyraMapLegendPattern, LyraMapLegendProjection } from './map-types.js';

// Reads authored legend input into the bounded, frozen rows `lr-map` renders.

const MAX_LEGEND_GRADIENT_TICKS = 16;

export const EMPTY_LEGEND_GRADIENT_TICKS: readonly LyraMapLegendGradientTick[] = Object.freeze([]);

/** Admits a bounded, ascending, de-duplicated tick list; a bare number is a tick without a label. */
export function normalizeMapLegendGradientTicks(value: unknown): readonly LyraMapLegendGradientTick[] {
  try {
    const scanCount = boundedOwnArrayLength(value, MAX_LEGEND_GRADIENT_TICKS * 4);
    if (scanCount === undefined) return EMPTY_LEGEND_GRADIENT_TICKS;
    const byValue = new Map<number, LyraMapLegendGradientTick>();
    for (let index = 0; index < scanCount && byValue.size < MAX_LEGEND_GRADIENT_TICKS; index += 1) {
      const descriptor = getOwnDataDescriptor(value as object, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || isUnsafeDescriptor(descriptor)) continue;
      const entry = descriptor.value;
      let tickValue: unknown = entry;
      let label: unknown;
      if (isSafeNonArrayObject(entry)) {
        tickValue = optionalDescriptorValue(getOwnDataDescriptor(entry, 'value'));
        label = optionalDescriptorValue(getOwnDataDescriptor(entry, 'label'));
      }
      if (typeof tickValue !== 'number' || !Number.isFinite(tickValue) || byValue.has(tickValue)) continue;
      byValue.set(tickValue, Object.freeze(
        typeof label === 'string' && label.trim().length > 0
          ? { value: tickValue, label: boundedLegendText(label.trim(), 64) }
          : { value: tickValue },
      ));
    }
    if (byValue.size === 0) return EMPTY_LEGEND_GRADIENT_TICKS;
    return Object.freeze([...byValue.values()].sort((a, b) => a.value - b.value));
  } catch {
    return EMPTY_LEGEND_GRADIENT_TICKS;
  }
}

interface NormalizedMapLegend {
  readonly entries: readonly LyraMapLegendEntry[];
  readonly projection: LyraMapLegendProjection;
  /** Whether any admitted row carries a `group`. */
  readonly grouped: boolean;
}

const MAP_LEGEND_ITEM_LIMIT = 100;

const MAP_LEGEND_SCAN_LIMIT = 1_000;

const MAP_LEGEND_LABEL_LIMIT = 256;

const MAP_LEGEND_TOTAL_LABEL_LIMIT = 8_192;

const MAP_LEGEND_COLOR_LIMIT = 256;

/** Bounds a row's category key. Sliced, never ellipsized like a label: a key is matched against
 *  `point.field` values, so an appended character would silently stop it matching anything. */
const MAP_LEGEND_VALUE_LIMIT = 256;

const MAP_LEGEND_PATTERNS = new Set<LyraMapLegendPattern>([
  'solid',
  'diagonal',
  'dots',
  'crosshatch',
]);

export const EMPTY_MAP_LEGEND = Object.freeze([]) as readonly LyraMapLegendEntry[];

/** A list's length when its reported and own lengths agree on one safe integer; otherwise 0. */
function admittedListLength(input: readonly unknown[]): number {
  const own = readOwnArrayLength(input);
  if (own === undefined) return 0;
  try { return input.length === own ? own : 0; } catch { return 0; }
}

export function normalizeMapLegend(value: unknown): NormalizedMapLegend {
  // Rows and fields are read as own data, so a row getter, proxy trap or inherited field never
  // runs. A length that throws, is not a safe integer, or disagrees with the own length (a proxy
  // reporting NaN, say) fails the whole list closed rather than leaking into the counts.
  const input: readonly unknown[] = isRuntimeArray(value) ? value : [];
  const inputCount = admittedListLength(input);

  const entries: LyraMapLegendEntry[] = [];
  let labelCharacters = 0;
  let truncatedLabelCount = 0;
  const scanCount = Math.min(inputCount, MAP_LEGEND_SCAN_LIMIT);
  for (let index = 0; index < scanCount && entries.length < MAP_LEGEND_ITEM_LIMIT; index++) {
    try {
      const candidate = readOwnDataValue(input, String(index));
      if (!isSafeNonArrayObject(candidate)) continue;
      const field = (key: string): unknown => {
        const descriptor = getOwnDataDescriptor(candidate, key);
        if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('legend');
        return descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
      };
      const rawColor = field('color');
      const rawLabel = field('label');
      const pattern = field('pattern');
      const rawPattern = pattern === undefined ? 'solid' : pattern;
      if (
        typeof rawColor !== 'string' ||
        typeof rawLabel !== 'string' ||
        typeof rawPattern !== 'string' ||
        !MAP_LEGEND_PATTERNS.has(rawPattern as LyraMapLegendPattern)
      ) continue;

      const remaining = MAP_LEGEND_TOTAL_LABEL_LIMIT - labelCharacters;
      if (remaining <= 0) break;
      const labelLimit = Math.min(MAP_LEGEND_LABEL_LIMIT, remaining);
      const label = boundedLegendText(rawLabel, labelLimit);
      if (!label.trim()) continue;
      if (rawLabel.length > labelLimit) truncatedLabelCount++;
      labelCharacters += label.length;
      const rawValue = field('value');
      const trimmedValue = typeof rawValue === 'string' ? rawValue.trim() : '';
      const value = trimmedValue ? trimmedValue.slice(0, MAP_LEGEND_VALUE_LIMIT) : undefined;
      const rawGroup = field('group');
      const trimmedGroup = typeof rawGroup === 'string' ? rawGroup.trim() : '';
      // Ellipsized, not sliced: unlike `value`, a group name is rendered prose rather than a key
      // matched against `point.field`, so a visible truncation marker is the honest bound.
      const group = trimmedGroup
        ? boundedLegendText(trimmedGroup, MAP_LEGEND_LABEL_LIMIT)
        : undefined;
      const rawIcon = field('icon');
      const icon = isSafeNonArrayObject(rawIcon) ? projectIconPaint(rawIcon) : undefined;
      entries.push(Object.freeze({
        color: rawColor.slice(0, MAP_LEGEND_COLOR_LIMIT),
        label,
        pattern: rawPattern as LyraMapLegendPattern,
        // An absent or unusable category key leaves no `value` key at all:
        // a legend that never used categories reads back byte-identically.
        ...(value ? { value } : {}),
        ...(group ? { group } : {}),
        ...(icon ? { icon } : {}),
      }));
    } catch {
      // A hostile record is omitted without preventing later valid entries from rendering.
    }
  }

  // A rejected nonempty input has a visible projection even when it admits no rows.
  const frozenEntries = inputCount > 0 ? Object.freeze(entries) : EMPTY_MAP_LEGEND;
  const omittedCount = Math.max(0, inputCount - frozenEntries.length);
  const projection: LyraMapLegendProjection = Object.freeze({
    inputCount,
    renderedCount: frozenEntries.length,
    omittedCount,
    truncatedLabelCount,
    truncated: omittedCount > 0 || truncatedLabelCount > 0,
  });
  return {
    entries: frozenEntries,
    projection,
    grouped: frozenEntries.some((entry) => entry.group !== undefined),
  };
}

export const EMPTY_HIDDEN_CATEGORIES = Object.freeze([]) as readonly string[];

/**
 * Bounded, deduplicated, frozen hidden-key snapshot. Mirrors `normalizeMapLegend()`'s
 * descriptor-safe discipline and `chart-legend-visibility.ts`'s `normalizeHiddenDatasets()`: a
 * caller-owned value can revoke between two reads, so every boundary read is contained and later
 * code only sees the canonical result rather than the caller's object.
 *
 * Keys are trimmed and bounded exactly as a legend row's own `value` is, so a key that would
 * match a bounded row still matches it. Duplicates keep their first occurrence, the same
 * first-wins rule `point.colors` applies to the very same category strings.
 */
export function normalizeMapHiddenCategories(value: unknown): readonly string[] {
  const input: readonly unknown[] = isRuntimeArray(value) ? value : [];
  const length = Math.min(MAP_LEGEND_SCAN_LIMIT, admittedListLength(input));
  const keys: string[] = [];
  for (let index = 0; index < length && keys.length < MAP_LEGEND_ITEM_LIMIT; index++) {
    try {
      const candidate = readOwnDataValue(input, String(index));
      if (typeof candidate !== 'string') continue;
      const key = candidate.trim().slice(0, MAP_LEGEND_VALUE_LIMIT);
      if (!key || keys.includes(key)) continue;
      keys.push(key);
    } catch {
      // A hostile element is skipped without preventing later valid keys from being admitted.
    }
  }
  return keys.length ? (Object.freeze(keys) as readonly string[]) : EMPTY_HIDDEN_CATEGORIES;
}
