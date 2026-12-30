import { html, nothing, type TemplateResult } from 'lit';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { MAX_PREPARED_LABEL_UNITS, MAX_PREPARED_METADATA_UNITS } from '../../../internal/chart-prepared-series.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraHistogramDistribution, LyraPreparedCategoryData } from '../../../utilities/data-preparation.js';
import type { LyraChartAnnotation, LyraChartSeries } from './chart-types.js';
import type { LyraChartGrid } from './chart-axis-options.js';
import type {
  LyraChartDatumActivateDetail,
  LyraChartFormatter,
  LyraChartLegendPosition,
  LyraChartScaleType,
  LyraChartValueFormatter,
} from './chart.class.js';
import type { LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import type { LyraLiteChart, LyraLiteChartSeries } from './lite-chart.class.js';
import { projectHistogramCounts } from './chart-input-projection.js';
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import { resolveLegendGridPlacement, type ChartLegendGridPlacement } from './chart-surface-shared.js';
import { histogramNumberFormat, type HistogramBucket, type LyraHistogramBinClosure } from './histogram-bin.js';
import {
  binnedBuckets, distributionBuckets, extendHistogramBuckets, histogramBinRange,
  histogramBinUpperInclusive, histogramSampleBucketIndex, resolveDistributionBins,
  snapshotHistogramDistribution, type LyraHistogramSample,
} from './histogram-buckets.js';
import { literalSetConverter } from '../../../internal/converters.js';

// Logic shared by `<lr-histogram>` and its builtin-only `<lr-histogram-core>` variant. The two
// classes have different bases, so everything here takes the host as an explicit argument.

/**
 * Formats the exact inclusive lower edge and the upper edge of the zero-based bin `index` along
 * with the bin's observation `count`. The histogram always passes `index` and `count`; both are
 * optional in the type so existing 1–4-argument formatters keep compiling.
 */
export type LyraHistogramBinLabelFormatter = (
  lower: number,
  upper: number,
  upperInclusive: boolean,
  index?: number,
  count?: number,
) => string;

/** Changes the color of bins whose lower edge reaches this inclusive threshold. */
export interface LyraHistogramZone {
  readonly from: number;
  readonly color: string;
}

/** The `values` snapshot keeps at most this many samples. */
const MAX_HISTOGRAM_SAMPLES = 10_000;
const MAX_HISTOGRAM_CATEGORIES = 64;
const MAX_HISTOGRAM_CELLS = 40_000;
export const HISTOGRAM_BIN_CLOSURE = literalSetConverter<LyraHistogramBinClosure>(['left', 'right'], 'left');
export const histogramDistributionKeys = new Set<PropertyKey>(['distribution', 'seriesLabel', 'locale', 'strings', 'binLabelFormatter', 'withTailBins']);
export const histogramContentKeys = ['values', 'bins', 'binEdges', 'binClosure', 'withTailBins', 'binLabelFormatter', 'seriesLabel', 'distribution', 'samples', 'zones', 'categoryColors'] as const;

/** @internal The histogram inputs every derivation reads. */
export interface HistogramHost {
  readonly bins: number;
  readonly binEdges: readonly number[] | null;
  readonly binClosure?: LyraHistogramBinClosure;
  readonly withTailBins?: boolean;
  readonly binLabelFormatter?: LyraHistogramBinLabelFormatter;
  readonly values: readonly number[];
  readonly samples: readonly LyraHistogramSample[] | null;
  readonly distribution: LyraHistogramDistribution | null;
  readonly zones: readonly LyraHistogramZone[];
  readonly categoryColors: readonly (readonly [category: string, color: string])[];
  readonly datasets: readonly LyraChartSeries[];
}

function formattedHistogramLabel(
  formatter: LyraHistogramBinLabelFormatter | undefined,
  range: readonly [number, number] | undefined,
  upperInclusive: boolean,
  index: number,
  count: number,
): string | undefined {
  const formatted = range ? callerFormatted(formatter, [range[0], range[1], upperInclusive, index, count], () => undefined) : undefined;
  return typeof formatted === 'string' && formatted.length <= MAX_PREPARED_LABEL_UNITS ? formatted : undefined;
}

/** The SVG renderer honors `--lr-histogram-fill-color-1`…`--lr-histogram-fill-color-6` ahead of
 * legacy `--fill-color-1`…`--fill-color-6`; later series keep the lite chart palette. */
function builtinFillColor(index: number): string | undefined {
  const slot = index + 1;
  return slot <= 6
    ? `var(--lr-histogram-fill-color-${slot}, var(--fill-color-${slot}, var(--lr-chart-color-${slot}, var(--lr-color-chart-${slot}))))`
    : undefined;
}

/** Formats sample values with the precision of the narrowest finite bin width. */
function distributionSampleFormat(edges: readonly number[], locale: string): Intl.NumberFormat | undefined {
  let width = Infinity;
  for (let index = 1; index < edges.length; index++) {
    const span = edges[index]! - edges[index - 1]!;
    if (span > 0 && span < width) width = span;
  }
  return Number.isFinite(width) ? histogramNumberFormat(locale, width) : undefined;
}

/** @internal Each localized sentence carries its own terminal punctuation; the separator supplies the
 * boundary, so drop a trailing terminator before every separator rather than doubling it. */
export function joinSentences(sentences: readonly string[], separator: string): string {
  return sentences.map((sentence, index) => index < sentences.length - 1
    ? sentence.replace(/\p{Sentence_Terminal}\s*$/u, '') : sentence).join(separator);
}

function defaultHistogramLabel(bucket: HistogramBucket): string {
  // The bin helpers keep their isolate controls; chart surfaces apply their own bidi isolation.
  return bucket.label.replace(/^⁦|⁩$/gu, '');
}

/** @internal Whether the input limit cut the annotations or the colors that `host` draws with:
 *  category colors for stacked samples, else zones. */
export function histogramOptionsCut(host: HistogramHost): boolean {
  return ['annotations', host.distribution == null && host.samples != null ? 'categoryColors' : 'zones']
    .some((property) => publicCollectionTruncation(host, property));
}

function mappedCategoryColors(entries: HistogramHost['categoryColors']): Map<string, string> | undefined {
  if (!Array.isArray(entries) || !entries.length) return undefined;
  const colors = new Map<string, string>();
  for (const entry of entries) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || colors.has(entry[0])) continue;
    const color = sanitizeCssColor(entry[1]);
    if (color) colors.set(entry[0], color);
  }
  return colors.size ? colors : undefined;
}

