import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { tag } from '../../../internal/prefix.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { MAX_PREPARED_LABEL_UNITS, MAX_PREPARED_METADATA_UNITS } from '../../../internal/chart-prepared-series.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import type { LyraLiteChart, LyraLiteChartSeries } from './lite-chart.class.js';
import { property, state } from 'lit/decorators.js';
import {
  LyraChart,
  type LyraChartConfiguration,
  type LyraChartDatumActivateDetail,
  type LyraChartLegendVisibilityChangeDetail,
  type LyraChartSeries,
  type LyraChartValueFormatter,
} from './chart.class.js';
import { projectChartSeries } from './chart-input-projection.js';
import { lockChartType } from './chart-type-lock.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import {
  normalizeHistogramBinCount, histogramBucketIndex, histogramNumberFormat,
  type HistogramBucket,
} from './histogram-bin.js';
import { histogramStyles, styles } from './histogram.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import type { LyraHistogramDistribution, LyraPreparedCategoryData } from '../../../utilities/data-preparation.js';
export type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import { binnedBuckets, explicitHistogramBucketIndex, histogramBinRange, type LyraHistogramSample, distributionBuckets, extendHistogramBuckets, invalidateHistogramBuckets, snapshotHistogramDistribution } from './histogram-buckets.js';
export { binnedBuckets, type LyraHistogramSample } from './histogram-buckets.js';
import { bidiStyles } from './chart-bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_histogramDistributionRange, LYRA_DEFAULT_histogramDistributionSummary, LYRA_DEFAULT_histogramFrequency, LYRA_DEFAULT_histogramInputLimit, LYRA_DEFAULT_liteChartBarLabel } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chartSummarySeparator } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** The canvas backend or the peer-free SVG bar renderer. */
export type LyraHistogramRenderer = 'chartjs' | 'builtin';

/** Formats the exact inclusive lower edge and the upper edge of the zero-based bin `index`. */
export type LyraHistogramBinLabelFormatter = (lower: number, upper: number, upperInclusive: boolean, index: number) => string;

/** Changes the color of bins whose lower edge reaches this inclusive threshold. */
export interface LyraHistogramZone {
  readonly from: number;
  readonly color: string;
}

/** The `values` snapshot keeps at most this many samples. */
const MAX_HISTOGRAM_SAMPLES = 10_000;
const MAX_HISTOGRAM_CATEGORIES = 64;
const MAX_HISTOGRAM_CELLS = 40_000;
const histogramDistributionKeys = new Set<PropertyKey>(['distribution', 'seriesLabel', 'locale', 'strings', 'binLabelFormatter']);
const histogramContentKeys = ['values', 'bins', 'binEdges', 'binLabelFormatter', 'seriesLabel', 'distribution', 'samples', 'zones', 'categoryColors', 'renderer'] as const;
const incompatibleDistribution = Object.freeze({}) as LyraChartPreparedData;

interface HistogramAppendBatch {
  readonly source: readonly (number | null)[];
  readonly limit: number;
  readonly newest: number[];
  cursor: number;
}

/**
 * `<lr-histogram>` counts numeric observations in automatic equal-width bins or fixed
 * intervals from `binEdges`. Categorized samples stack within each interval. The histogram
 * renders as a Chart.js bar chart or a builtin SVG chart.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Both renderers honor the inherited `data-table` slot and the `data-table` and
 * `data-table-toggle` parts. The generated alternative stays assistive-only by default.
 *
 * `distribution` supplies exact pre-binned whole-source counts without retaining raw samples.
 * It takes precedence over values, bins and inherited preparedData. The plot/table/CSV contain
 * only bins; the visible and accessible summary also reports invalid and out-of-range counts.
 * Bin intervals are half-open except the final inclusive upper edge. Bins must fit maxRecords
 * and the inherited table budget; incompatible distributions are visibly rejected, never sampled.
 * Inherited preparedData without distribution is incompatible with histogram bin semantics.
 *
 * Histogram datum activation includes binRange and upperInclusive for exact numeric filtering.
 *
 * The builtin renderer paints series one to six from the mirrored `--fill-color-N` hooks,
 * falling back to `--lr-chart-color-N`; the other mirrored hooks style the Chart.js canvas.
 * @customElement lr-histogram
 * @status stable
 * @since 4.0.0
 */
