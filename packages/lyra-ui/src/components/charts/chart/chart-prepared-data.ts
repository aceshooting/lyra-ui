import {
  addCount,
  array,
  counts,
  field,
  MAX_PREPARED_METADATA_UNITS,
  number,
  preparedMetadata,
  readPreparedSeries,
  type PreparedChartSeries,
} from '../../../internal/chart-prepared-series.js';
import { sourceCount, sourceRevision } from '../../../internal/source-values.js';
import type { LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import type {
  LyraObservationCounts,
  LyraPreparedCategoryData,
  LyraPreparedSeriesData,
  LyraSeriesObservation,
} from '../../../utilities/data-preparation.js';
import type { LyraSourceRevision } from '../../../data-sources.js';

type NonspatialChartData = LyraPreparedSeriesData | LyraPreparedCategoryData;

export interface PreparedChartModel {
  readonly source: NonspatialChartData;
  readonly type: string;
  readonly revision: LyraSourceRevision;
  readonly kind: 'series' | 'categories';
  readonly labels: readonly string[];
  readonly categoryIds: readonly string[];
  readonly categoryCounts: readonly number[];
  readonly series: readonly PreparedChartSeries[];
  readonly validCount: number;
  readonly invalidCount: number;
  readonly displayedCount: number;
  readonly peerCount: number;
  readonly rowCount: number;
  readonly limit: number;
  /** Rectangular (rows x series) cells a renderer's own data table may need; `Infinity` when the
   *  renderer samples its table instead. */
  readonly tableCells: number;
}

/** The default rectangular table budget for renderers that list every prepared row. */
const PREPARED_TABLE_CELL_BUDGET = 1000;

export interface PrepareChartModelOptions {
  /** Rows x series cells to admit. Renderers that never build a rectangular table from every
   *  prepared row (or sample it) pass `Infinity`, so the plot is not rejected for a table budget. */
  readonly tableCells?: number;
}

/** Totals and freezes one model, and rejects it past the rendering budget. */
export function finishPreparedModel(model: Omit<PreparedChartModel, 'displayedCount' | 'peerCount' | 'rowCount'>): PreparedChartModel {
  let displayedCount = 0, peerCount = 0, rowCount = 0;
  for (const series of model.series) {
    const size = model.kind === 'series' ? series.samples.length : series.values.length;
    displayedCount += model.kind === 'series' ? series.samples.reduce((sum, point) => sum + Number(point !== null), 0) : size;
    peerCount += size;
    rowCount = Math.max(rowCount, size);
  }
  if (peerCount > model.limit || rowCount * model.series.length > model.tableCells || displayedCount > 9000) throw new RangeError('Prepared rendering budget exceeded');
  return Object.freeze({ ...model, series: Object.freeze(model.series), displayedCount, peerCount, rowCount });
}

/** Copies only the admitted summary. Legacy arrays and source readers are never enumerated. */
export function prepareChartModel(source: unknown, type: string, limit: number, options: PrepareChartModelOptions = {}): PreparedChartModel {
  const tableCells = options.tableCells === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY
    : Math.max(0, Math.floor(Number.isFinite(options.tableCells) ? options.tableCells! : PREPARED_TABLE_CELL_BUDGET));
  const kind = field(source, 'kind'), revision = sourceRevision(field(source, 'revision'));
  if (kind !== 'series' && kind !== 'categories') throw new TypeError('Incompatible prepared kind');
  if (kind === 'series' ? !['line', 'bar'].includes(type) : !['bar', 'pie', 'doughnut', 'radar', 'polarArea'].includes(type)) throw new TypeError('Incompatible prepared chart type');
  const entries = array(field(source, 'series'), 1000);
  if (!entries.length) throw new RangeError('Prepared series are required');
  const identifiers = new Set<string>();
  let metadataUnits = 0, validCount = 0, invalidCount = 0;
  const metadata = (value: unknown) => {
    const { id, label } = preparedMetadata(value);
    metadataUnits += id.length + label.length;
    if (metadataUnits > MAX_PREPARED_METADATA_UNITS) throw new RangeError('Prepared metadata budget exceeded');
    return { id, label };
  };
  const categories: { id: string; label: string }[] = [];
  const categoryCounts: number[] = [];
  let categoryTotals: LyraObservationCounts | undefined;
  if (kind === 'categories') {
    categoryTotals = counts(field(source, 'counts'));
    validCount = categoryTotals.validCount; invalidCount = categoryTotals.invalidCount;
    const ids = new Set<string>();
    for (const value of array(field(source, 'categories'), 1000)) {
      const category = metadata(value);
      if (ids.has(category.id)) throw new TypeError('Duplicate prepared category ID');
      ids.add(category.id); categories.push(category);
    }
    const rawCounts = array(field(source, 'categoryCounts'), 1000);
    if (rawCounts.length !== categories.length) throw new RangeError('Prepared category count mismatch');
    let total = 0;
    for (const value of rawCounts) { const count = sourceCount(value); total = addCount(total, count); categoryCounts.push(count); }
    if (total !== validCount) throw new RangeError('Prepared category counts do not conserve observations');
    if (!['count', 'sum', 'mean', 'host-defined'].includes(String(field(source, 'aggregation')))) throw new TypeError('Invalid prepared aggregation');
  } else {
    if (limit < 5 || typeof field(source, 'getPoint') !== 'function') throw new RangeError('Prepared series require an exact reader and overlay capacity');
  }
  const result: PreparedChartSeries[] = [];
  let admittedEntries = 0;
  for (const value of entries) {
    const meta = metadata(value);
    if (identifiers.has(meta.id)) throw new TypeError('Duplicate prepared series ID');
    identifiers.add(meta.id);
    if (kind === 'categories') {
      const values = array(field(value, 'values'), Math.min(limit - admittedEntries, 1000)).map(number);
      admittedEntries += values.length;
      if (values.length !== categories.length) throw new RangeError('Prepared category values mismatch');
      result.push(Object.freeze({ ...meta, counts: categoryTotals!, xDomain: null, yDomain: null, samples: Object.freeze([]), values: Object.freeze(values) }));
    } else {
      const series = readPreparedSeries(value, meta, limit - admittedEntries - 2, type === 'line');
      validCount = addCount(validCount, series.counts.validCount);
      invalidCount = addCount(invalidCount, series.counts.invalidCount);
      admittedEntries += series.samples.length;
      result.push(series);
    }
  }
  const model = finishPreparedModel({ source: source as NonspatialChartData, type, revision, kind, labels: Object.freeze(categories.map(value => value.label)), categoryIds: Object.freeze(categories.map(value => value.id)), categoryCounts: Object.freeze(categoryCounts), series: result, validCount, invalidCount, limit, tableCells });
  const reserve = kind === 'series' ? 2 : 0;
  if (model.peerCount + reserve > limit || model.displayedCount + Number(kind === 'series') > 9000 || (model.rowCount + reserve) * entries.length > tableCells) throw new RangeError('Prepared overlay capacity exceeded');
  return model;
}

export type LyraChartPreparedData = NonspatialChartData | LyraSpatialChartSource;
export interface LyraChartSourcePointSelectDetail {
  readonly revision: LyraSourceRevision;
  readonly seriesId: string;
  readonly sourceIndex: number;
  readonly point: LyraSeriesObservation;
}
export interface LyraChartSourceCategorySelectDetail {
  readonly revision: LyraSourceRevision;
  readonly seriesId: string;
  readonly categoryId: string;
  readonly value: number;
  readonly observationCount: number;
}

export type PreparedSummaryStringKey =
  | 'chartPreparedSummary'
  | 'chartSummary'
  | 'chartTrendIncreasing'
  | 'chartTrendDecreasing'
  | 'chartTrendFlat'
  | 'chartSummarySeparator';

/** Format the localized spoken summary shared by canvas and lite prepared-data charts. */
export function formatPreparedSeriesSummary(options: {
  readonly model: PreparedChartModel;
  readonly baseModel?: PreparedChartModel;
  readonly description?: string | null;
  readonly localize: (key: PreparedSummaryStringKey, fallback?: string, values?: Record<string, string | number>) => string;
  readonly formatCount: (value: number) => string;
  readonly formatExtreme: (value: number, context: { readonly datasetIndex: number; readonly seriesLabel: string; readonly statistic: 'min' | 'max' }) => string;
}): string {
  const { model, baseModel, description, localize, formatCount, formatExtreme } = options;
  const summary = localize('chartPreparedSummary', undefined, {
    validCount: formatCount(model.validCount),
    invalidCount: formatCount(model.invalidCount),
    displayedCount: formatCount(model.displayedCount),
  });
  const sourceSeries = baseModel?.series ?? model.series;
  const domains = sourceSeries.flatMap((original, datasetIndex) => {
    if (!original.yDomain) return [];
    const first = original.samples[0]?.y ?? 0;
    const last = original.samples.at(-1)?.y ?? 0;
    const trendKey: PreparedSummaryStringKey =
      last > first ? 'chartTrendIncreasing' : last < first ? 'chartTrendDecreasing' : 'chartTrendFlat';
    return [localize('chartSummary', undefined, {
      label: original.label,
      count: formatCount(original.counts.validCount),
      min: formatExtreme(original.yDomain.min, { datasetIndex, seriesLabel: original.label, statistic: 'min' }),
      max: formatExtreme(original.yDomain.max, { datasetIndex, seriesLabel: original.label, statistic: 'max' }),
      trend: localize(trendKey),
    })];
  });
  return [description, ...domains, summary].filter(Boolean).join(localize('chartSummarySeparator'));
}