function stableCategoryColor(category: string): string {
  let hash = 2166136261;
  for (let index = 0; index < category.length; index++) {
    hash = Math.imul(hash ^ category.charCodeAt(index), 16777619);
  }
  const slot = (hash >>> 0) % 8 + 1;
  return `var(--lr-chart-color-${slot}, var(--lr-color-chart-${slot}))`;
}

interface DerivedHistogramSeries {
  buckets: HistogramBucket[];
  label: string;
  categoryColors: HistogramHost['categoryColors'];
  binLabelFormatter: HistogramHost['binLabelFormatter'];
  labels: string[];
  datasets: LyraChartSeries[];
  overflow?: boolean;
}

// The derived arrays keep one identity per bucketing (and series label), so identity-keyed memos
// hold across the many reads of one update.
const derivedCache = new WeakMap<HistogramHost, DerivedHistogramSeries>();

/** @internal Labels and one series (or one stacked series per category) for the raw routes. */
export function derivedHistogramSeries(el: HistogramHost, label: string): DerivedHistogramSeries {
  const buckets = binnedBuckets(el);
  const categoryColors = el.categoryColors;
  const binLabelFormatter = el.distribution == null ? el.binLabelFormatter : undefined;
  let cached = derivedCache.get(el);
  if (cached?.buckets !== buckets || cached.label !== label || cached.categoryColors !== categoryColors ||
      cached.binLabelFormatter !== binLabelFormatter) {
    let series: LyraChartSeries[] = [];
    if (el.distribution == null && Array.isArray(el.samples) && buckets.length) {
      const counts = new Map<string, number[]>();
      for (const sample of el.samples) {
        if (typeof sample?.category !== 'string') continue;
        const index = histogramSampleBucketIndex(el, sample.value, buckets);
        if (index < 0) continue;
        let data = counts.get(sample.category);
        if (!data) {
          if (counts.size >= MAX_HISTOGRAM_CATEGORIES || (counts.size + 1) * buckets.length > MAX_HISTOGRAM_CELLS) {
            const rejected = { buckets, label, categoryColors, binLabelFormatter, labels: [], datasets: [], overflow: true };
            derivedCache.set(el, rejected);
            return rejected;
          }
          data = Array<number>(buckets.length).fill(0);
          counts.set(sample.category, data);
        }
        data[index]!++;
      }
      const colors = mappedCategoryColors(categoryColors);
      series = Array.from(counts, ([category, data]) => projectHistogramCounts(
        category, data, colors ? colors.get(category) ?? stableCategoryColor(category) : undefined,
      )!);
    } else {
      series = [projectHistogramCounts(label, Object.freeze(buckets.map(bucket => bucket.count)))!];
    }
    cached = {
      buckets,
      label,
      categoryColors,
      binLabelFormatter,
      labels: Object.freeze(binLabelFormatter
        ? buckets.map((bucket, index) => formattedHistogramLabel(
          binLabelFormatter, histogramBinRange(el, index), histogramBinUpperInclusive(el, index), index, bucket.count,
        ) ?? defaultHistogramLabel(bucket))
        : buckets.map(defaultHistogramLabel)) as string[],
      datasets: Object.freeze(series) as LyraChartSeries[],
    };
    derivedCache.set(el, cached);
  }
  return cached;
}