export class LyraHistogram extends LyraChart {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    histogramDistributionRange: LYRA_DEFAULT_histogramDistributionRange,
    histogramDistributionSummary: LYRA_DEFAULT_histogramDistributionSummary,
    histogramFrequency: LYRA_DEFAULT_histogramFrequency,
    histogramInputLimit: LYRA_DEFAULT_histogramInputLimit,
    liteChartBarLabel: LYRA_DEFAULT_liteChartBarLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['binEdges', 'values', 'samples', 'zones', 'categoryColors']);
  // One extra entry preserves the distinction between a valid maximum and an over-budget domain.
  protected static readonly ownedCollectionLimits = Object.freeze({ binEdges: { entries: 1002 } });
  /** Samples arrive by appending, so an over-long assignment keeps its newest samples. */
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['values', 'samples']);

  // Explicit rather than relying on `LyraChart`'s inherited `static styles` —
  // `histogram.styles.ts` re-exports the same `chart.styles.ts` sheet. The shared
  // surface sheet supplies host/plot sizing and the accessible legend, so both
  // must be adopted to preserve the base chart's layout. `srOnly` must still be included
  // here (mirrors `LyraChart.styles`) since the inherited `renderDataTable()`
  // relies on it to visually hide the fallback `<table>`/description when
  // `withDataTable` is false.
  static override styles = [LyraElement.styles, specialistTokens, chartSurfaceStyles, styles, srOnly, bidiStyles, histogramStyles];

  /** Chart type. Locked to `bar`; attribute and property writes are ignored. */
  override type = 'bar' as const;

  /** Number of equal-width buckets, floored and clamped to 0-1,000 (default 10); a non-numeric value reads as 0. */
  @property({ converter: { fromAttribute: (value) => normalizeHistogramBinCount(value) } })
  bins = 10;
  /** Fixed boundaries for values or categorized samples. Supply 2–1,001 strictly increasing
   * finite numbers. Each bin includes its lower edge and the last bin also includes its upper
   * edge. Outliers are omitted; empty bins are retained. Invalid edges show an unavailable
   * state. Null uses automatic bins. An explicit distribution takes precedence. */
  @property({ attribute: false }) binEdges: readonly number[] | null = null;
  /** Optional display labels for automatic, fixed and prepared bins. Receives exact numeric
   * boundaries; only the final upper edge is included. Unset, throwing, non-string or
   * over-budget results use locale-default labels. Counts and numeric bin bounds stay the same. */
  @property({ attribute: false }) binLabelFormatter?: LyraHistogramBinLabelFormatter;
  /** Raw samples to bin: a bounded, clone-owned readonly snapshot. An array longer than 10,000
   *  keeps its newest 10,000 samples. */
  @property({ attribute: false }) values: readonly number[] = [];
  /** Rendering backend. The builtin SVG renderer works without Chart.js. */
  @property() renderer: LyraHistogramRenderer = 'chartjs';
  /** Draw builtin SVG bars with rounded top corners. Chart.js uses its configured bar radius. */
  @property({ type: Boolean, attribute: 'rounded-bars' }) roundedBars = false;
  /** Categorized numeric observations. A supplied array replaces values and stacks one series per category. */
  @property({ attribute: false }) samples: readonly LyraHistogramSample[] | null = null;
  /** Ordered color thresholds applied to the lower edge of each ungrouped bin. */
  @property({ attribute: false }) zones: readonly LyraHistogramZone[] = [];
  /** CSS colors for categorized samples, keyed by exact category label. The first valid entry
   *  for a category wins. With a valid mapping, unlisted categories use a palette color keyed
   *  by label. An empty or invalid mapping keeps the palette order based on first appearance. */
  @property({ attribute: false }) categoryColors: readonly (readonly [category: string, color: string])[] = [];

  /** Visually hides the `limit` summary of a distribution or truncated input on both renderers.
   * The Chart.js description keeps the summary; the builtin summary stays assistive-only. */
  @property({ type: Boolean, attribute: 'without-limit-summary', reflect: true }) withoutLimitSummary = false;

  /** Dataset label used for the legend, tooltip, table, and summary. */
  @property({ attribute: 'series-label' }) seriesLabel = '';

  /** Exact bounded distribution, normally from prepareLyraHistogram. Property-only; null keeps
   * the raw rolling-window route. At most 1,000 bins; maxRecords must admit every bin. A bounded
   * own-data snapshot is taken on assignment or explicit requestUpdate(); accessors are rejected.
   * Reassign or explicitly refresh after mutating a descriptor. Raw append calls are inactive
   * while supplied, and assignment cancels any unfinished raw append. */
  @property({ attribute: false })
  get distribution(): LyraHistogramDistribution | null { return this._distribution; }
  set distribution(value: LyraHistogramDistribution | null) {
    const old = this._distribution;
    this._distribution = value;
    this.requestUpdate('distribution', old);
  }
  private _distribution: LyraHistogramDistribution | null = null;
  private distributionDirty = true;
  private distributionSnapshot?: LyraHistogramDistribution;
  private distributionProjection?: LyraPreparedCategoryData;
  private distributionLabels?: string[];
  private distributionLocale?: string;
  private distributionLabel?: string;

  private refreshDistribution(): void {
    if (!this.distributionDirty) return;
    this.distributionDirty = false;
    this.distributionSnapshot = undefined;
    this.distributionProjection = undefined;
    this.distributionLabels = undefined;
    if (this._distribution == null) return;
    try {
      const snapshot = snapshotHistogramDistribution(this._distribution);
      const buckets = distributionBuckets(snapshot, this.effectiveLocale);
      const count = snapshot.counts.validCount - snapshot.belowCount - snapshot.aboveCount;
      const ids = buckets.map((_, index) => `bin${index}`);
      const seriesId = 'histogram';
      const seriesLabel = this.seriesLabel || this.localize('histogramFrequency');
      const formatter = this.binLabelFormatter;
      const defaults = buckets.map(defaultHistogramLabel);
      let labels = defaults;
      if (typeof formatter === 'function') {
        const formatted = buckets.map((_, index) =>
          formattedHistogramLabel(formatter, [snapshot.edges[index]!, snapshot.edges[index + 1]!], index === buckets.length - 1, index) ?? defaults[index]!);
        const units = formatted.reduce((total, label, index) => total + ids[index]!.length + label.length,
          seriesId.length + seriesLabel.length);
        if (units <= MAX_PREPARED_METADATA_UNITS) labels = formatted;
      }
      this.distributionProjection = Object.freeze({
        kind: 'categories', revision: snapshot.revision, aggregation: 'count',
        counts: Object.freeze({ sourceCount: count, validCount: count, invalidCount: 0 }),
        categories: Object.freeze(labels.map((label, index) => Object.freeze({ id: ids[index]!, label }))),
        categoryCounts: snapshot.binCounts,
        series: Object.freeze([Object.freeze({ id: seriesId, label: seriesLabel, values: snapshot.binCounts })]),
      });
      this.distributionLabels = Object.freeze(labels) as string[];
      this.distributionSnapshot = snapshot;
    } catch { /* The base prepared-input validator renders the localized unavailable state. */ }
  }

  protected override preparedDataInput(): LyraChartPreparedData | null {
    if (this.binEdges != null && this._distribution == null && !binnedBuckets(this).length) return incompatibleDistribution;
    if (this.samples != null && this._distribution == null &&
        derivedSeries(this, this.seriesLabel || this.localize('histogramFrequency')).overflow) return incompatibleDistribution;
    this.refreshDistribution();
    if (this._distribution != null) return this.distributionProjection ?? incompatibleDistribution;
    return this.preparedData == null ? null : incompatibleDistribution;
  }

  protected override willUpdate(changed: PropertyValues): void {
    const locale = this.effectiveLocale;
    const label = this.seriesLabel || this.localize('histogramFrequency');
    if (locale !== this.distributionLocale || label !== this.distributionLabel) {
      this.distributionLocale = locale; this.distributionLabel = label;
      this.distributionDirty = true;
      if (this._distribution != null) super.requestUpdate('preparedData', undefined);
    }
    this.reconcileCategoryVisibility(changed);
    super.willUpdate(changed);
  }

  /** @internal Histogram bins preserve bin activation without fabricated category identities. */
  protected override emitPreparedSourceSelection(_datasetIndex: number, _index: number): void {}

  /** @internal Report the full distribution, including observations outside the plotted bins. */
  protected override preparedSummary(): string | undefined {
    const snapshot = this.distributionSnapshot;
    if (!snapshot) return undefined;
    const locale = this.effectiveLocale;
    const format = getNumberFormat(locale);
    const summary = this.localize('histogramDistributionSummary', undefined, {
      validCount: format.format(snapshot.counts.validCount), invalidCount: format.format(snapshot.counts.invalidCount),
      belowCount: format.format(snapshot.belowCount), aboveCount: format.format(snapshot.aboveCount),
    });
    if (!snapshot.domain) return summary;
    // Observed extremes are sample values, shown with the precision of the narrowest bin label.
    const sample = distributionSampleFormat(snapshot.edges, locale) ?? format;
    return joinSentences([summary, this.localize('histogramDistributionRange', undefined, {
      min: sample.format(snapshot.domain.min), max: sample.format(snapshot.domain.max),
    })], this.localize('chartSummarySeparator'));
  }

  protected override get usesChartJs(): boolean { return this.renderer !== 'builtin'; }

  private builtinRegistration?: Promise<boolean>;
  @state() private builtinUnavailable = false;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.usesChartJs || !this.isConnected) return;
    const pending = loadLazyChildren('histogram', this.renderRoot);
    if (!pending) return;
    this.builtinRegistration = pending;
    const finish = (loaded: boolean) => {
      if (this.builtinRegistration !== pending) return;
      this.builtinRegistration = undefined;
      if (this.isConnected && !this.usesChartJs) this.builtinUnavailable = !loaded;
    };
    void pending.then(finish, () => finish(false));
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    if (!this.usesChartJs) await this.builtinRegistration?.catch(() => false);
    return complete;
  }

  protected override axisStacked(axis: 'x' | 'y' | 'y2'): boolean {
    return this.distribution == null && Array.isArray(this.samples) || super.axisStacked(axis);
  }

  protected override binActivation(index: number): Pick<LyraChartDatumActivateDetail, 'binRange' | 'upperInclusive'> | undefined {
    const binRange = histogramBinRange(this, index);
    return binRange ? { binRange, upperInclusive: index === binnedBuckets(this).length - 1 } : undefined;
  }

  private zoneCache?: { buckets: HistogramBucket[]; zones: readonly LyraHistogramZone[]; chartJs: boolean; colors: string[] };

  protected override binColors(): readonly string[] | undefined {
    if (!Array.isArray(this.zones) || !this.zones.length || (this.distribution == null && this.samples != null)) return undefined;
    const buckets = binnedBuckets(this);
    const chartJs = this.usesChartJs;
    if (this.zoneCache?.buckets === buckets && this.zoneCache.zones === this.zones && this.zoneCache.chartJs === chartJs) return this.zoneCache.colors;
    const zones = this.zones.filter(zone => Number.isFinite(zone?.from) && sanitizeCssColor(zone.color))
      .slice().sort((a, b) => a.from - b.from);
    if (!zones.length) return undefined;
    let next = 0;
    let color = chartJs ? 'var(--lr-chart-color-1, var(--lr-color-chart-1))' : builtinFillColor(0)!;
    const colors = buckets.map((_, index) => {
      const lower = histogramBinRange(this, index)![0];
      while (next < zones.length && lower >= zones[next]!.from) color = zones[next++]!.color;
      return color;
    });
    this.zoneCache = { buckets, zones: this.zones, chartJs, colors };
    return colors;
  }

  private builtinCache?: { datasets: readonly LyraChartSeries[]; colors?: readonly string[]; series: LyraLiteChartSeries[] };

  private builtinValueFormatters?: {
    source: LyraChartValueFormatter;
    tick: (value: number) => string;
    table: (value: number) => string;
    point: (label: string, value: number, index: number) => string;
  };

  private builtinFormatters() {
    const source = this.valueFormatter;
    if (!source) return undefined;
    if (this.builtinValueFormatters?.source === source) return this.builtinValueFormatters;
    return this.builtinValueFormatters = {
      source,
      tick: value => source(value, 'tick'),
      table: value => source(value, 'table'),
      point: (label, value, index) => this.localize('liteChartBarLabel', undefined, {
        label, series: this.datasets[index]?.label ?? '', value: source(value, 'tooltip'),
      }),
    };
  }

  protected override renderBuiltinChart(): TemplateResult {
    const datasets = this.datasets;
    const colors = this.binColors();
    if (this.builtinCache?.datasets !== datasets || this.builtinCache.colors !== colors) {
      this.builtinCache = { datasets, colors, series: datasets.map((dataset, index) => ({
        label: dataset.label ?? '', data: dataset.data as readonly number[],
        color: typeof dataset.color === 'string' ? dataset.color : builtinFillColor(index), colors,
      })) };
    }
    const summary = this.inputLimitMessage();
    const placement = this.legendGridPlacement();
    const formats = this.builtinFormatters();
    return html`<div part="base">
      ${this.builtinUnavailable ? html`<p part="error">${this.localize('chartRenderUnavailable')}</p>` : nothing}
      <lr-lite-chart part="plot" exportparts="data-table,data-table-toggle,description,legend,legend-item,legend-item-hidden,legend-swatch,limit,sync-crosshair" type="bar" max-labels="auto" ?hidden=${this.builtinUnavailable}
      .syncGroup=${this.syncGroup} .withoutTooltip=${this.withoutTooltip}
      .annotations=${this.annotations} .axes=${this.axes} .grid=${this.grid}
      .tickFormat=${formats?.tick} .tableCellFormatter=${formats?.table} .pointText=${formats?.point}
      .labels=${this.labels} .datasets=${this.builtinCache.series} .label=${hostAriaLabel(this) ?? this.label}
      .locale=${this.effectiveLocale} .strings=${this.strings} .height=${this.height}
      .description=${this.description} .formatter=${this.formatter} .roundedBars=${this.roundedBars}
      .withoutZeroBaseline=${this.withoutZeroBaseline} .scale=${this.scaleType === 'logarithmic' ? 'logarithmic' : 'linear'}
      .maxRecords=${this.maxRecords} .stacked=${this.axisStacked('y')} .withLegend=${!this.withoutLegend}
      .legendPosition=${placement === 'inline-start' ? 'start' : placement === 'inline-end' ? 'end' : placement}
      .hiddenDatasets=${this.canonicalHiddenDatasets()}
      @lr-legend-visibility-change-request=${this.onBuiltinLegendRequest}
      @lr-legend-visibility-change=${this.onBuiltinLegendChange}
      .withDataTable=${this.withDataTable} .dataTableToggle=${this.dataTableToggle}
      .xLabel=${this.xLabel ?? ''} .yLabel=${this.yLabel ?? ''}
      @lr-datum-activate=${this.onBuiltinDatum}
      ><slot name="data-table" slot="data-table"
        @slotchange=${() => this.renderRoot.querySelector<LyraLiteChart>(tag('lite-chart'))?.requestUpdate()}
      ></slot></lr-lite-chart>${summary
        ? html`<p part="limit" class=${this.withoutLimitSummary ? 'sr-only' : ''}>${summary}</p>` : ''}</div>`;
  }

  private readonly onBuiltinLegendRequest = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    event.stopPropagation();
    const previous = this.hiddenDatasets;
    const datasets = this.datasets;
    const keys = this.datasetKeys;
    const hiddenKeys = this.hiddenDatasetKeys;
    const detail = this.datasetVisibilityProposal(event.detail);
    const proposal = this.emit('lr-legend-visibility-change-request', detail, { cancelable: true });
    if (proposal.defaultPrevented || this.hiddenDatasets !== previous || this.datasets !== datasets ||
        this.datasetKeys !== keys || this.hiddenDatasetKeys !== hiddenKeys ||
        this.usesChartJs || !this.isConnected) event.preventDefault();
  };

  private readonly onBuiltinLegendChange = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    const detail = this.datasetVisibilityProposal(event.detail);
    this.commitDatasetVisibility(detail);
    if (detail.hiddenDatasetKeys !== undefined) {
      event.stopPropagation();
      this.emit('lr-legend-visibility-change', detail);
    }
  };

  private categoryVisibility?: { labels: Set<string>; snapshot: readonly number[] | undefined };

  /** @internal Map an accepted legend choice to the categories present in this view. */
  protected override commitLegendVisibility(hidden: readonly number[]): void {
    const previous = this.categoryVisibility;
    const labels = previous && previous.snapshot === this.hiddenDatasets ? previous.labels : new Set<string>();
    super.commitLegendVisibility(hidden);
    if (this.samples == null || this.distribution != null || !mappedCategoryColors(this.categoryColors)) {
      this.categoryVisibility = undefined;
      return;
    }
    const indexes = new Set(hidden);
    this.datasets.forEach((series, index) => {
      const label = series.label ?? '';
      if (indexes.has(index)) labels.add(label);
      else labels.delete(label);
    });
    // Bound retained preferences even if a stream continually introduces distinct categories.
    while (labels.size > MAX_HISTOGRAM_SAMPLES) labels.delete(labels.values().next().value!);
    this.categoryVisibility = { labels, snapshot: this.hiddenDatasets };
  }

  private reconcileCategoryVisibility(changed: PropertyValues): void {
    const preference = this.categoryVisibility;
    if (!preference) return;
    if (this.hiddenDatasets !== preference.snapshot) {
      // A caller-provided replacement takes ownership of the index-based property.
      this.categoryVisibility = undefined;
      return;
    }
    if (!histogramContentKeys.some(key => changed.has(key))) return;
    if (this.samples == null || this.distribution != null || !mappedCategoryColors(this.categoryColors)) {
      this.categoryVisibility = undefined;
      this.hiddenDatasets = undefined;
      return;
    }
    const hidden = this.datasets.flatMap((series, index) => preference.labels.has(series.label ?? '') ? [index] : []);
    if (hidden.length === preference.snapshot?.length && hidden.every((index, i) => index === preference.snapshot?.[i])) return;
    this.hiddenDatasets = hidden;
    preference.snapshot = this.hiddenDatasets;
  }

  private readonly onBuiltinDatum = (event: CustomEvent<LyraChartDatumActivateDetail<'bar' | 'point', number | null>>): void => {
    event.stopPropagation();
    const interval = this.binActivation(event.detail.index);
    if (interval) this.emit('lr-datum-activate', { ...event.detail, ...interval });
  };

  private readonly sampleBatches: HistogramAppendBatch[] = [];
  private sampleTimer?: ReturnType<typeof setTimeout>;
  private committingSamples = false;

  /**
   * Appends raw finite samples to `values`, keeping a rolling window of the newest `maxSamples`
   * samples (at most 10,000, the `values` snapshot bound, which is also the default). The inherited
   * signature is retained so histogram remains substitutable for `LyraChart`; its category label
   * has no meaning for rebinned samples. Invalid-heavy batches finish in bounded asynchronous
   * chunks, in call order; assigning values or disconnecting cancels unfinished appends.
   * Queued arrays remain caller-owned and must stay unchanged until their batch is applied.
   */
  appendSamples(values: readonly (number | null)[], maxSamples: number = 0): void {
    if (this._distribution != null || this.samples != null || !Array.isArray(values)) return;
    const requested = Number.isFinite(maxSamples) ? Math.max(0, Math.floor(maxSamples)) : 0;
    const limit = requested > 0 ? Math.min(requested, MAX_HISTOGRAM_SAMPLES) : MAX_HISTOGRAM_SAMPLES;
    this.sampleBatches.push({ source: values, limit, newest: [], cursor: values.length - 1 });
    if (this.sampleBatches.length === 1) this.continueSampleBatch();
  }

  private cancelSampleBatches(): void {
    clearTimeout(this.sampleTimer);
    this.sampleTimer = undefined;
    if (this.sampleBatches) this.sampleBatches.length = 0;
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if ((name === 'values' && !this.committingSamples) || name === 'distribution' || name === 'samples' ||
      (name === undefined && this._distribution != null)) this.cancelSampleBatches();
    if (name === 'samples' || name === 'binEdges' || name === 'bins' && this.samples != null) super.requestUpdate('preparedData', undefined);
    if (name === undefined || histogramDistributionKeys.has(name)) {
      this.distributionDirty = true;
      invalidateHistogramBuckets(this);
      if (name !== undefined && this._distribution != null) super.requestUpdate('preparedData', undefined);
      if (name === 'distribution' && this._distribution == null) super.requestUpdate('preparedData', undefined);
    }
    super.requestUpdate(name, oldValue, options);
  }

  protected override teardownConnection(): void {
    this.cancelSampleBatches();
    super.teardownConnection();
  }

  private continueSampleBatch(): void {
    const batch = this.sampleBatches[0];
    if (!batch) return;
    const end = Math.max(-1, batch.cursor - 10_000);
    // Read newest-first, retaining only the rolling window and yielding on invalid-heavy input.
    for (; batch.cursor > end && batch.newest.length < batch.limit; batch.cursor--) {
      let value: unknown;
      try { value = batch.source[batch.cursor]; }
      catch {
        if (this.sampleBatches[0] !== batch) return;
        continue;
      }
      if (this.sampleBatches[0] !== batch) return;
      if (typeof value === 'number' && Number.isFinite(value)) batch.newest.push(value);
    }
    if (batch.cursor < 0 || batch.newest.length === batch.limit) {
      const previous = this.values;
      const retained = Math.min(previous.length, batch.limit - batch.newest.length);
      const values = new Array<number>(retained + batch.newest.length);
      const start = previous.length - retained;
      for (let i = 0; i < retained; i++) values[i] = previous[start + i]!;
      for (let i = 0; i < batch.newest.length; i++) values[values.length - 1 - i] = batch.newest[i]!;
      this.sampleBatches.shift();
      this.committingSamples = true;
      try {
        this.withStreamedTableUpdate(() => { this.values = values; });
        extendHistogramBuckets(this, previous, start, batch.newest);
      }
      finally { this.committingSamples = false; }
    }
    if (this.sampleBatches.length) {
      this.sampleTimer = setTimeout(() => {
        this.sampleTimer = undefined;
        this.continueSampleBatch();
      }, 0);
    }
  }

  private normalizedConfig?: {
    source: LyraChartConfiguration;
    value: LyraChartConfiguration;
  };

  protected override normalizeEffectiveConfig(
    config: LyraChartConfiguration | undefined,
  ): LyraChartConfiguration | undefined {
    if (!config) return undefined;
    if (this.normalizedConfig?.source === config) return this.normalizedConfig.value;
    // Histogram owns its bar controller and derives every category/datum from `values`/`bins`.
    // Preserve advanced options/plugins while preventing raw fixed keys from turning it into a
    // different chart or silently replacing the derived distribution.
    const normalized = { ...config };
    delete normalized.type;
    delete normalized.data;
    this.normalizedConfig = { source: config, value: normalized };
    return normalized;
  }

  /**
   * Inherited `LyraChart` signature, retained so histogram stays substitutable for its base class;
   * `_label` has no meaning for rebinned samples and is ignored. Prefer the histogram-specific
   * `appendSamples(values, maxSamples?)` alongside it — same behavior, without the unused label
   * parameter.
   */
  override appendData(_label: string, values: (number | null)[], maxPoints: number = 0): void {
    this.appendSamples(values, maxPoints);
  }

  protected override inputLimitMessage(): string {
    if (this._distribution != null) return this.preparedSummary() ?? '';
    return publicCollectionTruncation(this, this.samples == null ? 'values' : 'samples') ? this.localize('histogramInputLimit') : super.inputLimitMessage();
  }

  protected override chartContentChanged(changed: PropertyValues): boolean {
    return (
      super.chartContentChanged(changed) ||
      histogramContentKeys.some((name) => changed.has(name))
    );
  }
  // LyraChart declares labels as a field; the prototype accessor lets histogram derive it
  // without redeclaring a base field as a class-syntax accessor.
  static {
    Object.defineProperty(this.prototype, 'labels', {
      configurable: true,
      enumerable: true,
      get(this: LyraHistogram): string[] {
        this.refreshDistribution();
        return this.distributionLabels ?? derivedSeries(this, this.seriesLabel || this.localize('histogramFrequency')).labels;
      },
      set(_value: string[]) {
        /* derived from histogram inputs; direct writes are ignored */
      },
    });
  }
}

