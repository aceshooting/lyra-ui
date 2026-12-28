import { getOwnDataDescriptor, readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';

/** Numeric typed arrays accepted directly by `<lr-lite-chart>` series without boxed array copies. */
export type LyraNumericTypedArray = Float64Array | Float32Array;

/** Cross-realm safe check for `Float64Array` or `Float32Array`. */
export function isNumericTypedArray(value: unknown): value is LyraNumericTypedArray {
  if (!ArrayBuffer.isView(value)) return false;
  if (value instanceof Float64Array || value instanceof Float32Array) return true;
  const tag = Object.prototype.toString.call(value);
  return tag === '[object Float64Array]' || tag === '[object Float32Array]';
}

/** Values one series keeps: the shared collection snapshot's per-array bound. */
const MAX_CHART_SERIES_VALUES = 10_000;
/** Values one series keeps when the chart can zoom into a long history (`zoomable` or an overview). */
const MAX_LONG_CHART_SERIES_VALUES = 200_000;
/** Values all series of a long-history chart keep together: about 8 MB of numbers. */
const MAX_LONG_CHART_VALUES = 1_000_000;
/** Snapshot ceilings that admit a long-history chart's bound, with room for the series records. */
export const LONG_CHART_SNAPSHOT_CEILINGS = Object.freeze({
  entries: MAX_LONG_CHART_SERIES_VALUES,
  nodes: MAX_LONG_CHART_VALUES + 50_000,
});

/** How a chart admits its series: the bound it uses and which end of an over-long series it keeps. */
export interface ChartSeriesBoundOptions {
  /** Use the long-history bound (200,000 values per series, 1,000,000 across them). */
  readonly long?: boolean;
  /** Keep the newest (trailing) values of an over-long series instead of the first ones. */
  readonly retain?: 'oldest' | 'newest';
  /**
   * With `retain: 'newest'`, the leading categories every series drops, so the series stay aligned
   * with each other and with labels trimmed by the same count. Defaults to the longest series'
   * length minus the bound.
   */
  readonly offset?: number;
  /** How many series share the bound, when `value` holds only some of them. */
  readonly seriesCount?: number;
}

/** Series count and longest `data` length of a `datasets` value; reads own data properties only. */
export function chartSeriesExtent(value: unknown): { count: number; domain: number } {
  try {
    if (!Array.isArray(value)) return { count: 0, domain: 0 };
    const count = Math.min(readOwnArrayLength(value) ?? 0, MAX_CHART_SERIES_VALUES);
    let domain = 0;
    for (let index = 0; index < count; index += 1) {
      const series = readOwnDataValue(value, String(index));
      const data = typeof series === 'object' && series ? readOwnDataValue(series, 'data') : undefined;
      if (Array.isArray(data)) domain = Math.max(domain, readOwnArrayLength(data) ?? 0);
      else if (isNumericTypedArray(data)) domain = Math.max(domain, data.length);
    }
    return { count, domain };
  } catch {
    return { count: 0, domain: 0 };
  }
}

/** Longest `data` that keeps `seriesCount` series, at `weight` snapshot nodes per value, inside the
 *  shared snapshot bounds (10,000 per array; 45,000 of its 50,000 nodes, leaving room for records),
 *  or inside the long-history bounds when `long` is set. */
export function chartSeriesValueLimit(seriesCount: number, weight = 1, long = false): number {
  const perSeries = long ? MAX_LONG_CHART_SERIES_VALUES : MAX_CHART_SERIES_VALUES;
  const total = long ? MAX_LONG_CHART_VALUES : 45_000;
  return Math.max(1, Math.min(perSeries, Math.floor(total / (Math.max(1, seriesCount) * weight))));
}

function alignedTail(values: readonly unknown[], offset: number, limit: number): unknown[] {
  const length = Math.max(0, Math.min(limit, (readOwnArrayLength(values) ?? 0) - offset));
  return Array.from({ length }, (_, entry) => readOwnDataValue(values, String(entry + offset)));
}

/**
 * Keeps each series' first `chartSeriesValueLimit()` values before the shared collection snapshot
 * sees `value`, which otherwise drops a series whose `data` outgrows it -- and every later series
 * with it. With `retain: 'newest'` every series instead drops the same leading `offset` categories,
 * which keeps the newest stretch and the series aligned by category. Returns `undefined` when
 * nothing needed trimming. Reads own data properties only.
 */
export function boundChartSeriesValues(value: unknown, weight = 1, options: ChartSeriesBoundOptions = {}): unknown[] | undefined {
  try {
    if (!Array.isArray(value)) return undefined;
    const count = Math.min(readOwnArrayLength(value) ?? 0, MAX_CHART_SERIES_VALUES);
    const limit = chartSeriesValueLimit(options.seriesCount ?? count, weight, options.long);
    const newest = options.retain === 'newest';
    const common = newest
      ? Math.max(0, Math.floor(options.offset ?? chartSeriesExtent(value).domain - limit))
      : 0;
    let bounded: unknown[] | undefined;
    for (let index = 0; index < count; index += 1) {
      const series = readOwnDataValue(value, String(index));
      if (typeof series !== 'object' || !series) continue;
      const data = readOwnDataValue(series, 'data');
      const isTyped = isNumericTypedArray(data);
      if (!Array.isArray(data) && !isTyped) continue;
      const length = isTyped ? data.length : readOwnArrayLength(data) ?? 0;
      if (newest ? common === 0 || length === 0 : length <= limit) continue;
      const offset = newest ? Math.min(common, length) : 0;
      const kept = Math.min(limit, length - offset);
      bounded ??= Array.from({ length: count }, (_, entry) => readOwnDataValue(value, String(entry)));
      const copy = {};
      for (const key of Object.keys(series)) {
        const descriptor = getOwnDataDescriptor(series, key);
        if (typeof descriptor === 'object')
          Object.defineProperty(copy, key, {
            value: key === 'data'
              ? isTyped
                ? data.slice(offset, offset + kept)
                : Array.from({ length: kept }, (_, entry) => readOwnDataValue(data, String(entry + offset)))
              // Per-category colours stay aligned with the values that remain.
              : key === 'colors' && Array.isArray(descriptor.value) && (offset > 0 || (readOwnArrayLength(descriptor.value) ?? 0) > kept)
                ? alignedTail(descriptor.value, offset, kept)
                : descriptor.value,
            enumerable: true,
            writable: true,
            configurable: true,
          });
      }
      bounded[index] = copy;
    }
    if (bounded && DEV_DIAGNOSTICS)
      devWarnOnce('lr-chart-series-cap', newest
        ? 'A chart series past the value bound kept only its newest values.'
        : 'A chart series past the value bound kept only its first values.');
    return bounded;
  } catch {
    return undefined;
  }
}