/** @internal A validated distribution with its bounded labels and prepared category projection. */
export interface HistogramDistributionProjection {
  readonly snapshot: LyraHistogramDistribution;
  readonly projection: LyraPreparedCategoryData;
  readonly labels: readonly string[];
}

/** @internal Throws for an invalid distribution. */
function projectHistogramDistribution(
  distribution: LyraHistogramDistribution, locale: string, seriesLabel: string,
  formatter: LyraHistogramBinLabelFormatter | undefined,
  withTailBins = false,
): HistogramDistributionProjection {
  const snapshot = snapshotHistogramDistribution(distribution);
  const resolved = resolveDistributionBins(snapshot, withTailBins);
  const buckets = distributionBuckets(snapshot, locale, withTailBins);
  const count = resolved.counts.reduce((total, value) => total + value, 0);
  const ids = buckets.map((_, index) => `bin${index}`);
  const seriesId = 'histogram';
  const defaults = buckets.map(defaultHistogramLabel);
  let labels = defaults;
  if (typeof formatter === 'function') {
    const formatted = buckets.map((_, index) =>
      formattedHistogramLabel(formatter, [resolved.edges[index]!, resolved.edges[index + 1]!], resolved.upperInclusive[index] ?? false, index, resolved.counts[index]!) ?? defaults[index]!);
    const units = formatted.reduce((total, label, index) => total + ids[index]!.length + label.length,
      seriesId.length + seriesLabel.length);
    if (units <= MAX_PREPARED_METADATA_UNITS) labels = formatted;
  }
  const countsSnapshot = Object.freeze([...resolved.counts]);
  const projection: LyraPreparedCategoryData = Object.freeze({
    kind: 'categories', revision: snapshot.revision, aggregation: 'count',
    counts: Object.freeze({ sourceCount: count, validCount: count, invalidCount: 0 }),
    categories: Object.freeze(labels.map((label, index) => Object.freeze({ id: ids[index]!, label }))),
    categoryCounts: countsSnapshot,
    series: Object.freeze([Object.freeze({ id: seriesId, label: seriesLabel, values: countsSnapshot })]),
  });
  return { snapshot, projection, labels: Object.freeze(labels) };
}

