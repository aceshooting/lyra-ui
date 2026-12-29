import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { property, state } from 'lit/decorators.js';
import {
  LyraChart,
  type LyraChartConfiguration,
  type LyraChartDatumActivateDetail,
  type LyraChartExportFormat,
  type LyraChartLegendVisibilityChangeDetail,
  type LyraChartSeries,
  type LyraChartSnapshotOptions,
  type LyraCsvTextOptions,
} from './chart.class.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { normalizeHistogramBinCount, type LyraHistogramBinClosure } from './histogram-bin.js';
export type { LyraHistogramBinClosure } from './histogram-bin.js';
import { histogramStyles, styles } from './histogram.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
export type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { tag } from '../../../internal/prefix.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import { binnedBuckets, type LyraHistogramSample, invalidateHistogramBuckets } from './histogram-buckets.js';
import {
  derivedHistogramSeries, forwardHistogramLegendRequest, HISTOGRAM_BIN_CLOSURE, histogramBinActivation, histogramBuiltinFormatters,
  histogramBuiltinSeries, histogramContentKeys as sharedContentKeys, histogramDistributionKeys,
  histogramDistributionSummary, histogramZoneColors, HistogramCategoryVisibility, HistogramDistributionCache,
  histogramOptionsCut, HistogramSampleAppender, joinSentences, renderHistogramPlot, type HistogramBuiltinFormatters, type HistogramBuiltinSeries,
  type HistogramDistributionProjection, type LyraHistogramBinLabelFormatter, type LyraHistogramZone,
} from './histogram-shared.js';
export type { LyraHistogramBinLabelFormatter, LyraHistogramZone } from './histogram-shared.js';
export { binnedBuckets, type LyraHistogramSample } from './histogram-buckets.js';
import { bidiStyles } from './chart-bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_histogramDistributionRange, LYRA_DEFAULT_histogramDistributionSummary, LYRA_DEFAULT_histogramFrequency, LYRA_DEFAULT_histogramInputLimit, LYRA_DEFAULT_liteChartBarLabel } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartSummarySeparator } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** The canvas backend or the peer-free SVG bar renderer. */
export type LyraHistogramRenderer = 'chartjs' | 'builtin';