// The derived arrays keep one identity per bucketing (and series label), so `LyraChart`'s
// identity-keyed memos hold across the many reads of one update.
const derivedCache = new WeakMap<
  LyraHistogram,
  { buckets: HistogramBucket[]; label: string; categoryColors: LyraHistogram['categoryColors'];
    binLabelFormatter: LyraHistogram['binLabelFormatter']; labels: string[]; datasets: LyraChartSeries[]; overflow?: boolean }
>();

function formattedHistogramLabel(
  formatter: LyraHistogramBinLabelFormatter | undefined,
  range: readonly [number, number] | undefined,
  upperInclusive: boolean,
  index: number,
): string | undefined {
  const formatted = range ? callerFormatted(formatter, [range[0], range[1], upperInclusive, index], () => undefined) : undefined;
  return typeof formatted === 'string' && formatted.length <= MAX_PREPARED_LABEL_UNITS ? formatted : undefined;
}

/** The SVG renderer honors the mirrored `--fill-color-1`…`--fill-color-6` hooks like Chart.js;
 * later series keep the lite chart palette. */
function builtinFillColor(index: number): string | undefined {
  const slot = index + 1;
  return slot <= 6 ? `var(--fill-color-${slot}, var(--lr-chart-color-${slot}, var(--lr-color-chart-${slot})))` : undefined;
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

/** Each localized sentence carries its own terminal punctuation; the separator supplies the
 * boundary, so drop a trailing terminator before every separator rather than doubling it. */
function joinSentences(sentences: readonly string[], separator: string): string {
  return sentences.map((sentence, index) => index < sentences.length - 1
    ? sentence.replace(/\p{Sentence_Terminal}\s*$/u, '') : sentence).join(separator);
}

function defaultHistogramLabel(bucket: HistogramBucket): string {
  // The bin helpers keep their isolate controls; chart surfaces apply their own bidi isolation.
  return bucket.label.replace(/^\u2066|\u2069$/gu, '');
}

function mappedCategoryColors(entries: LyraHistogram['categoryColors']): Map<string, string> | undefined {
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

function derivedSeries(el: LyraHistogram, label: string) {
  const buckets = binnedBuckets(el);
  const categoryColors = el.categoryColors;
  const binLabelFormatter = el.distribution == null ? el.binLabelFormatter : undefined;
  let cached = derivedCache.get(el);
  if (cached?.buckets !== buckets || cached.label !== label || cached.categoryColors !== categoryColors ||
      cached.binLabelFormatter !== binLabelFormatter) {
    let series: LyraChartSeries[] = [];
    if (el.distribution == null && Array.isArray(el.samples) && buckets.length) {
      const counts = new Map<string, number[]>();
      const lo = histogramBinRange(el, 0)![0];
      const hi = histogramBinRange(el, buckets.length - 1)![1];
      for (const sample of el.samples) {
        if (typeof sample?.category !== 'string' || !Number.isFinite(sample.value)) continue;
        const index = el.binEdges == null
          ? histogramBucketIndex(sample.value, lo, hi, buckets.length)
          : explicitHistogramBucketIndex(sample.value, el.binEdges);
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
      series = Array.from(counts, ([category, data]) => projectChartSeries({
        label: category, data, color: colors ? colors.get(category) ?? stableCategoryColor(category) : undefined,
      })!);
    } else {
      series = [projectChartSeries({ label, data: Object.freeze(buckets.map(bucket => bucket.count)) })!];
    }
    cached = {
      buckets,
      label,
      categoryColors,
      binLabelFormatter,
      labels: Object.freeze(buckets.map((bucket, index) => formattedHistogramLabel(
        binLabelFormatter, binLabelFormatter ? histogramBinRange(el, index) : undefined,
        index === buckets.length - 1, index,
      ) ?? defaultHistogramLabel(bucket))) as string[],
      datasets: Object.freeze(series) as LyraChartSeries[],
    };
    derivedCache.set(el, cached);
  }
  return cached;
}

// As with labels, install an accessor for the derived datasets over LyraChart's field.
Object.defineProperty(LyraHistogram.prototype, 'datasets', {
  configurable: true,
  enumerable: true,
  get(this: LyraHistogram): LyraChartSeries[] {
    return derivedSeries(this, this.seriesLabel || this.localize('histogramFrequency')).datasets;
  },
  set(_v: LyraChartSeries[]) {
    /* derived from `values`/`bins`; direct writes are ignored */
  },
});

// `type` is locked to `'bar'` the same way — the field initializer above is
// just a default value, not an enforced lock, so without this a `type="line"`
// attribute (or `el.type = 'line'`) would silently turn a histogram into a
// line chart of its own bucket counts.
lockChartType(LyraHistogram, 'bar');


declare global {
  interface HTMLElementTagNameMap {
    'lr-histogram': LyraHistogram;
  }
}