/** @internal Localized whole-distribution summary, including observations outside the bins. */
export function histogramDistributionSummary(
  snapshot: LyraHistogramDistribution,
  locale: string,
  format: Intl.NumberFormat,
  text: {
    summary: (values: Record<string, string>) => string;
    range: (values: Record<string, string>) => string;
    separator: () => string;
  },
): string {
  const summary = text.summary({
    validCount: format.format(snapshot.counts.validCount), invalidCount: format.format(snapshot.counts.invalidCount),
    belowCount: format.format(snapshot.belowCount), aboveCount: format.format(snapshot.aboveCount),
  });
  if (!snapshot.domain) return summary;
  // Observed extremes are sample values, shown with the precision of the narrowest bin label.
  const sample = distributionSampleFormat(snapshot.edges, locale) ?? format;
  return joinSentences([summary, text.range({
    min: sample.format(snapshot.domain.min), max: sample.format(snapshot.domain.max),
  })], text.separator());
}

const zoneCache = new WeakMap<HistogramHost, { buckets: HistogramBucket[]; zones: readonly LyraHistogramZone[]; colors: string[] }>();

/** @internal Per-bin colors from `zones`; undefined for stacked samples or no usable zone. */
export function histogramZoneColors(el: HistogramHost): readonly string[] | undefined {
  if (!Array.isArray(el.zones) || !el.zones.length || (el.distribution == null && el.samples != null)) return undefined;
  const buckets = binnedBuckets(el);
  const cached = zoneCache.get(el);
  if (cached?.buckets === buckets && cached.zones === el.zones) return cached.colors;
  const zones = el.zones.filter(zone => Number.isFinite(zone?.from) && sanitizeCssColor(zone.color))
    .slice().sort((a, b) => a.from - b.from);
  if (!zones.length) return undefined;
  let next = 0;
  let color = builtinFillColor(0)!;
  const colors = buckets.map((_, index) => {
    const lower = histogramBinRange(el, index)![0];
    while (next < zones.length && lower >= zones[next]!.from) color = zones[next++]!.color;
    return color;
  });
  zoneCache.set(el, { buckets, zones: el.zones, colors });
  return colors;
}

/** @internal Exact numeric interval details added to a histogram `lr-datum-activate`. */
export function histogramBinActivation(
  el: HistogramHost, index: number,
): Pick<LyraChartDatumActivateDetail, 'binRange' | 'upperInclusive'> | undefined {
  const binRange = histogramBinRange(el, index);
  return binRange ? { binRange, upperInclusive: histogramBinUpperInclusive(el, index) } : undefined;
}

/**
 * @internal Remembers hidden category names across sample reordering while `categoryColors`
 * supplies a valid mapping. A caller assignment of `hiddenDatasets` takes ownership back.
 */
export class HistogramCategoryVisibility {
  private preference?: { labels: Set<string>; snapshot: readonly number[] | undefined };

  constructor(private readonly host: HistogramHost & { hiddenDatasets?: readonly number[] | undefined }) {}

  private active(): boolean {
    const host = this.host;
    return host.samples != null && host.distribution == null && !!mappedCategoryColors(host.categoryColors);
  }

  /** Call around the write of an accepted index-based legend choice. */
  commit(hidden: readonly number[], write: (hidden: readonly number[]) => void): void {
    const previous = this.preference;
    const labels = previous && previous.snapshot === this.host.hiddenDatasets ? previous.labels : new Set<string>();
    write(hidden);
    if (!this.active()) {
      this.preference = undefined;
      return;
    }
    const indexes = new Set(hidden);
    this.host.datasets.forEach((series, index) => {
      const label = series.label ?? '';
      if (indexes.has(index)) labels.add(label);
      else labels.delete(label);
    });
    // Bound retained preferences even if a stream continually introduces distinct categories.
    while (labels.size > MAX_HISTOGRAM_SAMPLES) labels.delete(labels.values().next().value!);
    this.preference = { labels, snapshot: this.host.hiddenDatasets };
  }

  /** Call from `willUpdate()`; maps the remembered names onto the current category indexes. */
  reconcile(changed: ReadonlyMap<PropertyKey, unknown>, contentKeys: readonly PropertyKey[]): void {
    const preference = this.preference;
    if (!preference) return;
    const host = this.host;
    if (host.hiddenDatasets !== preference.snapshot) {
      // A caller-provided replacement takes ownership of the index-based property.
      this.preference = undefined;
      return;
    }
    if (!contentKeys.some(key => changed.has(key))) return;
    if (!this.active()) {
      this.preference = undefined;
      host.hiddenDatasets = undefined;
      return;
    }
    const hidden = host.datasets.flatMap((series, index) => preference.labels.has(series.label ?? '') ? [index] : []);
    if (hidden.length === preference.snapshot?.length && hidden.every((index, i) => index === preference.snapshot?.[i])) return;
    host.hiddenDatasets = hidden;
    preference.snapshot = host.hiddenDatasets;
  }
}