const histogramContentKeys = [...sharedContentKeys, 'renderer'] as const;
const incompatibleDistribution = Object.freeze({}) as LyraChartPreparedData;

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
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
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
  static override styles = [LyraElement.styles, chartTokens, chartSurfaceStyles, styles, srOnly, bidiStyles, histogramStyles];

  /** Chart type. Locked to `bar`; attribute and property writes are ignored. */
  override type = 'bar' as const;

  /** Number of equal-width buckets, floored and clamped to 0-1,000 (default 10); a non-numeric value reads as 0. */
  @property({ converter: { fromAttribute: (value) => (value?.trim() ? normalizeHistogramBinCount(value) : 10) } })
  bins = 10;
  /** Fixed boundaries for values or categorized samples. Supply 2–1,001 strictly increasing
   * numbers; `-Infinity` is allowed as the first boundary and `Infinity` as the last when at
   * least one finite boundary is present. Closure follows `binClosure`. Outliers outside finite
   * boundaries are omitted unless `withTailBins` is set; empty bins are retained. Invalid edges
   * show an unavailable state. Null uses automatic bins. An explicit distribution takes precedence. */
  @property({ attribute: false }) binEdges: readonly number[] | null = null;
  /** Which boundary each interior bin includes: `'left'` uses `[lo, hi)` (last bin inclusive);
   * `'right'` uses `(lo, hi]` (first bin inclusive). Defaults to `'left'`. */
  @property({ attribute: 'bin-closure', reflect: true, converter: HISTOGRAM_BIN_CLOSURE })
  binClosure: LyraHistogramBinClosure = 'left';
  /** Render out-of-range observations (`belowCount`/`aboveCount` on a distribution, or raw values
   * outside finite `binEdges`) as open-ended underflow/overflow bars, retaining zero-count tails. */
  @property({ type: Boolean, attribute: 'with-tail-bins', reflect: true }) withTailBins = false;
  /** Optional display labels for automatic, fixed and prepared bins. Receives exact numeric
   * boundaries, upper-edge inclusivity, zero-based bin index, and bin observation count; only the
   * final finite upper edge is included. Unset, throwing, non-string or over-budget results use
   * locale-default labels. Counts and numeric bin bounds stay the same. */
  @property({ attribute: false }) binLabelFormatter?: LyraHistogramBinLabelFormatter;
  /** Raw samples to bin: a bounded, clone-owned readonly snapshot. An array longer than 10,000
   *  keeps its newest 10,000 samples. */
  @property({ attribute: false }) values: readonly number[] = [];
  /** Rendering backend. The builtin SVG renderer works without Chart.js. */
  @property({ converter: declaredDefaultConverter('chartjs') }) renderer: LyraHistogramRenderer = 'chartjs';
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

  /** Dataset label used for the legend, tooltip, table, and summary. Omitted uses the localized
   *  frequency name; an explicit empty string leaves the series unnamed. */
  @property({ attribute: 'series-label', converter: optionalStringConverter }) seriesLabel: string | undefined;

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
  private readonly distributionCache = new HistogramDistributionCache();

  #effectiveSeriesLabel(): string {
    return this.seriesLabel ?? this.localize('histogramFrequency');
  }

  private currentDistribution(): HistogramDistributionProjection | undefined {
    return this.distributionCache.resolve(
      this._distribution,
      this.effectiveLocale,
      this.#effectiveSeriesLabel(),
      this.binLabelFormatter,
      this.withTailBins,
    );
  }

  protected override preparedDataInput(): LyraChartPreparedData | null {
    if (this.binEdges != null && this._distribution == null && !binnedBuckets(this).length) return incompatibleDistribution;
    if (this.samples != null && this._distribution == null &&
        derivedHistogramSeries(this, this.#effectiveSeriesLabel()).overflow) return incompatibleDistribution;
    if (this._distribution != null) return this.currentDistribution()?.projection ?? incompatibleDistribution;
    return this.preparedData == null ? null : incompatibleDistribution;
  }

  protected override willUpdate(changed: PropertyValues): void {
    const label = this.#effectiveSeriesLabel();
    if (this.distributionCache.syncContext(this.effectiveLocale, label, this.withTailBins) && this._distribution != null) {
      super.requestUpdate('preparedData', undefined);
    }
    if (this.usesChartJs) {
      this.#builtinRegistration = undefined;
      this.builtinUnavailable = false;
      this.#announcedBuiltinUnavailable = false;
    }
    this.#categoryVisibility.reconcile(changed, histogramContentKeys);
    super.willUpdate(changed);
  }

  /** @internal Histogram bins preserve bin activation without fabricated category identities. */
  protected override emitPreparedSourceSelection(_datasetIndex: number, _index: number): void {}

  /** @internal Report the full distribution, including observations outside the plotted bins. */
  protected override preparedSummary(): string | undefined {
    const snapshot = this.currentDistribution()?.snapshot;
    if (!snapshot) return undefined;
    const locale = this.effectiveLocale;
    return histogramDistributionSummary(snapshot, locale, getNumberFormat(locale), {
      summary: values => this.localize('histogramDistributionSummary', undefined, values),
      range: values => this.localize('histogramDistributionRange', undefined, values),
      separator: () => this.localize('chartSummarySeparator'),
    });
  }

  protected override get usesChartJs(): boolean { return this.renderer !== 'builtin'; }

  #builtinRegistration?: Promise<boolean>;
  @state() private builtinUnavailable = false;
  #announcedBuiltinUnavailable = false;
  readonly #builtinAnnouncements = new AnnouncementSinkController(this);

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#builtinAnnouncements.adopted();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.usesChartJs || !this.isConnected) return;
    if (this.builtinUnavailable && !this.#announcedBuiltinUnavailable) {
      this.#builtinAnnouncements.announceAssertive(this.localize('chartRenderUnavailable'));
    }
    this.#announcedBuiltinUnavailable = this.builtinUnavailable;
    // A plot registered by another route since the failure clears the stale state. It settles
    // through the registration promise, so the recovery is its own update rather than a property
    // write inside this one, and updateComplete still waits for it.
    const recovered = this.builtinUnavailable && this.renderRoot.querySelector(tag('lite-chart'))?.matches(':defined')
      ? Promise.resolve(true) : undefined;
    if (!recovered && this.builtinUnavailable && changed.size === 1 && changed.has('builtinUnavailable')) return;
    const pending = recovered ?? loadLazyChildren('histogram', this.renderRoot);
    if (!pending) return;
    this.#builtinRegistration = pending;
    const finish = (loaded: boolean) => {
      if (this.#builtinRegistration !== pending) return;
      this.#builtinRegistration = undefined;
      if (this.isConnected && !this.usesChartJs) this.builtinUnavailable = !loaded;
    };
    void pending.then(finish, () => finish(false));
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    if (!this.usesChartJs) await this.#builtinRegistration?.catch(() => false);
    return complete;
  }

  protected override axisStacked(axis: 'x' | 'y' | 'y2'): boolean {
    return this.distribution == null && Array.isArray(this.samples) || super.axisStacked(axis);
  }

  protected override binActivation(index: number): Pick<LyraChartDatumActivateDetail, 'binRange' | 'upperInclusive'> | undefined {
    return histogramBinActivation(this, index);
  }

  protected override binColors(): readonly string[] | undefined {
    return histogramZoneColors(this);
  }

  get #builtinPlot(): LyraLiteChart | undefined {
    const plot = this.renderRoot?.querySelector<LyraLiteChart>(tag('lite-chart'));
    return !this.builtinUnavailable && plot?.matches(':defined') ? plot : undefined;
  }

  /** Returns a spreadsheet-safe CSV snapshot or the current plot's PNG data URL. Both renderers
   * support PNG, which is empty until the current view has rendered. For CSV, `options.delimiter`
   * defaults to `','` and `'auto'` follows the effective locale. `options.decimal` accepts `'.'`,
   * `','` or `'auto'` and defaults to `'auto'` with the auto delimiter and `'.'` otherwise.
   * `options.lineEnding` defaults to CRLF. */
  override exportData(format: LyraChartExportFormat, options: LyraCsvTextOptions = {}): string {
    if (format !== 'png' || this.usesChartJs) return super.exportData(format, options);
    return this.isUpdatePending ? '' : this.#builtinPlot?.exportData('png') ?? '';
  }

  #builtinSnapshots?: AbortController;

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#builtinSnapshots?.abort(new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError'));
    this.#builtinSnapshots = undefined;
  }

  /** Renders the current histogram and theme to a PNG data URL without changing the live view.
   * Omitted dimensions use the allocated plot size. The builtin renderer scales its rendered SVG
   * plot, so it must have a layout box even when dimensions are supplied. */
  override async snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    if (this.usesChartJs) return super.snapshotPng(options);
    if (!this.isConnected) throw new DOMException('The chart must remain connected to take a snapshot.', 'InvalidStateError');

    const { signal } = this.#builtinSnapshots ??= new AbortController();
    let cancel!: () => void;
    const interrupted = new Promise<never>((_, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
    });
    try {
      return await Promise.race([this.#captureBuiltinSnapshot(options, signal), interrupted]);
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  async #captureBuiltinSnapshot(options: LyraChartSnapshotOptions, signal: AbortSignal): Promise<string> {
    await this.updateComplete;
    signal.throwIfAborted();
    const plot = this.#builtinPlot;
    if (!plot) {
      throw this.builtinUnavailable
        ? new DOMException('The builtin renderer is unavailable.', 'NotSupportedError')
        : new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
    }
    return plot.snapshotPng(options);
  }

  #builtinCache?: HistogramBuiltinSeries;

  #builtinValueFormatters?: HistogramBuiltinFormatters;

  #builtinFormatters() {
    return this.#builtinValueFormatters = histogramBuiltinFormatters(this.#builtinValueFormatters, this.valueFormatter,
      (label, value, index) => this.localize('liteChartBarLabel', undefined, {
        label, series: this.datasets[index]?.label ?? '', value,
      }));
  }

  protected override renderBuiltinChart(): TemplateResult {
    const datasets = this.datasets;
    this.#builtinCache = histogramBuiltinSeries(this.#builtinCache, datasets, this.binColors());
    const summary = this.inputLimitMessage();
    return html`<div part="base">
      ${this.builtinUnavailable ? html`<p part="error">${this.localize('chartRenderUnavailable')}</p>` : nothing}
      ${renderHistogramPlot({
        host: this, hidden: this.builtinUnavailable,
        syncGroup: this.syncGroup, withoutTooltip: this.withoutTooltip,
        annotations: this.annotations, axes: this.axes, grid: this.grid, formats: this.#builtinFormatters(),
        labels: this.labels, series: this.#builtinCache.series, hostAriaLabel: hostAriaLabel(this), label: this.label,
        locale: this.renderMessageLocale, strings: this.strings, height: this.height,
        description: this.description, formatter: this.formatter, roundedBars: this.roundedBars,
        withoutZeroBaseline: this.withoutZeroBaseline, scaleType: this.scaleType,
        maxRecords: this.maxRecords, stacked: this.axisStacked('y'), withLegend: !this.withoutLegend,
        placement: this.legendGridPlacement(), hiddenDatasets: this.canonicalHiddenDatasets(),
        withDataTable: this.withDataTable, dataTableToggle: this.dataTableToggle,
        xLabel: this.xLabel, yLabel: this.yLabel,
        onLegendRequest: this.#onBuiltinLegendRequest, onLegendChange: this.#onBuiltinLegendChange, onDatum: this.#onBuiltinDatum,
      })}${summary
        ? html`<p part="limit" class=${this.withoutLimitSummary ? 'sr-only' : ''}>${summary}</p>` : ''}</div>`;
  }

  readonly #onBuiltinLegendRequest = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    forwardHistogramLegendRequest(event, this, {
      proposal: detail => this.datasetVisibilityProposal(detail),
      emit: detail => this.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      active: () => !this.usesChartJs,
    });
  };

  readonly #onBuiltinLegendChange = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    const detail = this.datasetVisibilityProposal(event.detail);
    this.commitDatasetVisibility(detail);
    if (detail.hiddenDatasetKeys !== undefined) {
      event.stopPropagation();
      this.emit('lr-legend-visibility-change', detail);
    }
  };

  readonly #categoryVisibility = new HistogramCategoryVisibility(this);

  /** @internal Map an accepted legend choice to the categories present in this view. */
  protected override commitLegendVisibility(hidden: readonly number[]): void {
    this.#categoryVisibility.commit(hidden, value => super.commitLegendVisibility(value));
  }

  readonly #onBuiltinDatum = (event: CustomEvent<LyraChartDatumActivateDetail<'bar' | 'point', number | null>>): void => {
    event.stopPropagation();
    const interval = this.binActivation(event.detail.index);
    if (interval) this.emit('lr-datum-activate', { ...event.detail, ...interval });
  };

  private readonly sampleAppender = new HistogramSampleAppender(this, values => {
    this.withStreamedTableUpdate(() => { this.values = values; });
  });

  /**
   * Appends raw finite samples to `values`, keeping a rolling window of the newest `maxSamples`
   * samples (at most 10,000, the `values` snapshot bound, which is also the default). The inherited
   * signature is retained so histogram remains substitutable for `LyraChart`; its category label
   * has no meaning for rebinned samples. Invalid-heavy batches finish in bounded asynchronous
   * chunks, in call order; assigning values or disconnecting cancels unfinished appends.
   * Queued arrays remain caller-owned and must stay unchanged until their batch is applied.
   */
  appendSamples(values: readonly (number | null)[], maxSamples: number = 0): void {
    this.sampleAppender.append(values, maxSamples);
  }

  private cancelSampleBatches(): void {
    // Lit's constructor requests updates before class fields initialize.
    this.sampleAppender?.cancel();
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    if ((name === 'values' && !this.sampleAppender?.committing) || name === 'distribution' || name === 'samples' ||
      (name === undefined && this._distribution != null)) this.cancelSampleBatches();
    if (name === 'samples' || name === 'binEdges' || name === 'binClosure' || name === 'withTailBins' || name === 'bins' && this.samples != null) super.requestUpdate('preparedData', undefined);
    if (name === undefined || histogramDistributionKeys.has(name)) {
      this.distributionCache?.invalidate();
      invalidateHistogramBuckets(this);
      if (name !== undefined && this._distribution != null) super.requestUpdate('preparedData', undefined);
      if (name === 'distribution' && this._distribution == null) super.requestUpdate('preparedData', undefined);
    }
    super.requestUpdate(name, oldValue, options);
  }

  protected override teardownConnection(): void {
    this.cancelSampleBatches();
    this.#builtinRegistration = undefined;
    this.builtinUnavailable = false;
    this.#announcedBuiltinUnavailable = false;
    super.teardownConnection();
  }

  #normalizedConfig?: {
    source: LyraChartConfiguration;
    value: LyraChartConfiguration;
  };

  protected override normalizeEffectiveConfig(
    config: LyraChartConfiguration | undefined,
  ): LyraChartConfiguration | undefined {
    if (!config) return undefined;
    if (this.#normalizedConfig?.source === config) return this.#normalizedConfig.value;
    // Histogram owns its bar controller and derives every category/datum from `values`/`bins`.
    // Preserve advanced options/plugins while preventing raw fixed keys from turning it into a
    // different chart or silently replacing the derived distribution.
    const normalized = { ...config };
    delete normalized.type;
    delete normalized.data;
    this.#normalizedConfig = { source: config, value: normalized };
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
    const cut = histogramOptionsCut(this) ? this.localize('chartInputLimit') : '';
    if (this._distribution != null) {
      const summary = this.preparedSummary() ?? '';
      return summary && cut ? joinSentences([summary, cut], this.localize('chartSummarySeparator')) : summary;
    }
    if (publicCollectionTruncation(this, this.samples == null ? 'values' : 'samples')) return this.localize('histogramInputLimit');
    return cut || super.inputLimitMessage();
  }

  protected override chartContentChanged(changed: PropertyValues): boolean {
    return (
      super.chartContentChanged(changed) ||
      histogramContentKeys.some((name) => changed.has(name))
    );
  }

  // TypeScript disallows overriding LyraChart's fields with accessors in class syntax.
  static {
    const derived = {
      configurable: true,
      enumerable: true,
      set(_value: unknown) { /* Ignore base initialization, attribute updates and direct writes. */ },
    };
    Object.defineProperties(this.prototype, {
      labels: {
        ...derived,
        get(this: LyraHistogram): string[] {
          return (this.currentDistribution()?.labels as string[] | undefined) ??
            derivedHistogramSeries(this, this.#effectiveSeriesLabel()).labels;
        },
      },
      datasets: {
        ...derived,
        get(this: LyraHistogram): LyraChartSeries[] {
          return derivedHistogramSeries(this, this.#effectiveSeriesLabel()).datasets;
        },
      },
      type: { ...derived, get() { return 'bar'; } },
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-histogram': LyraHistogram;
  }
}
