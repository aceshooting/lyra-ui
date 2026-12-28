import { finiteCount } from '../../../internal/numbers.js';

/** Hard cap shared by generated chart records, SVG marks, and accessible alternatives. */
export const MAX_RENDERED_CHART_RECORDS = 1_000;

/** Hard maximum `lr-lite-chart` admits for an explicitly raised `maxRecords`; its default stays
 *  {@link MAX_RENDERED_CHART_RECORDS}. Every record is an SVG mark plus an accessible table or list
 *  entry: a 264-series line comparison mounts in roughly 1-2 s at 5,000 entries across engines,
 *  while 10,000 single-series bars take 3-11 s, so the ceiling stops where the cost is still
 *  interactive. */
export const MAX_LITE_CHART_RECORDS = 5_000;

type ChartTableSampleCounts = {
  rows: number;
  series: number;
};

function endpointSampleMinimum(sourceCount: number): number {
  return sourceCount > 1 ? 2 : sourceCount;
}

function evenlySpacedIndexes(sourceCount: number, sampleCount: number): number[] {
  if (sourceCount === 0 || sampleCount === 0) return [];
  if (sampleCount === 1) return [0];

  const lastSourceIndex = sourceCount - 1;
  const lastSampleIndex = sampleCount - 1;
  return Array.from({ length: sampleCount }, (_, sampleIndex) => {
    if (sampleIndex === lastSampleIndex) return lastSourceIndex;
    return Math.min(
      lastSourceIndex,
      Math.max(0, Math.round((sampleIndex / lastSampleIndex) * lastSourceIndex)),
    );
  });
}

function sampleCounts(rowCount: number, seriesCount: number, budget: number): ChartTableSampleCounts {
  // Series are never thinned below the budget that still leaves both row endpoints; rows absorb the cap.
  const series = Math.min(seriesCount, Math.floor(budget / endpointSampleMinimum(rowCount)));
  const rows = Math.min(rowCount, Math.floor(budget / series));
  return { rows, series };
}

/**
 * Selects chart row and series indexes within the shared record and optional width budgets.
 *
 * Every series is kept unless there are too many to leave two rows each; rows are thinned to first,
 * last and evenly spaced entries, or bucket extrema when an accessor is supplied. It never evaluates `rowCount * seriesCount` for source dimensions.
 */
export function sampleChartTableIndexes(
  rowCount: number,
  seriesCount: number,
  options: ChartSampleOptions = {},
): { readonly rowIndexes: readonly number[]; readonly seriesIndexes: readonly number[] } {
  const budget = normalizeChartRecordLimit(options.maxRecords, options.ceiling);
  const rows = finiteCount(rowCount, 0);
  const series = finiteCount(seriesCount, 0);

  if (rows === 0 || series === 0) {
    return {
      rowIndexes: evenlySpacedIndexes(rows, Math.min(rows, budget)),
      seriesIndexes: evenlySpacedIndexes(series, Math.min(series, budget)),
    };
  }

  const selected = sampleCounts(rows, series, budget);
  const width = typeof options.width === 'number' && Number.isFinite(options.width) && options.width > 0
    ? Math.max(endpointSampleMinimum(rows), Math.floor(options.width)) : selected.rows;
  const rowBudget = Math.min(selected.rows, width);
  const seriesIndexes = evenlySpacedIndexes(series, selected.series);
  const { valueAt } = options;
  const values: unknown[] = [];
  const extremaAt = options.extremaAt ?? (valueAt && ((start: number, end: number, dataset: number) => {
    for (let row = start; row < end; row += 1) values[row - start] = valueAt(row, dataset);
    return scanSeriesExtrema(values, 0, end - start, start);
  }));
  const rowIndexes = extremaAt && rows > rowBudget
    ? extremaIndexes(rows, rowBudget, seriesIndexes, extremaAt)
    : evenlySpacedIndexes(rows, rowBudget);
  return { rowIndexes, seriesIndexes };
}


export interface ChartSampleOptions {
  readonly maxRecords?: number;
  /** Highest admitted `maxRecords`; defaults to the shared 1,000-record ceiling. */
  readonly ceiling?: number;
  readonly width?: number;
  readonly valueAt?: (rowIndex: number, seriesIndex: number) => number | null | undefined;
  /** Replaces `valueAt` where a renderer can scan the rows `[start, end)` of a series in place. */
  readonly extremaAt?: (start: number, end: number, seriesIndex: number) => SeriesExtrema;
}