interface HistogramAppendBatch {
  readonly source: readonly (number | null)[];
  readonly limit: number;
  readonly newest: number[];
  cursor: number;
}

/** @internal Rolling-window raw sample appends, applied in call order in bounded chunks. */
export class HistogramSampleAppender {
  private readonly batches: HistogramAppendBatch[] = [];
  private cancelTimer?: () => void;
  /** True while the appender itself assigns `values`. */
  committing = false;

  constructor(
    private readonly host: HistogramHost,
    private readonly commitValues: (values: number[]) => void,
  ) {}

  append(values: readonly (number | null)[], maxSamples: number): void {
    if (this.host.distribution != null || this.host.samples != null || !Array.isArray(values)) return;
    const requested = Number.isFinite(maxSamples) ? Math.max(0, Math.floor(maxSamples)) : 0;
    const limit = requested > 0 ? Math.min(requested, MAX_HISTOGRAM_SAMPLES) : MAX_HISTOGRAM_SAMPLES;
    this.batches.push({ source: values, limit, newest: [], cursor: values.length - 1 });
    if (this.batches.length === 1) this.continue();
  }

  cancel(): void {
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    this.batches.length = 0;
  }

  private continue(): void {
    // append() queues before it starts, and cancel() clears the timer together with the queue.
    const batch = this.batches[0]!;
    const end = Math.max(-1, batch.cursor - 10_000);
    // Read newest-first, retaining only the rolling window and yielding on invalid-heavy input.
    for (; batch.cursor > end && batch.newest.length < batch.limit; batch.cursor--) {
      let value: unknown;
      try { value = batch.source[batch.cursor]; }
      catch {
        if (this.batches[0] !== batch) return;
        continue;
      }
      if (this.batches[0] !== batch) return;
      if (typeof value === 'number' && Number.isFinite(value)) batch.newest.push(value);
    }
    if (batch.cursor < 0 || batch.newest.length === batch.limit) {
      const previous = this.host.values;
      const retained = Math.min(previous.length, batch.limit - batch.newest.length);
      const values = new Array<number>(retained + batch.newest.length);
      const start = previous.length - retained;
      for (let i = 0; i < retained; i++) values[i] = previous[start + i]!;
      for (let i = 0; i < batch.newest.length; i++) values[values.length - 1 - i] = batch.newest[i]!;
      this.batches.shift();
      this.committing = true;
      try {
        this.commitValues(values);
        extendHistogramBuckets(this.host, previous, start, batch.newest);
      }
      finally { this.committing = false; }
    }
    if (this.batches.length && !this.cancelTimer) {
      const view = (this.host as Partial<Element>).ownerDocument?.defaultView ?? globalThis;
      const handle = view.setTimeout(() => {
        this.cancelTimer = undefined;
        this.continue();
      }, 0);
      this.cancelTimer = () => view.clearTimeout(handle);
    }
  }
}

/** @internal Lite-chart value-formatter adapters, kept stable per source formatter. */
export interface HistogramBuiltinFormatters {
  source: LyraChartValueFormatter;
  tick: (value: number) => string;
  table: (value: number) => string;
  point: (label: string, value: number, index: number) => string | undefined;
}

/** @internal Shared by `<lr-histogram>` and `<lr-histogram-core>`; returns the internal adapter type above. */
export function histogramBuiltinFormatters(
  previous: HistogramBuiltinFormatters | undefined,
  source: LyraChartValueFormatter | undefined,
  point: (label: string, value: string, index: number) => string,
): HistogramBuiltinFormatters | undefined {
  if (!source) return undefined;
  if (previous?.source === source) return previous;
  return {
    source,
    tick: value => source(value, 'tick'),
    table: value => source(value, 'table'),
    point: (label, value, index) => {
      const formatted = source(value, 'tooltip');
      return formatted == null ? undefined : point(label, String(formatted), index);
    },
  };
}

