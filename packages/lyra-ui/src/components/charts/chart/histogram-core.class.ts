import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { tag } from '../../../internal/prefix.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { prepareChartModel } from '../../../internal/chart-prepared-data.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';
import type {
  LyraChartAxes,
  LyraChartDatumActivateDetail,
  LyraChartFormatter,
  LyraChartLegendPosition,
  LyraChartScaleType,
  LyraChartValueFormatter,
} from './chart.class.js';
import type { LyraChartAnnotation, LyraChartSeries } from './chart-types.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import { KeyedLegendVisibility } from './chart-keyed-visibility.js';
import type { LyraChartLegendKey, LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import { bidiStyles } from './chart-bidi.js';
import { histogramStyles, styles } from './histogram.styles.js';
import { normalizeHistogramBinCount } from './histogram-bin.js';
import { binnedBuckets, invalidateHistogramBuckets, type LyraHistogramSample } from './histogram-buckets.js';
import {
  derivedHistogramSeries, histogramBinActivation, histogramBuiltinFormatters, histogramBuiltinSeries,
  histogramContentKeys, histogramDistributionKeys, histogramDistributionSummary, histogramLegendPlacement,
  histogramZoneColors, HistogramCategoryVisibility, HistogramSampleAppender, projectHistogramDistribution,
  renderHistogramPlot, type HistogramBuiltinFormatters, type HistogramBuiltinSeries,
  type HistogramDistributionProjection, type LyraHistogramBinLabelFormatter, type LyraHistogramZone,
} from './histogram-shared.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_histogramDistributionRange, LYRA_DEFAULT_histogramDistributionSummary, LYRA_DEFAULT_histogramFrequency, LYRA_DEFAULT_histogramInputLimit, LYRA_DEFAULT_liteChartBarLabel } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummarySeparator } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
export type { LyraHistogramBinLabelFormatter, LyraHistogramZone } from './histogram-shared.js';
export type { LyraHistogramSample } from './histogram-buckets.js';
export type { LyraHistogramDistribution } from '../../../utilities/data-preparation.js';

/** Events dispatched by `<lr-histogram-core>`; the lite-chart plot's other events bubble through. */
export interface LyraHistogramCoreEventMap {
  /** A bin was activated by pointer or keyboard; carries the exact numeric interval. */
  'lr-datum-activate': CustomEvent<LyraChartDatumActivateDetail<'bar' | 'point', number | null>>;
  /** Cancelable legend proposal. */
  'lr-legend-visibility-change-request': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  'lr-legend-visibility-change': CustomEvent<LyraChartLegendVisibilityChangeDetail>;
  /** A bar was activated by pointer or keyboard. */
  'lr-point-activate': CustomEvent<{ datasetIndex: number; index: number; label: string | undefined; value: number | null }>;
}

const legendPositions = new Set<unknown>(['left', 'top', 'right', 'bottom', 'center', 'chartArea', 'start', 'end', 'auto']);

function normalizeLegendPosition(value: unknown): LyraChartLegendPosition {
  if (legendPositions.has(value)) return value as LyraChartLegendPosition;
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as LyraChartLegendPosition : 'top';
}

/**
 * `<lr-histogram-core>` is the builtin-only variant of `<lr-histogram>`. It bins the same
 * numeric observations with the same rules and always renders through the peer-free
 * `<lr-lite-chart>` SVG plot, so its module graph never contains the Chart.js wrapper. Use it
 * when every histogram on a page sets `renderer="builtin"`.
 *
 * It accepts the histogram inputs (`values`, `bins`, `binEdges`, `binLabelFormatter`,
 * `samples`, `categoryColors`, `zones`, `distribution`, `seriesLabel`, `withoutLimitSummary`,
 * `roundedBars`) and the chart inputs the builtin plot honors on `<lr-histogram>`. It is not a
 * `LyraChart`: Chart.js options, plugins, zoom, raw configuration and `preparedData` are absent.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * `distribution` supplies exact pre-binned whole-source counts and takes precedence over values,
 * bins and samples. The plot and table contain only bins; the visible and accessible summary also
 * reports invalid and out-of-range counts. Bins must fit maxRecords; invalid or over-budget
 * inputs are visibly rejected, never sampled.
 *
 * Bars paint series one to six from the mirrored `--fill-color-N` hooks, falling back to
 * `--lr-chart-color-N`. Explicit `categoryColors` and `zones` take precedence.
 *
 * @customElement lr-histogram-core
 *
 * @event lr-datum-activate - A bin was activated; `detail` adds `binRange` and `upperInclusive`.
 * @event lr-point-activate - A bar was activated by pointer or keyboard.
 * @event lr-legend-visibility-change-request - Cancelable proposal before a legend toggle applies.
 * @event lr-legend-visibility-change - A legend toggle was applied.
 *
 * @slot data-table - Replaces the generated accessible data table.
 *
 * @csspart base - The wrapper around the plot and notices.
 * @csspart plot - The `<lr-lite-chart>` plot.
 * @csspart limit - The distribution summary or retained-samples notice.
 * @csspart error - The unavailable state for invalid or over-budget input.
 * @csspart data-table - The generated or supplied data table (forwarded from the plot).
 * @csspart data-table-toggle - The data table disclosure (forwarded from the plot).
 * @csspart description - The accessible summary (forwarded from the plot).
 * @csspart legend - The legend (forwarded from the plot).
 * @csspart legend-item - A legend toggle (forwarded from the plot).
 * @csspart legend-item-hidden - A legend toggle for a hidden series (forwarded from the plot).
 * @csspart legend-swatch - A legend color swatch (forwarded from the plot).
 * @csspart sync-crosshair - The synchronized category line (forwarded from the plot).
 *
 * @cssprop --fill-color-1 - Bar color of the first series; `--fill-color-2` to `--fill-color-6` color later series.
 * @status experimental
 * @since unreleased
 */
export class LyraHistogramCore extends LyraElement<LyraHistogramCoreEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    histogramDistributionRange: LYRA_DEFAULT_histogramDistributionRange,
    histogramDistributionSummary: LYRA_DEFAULT_histogramDistributionSummary,
    histogramFrequency: LYRA_DEFAULT_histogramFrequency,
    histogramInputLimit: LYRA_DEFAULT_histogramInputLimit,
    liteChartBarLabel: LYRA_DEFAULT_liteChartBarLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'binEdges', 'values', 'samples', 'zones', 'categoryColors',
    'annotations', 'hiddenDatasets', 'datasetKeys', 'hiddenDatasetKeys',
  ]);
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-datum-activate',
    'lr-legend-visibility-change-request', 'lr-legend-visibility-change',
  ]);

  // One extra entry preserves the distinction between a valid maximum and an over-budget domain.
  protected static readonly ownedCollectionLimits = Object.freeze({ binEdges: { entries: 1002 } });
  /** Samples arrive by appending, so an over-long assignment keeps its newest samples. */
  protected static readonly appendOrderedCollectionProperties = Object.freeze(['values', 'samples']);

  static override styles = [LyraElement.styles, specialistTokens, chartSurfaceStyles, styles, srOnly, bidiStyles, histogramStyles];

  /** Number of equal-width buckets, floored and clamped to 0-1,000 (default 10); a non-numeric value reads as 0. */
  @property({ converter: { fromAttribute: (value) => normalizeHistogramBinCount(value) } })
  bins = 10;
  /** Fixed boundaries for values or categorized samples. Supply 2–1,001 strictly increasing
   * finite numbers. Each bin includes its lower edge and the last bin also includes its upper
   * edge. Outliers are omitted; empty bins are retained. Invalid edges show an unavailable
   * state. Null uses automatic bins. An explicit distribution takes precedence. */
  @property({ attribute: false }) binEdges: readonly number[] | null = null;
  /** Optional display labels for automatic, fixed and prepared bins. Receives exact numeric
   * boundaries and the zero-based bin index; only the final upper edge is included. Unset,
   * throwing, non-string or over-budget results use locale-default labels. */
  @property({ attribute: false }) binLabelFormatter?: LyraHistogramBinLabelFormatter;
  /** Raw samples to bin: a bounded, clone-owned readonly snapshot. An array longer than 10,000
   *  keeps its newest 10,000 samples. */
  @property({ attribute: false }) values: readonly number[] = [];
  /** Draw bars with rounded top corners. */
  @property({ type: Boolean, attribute: 'rounded-bars' }) roundedBars = false;
  /** Categorized numeric observations. A supplied array replaces values and stacks one series per category. */
  @property({ attribute: false }) samples: readonly LyraHistogramSample[] | null = null;
  /** Ordered color thresholds applied to the lower edge of each ungrouped bin. */
  @property({ attribute: false }) zones: readonly LyraHistogramZone[] = [];
  /** CSS colors for categorized samples, keyed by exact category label. The first valid entry
   *  for a category wins. With a valid mapping, unlisted categories use a palette color keyed
   *  by label. An empty or invalid mapping keeps the palette order based on first appearance. */
  @property({ attribute: false }) categoryColors: readonly (readonly [category: string, color: string])[] = [];
  /** Visually hides the `limit` summary of a distribution or truncated input; it stays assistive-only. */
  @property({ type: Boolean, attribute: 'without-limit-summary', reflect: true }) withoutLimitSummary = false;
  /** Dataset label used for the legend, tooltip, table, and summary. */
  @property({ attribute: 'series-label' }) seriesLabel = '';

  /** Accessible chart label. A host `aria-label` still has highest precedence. */
  @property() label: string | null = null;
  /** Accessible chart description, which replaces the generated summary. */
  @property() description: string | null = null;
  /** Plot height as a CSS length. */
  @property() height = '280px';
  /** Category axis title. */
  @property({ attribute: 'x-label' }) xLabel: string | null = null;
  /** Frequency axis title. */
  @property({ attribute: 'y-label' }) yLabel: string | null = null;
  /** Let the frequency axis start above zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;
  /** Linear or logarithmic frequency axis. */
  @property({ attribute: 'scale-type' }) scaleType: LyraChartScaleType = 'linear';
  /** Maximum rendered records, 2–1,000. A distribution must fit every bin. */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;
  /** Hide the legend. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Hide the positioned tooltip; native titles and the table remain. */
  @property({ type: Boolean, attribute: 'without-tooltip', reflect: true }) withoutTooltip = false;
  /** Legend placement, including logical `start`/`end`. `auto` uses an end-side legend above
   * 480px and a bottom legend below it. */
  @property({ attribute: 'legend-position', converter: { fromAttribute: (value) => normalizeLegendPosition(value) } })
  legendPosition: LyraChartLegendPosition = 'top';
  /** Controlled hidden series indexes. Undefined shows every series; invalid indexes are ignored. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[] | undefined;
  /** Stable identities aligned with every series. A complete unique mapping enables keyed legend visibility. */
  @property({ attribute: false }) datasetKeys?: readonly LyraChartLegendKey[] | undefined;
  /** Hidden series identities when datasetKeys is active. Absent identities are retained across data replacement. */
  @property({ attribute: false }) hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  /** Show the generated data table visibly instead of assistive-only. */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;
  /** Let a reader reveal the data table. */
  @property({ type: Boolean, attribute: 'data-table-toggle' }) dataTableToggle = false;
  /** Synchronize the active category with other charts in the same group. */
  @property({ attribute: 'sync-group' }) syncGroup = '';
  /** Reference lines and bands. X-axis positions are zero-based bin indexes. */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];
  /** Cartesian axis visibility. */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  axes: LyraChartAxes = 'both';
  /** Cartesian grid visibility. */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  grid: LyraChartGrid = 'both';
  /** Formats frequencies on ticks, tooltips and table cells. */
  @property({ attribute: false }) valueFormatter?: LyraChartValueFormatter | undefined;
  /** Context-aware formatter forwarded to the plot. */
  @property({ attribute: false }) formatter?: LyraChartFormatter;

  /** Exact bounded distribution, normally from prepareLyraHistogram. Property-only; null keeps
   * the raw rolling-window route. At most 1,000 bins; maxRecords must admit every bin. A bounded
   * own-data snapshot is taken on assignment or explicit requestUpdate(); accessors are rejected.
   * Raw append calls are inactive while supplied, and assignment cancels any unfinished append. */
  @property({ attribute: false })
  get distribution(): LyraHistogramDistribution | null { return this._distribution; }
  set distribution(value: LyraHistogramDistribution | null) {
    const old = this._distribution;
    this._distribution = value;
    this.requestUpdate('distribution', old);
  }
  private _distribution: LyraHistogramDistribution | null = null;

  /** Bin labels derived from the inputs. Read-only; writes are ignored. */
  get labels(): readonly string[] {
    return this.distributionProjection()?.labels ?? derivedHistogramSeries(this, this.effectiveSeriesLabel()).labels;
  }
  set labels(_value: readonly string[]) { /* derived from histogram inputs */ }

  /** Series derived from the inputs. Read-only; writes are ignored. */
  get datasets(): readonly LyraChartSeries[] {
    return derivedHistogramSeries(this, this.effectiveSeriesLabel()).datasets;
  }
  set datasets(_value: readonly LyraChartSeries[]) { /* derived from histogram inputs */ }

  @state() private autoLegendPosition: 'right' | 'bottom' = 'right';
  private resizeObserver?: ResizeObserver;
  private readonly detached = new DeferredTeardown(() => this.teardownConnection());
  private readonly sampleAppender = new HistogramSampleAppender(this, values => { this.values = values; });
  private readonly categoryVisibility = new HistogramCategoryVisibility(this);
  private readonly visibilityByKey = new KeyedLegendVisibility();
  private hiddenSnapshot?: { source: unknown; value: readonly number[] | undefined };
  private builtinCache?: HistogramBuiltinSeries;
  private builtinValueFormatters?: HistogramBuiltinFormatters;
  private distributionDirty = true;
  private distributionLocale?: string;
  private distributionLabel?: string;
  private projected?: HistogramDistributionProjection;
  private admitted?: { projection: HistogramDistributionProjection; limit: number; valid: boolean };

  /**
   * Appends raw finite samples to `values`, keeping a rolling window of the newest `maxSamples`
   * samples (at most 10,000, also the default). Invalid-heavy batches finish in bounded
   * asynchronous chunks, in call order; assigning values or disconnecting cancels unfinished
   * appends. Queued arrays remain caller-owned and must stay unchanged until applied.
   */
  appendSamples(values: readonly (number | null)[], maxSamples: number = 0): void {
    this.sampleAppender.append(values, maxSamples);
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: Parameters<LyraElement['requestUpdate']>[2]): void {
    // Lit's constructor requests updates before class fields initialize.
    if ((name === 'values' && !this.sampleAppender?.committing) || name === 'distribution' || name === 'samples' ||
      (name === undefined && this._distribution != null)) this.sampleAppender?.cancel();
    if (name === undefined || histogramDistributionKeys.has(name)) {
      this.distributionDirty = true;
      invalidateHistogramBuckets(this);
    }
    super.requestUpdate(name, oldValue, options);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.detached.cancel()) return;
    const ResizeObserverCtor = this.ownerDocument?.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      this.resizeObserver = new ResizeObserverCtor(() => this.updateAutoLegendPosition());
      this.resizeObserver.observe(this);
    }
    this.updateAutoLegendPosition();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.detached.schedule();
  }

  private teardownConnection(): void {
    this.sampleAppender.cancel();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  private updateAutoLegendPosition(): void {
    const width = this.getBoundingClientRect().width || this.clientWidth;
    this.autoLegendPosition = width > 0 && width < 480 ? 'bottom' : 'right';
  }

  private effectiveSeriesLabel(): string {
    return this.seriesLabel || this.localize('histogramFrequency');
  }

  private distributionProjection(): HistogramDistributionProjection | undefined {
    if (this.distributionDirty) {
      this.distributionDirty = false;
      this.projected = undefined;
      if (this._distribution != null) {
        try {
          this.projected = projectHistogramDistribution(this._distribution, this.effectiveLocale,
            this.effectiveSeriesLabel(), this.binLabelFormatter);
        } catch { /* Rendered as the localized unavailable state. */ }
      }
    }
    return this._distribution == null ? undefined : this.projected;
  }

  /** Mirrors the prepared-input admission of `<lr-histogram>`: invalid inputs fail visibly. */
  private inputUnavailable(): boolean {
    if (this._distribution == null) {
      if (this.binEdges != null && !binnedBuckets(this).length) return true;
      return this.samples != null && !!derivedHistogramSeries(this, this.effectiveSeriesLabel()).overflow;
    }
    const projection = this.distributionProjection();
    if (!projection) return true;
    const limit = normalizeChartRecordLimit(this.maxRecords);
    if (this.admitted?.projection !== projection || this.admitted.limit !== limit) {
      let valid = true;
      try { prepareChartModel(projection.projection, 'bar', limit); } catch { valid = false; }
      this.admitted = { projection, limit, valid };
    }
    return !this.admitted.valid;
  }

  private keyedDatasets() {
    if (this.datasetKeys === undefined) return undefined;
    return this.visibilityByKey.resolve(this.datasetKeys, this.hiddenDatasetKeys, this.datasets.length);
  }

  private canonicalHiddenDatasets(): readonly number[] | undefined {
    const keyed = this.keyedDatasets();
    if (keyed) return keyed.indexes;
    const source = this.hiddenDatasets;
    if (this.hiddenSnapshot && Object.is(this.hiddenSnapshot.source, source)) return this.hiddenSnapshot.value;
    const value = source === undefined ? undefined : Object.freeze(
      Array.isArray(source) ? source.filter((index): index is number => typeof index === 'number' && Number.isInteger(index)) : [],
    );
    this.hiddenSnapshot = { source, value };
    return value;
  }

  private visibilityProposal(detail: LyraChartLegendVisibilityChangeDetail): LyraChartLegendVisibilityChangeDetail {
    const keyed = this.keyedDatasets()?.toggle(detail.datasetIndex, detail.visible);
    return keyed ? { ...detail, datasetKey: keyed.key, hiddenDatasetKeys: keyed.hidden } : detail;
  }

  private limitSummary(): string {
    const projection = this.distributionProjection();
    if (this._distribution != null) {
      if (!projection) return '';
      const locale = this.effectiveLocale;
      return histogramDistributionSummary(projection.snapshot, locale, getNumberFormat(locale), {
        summary: values => this.localize('histogramDistributionSummary', undefined, values),
        range: values => this.localize('histogramDistributionRange', undefined, values),
        separator: () => this.localize('chartSummarySeparator'),
      });
    }
    return publicCollectionTruncation(this, this.samples == null ? 'values' : 'samples') ? this.localize('histogramInputLimit') : '';
  }

  protected override willUpdate(changed: PropertyValues): void {
    const locale = this.effectiveLocale;
    const label = this.effectiveSeriesLabel();
    if (locale !== this.distributionLocale || label !== this.distributionLabel) {
      this.distributionLocale = locale; this.distributionLabel = label;
      this.distributionDirty = true;
    }
    this.categoryVisibility.reconcile(changed, histogramContentKeys);
    super.willUpdate(changed);
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    await this.renderRoot?.querySelector<LyraLiteChart>(tag('lite-chart'))?.updateComplete;
    return complete;
  }

  override render(): TemplateResult {
    if (this.inputUnavailable()) return html`<div part="base"><div part="error">${this.localize('chartPreparedUnavailable')}</div></div>`;
    const datasets = this.datasets;
    this.builtinCache = histogramBuiltinSeries(this.builtinCache, datasets, histogramZoneColors(this, false));
    this.builtinValueFormatters = histogramBuiltinFormatters(this.builtinValueFormatters, this.valueFormatter,
      (label, value, index) => this.localize('liteChartBarLabel', undefined, {
        label, series: this.datasets[index]?.label ?? '', value,
      }));
    const summary = this.limitSummary();
    return html`<div part="base">${renderHistogramPlot({
      host: this,
      syncGroup: this.syncGroup, withoutTooltip: this.withoutTooltip,
      annotations: this.annotations, axes: this.axes, grid: this.grid, formats: this.builtinValueFormatters,
      labels: this.labels, series: this.builtinCache.series, label: hostAriaLabel(this) ?? this.label,
      locale: this.effectiveLocale, strings: this.strings, height: this.height,
      description: this.description, formatter: this.formatter, roundedBars: this.roundedBars,
      withoutZeroBaseline: this.withoutZeroBaseline, scaleType: this.scaleType,
      maxRecords: this.maxRecords, stacked: this._distribution == null && Array.isArray(this.samples), withLegend: !this.withoutLegend,
      placement: histogramLegendPlacement(normalizeLegendPosition(this.legendPosition), this.autoLegendPosition, this.effectiveDirection === 'rtl'),
      hiddenDatasets: this.canonicalHiddenDatasets(),
      withDataTable: this.withDataTable, dataTableToggle: this.dataTableToggle,
      xLabel: this.xLabel, yLabel: this.yLabel,
      onLegendRequest: this.onLegendRequest, onLegendChange: this.onLegendChange, onDatum: this.onDatum,
    })}${summary
      ? html`<p part="limit" class=${this.withoutLimitSummary ? 'sr-only' : ''}>${summary}</p>` : ''}</div>`;
  }

  private readonly onLegendRequest = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    event.stopPropagation();
    const previous = this.hiddenDatasets;
    const datasets = this.datasets;
    const keys = this.datasetKeys;
    const hiddenKeys = this.hiddenDatasetKeys;
    const detail = this.visibilityProposal(event.detail);
    const proposal = this.emit('lr-legend-visibility-change-request', detail, { cancelable: true });
    if (proposal.defaultPrevented || this.hiddenDatasets !== previous || this.datasets !== datasets ||
        this.datasetKeys !== keys || this.hiddenDatasetKeys !== hiddenKeys || !this.isConnected) event.preventDefault();
  };

  private readonly onLegendChange = (event: CustomEvent<LyraChartLegendVisibilityChangeDetail>): void => {
    const detail = this.visibilityProposal(event.detail);
    if (detail.hiddenDatasetKeys !== undefined) {
      this.hiddenDatasetKeys = detail.hiddenDatasetKeys;
      event.stopPropagation();
      this.emit('lr-legend-visibility-change', detail);
    } else {
      this.categoryVisibility.commit(detail.hiddenDatasets, hidden => { this.hiddenDatasets = hidden; });
    }
  };

  private readonly onDatum = (event: CustomEvent<LyraChartDatumActivateDetail<'bar' | 'point', number | null>>): void => {
    event.stopPropagation();
    const interval = histogramBinActivation(this, event.detail.index);
    if (interval) this.emit('lr-datum-activate', { ...event.detail, ...interval });
  };
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-histogram-core': LyraHistogramCore;
  }
}