/** Endpoint pairs require at least two records; invalid values restore the 1,000-record default.
 *  A renderer that admits a larger explicit budget passes its own `ceiling`. */
export function normalizeChartRecordLimit(value: unknown, ceiling: number = MAX_RENDERED_CHART_RECORDS): number {
  return Math.max(2, Math.min(ceiling, finiteCount(typeof value === 'number' ? value : Number.NaN, MAX_RENDERED_CHART_RECORDS)));
}

/** Maximum rows rendered inside a hidden (`sr-only`) accessible table/list on sampled dense charts. */
export const SR_ONLY_SAMPLED_ROW_CAP = 64;

/** Evenly subsamples an ordered row-index list down to `cap` while always preserving first and last entries. */
export function subsampleRowIndexes(rowIndexes: readonly number[], cap: number = SR_ONLY_SAMPLED_ROW_CAP): readonly number[] {
  const count = rowIndexes.length;
  if (count <= cap || cap < 2) return rowIndexes;
  const lastIndex = count - 1;
  const lastPick = cap - 1;
  const out = new Array<number>(cap);
  for (let i = 0; i < cap; i += 1) {
    out[i] = i === lastPick
      ? rowIndexes[lastIndex]!
      : rowIndexes[Math.min(lastIndex, Math.round((i / lastPick) * lastIndex))]!;
  }
  return out;
}

/** The first minimum, the last maximum and the first gap of one row range. Without a finite value
 *  `min` is greater than `max` and both indexes are the start of the range. */
export interface SeriesExtrema {
  readonly min: number;
  readonly max: number;
  readonly minIndex: number;
  readonly maxIndex: number;
  readonly gap: number | undefined;
}

/** Reads `values[start, end)` in place. `shift` is added to the returned indexes. */
export function scanSeriesExtrema(values: ArrayLike<unknown>, start: number, end: number, shift = 0): SeriesExtrema {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let minIndex = start;
  let maxIndex = start;
  let gap: number | undefined;
  for (let row = start; row < end; row += 1) {
    const value = values[row];
    if (typeof value !== 'number' || !Number.isFinite(value)) { gap ??= row + shift; continue; }
    if (value < min) { min = value; minIndex = row; }
    if (value >= max) { max = value; maxIndex = row; }
  }
  return { min, max, minIndex: minIndex + shift, maxIndex: maxIndex + shift, gap };
}

/** Adds each bucket's extrema. A gap stops the pass unless the budget has a slot for it. */
function addBucketExtrema(
  indexes: Set<number>, rows: number, buckets: number, series: readonly number[],
  extremaAt: NonNullable<ChartSampleOptions['extremaAt']>, withGaps: boolean,
): boolean {
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const start = 1 + Math.floor((bucket * (rows - 2)) / buckets);
    const end = 1 + Math.floor(((bucket + 1) * (rows - 2)) / buckets);
    for (const dataset of series) {
      const { minIndex, maxIndex, gap } = extremaAt(start, end, dataset);
      if (gap !== undefined) {
        if (!withGaps) return false;
        indexes.add(gap);
      }
      indexes.add(minIndex);
      indexes.add(maxIndex);
    }
  }
  return true;
}

function extremaIndexes(rows: number, budget: number, series: readonly number[], extremaAt: NonNullable<ChartSampleOptions['extremaAt']>): number[] {
  const denseBuckets = Math.floor((budget - 2) / (2 * series.length));
  if (denseBuckets < 1) return evenlySpacedIndexes(rows, budget);

  // Optimistic single pass assuming no gaps; aborts at the first gap and falls back to 3-slot buckets.
  const indexes = new Set<number>([0, rows - 1]);
  if (!addBucketExtrema(indexes, rows, denseBuckets, series, extremaAt, false)) {
    const gappedBuckets = Math.floor((budget - 2) / (3 * series.length));
    if (gappedBuckets < 1) return evenlySpacedIndexes(rows, budget);
    indexes.clear();
    indexes.add(0);
    indexes.add(rows - 1);
    addBucketExtrema(indexes, rows, gappedBuckets, series, extremaAt, true);
  }

  // Shared extrema can occupy the same row in several series. Fill spare positions uniformly
  // without discarding any extremum or gap selected above.
  for (const index of evenlySpacedIndexes(rows, budget)) {
    if (indexes.size >= budget) break;
    indexes.add(index);
  }
  return [...indexes].sort((a, b) => a - b);
}