/** @internal Lite-chart series for the derived histogram datasets, memoized per identity. */
export interface HistogramBuiltinSeries {
  datasets: readonly LyraChartSeries[];
  colors?: readonly string[];
  series: LyraLiteChartSeries[];
}

/** @internal Shared by `<lr-histogram>` and `<lr-histogram-core>`; returns the internal adapter type above. */
export function histogramBuiltinSeries(
  previous: HistogramBuiltinSeries | undefined, datasets: readonly LyraChartSeries[], colors: readonly string[] | undefined,
): HistogramBuiltinSeries {
  if (previous?.datasets === datasets && previous.colors === colors) return previous;
  return { datasets, colors, series: datasets.map((dataset, index) => ({
    label: dataset.label ?? '', data: dataset.data as readonly number[],
    color: typeof dataset.color === 'string' ? dataset.color : builtinFillColor(index), colors,
  })) };
}

/** @internal The chart-level inputs the builtin plot forwards to `<lr-lite-chart>`. */
export interface HistogramPlotOptions {
  readonly syncGroup: string;
  readonly withoutTooltip: boolean;
  readonly annotations: readonly LyraChartAnnotation[];
  readonly axes: LyraChartGrid;
  readonly grid: LyraChartGrid;
  readonly formats: HistogramBuiltinFormatters | undefined;
  readonly labels: readonly string[];
  readonly series: readonly LyraLiteChartSeries[];
  readonly hostAriaLabel: string | null;
  readonly label: string | null;
  readonly locale: string;
  readonly strings: unknown;
  readonly height: string;
  readonly description: string | null;
  readonly formatter: LyraChartFormatter | undefined;
  readonly roundedBars: boolean;
  readonly withoutZeroBaseline: boolean;
  readonly scaleType: LyraChartScaleType;
  readonly maxRecords: number;
  readonly stacked: boolean;
  readonly withLegend: boolean;
  readonly placement: HistogramLegendPlacement;
  readonly hiddenDatasets: readonly number[] | undefined;
  readonly withDataTable: boolean;
  readonly dataTableToggle: boolean;
  readonly xLabel: string | null;
  readonly yLabel: string | null;
  readonly hidden?: boolean;
  readonly onLegendRequest: (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>) => void;
  readonly onLegendChange: (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>) => void;
  readonly onDatum: (event: CustomEvent<LyraChartDatumActivateDetail<'bar' | 'point', number | null>>) => void;
  readonly host: Element & { readonly renderRoot: HTMLElement | DocumentFragment };
}

/** Grid column or row the builtin legend occupies. */
export type HistogramLegendPlacement = ChartLegendGridPlacement;

/** @internal Resolves a chart legend position to a grid placement; the grid performs the RTL mirror. */
export function histogramLegendPlacement(
  position: LyraChartLegendPosition | undefined, auto: 'right' | 'bottom', rtl: boolean,
): HistogramLegendPlacement {
  return resolveLegendGridPlacement(position, auto, rtl);
}

