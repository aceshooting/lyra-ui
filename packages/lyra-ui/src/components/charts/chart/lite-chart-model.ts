import type { LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
import type { LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
import { projectChartAnnotations } from './chart-input-projection.js';
import type { LyraChartAnnotation } from './chart-types.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
export type LiteChartPolarModule = typeof import('./lite-chart-polar.js');
export type LiteChartCategoryBandsModule = typeof import('./lite-chart-category-bands.js');
import { normalizeHiddenDatasets } from './chart-legend-visibility.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { PreparedChartModel } from './chart-prepared-data.js';
import { nothing } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatFastPlainInteger } from '../../../internal/intl-number-fast.js';
import { formatLocaleNumber } from '../../../internal/locale-number.js';
import { LYRA_DEFAULT_chartValueLabel } from '../../../internal/default-strings/shared.generated.js';
import { resolveLyraStringWithLocale } from '../../../internal/localization-runtime.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { finiteAdd, finiteRange } from '../../../internal/numbers.js';
import { forcedColorEncoding, forcedColorsActive, type ForcedColorEncodingName } from './chart-forced-colors.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { MAX_LITE_CHART_RECORDS, sampleChartTableIndexes, scanSeriesExtrema, normalizeChartRecordLimit, type SeriesExtrema } from './chart-table-sampling.js';
import { isNumericTypedArray } from './chart-series-bounds.js';
import {
  logDomainFraction,
  decadeBelow,
  domainFraction,
  logarithmicTicks,
  niceDomain,
} from './lite-chart-scale.js';
import type { LiteChartHost, LyraLiteChartAxisScale, LyraLiteChartLastWindow, LyraLiteChartPoint, LyraLiteChartSeriesColors, LyraLiteChartSeries, LyraLiteChartType, LyraLiteChartScale } from './lite-chart-host.js';
import type { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

const EMPTY_MISSING_SET: ReadonlySet<number> = new Set<number>();
const CHART_VALUE_LABEL_DEFAULTS = Object.freeze({ chartValueLabel: LYRA_DEFAULT_chartValueLabel });

export const BAR_CORNER_RADIUS = 4; // px, used only when roundedBars is true
/** A value tick sits six pixels off the plot; the remaining inset absorbs font-width variance. */
export const VALUE_AXIS_TICK_OFFSET = 6;
export const PAD_RIGHT = 8;

export interface FormattedValueAxisTick {
  value: number;
  label: string;
}

export interface LineHitPoint {
  datasetIndex: number;
  index: number;
  x: number;
  y: number;
}

/** Projects a pointer event's client coordinates into the host SVG's user coordinate system. */
export function pointerSvgPosition(svgEl: SVGSVGElement | undefined, event: PointerEvent | MouseEvent): DOMPoint | undefined {
  const matrix = svgEl?.getScreenCTM();
  if (!matrix) return undefined;
  let inverse: DOMMatrix;
  try {
    inverse = matrix.inverse();
  } catch {
    return undefined;
  }
  const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
  return Number.isFinite(position.x) && Number.isFinite(position.y) ? position : undefined;
}

export type ZoomSpan = { start: number; end: number };

export function normalizeLiteChartType(value: unknown): LyraLiteChartType {
  return value === 'line' || value === 'pie' || value === 'doughnut' || value === 'scatter' ? value : 'bar';
}

export function normalizeLiteChartScale(value: unknown): LyraLiteChartScale {
  if (value === 'logarithmic' || value === 'log') return 'logarithmic';
  return value === 'sqrt' ? 'sqrt' : 'linear';
}

export function normalizeLiteChartAxisScale(value: unknown): LyraLiteChartAxisScale {
  return value === 'logarithmic' || value === 'log' ? 'logarithmic' : 'linear';
}

// SVG resolves these variables at paint time.
const DEFAULT_PALETTE = [
  'var(--lr-chart-color-1, var(--lr-color-chart-1))',
  'var(--lr-chart-color-2, var(--lr-color-chart-2))',
  'var(--lr-chart-color-3, var(--lr-color-chart-3))',
  'var(--lr-chart-color-4, var(--lr-color-chart-4))',
  'var(--lr-chart-color-5, var(--lr-color-chart-5))',
  'var(--lr-chart-color-6, var(--lr-color-chart-6))',
  'var(--lr-chart-color-7, var(--lr-color-chart-7))',
  'var(--lr-chart-color-8, var(--lr-color-chart-8))',
];
const TICK_COUNT = 4;
/** A practical ceiling that keeps scroll-mode SVG/CSS geometry finite even for hostile inputs. */
export const MAX_SCROLL_CONTENT_WIDTH = 1_000_000;

export interface InteractiveMark {
  datasetIndex: number;
  index: number;
  label: string;
  value: number | null;
}

/** Bounded series projections, axis domains and the shared samples for marks and tables. */
export class LiteChartModel {
  constructor(
    private readonly host: LiteChartHost,
    readonly view: {
      locale(): string;
      direction(): 'ltr' | 'rtl';
      localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
      width(): number;
      stream?(): LiteChartStreamBuffer | undefined;
      polarModule?(): LiteChartPolarModule | undefined;
      categoryBandsModule?(): LiteChartCategoryBandsModule | undefined;
    },
  ) {}
  dirty = true;
  changed = false;
  pending = false;
  failed = false;
  preparedActive = false;
  baseModel?: PreparedChartModel;
  prepared?: PreparedChartModel;
  preparedCache?: { model: PreparedChartModel; colors: LyraLiteChartSeriesColors; hasBands: boolean; datasets: readonly LyraLiteChartSeries[]; missing: ReadonlySet<number> };

  get datasets(): readonly LyraLiteChartSeries[] {
    if (!this.preparedActive) return this.host.datasets;
    const model = this.prepared;
    if (!model) return [];
    const bandsMod = this.view.categoryBandsModule?.();
    const hasBands = Boolean(bandsMod);
    if (this.preparedCache?.model === model && this.preparedCache.colors === this.host.seriesColors && this.preparedCache.hasBands === hasBands) return this.preparedCache.datasets;
    // Missing prepared categories can have numeric aggregates. Exclude them from domains and totals too.
    const missing = model.kind === 'categories' && this.type === 'bar' && this.host.missingCategories?.length && bandsMod
      ? bandsMod.resolveMissingCategories(this.host.missingCategories, model.categoryIds, model.categoryIds.map((_, index) => index),
          index => model.categoryCounts[index] === 0)
      : new Set<number>();
    const colors = new Map<string, string>();
    try {
      for (const entry of this.host.seriesColors ?? []) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' && !colors.has(entry[0])) colors.set(entry[0], entry[1]);
      }
    } catch { colors.clear(); }
    const datasets = model.series.map(series => Object.freeze({ label: series.label,
      ...(colors.has(series.id) ? { color: colors.get(series.id) } : {}),
      data: model.kind === 'series' ? Object.freeze(series.samples.map(point => point?.y ?? null))
        : missing.size ? Object.freeze(series.values.map((value, index) => missing.has(index) ? null : value)) : series.values }));
    this.preparedCache = { model, colors: this.host.seriesColors, hasBands, datasets, missing };
    return datasets;
  }
  get labels(): readonly string[] {
    return this.preparedActive ? this.prepared?.labels ?? [] : this.host.labels;
  }
  /** Active ring buffer when streaming without prepared data; avoids materializing snapshots. */
  activeStream(): LiteChartStreamBuffer | undefined {
    return this.preparedActive ? undefined : this.view.stream?.();
  }

  /** Lightweight series metadata without forcing ring-buffer payload materialization. */
  seriesMeta(datasetIndex: number): LyraLiteChartSeries | undefined {
    const stream = this.activeStream();
    return stream ? stream.seriesMetaList()[datasetIndex] : this.datasets[datasetIndex];
  }

  /** Reads one series value at logical category `index`, bypassing ring-buffer materialization. */
  seriesValueAt(datasetIndex: number, index: number): number | null | undefined {
    const stream = this.activeStream();
    if (stream) return stream.valueAt(datasetIndex, index);
    return this.datasets[datasetIndex]?.data[index];
  }

  /** Extreme rows of one series in `[start, end)`, read in place: a streamed window is never copied. */
  seriesExtrema(datasetIndex: number, start: number, end: number, shift = 0): SeriesExtrema {
    const stream = this.activeStream();
    if (stream) return stream.extremaAt(datasetIndex, start, end, shift);
    const series = this.datasets[datasetIndex]!;
    return this.type === 'scatter' && Array.isArray(series.points)
      ? scanSeriesExtrema(Array.from({ length: end - start }, (_, row) => series.points![start + row]?.y), 0, end - start, start + shift)
      : scanSeriesExtrema(series.data, start, end, shift);
  }

  /** One label entry as supplied, read without copying a streamed window. */
  rawLabel(index: number): unknown {
    const stream = this.activeStream();
    return stream ? stream.labelAt(index) : this.labels[index];
  }

  /** Safely coerces one raw label entry to text at read time while preserving raw snapshot entries. */
  labelText(index: number): string {
    const raw = this.rawLabel(index);
    return typeof raw === 'string' ? raw : typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : '';
  }
  datumLabel(datasetIndex: number, index: number): string {
    const point = this.prepared?.kind === 'series' ? this.prepared.series[datasetIndex]?.samples[index] : undefined;
    if (point) {
      const locale = this.view.locale();
      const coordinates = this.view.localize('chartPointCoordinates', undefined, {
        x: formatChartValue(point.x, locale),
        y: point.y === null ? '' : formatChartValue(point.y, locale),
      });
      return resolveLyraStringWithLocale(
        () => locale,
        'chartValueLabel',
        this.host.strings,
        undefined,
        { label: formatLocaleNumber(locale, point.sourceIndex), value: coordinates },
        CHART_VALUE_LABEL_DEFAULTS,
      );
    }
    if (this.type === 'scatter') {
      const scatter = this.scatterPointAt(datasetIndex, index);
      if (scatter) {
        const custom = normalizeLabel(scatter.label);
        if (custom) return custom;
        return this.view.localize('chartPointCoordinates', undefined, {
          x: formatChartValue(scatter.x, this.view.locale()),
          y: formatChartValue(scatter.y, this.view.locale()),
        });
      }
    }
    return this.labelText(index);
  }

  /** Number of entries in one series (preferring `points` for scatter charts when supplied). */
  seriesLength(datasetIndex: number): number {
    const series = this.datasets[datasetIndex];
    if (!series) return 0;
    return this.type === 'scatter' && Array.isArray(series.points) ? series.points.length : series.data.length;
  }

  /** Resolves one finite `(x, y)` scatter observation from `series.points` or `series.data`. */
  scatterPointAt(
    datasetIndex: number, index: number, series = this.datasets[datasetIndex], labels = this.labels,
  ): LyraLiteChartPoint | undefined {
    if (!series) return undefined;
    if (Array.isArray(series.points)) {
      const entry = series.points[index];
      if (!entry || typeof entry.x !== 'number' || typeof entry.y !== 'number' ||
        !Number.isFinite(entry.x) || !Number.isFinite(entry.y)) return undefined;
      return entry;
    }
    const y = series.data[index];
    if (typeof y !== 'number' || !Number.isFinite(y)) return undefined;
    const rawLabel: unknown = labels[index];
    const parsed = typeof rawLabel === 'number'
      ? rawLabel
      : typeof rawLabel === 'string' && rawLabel.trim() !== ''
        ? Number(rawLabel)
        : Number.NaN;
    const x = Number.isFinite(parsed) ? parsed : index;
    return { x, y };
  }

  /** Effective Y-axis scale (`yScale` overrides `scaleType`; accepts `'log'` alias). */
  effectiveYScale(): LyraLiteChartScale {
    return normalizeLiteChartScale(this.host.yScale ?? this.host.scaleType);
  }

  /** Effective X-axis scale for numeric scatter plots (accepts `'log'` alias). */
  effectiveXScale(): LyraLiteChartAxisScale {
    return normalizeLiteChartAxisScale(this.host.xScale);
  }

  /** Whether horizontal categories (and scatter X axis) run right-to-left. */
  get categoriesReversed(): boolean {
    return Boolean(this.host.reverseCategories);
  }

  get withoutZeroBaseline(): boolean {
    return Boolean(this.host.withoutZeroBaseline);
  }
  #preparedXDomainCache?: { model: PreparedChartModel; lo: number; hi: number };
  #preparedXDomain(model: PreparedChartModel): { lo: number; hi: number } {
    if (this.#preparedXDomainCache?.model === model) return this.#preparedXDomainCache;
    let lo = Infinity;
    let hi = -Infinity;
    for (const series of model.series) {
      if (series.xDomain) {
        lo = Math.min(lo, series.xDomain.min);
        hi = Math.max(hi, series.xDomain.max);
      }
    }
    const entry = { model, lo, hi };
    this.#preparedXDomainCache = entry;
    return entry;
  }
  preparedX(datasetIndex: number, index: number, plotX: number, plotW: number): number {
    const model = this.prepared;
    const point = model?.series[datasetIndex]?.samples[index];
    if (!model || !point) return plotX;
    const { lo, hi } = this.#preparedXDomain(model);
    const fraction = lo === hi ? 0.5 : domainFraction(point.x, lo, hi);
    return plotX + (this.view.direction() === 'rtl' ? 1 - fraction : fraction) * plotW;
  }

  #annotationSnapshot?: { source: readonly LyraChartAnnotation[]; values: readonly LyraChartAnnotation[] };
  resolvedAnnotations(): readonly LyraChartAnnotation[] {
    const previous = this.#annotationSnapshot;
    if (previous?.source === this.host.annotations) return previous.values;
    const values = projectChartAnnotations(this.host.annotations);
    this.#annotationSnapshot = { source: this.host.annotations, values };
    return values;
  }

  #visibilityCache?: {
    source?: readonly number[];
    datasets: readonly LyraLiteChartSeries[];
    hidden: Set<number>;
    indexes: number[];
    visible: readonly LyraLiteChartSeries[];
  };

  seriesVisibility() {
    const stream = this.activeStream();
    const datasets = stream ? stream.seriesMetaList() : this.datasets;
    const cached = this.#visibilityCache;
    if (cached && cached.source === this.host.hiddenDatasets && cached.datasets === datasets) return cached;
    const hidden = new Set(normalizeHiddenDatasets(this.host.hiddenDatasets, datasets.length));
    const indexes = datasets.map((_, index) => index).filter(index => !hidden.has(index));
    return this.#visibilityCache = { source: this.host.hiddenDatasets, datasets, hidden, indexes,
      visible: hidden.size ? indexes.map(index => datasets[index]!) : datasets };
  }

  get categoryInteraction(): boolean {
    return this.host.barInteraction === 'category' && this.type === 'bar' && this.prepared?.kind !== 'series';
  }

  /** Whether the current chart shape can zoom its x axis at all. */
  get zoomSupported(): boolean {
    return !this.polar && this.type !== 'scatter' && this.prepared?.kind !== 'series' && this.recordCount() > 1;
  }

  /** A category range clamped to `count` categories, or `null` for a missing or malformed one. */
  clampZoomRange(range: unknown, count: number): ZoomSpan | null {
    if (!range || typeof range !== 'object' || count < 1) return null;
    const { startIndex, endIndex } = range as Partial<LyraChartCategoryRange>;
    const a = Math.trunc(finiteRange(Number(startIndex), 0, 0, count - 1));
    const b = Math.trunc(finiteRange(Number(endIndex), count - 1, 0, count - 1));
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }

  /** The resolved `defaultWindow`; `null` when it is unset, invalid or covers every category. */
  defaultZoomWindow(count = this.recordCount()): ZoomSpan | null {
    const value: unknown = this.host.defaultWindow;
    if (!value || typeof value !== 'object' || count < 2 || this.polar || this.type === 'scatter' || this.prepared?.kind === 'series') return null;
    let span: ZoomSpan | null;
    if ('last' in value) {
      const last = Math.trunc(finiteRange(Number((value as LyraLiteChartLastWindow).last), 0, 0, Number.MAX_SAFE_INTEGER));
      span = last > 0 ? { start: Math.max(0, count - last), end: count - 1 } : null;
    } else {
      span = this.clampZoomRange(value, count);
    }
    return span && !(span.start === 0 && span.end === count - 1) ? span : null;
  }

  /** The applied window, clamped to the data; `null` when it shows every category or is unsupported. */
  zoomWindow(): ZoomSpan | null {
    if (this.polar || this.type === 'scatter' || this.prepared?.kind === 'series') return null;
    const count = this.recordCount();
    if (count < 2) return null;
    const span = this.host.xRange && typeof this.host.xRange === 'object' ? this.clampZoomRange(this.host.xRange, count) : this.defaultZoomWindow(count);
    return !span || (span.start === 0 && span.end === count - 1) ? null : span;
  }

  /** Whether the shown window departs from the resting one, so a reset has somewhere to go. */
  get zoomResettable(): boolean {
    if (!this.host.xRange || typeof this.host.xRange !== 'object') return false;
    const current = this.zoomWindow();
    const resting = this.defaultZoomWindow();
    return current?.start !== resting?.start || current?.end !== resting?.end;
  }

  colorFor(index: number, series: LyraLiteChartSeries): string {
    return sanitizeCssColor(series.color) ?? DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]!; // safe: modulo a non-empty constant palette
  }

  /** Effective closed-set type for both attribute and untyped property writes. */
  get type(): LyraLiteChartType {
    return normalizeLiteChartType(this.host.type);
  }

  forcedColorsMemo?: boolean;

  get polar(): boolean {
    return this.type === 'pie' || this.type === 'doughnut';
  }

  polarScale?: { series: LyraLiteChartSeries; boundaries: number[] };

  sliceBoundaries(series: LyraLiteChartSeries): number[] {
    const polarMod = this.view.polarModule?.();
    if (!polarMod) return [];
    if (this.polarScale?.series !== series) this.polarScale = { series, boundaries: polarMod.polarBoundaries(series.data) };
    return this.polarScale.boundaries;
  }

  sliceColor(index: number, series: LyraLiteChartSeries): string {
    return this.forcedColors() ? DEFAULT_PALETTE[index % DEFAULT_PALETTE.length]!
      : sanitizeCssColor(series.colors?.[index]) ?? this.colorFor(index, series);
  }

  /** In forced colors the system palette repeats. Distinguish series by texture and dash pattern. */
  forcedColors(): boolean {
    // Optional-chained: this is reached from render(), which @lit-labs/ssr runs server-side where
    // the element shim has no `ownerDocument` -- a bare property access throws there.
    return this.forcedColorsMemo ??= forcedColorsActive(this.host.ownerDocument?.defaultView);
  }

  /** The legend swatch's texture key, or `nothing` on a normal palette. */
  legendEncoding(index: number): ForcedColorEncodingName | typeof nothing {
    return this.forcedColors() ? forcedColorEncoding(index).name : nothing;
  }

  /** Normalized authored stroke-dasharray pattern for a line series, or `undefined` when solid. */
  seriesDashPattern(index: number): string | undefined {
    const id = this.prepared?.kind === 'series' && this.host.timeAxis ? this.prepared.series[index]?.id : undefined;
    const dash = (id === undefined ? undefined : this.host.timeComparison?.series?.[id]?.dash) ?? this.seriesMeta(index)?.dash;
    if (dash === true) return '6 4';
    return Array.isArray(dash) && dash.length > 0 && dash.length <= 16 &&
      dash.every(value => Number.isFinite(value) && value >= 0) && dash.some(value => value > 0)
      ? dash.join(' ') : undefined;
  }

  /** `stroke-dasharray` for a line series, or `nothing` on a normal palette. */
  markDash(index: number): string | typeof nothing {
    if (!this.forcedColors()) {
      return this.seriesDashPattern(index) ?? nothing;
    }
    const dash = forcedColorEncoding(index).dash;
    // SVG requires none for a solid stroke.
    return dash.length ? dash.join(' ') : 'none';
  }

  readonly #sliceTotals = new WeakMap<object, { readonly maximum: number; readonly total: number }>();

  /** The share of one pie or doughnut slice for a caller's formatter; nothing on other charts. */
  sliceShare(datasetIndex: number, value: number): { readonly percentage: number } | undefined {
    const series = this.polar ? this.datasets[datasetIndex] : undefined;
    if (!series) return undefined;
    let totals = this.#sliceTotals.get(series);
    if (!totals) {
      // Scaled by the largest positive slice so the sum cannot overflow and matches plot/legend.
      let maximum = 0;
      let total = 0;
      for (const entry of series.data) {
        if (typeof entry === 'number' && Number.isFinite(entry) && entry > 0) {
          maximum = Math.max(maximum, entry);
        }
      }
      for (const entry of series.data) {
        if (maximum && typeof entry === 'number' && Number.isFinite(entry) && entry > 0) {
          total += entry / maximum;
        }
      }
      totals = { maximum, total };
      this.#sliceTotals.set(series, totals);
    }
    return {
      percentage:
        totals.total && Number.isFinite(value) && value > 0
          ? value / totals.maximum / totals.total
          : 0,
    };
  }

  /** Dispatches to the host-provided `pointText` formatter when set, otherwise `undefined` (the
   *  caller falls back to its own built-in template) — mirrors `lr-heatmap`'s `resolveCellText()`. */
  resolvePointText(
    label: string,
    value: number,
    datasetIndex: number,
    index: number,
  ): string | undefined {
    return callerFormatterText(this.host.formatter, {
      value,
      surface: 'visual',
      datasetIndex,
      index,
      label,
      seriesLabel: this.seriesMeta(datasetIndex)?.label,
      axis: 'y',
      ...this.sliceShare(datasetIndex, value),
    }) ?? callerFormatterText(this.host.pointText, label, value, datasetIndex);
  }

  /** The complete category domain, including values supplied without a matching label. */
  recordCount(): number {
    const stream = this.activeStream();
    if (stream) return stream.count;
    let count = this.type === 'scatter' ? 0 : this.labels.length;
    for (let i = 0; i < this.datasets.length; i++) {
      count = Math.max(count, this.seriesLength(i));
    }
    return count;
  }

  /** Source indexes shared by SVG marks and keyboard navigation. Fit layouts also thin it to the
   *  measured pixel width, since more marks than pixels cannot be told apart. */
  recordSample() {
    return this.#sampleRecords(this.host.layout === 'scroll' ? undefined : this.view.width() || undefined, false);
  }

  /** Source indexes for the built-in data table and data list. Bounded only by `maxRecords`, never
   *  by the viewport width, so a narrow screen does not hide rows from assistive technology and a
   *  resize never changes the accessible row set. */
  tableSample() {
    const marks = this.recordSample();
    const width = this.host.layout === 'scroll' ? undefined : this.view.width() || undefined;
    if (width === undefined) return marks;
    const limit = normalizeChartRecordLimit(this.host.maxRecords, MAX_LITE_CHART_RECORDS);
    const maxBudgetRows = Math.floor(limit / Math.max(1, marks.seriesIndexes.length));
    if (Math.floor(width) >= maxBudgetRows) return marks;
    const table = this.#sampleRecords(undefined, true);
    // Share identical samples so identity-based memoization still works.
    return table.rowIndexes.length === marks.rowIndexes.length && table.seriesIndexes.length === marks.seriesIndexes.length
      ? marks : table;
  }

  #sampleRecords(width: number | undefined, table: boolean) {
    // Marks, keyboard targets and rows share the immutable input snapshots.
    const memo = table ? this.tableSampleMemo : this.recordSampleMemo;
    const limit = normalizeChartRecordLimit(this.host.maxRecords, MAX_LITE_CHART_RECORDS);
    const visibility = this.seriesVisibility();
    const stream = this.activeStream();
    const streamGen = stream?.generation ?? 0;
    const labelsKey = stream ?? this.labels;
    const polar = this.polar;
    const scatter = this.type === 'scatter';
    const missingCategories = polar || scatter ? undefined : this.host.missingCategories;
    const polarMod = polar ? this.view.polarModule?.() : undefined;
    const bandsMod = missingCategories?.length ? this.view.categoryBandsModule?.() : undefined;
    const hasPolarMod = Boolean(polarMod);
    const hasBandsMod = Boolean(bandsMod);
    // A zoomed x window samples only its own categories; every index stays an original one.
    const zoom = this.zoomWindow();
    const windowStart = zoom?.start ?? 0;
    const windowEnd = zoom?.end ?? -1;
    if (memo?.labels === labelsKey && memo.streamGen === streamGen && memo.missingCategories === missingCategories && memo.polar === polar && memo.scatter === scatter && memo.hasPolarMod === hasPolarMod && memo.hasBandsMod === hasBandsMod && memo.visibility === visibility && memo.limit === limit && memo.width === width &&
      memo.windowStart === windowStart && memo.windowEnd === windowEnd) return memo.value;
    const rowCount = zoom ? zoom.end - zoom.start + 1 : this.recordCount();
    const seriesCount = visibility.indexes.length;
    const windowed = this.preparedActive
      ? { rowIndexes: Array.from({ length: rowCount }, (_, index) => index), seriesIndexes: visibility.indexes }
      : sampleChartTableIndexes(rowCount, seriesCount, {
          maxRecords: limit, ceiling: MAX_LITE_CHART_RECORDS, width,
          extremaAt: (start, end, series) =>
            this.seriesExtrema(visibility.indexes[series]!, start + windowStart, end + windowStart, -windowStart),
        });
    const sample = zoom ? { ...windowed, rowIndexes: windowed.rowIndexes.map(index => index + windowStart) } : windowed;
    const rowIndexes = polar && polarMod && seriesCount === 1 && !stream && this.datasets.length === 1 && sample.rowIndexes.length < rowCount
      ? polarMod.polarSampleRows(sample.rowIndexes, this.sliceBoundaries(this.datasets[0]!)) : sample.rowIndexes;
    const seriesIndexes = this.preparedActive || !visibility.hidden.size ? sample.seriesIndexes
      : sample.seriesIndexes.map(index => visibility.indexes[index]!);
    const totalSeriesCount = stream ? stream.seriesCount : this.datasets.length;
    // Keep the full-series legend reachable even when the visual sample contains no marks.
    const legendIndexes = !visibility.hidden.size ? seriesIndexes : this.preparedActive
      ? Array.from({ length: totalSeriesCount }, (_, index) => index)
      : sampleChartTableIndexes(rowCount, totalSeriesCount, { maxRecords: limit, ceiling: MAX_LITE_CHART_RECORDS, width }).seriesIndexes;
    const missing = this.preparedCache?.missing ?? (
      !missingCategories?.length || !bandsMod
        ? EMPTY_MISSING_SET
        : bandsMod.resolveMissingCategories(
            missingCategories,
            this.labels,
            sample.rowIndexes,
            stream
              ? (index) => {
                  for (let s = 0; s < stream.seriesCount; s += 1) {
                    if (stream.valueAt(s, index) !== null) return false;
                  }
                  return true;
                }
              : (index) => !this.datasets.some(series => Number.isFinite(series.data[index])),
          )
    );
    const value = { rowCount, seriesCount, rowIndexes, seriesIndexes, legendIndexes, missing };
    const next = { labels: labelsKey, streamGen, visibility, limit, width, missingCategories, polar, scatter, hasPolarMod, hasBandsMod, windowStart, windowEnd, value };
    if (table) this.tableSampleMemo = next;
    else this.recordSampleMemo = next;
    return value;
  }

  tableSampleMemo?: LiteChartModel['recordSampleMemo'];

  recordSampleMemo?: {
    limit: number;
    width: number | undefined;
    labels: readonly string[] | LiteChartStreamBuffer;
    streamGen: number;
    visibility: ReturnType<LiteChartModel['seriesVisibility']>;
    polar: boolean;
    scatter: boolean;
    hasPolarMod: boolean;
    hasBandsMod: boolean;
    missingCategories: readonly (number | string)[] | undefined;
    windowStart: number;
    windowEnd: number;
    value: { missing: ReadonlySet<number>; rowCount: number; seriesCount: number; legendIndexes: readonly number[] } & ReturnType<typeof sampleChartTableIndexes>;
  };

  marksMemo?: {
    sample: object;
    type: LyraLiteChartType;
    skipZero: boolean;
    comparison: LyraLiteChartTimeComparison | undefined;
    timeAxis: LyraChartTimeUnit | undefined;
    prepared: object | undefined;
    value: InteractiveMark[];
    /** `value` followed by the band-bound marks that stay out of keyboard navigation. */
    listed: InteractiveMark[];
    indexes?: Map<string, number>;
    categories?: InteractiveMark[];
    categoryIndexes?: Map<number, number>;
  };

  generatedDataIsSampled(sample = this.tableSample()): boolean {
    if (sample.rowCount === 0 || sample.seriesCount === 0) return false;
    return sample.rowIndexes.length < sample.rowCount || sample.seriesIndexes.length < sample.seriesCount;
  }

  /** The ordered set of eligible marks used by both keyboard navigation and
   * the screen-reader data alternative. */
  interactiveMarks(): InteractiveMark[] {
    return this.#marksFor(this.recordSample(), false).value;
  }

  #marksFor(sample: ReturnType<LiteChartModel['recordSample']>, table: boolean) {
    const { host } = this;
    const memo = table ? this.listedMarksMemo : this.marksMemo;
    if (memo?.sample === sample && memo.type === this.type && memo.skipZero === host.skipZero &&
      memo.comparison === host.timeComparison && memo.timeAxis === host.timeAxis && memo.prepared === this.prepared)
      return memo;
    const { marks, listed } = this.#buildMarks(sample);
    const next = { sample, type: this.type, skipZero: host.skipZero, comparison: host.timeComparison,
      timeAxis: host.timeAxis, prepared: this.prepared, value: marks, listed };
    if (table) this.listedMarksMemo = next;
    else this.marksMemo = next;
    return next;
  }

  #buildMarks(sample: ReturnType<LiteChartModel['recordSample']>): { marks: InteractiveMark[]; listed: InteractiveMark[] } {
    const marks: InteractiveMark[] = [];
    const bound: InteractiveMark[] = [];
    if (this.polar) {
      const series = this.datasets[0];
      if (series && this.datasets.length === 1 && sample.seriesIndexes.length) {
        for (const index of sample.rowIndexes) {
          const value = series.data[index];
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
            marks.push({ datasetIndex: 0, index, label: this.datumLabel(0, index), value });
          }
        }
      }
    } else if (this.type === 'scatter') {
      for (const datasetIndex of sample.seriesIndexes) {
        for (const index of sample.rowIndexes) {
          const point = this.scatterPointAt(datasetIndex, index);
          if (!point) continue;
          marks.push({ datasetIndex, index, label: this.datumLabel(datasetIndex, index), value: point.y });
        }
      }
    } else if (this.type === 'bar') {
      for (const index of sample.rowIndexes) {
        if (sample.missing.has(index)) {
          marks.push({ datasetIndex: -1, index, label: this.labelText(index), value: null });
          continue;
        }
        for (const datasetIndex of sample.seriesIndexes) {
          const value = this.seriesValueAt(datasetIndex, index);
          if (value == null || !Number.isFinite(value) || (this.host.skipZero && value === 0)) continue;
          marks.push({ datasetIndex, index, label: this.datumLabel(datasetIndex, index), value });
        }
      }
    } else {
      for (const datasetIndex of sample.seriesIndexes.length ? sample.seriesIndexes : [-1]) {
        const series = this.seriesMeta(datasetIndex);
        // A band bound keeps its values in the data list but takes no keyboard stop.
        const target = this.boundOnly(datasetIndex) ? bound : marks;
        sample.rowIndexes.forEach((index) => {
          if (sample.missing.has(index) && (datasetIndex === sample.seriesIndexes[0] || !series)) {
            marks.push({ datasetIndex: -1, index, label: this.labelText(index), value: null });
            return;
          }
          const value = this.seriesValueAt(datasetIndex, index);
          if (value == null || !Number.isFinite(value)) return;
          target.push({ datasetIndex, index, label: this.datumLabel(datasetIndex, index), value });
        });
      }
    }
    return { marks, listed: bound.length ? [...marks, ...bound] : marks };
  }

  /** Every mark the accessible data list reads: keyboard marks, then band-bound observations.
   *  It reads the table sample, so a narrow plot never removes entries from the list. */
  listedMarks(): InteractiveMark[] {
    const sample = this.tableSample();
    return this.#marksFor(sample, sample !== this.recordSample()).listed;
  }

  listedMarksMemo?: LiteChartModel['marksMemo'];

  /** A prepared series whose `timeComparison` entry sets `boundOnly`: it bounds bands without its
   *  own stroke, points, legend entry, readout row or keyboard stop. */
  boundOnly(datasetIndex: number): boolean {
    const prepared = this.prepared;
    if (this.type !== 'line' || !this.host.timeComparison || !this.host.timeAxis || prepared?.kind !== 'series') return false;
    const id = prepared.series[datasetIndex]?.id;
    return id !== undefined && this.host.timeComparison.series?.[id]?.boundOnly === true;
  }

  /** Whether a series opts out of the built-in legend via `legend: false`. */
  seriesLegendOmitted(datasetIndex: number): boolean {
    if (this.seriesMeta(datasetIndex)?.legend === false) return true;
    const id = this.prepared?.kind === 'series' ? this.prepared.series[datasetIndex]?.id : undefined;
    return id !== undefined && this.host.timeComparison?.series?.[id]?.legend === false;
  }

  /** Optional non-empty `legendGroup` collapsing matching series into one legend entry. */
  seriesLegendGroup(datasetIndex: number): string | undefined {
    const raw = this.seriesMeta(datasetIndex)?.legendGroup ??
      (this.prepared?.kind === 'series'
        ? this.host.timeComparison?.series?.[this.prepared.series[datasetIndex]?.id ?? '']?.legendGroup
        : undefined);
    return normalizeLabel(raw);
  }

  markIndexMap(): Map<string, number> {
    const marks = this.interactiveMarks();
    const memo = this.marksMemo!;
    memo.indexes ??= new Map(marks.map((mark, index) => [`${mark.datasetIndex}:${mark.index}`, index]));
    return memo.indexes;
  }

  navigationMarks(): InteractiveMark[] {
    const marks = this.interactiveMarks();
    if (!this.categoryInteraction) return marks;
    // Preserve missing-category placeholders for keyboard navigation.
    return this.marksMemo!.categories ??= marks.filter((mark, i) => mark.index !== marks[i - 1]?.index);
  }

  categoryMarkIndexes(): Map<number, number> {
    const marks = this.navigationMarks();
    return this.marksMemo!.categoryIndexes ??= new Map(marks.map((mark, i) => [mark.index, i]));
  }

  /**
   * Compress each sign around the linear zero baseline. Stacked square-root bars instead compress each
   * total once and distribute the height by share.
   */
  barValueToY(value: number, plotY: number, plotH: number, lo: number, hi: number): number {
    if (this.effectiveYScale() === 'sqrt') {
      const zeroY = plotY + plotH - domainFraction(0, lo, hi) * plotH;
      if (value >= 0) {
        const domainMax = hi > 0 ? hi : 1;
        const fraction = Math.sqrt(
          Math.min(domainMax, value) / domainMax
        );
        return zeroY - fraction * (zeroY - plotY);
      }
      const domainMax = lo < 0 ? -lo : 1;
      const fraction = Math.sqrt(
        Math.min(domainMax, -value) / domainMax
      );
      return zeroY + fraction * (plotY + plotH - zeroY);
    }
    return plotY + plotH - this.valueFraction(value, lo, hi) * plotH;
  }

  /** Square-root scaling applies only to bars. Lines and grid ticks keep their linear fractions. */
  valueFraction(value: number, lo: number, hi: number): number {
    return this.effectiveYScale() === 'logarithmic'
      ? logDomainFraction(value, this.logDomainFloor(lo, hi), hi)
      : domainFraction(value, lo, hi);
  }

  /**
   * A zero baseline has no logarithm. Start one decade strictly below the smallest positive observation
   * so even the minimum has visible height. With no positive observations, fall back to a decade below
   * the maximum.
   */
  logDomainFloor(lo: number, hi: number): number {
    if (lo > 0) return lo;
    // Every plotted coordinate asks for the floor; scan the immutable snapshot once per data set.
    const visibility = this.seriesVisibility();
    const datasets = visibility.visible;
    const stream = this.activeStream();
    const streamGen = stream?.generation ?? 0;
    const annotations = this.resolvedAnnotations();
    const zoom = this.prepared?.kind === 'series' ? null : this.zoomWindow();
    const start = zoom?.start ?? 0;
    const end = zoom?.end ?? -1;
    if (
      this.#smallestPositive?.datasets !== datasets ||
      this.#smallestPositive.streamGen !== streamGen ||
      this.#smallestPositive.annotations !== annotations ||
      this.#smallestPositive.start !== start ||
      this.#smallestPositive.end !== end
    ) {
      let smallest = Number.POSITIVE_INFINITY;
      if (stream) {
        const last = zoom ? Math.min(zoom.end, stream.count - 1) : stream.count - 1;
        for (const di of visibility.indexes) {
          for (let i = start; i <= last; i += 1) {
            const value = stream.valueAt(di, i);
            if (value !== null && value > 0 && value < smallest) smallest = value;
          }
        }
      } else {
        for (const series of datasets) {
          const last = zoom ? Math.min(zoom.end, series.data.length - 1) : series.data.length - 1;
          for (let i = start; i <= last; i++) {
            const value = series.data[i];
            if (value == null || !Number.isFinite(value) || value <= 0) continue;
            if (value < smallest) smallest = value;
          }
        }
      }
      for (const annotation of annotations) {
        if (annotation.axis === 'x') continue;
        for (const value of [annotation.value ?? annotation.from, annotation.value ?? annotation.to]) {
          if (value !== undefined && value > 0) smallest = Math.min(smallest, value);
        }
      }
      this.#smallestPositive = { datasets, streamGen, annotations, start, end, value: smallest };
    }
    const smallest = this.#smallestPositive.value;
    if (Number.isFinite(smallest)) return decadeBelow(smallest);
    return hi > 0 ? hi / 10 : 1;
  }

  #smallestPositive?: {
    datasets: readonly LyraLiteChartSeries[];
    streamGen: number;
    annotations: readonly LyraChartAnnotation[];
    start: number;
    end: number;
    value: number;
  };

  private domainMemo?: {
    visible: readonly LyraLiteChartSeries[];
    streamGen: number;
    prepared: PreparedChartModel | undefined;
    type: LyraLiteChartType;
    stacked: boolean;
    withoutZeroBaseline: boolean;
    scale: LyraLiteChartScale;
    annotations: readonly LyraChartAnnotation[];
    zoomStart: number;
    zoomEnd: number;
    value: { lo: number; hi: number; ticks: number[] };
  };

  domain() {
    const visibility = this.seriesVisibility();
    const stream = this.activeStream();
    const streamGen = stream?.generation ?? 0;
    const prepared = this.prepared;
    const type = this.type;
    const stacked = this.host.stacked;
    const withoutZeroBaseline = this.host.withoutZeroBaseline;
    const scale = this.effectiveYScale();
    const annotations = this.resolvedAnnotations();
    const zoom = prepared?.kind === 'series' ? null : this.zoomWindow();
    const zoomStart = zoom?.start ?? 0;
    const zoomEnd = zoom ? zoom.end : this.recordCount() - 1;
    const memo = this.domainMemo;
    if (
      memo &&
      memo.visible === visibility.visible &&
      memo.streamGen === streamGen &&
      memo.prepared === prepared &&
      memo.type === type &&
      memo.stacked === stacked &&
      memo.withoutZeroBaseline === withoutZeroBaseline &&
      memo.scale === scale &&
      memo.annotations === annotations &&
      memo.zoomStart === zoomStart &&
      memo.zoomEnd === zoomEnd
    ) {
      return memo.value;
    }
    let lo = Infinity;
    let hi = -Infinity;
    if (prepared?.kind === 'series') {
      for (const index of visibility.indexes) {
        const domain = prepared.series[index]?.yDomain;
        if (domain) { lo = Math.min(lo, domain.min); hi = Math.max(hi, domain.max); }
      }
    } else if (type === 'bar' && stacked) {
      // Measure positive and negative stacks separately per category.
      const count = zoomEnd + 1;
      for (let i = zoomStart; i < count; i++) {
        let pos = 0;
        let neg = 0;
        if (stream) {
          for (const di of visibility.indexes) {
            const v = stream.valueAt(di, i);
            if (v === null) continue;
            if (v >= 0) pos = finiteAdd(pos, v);
            else neg = finiteAdd(neg, v);
          }
        } else {
          for (const s of visibility.visible) {
            const v = s.data[i];
            if (v == null || !Number.isFinite(v)) continue;
            if (v >= 0) pos = finiteAdd(pos, v);
            else neg = finiteAdd(neg, v);
          }
        }
        if (neg < lo) lo = neg;
        if (pos > hi) hi = pos;
      }
    } else if (stream && !zoom) {
      const bounds = stream.domainMinMax(visibility.indexes);
      if (bounds.hasFinite) {
        lo = bounds.lo;
        hi = bounds.hi;
      }
    } else if (stream) {
      const end = Math.min(zoomEnd, stream.count - 1);
      for (const di of visibility.indexes) {
        for (let i = zoomStart; i <= end; i += 1) {
          const v = stream.valueAt(di, i);
          if (v === null) continue;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    } else {
      for (const s of visibility.visible) {
        const data = s.data;
        const end = Math.min(zoomEnd, data.length - 1);
        if (isNumericTypedArray(data)) {
          for (let i = zoomStart; i <= end; i += 1) {
            const v = data[i]!;
            if (!Number.isFinite(v)) continue;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        } else {
          for (let i = zoomStart; i <= end; i += 1) {
            const v = data[i];
            if (typeof v !== 'number' || !Number.isFinite(v)) continue;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    for (const annotation of annotations) {
      if (annotation.axis === 'x') continue;
      for (const value of [annotation.value ?? annotation.from, annotation.value ?? annotation.to]) {
        if (value === undefined || (scale === 'logarithmic' && value <= 0)) continue;
        if (value < lo) lo = value;
        if (value > hi) hi = value;
      }
    }
    const domain = niceDomain(lo, hi, !withoutZeroBaseline, TICK_COUNT);
    let value = domain;
    if (scale === 'logarithmic') {
      const ticks = logarithmicTicks(this.logDomainFloor(domain.lo, domain.hi), domain.hi, TICK_COUNT);
      if (ticks) value = { ...domain, ticks };
    }
    this.domainMemo = {
      visible: visibility.visible,
      streamGen,
      prepared,
      type,
      stacked,
      withoutZeroBaseline,
      scale,
      annotations,
      zoomStart,
      zoomEnd,
      value,
    };
    return value;
  }

  get skipsZeroBars(): boolean {
    return this.host.skipZero;
  }

  displaysGaps(series: LyraLiteChartSeries): boolean {
    return (series.nullStyle ?? this.host.nullStyle) === 'gap-mark';
  }

  gapLabel(datasetIndex: number, index: number): string {
    return this.view.localize('liteChartBarLabel', undefined, {
      series: normalizeLabel(this.seriesMeta(datasetIndex)?.label) ?? this.view.localize('chartSeriesLabel'),
      label: this.datumLabel(datasetIndex, index),
      value: this.view.localize('noData'),
    });
  }

  categoryGapText(index: number): string {
    const locale = this.view.locale();
    const label = normalizeLabel(this.labelText(index))
      ?? (formatFastPlainInteger(locale, index + 1) ?? getNumberFormat(locale).format(index + 1));
    return [label, this.view.localize('noData')].join(this.view.localize('chartSummarySeparator'));
  }

  /** Slides an applied x window when categories append or drop from a rolling buffer. */
  followZoomData(priorCount: number, count: number, dropped: number): void {
    const { host } = this;
    const shown = host.xRange && typeof host.xRange === 'object' ? this.clampZoomRange(host.xRange, priorCount) : null;
    if (!shown || count < 1) return;
    let next: ZoomSpan | null;
    if (host.followLatest && shown.end === priorCount - 1 && count !== priorCount) {
      const width = shown.end - shown.start;
      next = shown.start === 0 ? { start: 0, end: count - 1 } : { start: Math.max(0, count - 1 - width), end: count - 1 };
    } else if (dropped > 0 && !(host.followLatest && shown.end === priorCount - 1)) {
      next = shown.end < dropped ? null : { start: Math.max(0, shown.start - dropped), end: shown.end - dropped };
    } else {
      return;
    }
    host.xRange = next ? Object.freeze({ startIndex: next.start, endIndex: next.end }) : null;
  }
}