/** @internal The `<lr-lite-chart>` plot both histogram variants render for the builtin backend. */
export function renderHistogramPlot(o: HistogramPlotOptions): TemplateResult {
  const formats = o.formats;
  const placement = o.placement;
  // Histograms keep the shared 1,000-record ceiling; only a directly authored lite chart admits more.
  return html`<lr-lite-chart part="plot" exportparts="data-table,data-table-toggle,description,legend,legend-item,legend-item-hidden,legend-swatch,limit,sync-crosshair" type="bar" max-labels="auto" ?hidden=${o.hidden ?? false}
      aria-label=${o.hostAriaLabel ?? nothing}
      .syncGroup=${o.syncGroup} .withoutTooltip=${o.withoutTooltip}
      .annotations=${o.annotations} .axes=${o.axes} .grid=${o.grid}
      .tickFormat=${formats?.tick} .tableCellFormatter=${formats?.table} .pointText=${formats?.point}
      .labels=${o.labels} .datasets=${o.series} .label=${o.label}
      .locale=${o.locale} .strings=${o.strings} .height=${o.height}
      .description=${o.description} .formatter=${o.formatter} .roundedBars=${o.roundedBars}
      .withoutZeroBaseline=${o.withoutZeroBaseline} .scaleType=${o.scaleType === 'logarithmic' ? 'logarithmic' : 'linear'}
      .maxRecords=${normalizeChartRecordLimit(o.maxRecords)} .stacked=${o.stacked} .withLegend=${o.withLegend}
      .legendPosition=${placement === 'inline-start' ? 'start' : placement === 'inline-end' ? 'end' : placement}
      .hiddenDatasets=${o.hiddenDatasets}
      @lr-legend-visibility-change-request=${o.onLegendRequest}
      @lr-legend-visibility-change=${o.onLegendChange}
      .withDataTable=${o.withDataTable} .dataTableToggle=${o.dataTableToggle}
      .xLabel=${o.xLabel ?? ''} .yLabel=${o.yLabel ?? ''}
      @lr-datum-activate=${o.onDatum}
      ><slot name="data-table" slot="data-table"
        @slotchange=${() => o.host.renderRoot.querySelector<LyraLiteChart>(tag('lite-chart'))?.requestUpdate()}
      ></slot></lr-lite-chart>`;
}

/** @internal Cached projection of a prepared histogram distribution shared by full and core histograms. */
export class HistogramDistributionCache {
  private dirty = true;
  private locale?: string;
  private label?: string;
  private withTailBins = false;
  private cached?: HistogramDistributionProjection;

  invalidate(): void {
    this.dirty = true;
  }

  /** Marks dirty when locale, series label, or tail-bin mode changed; returns true when dirty was set. */
  syncContext(locale: string, label: string, withTailBins = false): boolean {
    if (locale === this.locale && label === this.label && withTailBins === this.withTailBins) return false;
    this.locale = locale;
    this.label = label;
    this.withTailBins = withTailBins;
    this.dirty = true;
    return true;
  }

  resolve(
    distribution: LyraHistogramDistribution | null,
    locale: string,
    seriesLabel: string,
    binLabelFormatter?: LyraHistogramBinLabelFormatter,
    withTailBins = false,
  ): HistogramDistributionProjection | undefined {
    if (this.dirty || withTailBins !== this.withTailBins) {
      this.dirty = false;
      this.withTailBins = withTailBins;
      this.cached = undefined;
      if (distribution != null) {
        try {
          this.cached = projectHistogramDistribution(distribution, locale, seriesLabel, binLabelFormatter, withTailBins);
        } catch {
          // Rendered as the localized unavailable state.
        }
      }
    }
    return distribution == null ? undefined : this.cached;
  }
}

/** @internal Shared legend-visibility request forwarding for both histogram variants. */
export function forwardHistogramLegendRequest(
  event: CustomEvent<LyraChartLegendVisibilityChangeDetail>,
  /** The element itself: a listener can change what is read again after the request. */
  host: {
    readonly isConnected: boolean;
    readonly hiddenDatasets?: readonly number[] | undefined;
    readonly datasets: readonly LyraChartSeries[];
    readonly datasetKeys?: readonly unknown[] | undefined;
    readonly hiddenDatasetKeys?: readonly unknown[] | undefined;
  },
  hooks: {
    readonly proposal: (detail: LyraChartLegendVisibilityChangeDetail) => LyraChartLegendVisibilityChangeDetail;
    readonly emit: (detail: LyraChartLegendVisibilityChangeDetail) => CustomEvent;
    readonly active?: () => boolean;
  },
): void {
  event.stopPropagation();
  const previous = host.hiddenDatasets;
  const datasets = host.datasets;
  const keys = host.datasetKeys;
  const hiddenKeys = host.hiddenDatasetKeys;
  const detail = hooks.proposal(event.detail);
  const proposal = hooks.emit(detail);
  if (
    proposal.defaultPrevented ||
    host.hiddenDatasets !== previous ||
    host.datasets !== datasets ||
    host.datasetKeys !== keys ||
    host.hiddenDatasetKeys !== hiddenKeys ||
    (hooks.active && !hooks.active()) ||
    !host.isConnected
  ) {
    event.preventDefault();
  }
}
