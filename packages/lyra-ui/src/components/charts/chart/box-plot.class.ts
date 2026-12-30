export type {} from '../../overlays/skeleton/skeleton.class.js';
import { declaredDefaultConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { OwnedIntersectionObserver } from '../../../internal/owned-observer.js';
import { positionIndex } from '../../../internal/keyed-index.js';
import { collectionSupport, publicCollectionTruncation, snapshotPublicCollection, warnRejectedEntries } from '../../../internal/collection-snapshot.js';
import { boundChartSeriesValues } from './chart-series-bounds.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { ChartSnapshotController, renderChartPng, type LyraChartSnapshotOptions } from './chart-snapshot.js';
export type { LyraChartSnapshotOptions } from './chart-snapshot.js';
import { createCanvasChart, createReducedMotionWatch, disposeChart, guardCanvasRenderer, hostWindow, syncChartHeight } from './chart-surface-shared.js';
import { loadChartJs, type ChartJsModule } from './chart-core-loader.js';
import { loadBoxPlotPlugin, type BoxPlotModule } from './box-plot-loader.js';
export { loadBoxPlotAndRegister } from './box-plot-loader.js';
export type { ChartJsModule } from './chart-core-loader.js';
import { onAnnotationPluginRegistered } from './chart-annotation-registration.js';
import { styles } from './box-plot.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import { formatPlainList, getNumberFormat } from '../../../internal/intl-cache.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterCell, callerFormatterText } from '../../../internal/caller-format.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { showChartActiveDatum } from './chart-active-datum.js';
import {
  FALLBACK_TOOLTIP_BG,
  type ChartThemeColors as ThemeColors,
} from './chart-colors.js';
import { ChartTokenCache } from './chart-token-cache.js';
import { projectChartStrings } from './chart-input-projection.js';
import { chartDataTableVisible, hasSlottedChartDataTable, chartSeriesRows } from './chart-data-table.js';
import { renderChartDataTableToggle, renderChartDataTruncation } from '../../../internal/chart-data-table.js';
import {
  createForcedColorPattern,
  forcedColorEncoding,
  forcedColorsActive,
  type ForcedColorEncodingName,
} from './chart-forced-colors.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import {
  legendVisibilityDetail,
  proposeLegendToggle,
  normalizeHiddenDatasets,
  type LyraChartLegendVisibilityChangeDetail,
} from './chart-legend-visibility.js';
import { sampleChartTableIndexes } from './chart-table-sampling.js';
import {
  canvasSentence,
  isolateCanvasLabel,
  isolateScaleTickLabels,
  tooltipIsolationHook,
  type ChartTextDirection,
  bidiStyles,
  isolateHtml,
} from './chart-bidi.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import type {
  LyraChartValueFormatter,
  LyraChartValueFormatterContext,
  LyraChartDatumActivateDetail,
  LyraChartFormatSurface,
  LyraChartFormatter,
  LyraChartFormatterContext,
  LyraChartStatistic,
} from './chart.class.js';
import {
  chartChromeLegendPlacement,
  normalizeChartChromeLegendPosition,
  type LyraChartChromeLegendPosition,
} from './chart-chrome.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { chartKeyboardStep } from './chart-spatial-model.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_boxPlot, LYRA_DEFAULT_boxPlotData, LYRA_DEFAULT_boxPlotMax, LYRA_DEFAULT_boxPlotMedian, LYRA_DEFAULT_boxPlotMin, LYRA_DEFAULT_boxPlotMissingLibrary, LYRA_DEFAULT_boxPlotQ1, LYRA_DEFAULT_boxPlotQ3, LYRA_DEFAULT_boxPlotSeriesSummary, LYRA_DEFAULT_boxPlotSummaryEmpty, LYRA_DEFAULT_boxPlotSummaryWithData, LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointLabel, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_chartSeriesNoData, LYRA_DEFAULT_liteChartMarkSummary } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const boxContentKeys = ['labels', 'datasets', 'hiddenDatasets', 'withLegend', 'legendPosition', 'height', 'xLabel', 'yLabel', 'withoutZeroBaseline', 'valueFormatter', 'formatter', 'locale', 'strings', 'loading', 'loadFailed'];
const boxTableKeys = new Set<PropertyKey>(['datasets', 'labels', 'formatter', 'valueFormatter', 'locale', 'strings',
      'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride', 'loadFailed', LYRA_CONTEXT_UPDATE]);
const boxActivationKeys = new Set<PropertyKey>(['datasets', 'labels', 'hiddenDatasets']);



export interface LyraBoxPlotSummary {
  readonly min: number;
  readonly q1: number;
  readonly median: number;
  readonly q3: number;
  readonly max: number;
}
export interface LyraBoxPlotSeries {
  readonly label: string;
  readonly data: readonly LyraBoxPlotSummary[];
  readonly color?: string;
}

type LyraChartFormatterMetadata = Omit<LyraChartFormatterContext, 'surface' | 'value'>;

type BrowserWindow = Window & typeof globalThis;

interface BoxPlotChartConfiguration {
  type: string;
  data: {
    labels: string[];
    datasets: Array<Record<string, unknown>>;
  };
  options: Record<string, unknown>;
}

interface BoxPlotChartRuntime {
  data: BoxPlotChartConfiguration['data'];
  options: Record<string, unknown>;
  destroy(): void;
  update(mode?: string): void;
  getDatasetMeta?(index: number): { hidden: boolean | null };
  getElementsAtEventForMode?(
    event: Event,
    mode: string,
    options: { intersect: boolean },
    useFinalPosition: boolean,
  ): Array<{ datasetIndex: number; index: number }>;
  isDatasetVisible(index: number): boolean;
  setDatasetVisibility(index: number, visible: boolean): void;
}

/** One addressable box: a series/category pair plus the five-number summary it renders. */
interface BoxDatum {
  datasetIndex: number;
  index: number;
  label: string | undefined;
  value: LyraBoxPlotSummary | null;
}

export interface LyraBoxPlotEventMap {
  /** Canonical name for the legend-visibility veto point. */
  'lr-legend-visibility-change-request': CustomEvent<LyraEventDetailSnapshot<LyraChartLegendVisibilityChangeDetail>>;
  'lr-legend-visibility-change': CustomEvent<LyraEventDetailSnapshot<LyraChartLegendVisibilityChangeDetail>>;
  /** A box was activated by pointer or keyboard. */
  'lr-datum-activate': CustomEvent<
    LyraChartDatumActivateDetail<'box', LyraBoxPlotSummary | null>
  >;
}

/**
 * A fresh five-number summary for an event detail. Never the caller's own object: the box-plot peer
 * annotates the point objects it is handed in place (it writes `whiskerMin`/`whiskerMax` onto
 * them), so emitting the original would leak the peer's internal bookkeeping into a public event
 * and hand consumers a reference the chart is still writing to.
 */
function summaryOf(point: LyraBoxPlotSummary): LyraBoxPlotSummary {
  return {
    min: point.min,
    q1: point.q1,
    median: point.median,
    q3: point.q3,
    max: point.max,
  };
}

/**
 * `<lr-box-plot>` — a box-and-whisker chart from precomputed five-number
 * summaries (no raw sample data is shipped to the browser). Beyond Web
 * Awesome's chart set — useful for summarizing distributions.
 * With IntersectionObserver available, canvas construction waits for the first delivered
 * visibility decision; without it, drawing starts as soon as the peers and canvas are ready.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-box-plot
 * @csspart base - The chart wrapper.
 * @csspart plot - The fixed-height canvas region.
 * @csspart canvas - The box-plot canvas. A keyboard-navigable surface: Arrow keys/Home/End walk
 *   the individual boxes and Enter/Space activates the current one, mirroring `<lr-chart>`.
 * @csspart legend - The wrapping DOM legend rendered when `withLegend` is set.
 * @csspart legend-item - A keyboard-operable series visibility toggle.
 * @csspart legend-item-hidden - Added to a `legend-item` while its box series is hidden.
 * @csspart legend-swatch - The resolved series-color swatch in a legend item.
 * @csspart description - The accessible box-plot summary.
 * @csspart data-table - The optional generated or slotted data table.
 * @csspart data-table-toggle - The disclosure button rendered by `dataTableToggle`.
 * @cssprop [--lr-box-plot-data-table-toggle-border-color=var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border))] - Resting border color of the data-table toggle.
 * @cssprop [--lr-box-plot-data-table-toggle-bg=var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface))] - Resting background of the data-table toggle.
 * @cssprop [--lr-box-plot-data-table-toggle-color=var(--lr-chart-data-table-toggle-color, var(--lr-color-text))] - Resting text color of the data-table toggle.
 * @cssprop [--lr-box-plot-data-table-toggle-inline-size=var(--lr-chart-data-table-toggle-inline-size, auto)] - Inline size of the data-table toggle.
 * @cssprop [--lr-box-plot-data-table-toggle-justify=var(--lr-chart-data-table-toggle-justify, auto)] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-box-plot-data-table-toggle-hover-bg=var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))] -
 *   Hover background of the `dataTableToggle` disclosure button; falls back to the chart family's
 *   shared token.
 * @cssprop --lr-box-plot-data-table-toggle-active-bg - Pressed background of the `dataTableToggle`
 *   disclosure button; defaults to the chart family's shared `--lr-chart-data-table-toggle-active-bg`,
 *   then a mix of the hover background with the shared active mix partner.
 * @cssprop [--lr-chart-data-table-toggle-border-color=var(--lr-color-border)] - Shared chart-family fallback for the resting border color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-bg=var(--lr-color-surface)] - Shared chart-family fallback for the resting background of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-color=var(--lr-color-text)] - Shared chart-family fallback for the resting text color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-inline-size=auto] - Shared chart-family fallback for the inline size of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-justify=auto] - Shared chart-family fallback for the grid inline alignment of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-hover-bg=var(--lr-color-brand-quiet)] - Shared chart-family fallback for the hover background of the data-table toggle.
 * @cssprop --lr-chart-data-table-toggle-active-bg - Shared chart-family fallback for the pressed background of the data-table toggle.
 * @cssprop [--lr-box-plot-border-width=var(--lr-border-width-thin)] - Canvas box-outline stroke
 *   width, in pixels. Same override mechanism as `<lr-chart>`'s `--border-width`.
 * @cssprop [--lr-box-plot-item-radius=0] - Radius, in pixels, of the individual raw-sample dots
 *   drawn alongside each box; `0` (the default) disables them.
 * @cssprop [--lr-box-plot-border-color-1=var(--lr-color-chart-1)] - First series box-outline color.
 * @cssprop [--lr-box-plot-border-color-2=var(--lr-color-chart-2)] - Second series box-outline color.
 * @cssprop [--lr-box-plot-border-color-3=var(--lr-color-chart-3)] - Third series box-outline color.
 * @cssprop [--lr-box-plot-border-color-4=var(--lr-color-chart-4)] - Fourth series box-outline color.
 * @cssprop [--lr-box-plot-border-color-5=var(--lr-color-chart-5)] - Fifth series box-outline color.
 * @cssprop [--lr-box-plot-border-color-6=var(--lr-color-chart-6)] - Sixth series box-outline color.
 * @cssprop [--lr-box-plot-border-color-7=var(--lr-color-chart-7)] - Seventh series box-outline color.
 * @cssprop [--lr-box-plot-border-color-8=var(--lr-color-chart-8)] - Eighth series box-outline color.
 * @cssprop [--lr-box-plot-fill-color-1=var(--lr-color-chart-1)] - First series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-2=var(--lr-color-chart-2)] - Second series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-3=var(--lr-color-chart-3)] - Third series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-4=var(--lr-color-chart-4)] - Fourth series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-5=var(--lr-color-chart-5)] - Fifth series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-6=var(--lr-color-chart-6)] - Sixth series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-7=var(--lr-color-chart-7)] - Seventh series box-fill and
 *   legend-swatch color.
 * @cssprop [--lr-box-plot-fill-color-8=var(--lr-color-chart-8)] - Eighth series box-fill and
 *   legend-swatch color.
 * @csspart error - Static visible error shown instead of the canvas when the optional box-plot
 *   peer fails to load or the canvas context is unavailable. Canvas failure keeps the data table
 *   visible and retries on data updates or `refreshTheme()`; its transition is announced through
 *   a shared light-DOM alert.
 * @csspart data-truncation - Explanation shown when `datasets` or `labels` were cut at an input limit, and when the generated accessible alternative samples
 *   more than 1,000 records.
 * @event lr-legend-visibility-change-request - Cancelable proposed DOM legend visibility change.
 *   This request is the sole veto point for the gesture.
 * @event lr-legend-visibility-change - Committed DOM legend visibility change.
 * @event lr-datum-activate - Fired when pointer input lands on a box, or when Enter/Space
 *   activates the keyboard-current box. `detail: { kind: 'box', datasetIndex: number, index: number, label:
 *   string | undefined, value: LyraBoxPlotSummary | null }`, where `value` is that box's complete
 *   five-number summary. Mirrors `<lr-chart>`/`<lr-lite-chart>`'s event of the same name.
 * @slot data-table - An optional consumer-provided complete/paginated accessible table alternative.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - Consumer-owned chart height. The `height`
 *   property supplies only a private fallback, so this public token always wins when set.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Canvas grid-line color.
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Canvas tick and axis-title color.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-xs)] - Canvas axis tick-label font size.
 *   Same token name and default as `lr-chart`'s equivalent, so theming either retunes both;
 *   `--lr-font-size-xs` (12px at the standard root) matches Chart.js's OWN built-in tick font
 *   size.
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - DOM legend label color.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Canvas tooltip background.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Canvas tooltip title, body and footer color.
 * @cssprop [--lr-chart-legend-side-max=var(--lr-size-15rem)] - Maximum side-legend track size.
 * @cssprop [--lr-chart-legend-gap=var(--lr-space-xs)] - Gap between DOM legend items.
 * @cssprop [--lr-chart-legend-padding=var(--lr-space-xs)] - Block padding of the DOM legend.
 * @cssprop [--lr-chart-legend-font-size=1em] - DOM legend label font size.
 * @cssprop [--lr-chart-legend-item-min-height=var(--lr-icon-button-size)] - Minimum block size
 *   of a legend visibility button. Lowering it below the shared hit-area floor trades pointer
 *   target size for density.
 * @cssprop [--lr-chart-legend-item-padding=var(--lr-space-2xs)] - Padding of a legend visibility button.
 * @cssprop [--lr-chart-legend-swatch-size=var(--lr-space-s)] - Legend swatch inline and block size.
 * @cssprop [--lr-chart-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch corner radius.
 * @cssprop [--lr-chart-legend-justify=normal] - `justify-content` of the legend row, for example
 *   `center` or `flex-end`.
 * @cssprop [--lr-chart-legend-item-line-height=inherit] - Line height of each legend item.
 * @cssprop [--lr-chart-legend-item-hover-bg=var(--lr-color-brand-quiet)] - Legend-item hover background.
 * @cssprop --lr-chart-legend-item-active-bg - Legend-item pressed background.
 * @cssprop [--lr-chart-canvas-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Width of the
 *   `[part='canvas']` hover-state outline.
 * @cssprop [--lr-chart-canvas-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))] - Color of the
 *   `[part='canvas']` hover-state outline. Same token and default as `<lr-chart>`.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Tile size of the texture painted on
 *   `[part='legend-swatch']` while `forced-colors: active` matches, where the eight-color series
 *   ramp collapses onto a repeating system-color cycle and the stripe/crosshatch pattern becomes
 *   the only channel keeping series apart. Declared on the swatch part rather than the host; the
 *   stripe width within a tile stays `--lr-border-width-thin`, so a larger step spaces the stripes
 *   further apart. Shared verbatim with `<lr-chart>` and `<lr-lite-chart>`.
 * @status stable
 * @since 4.0.0
 */
export class LyraBoxPlot extends LyraElement<LyraBoxPlotEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    boxPlot: LYRA_DEFAULT_boxPlot,
    boxPlotData: LYRA_DEFAULT_boxPlotData,
    boxPlotMax: LYRA_DEFAULT_boxPlotMax,
    boxPlotMedian: LYRA_DEFAULT_boxPlotMedian,
    boxPlotMin: LYRA_DEFAULT_boxPlotMin,
    boxPlotMissingLibrary: LYRA_DEFAULT_boxPlotMissingLibrary,
    boxPlotQ1: LYRA_DEFAULT_boxPlotQ1,
    boxPlotQ3: LYRA_DEFAULT_boxPlotQ3,
    boxPlotSeriesSummary: LYRA_DEFAULT_boxPlotSeriesSummary,
    boxPlotSummaryEmpty: LYRA_DEFAULT_boxPlotSummaryEmpty,
    boxPlotSummaryWithData: LYRA_DEFAULT_boxPlotSummaryWithData,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartDataSampled: LYRA_DEFAULT_chartDataSampled,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartPlotSampled: LYRA_DEFAULT_chartPlotSampled,
    chartPointLabel: LYRA_DEFAULT_chartPointLabel,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSeriesLabel: LYRA_DEFAULT_chartSeriesLabel,
    chartSeriesNoData: LYRA_DEFAULT_chartSeriesNoData,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    liteChartMarkSummary: LYRA_DEFAULT_liteChartMarkSummary,
    loading: LYRA_DEFAULT_loading,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  // `datasets` snapshots in its own setter, after trimming any series past the shared bound.
  protected static override readonly ownedCollectionProperties = Object.freeze([
    'labels',
    'hiddenDatasets',
  ]);

  static override styles = [LyraElement.styles, chartTokens, chartSurfaceStyles, styles, srOnly, bidiStyles];

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-datum-activate',
    'lr-legend-visibility-change-request',
    'lr-legend-visibility-change',
  ]);

  constructor() {
    super();
    new ThemeWatcher(this, () => {
      if (this.chart && this.canvasTokens.hasThemeChanged()) this.refreshTheme();
    });
  }

  /** Canvas colors and lengths resolved since the last theme notification. */
  private readonly canvasTokens = new ChartTokenCache(this);
  #appliedLegendVisibility?: { chart: BoxPlotChartRuntime; hidden: readonly number[] | undefined };

  /** Category labels for the x axis, aligned by index with each series' summaries. Property-only; assign a new array after changes. */
  @property({ attribute: false }) labels: readonly string[] = [];
  #labelMemo?: { source: unknown; value: readonly string[] };
  /** `labels` as text; a missing or unreadable list has none. */
  get #labelTexts(): readonly string[] {
    if (!this.#labelMemo || this.#labelMemo.source !== this.labels) {
      this.#labelMemo = { source: this.labels, value: projectChartStrings(this.labels) ?? [] };
    }
    return this.#labelMemo.value;
  }
  #datasets: readonly LyraBoxPlotSeries[] = Object.freeze([]);
  #datasetsSource: unknown = this.#datasets;
  #datasetsCut = false;
  /**
   * Series with an array `data` payload. Malformed entries are dropped without hiding siblings.
   * A bounded, clone-owned readonly snapshot: each series keeps at most its first
   * 7,500 ÷ (number of series) boxes rather than being dropped.
   */
  @property({ attribute: false })
  get datasets(): readonly LyraBoxPlotSeries[] {
    return this.#datasets;
  }
  set datasets(value: readonly LyraBoxPlotSeries[]) {
    if (Object.is(value, this.#datasetsSource) || Object.is(value, this.#datasets)) return;
    const previous = this.#datasets;
    this.#datasetsSource = value;
    // Each five-number box costs six snapshot nodes.
    const bounded = boundChartSeriesValues(value, 6);
    this.#datasetsCut = bounded !== undefined;
    this.#datasets = chartSeriesRows(snapshotPublicCollection(
      bounded ?? value,
      this.ownerDocument?.defaultView,
      {
        onResult: ({ truncated }) => { this.#datasetsCut ||= truncated; },
        onReject: bounded ? undefined : (report) => warnRejectedEntries(this, 'datasets', report),
      },
    ));
    this.requestUpdate('datasets', previous);
  }
  /** Complete controlled legend visibility state. `undefined` keeps the default all-visible state. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[] | undefined;
  /**
   * Deliberately opt-in (default `false`), unlike `lr-chart`'s negative-polarity
   * `withoutLegend` (legend shown by default): a box plot's single/few-series comparison usage is
   * more often legend-redundant (category labels already identify each box) than `lr-chart`'s
   * typical multi-dataset case.
   */
  @property({ type: Boolean, attribute: 'with-legend', reflect: true }) withLegend = false;

  /** Logical placement for the optional DOM legend. Deliberately `'bottom'`, unlike `lr-chart`'s
   *  `'top'` default -- shared with `lr-lite-chart` via `chart-chrome.ts`'s
   *  `normalizeChartChromeLegendPosition()` default. */
  @property({
    attribute: 'legend-position',
    converter: { fromAttribute: normalizeChartChromeLegendPosition },
  })
  legendPosition: LyraChartChromeLegendPosition = 'bottom';
  /** A CSS `height` for the chart surface (default `280px`); the public `--lr-chart-height` token takes precedence. */
  @property({ converter: declaredDefaultConverter('280px') }) height = '280px';
  /** Category (x) axis title, mirroring `yLabel`. Unset (the default) renders no title. */
  @property({ attribute: 'x-label', converter: declaredDefaultConverter('') }) xLabel = '';
  /** Value (y) axis title. Empty (the default) renders no title. */
  @property({ attribute: 'y-label', converter: declaredDefaultConverter('') }) yLabel = '';
  /** Lets the value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;

  /** Accessible chart name. A host `aria-label` wins. */
  @property() label: string | null = null;
  /** Accessible chart description. A generated five-number summary is used when unset. */
  @property() description: string | null = null;
  /** Makes the generated data table visible; it remains screen-reader available when false. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;

  /**
   * Render a disclosure button above the accessible data table so a sighted reader can reveal the
   * numbers behind the plot on demand. `withDataTable` alone is all-or-nothing -- the table is
   * either permanently screen-reader-only or permanently visible -- which left a consumer wrapping
   * a duplicated table in their own `<details>`.
   *
   * With this set, `withDataTable` becomes the disclosure's *initial* state rather than its whole
   * behavior. The table stays in the DOM in both states, so assistive technology never loses it.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;

  /**
   * Live disclosure state. Null until the reader actually toggles, so an untouched control keeps
   * following `withDataTable` (including a later change to it) instead of freezing a seeded copy.
   */
  @state() private dataTableExpandedOverride: boolean | null = null;

  readonly #dataTableId = nextId('box-plot-data-table');

  /** Whether the data table is currently visible. Identical to `withDataTable` whenever
   *  `dataTableToggle` is off. */
  get #dataTableVisible(): boolean {
    return this.loadFailed || this.canvasUnavailable || chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.#dataTableVisible;
  }
  /** Formats numeric axes, tooltips (each of the five statistics), generated table cells,
   *  summaries, and CSV export. */
  @property({ attribute: false }) valueFormatter?: LyraChartValueFormatter;
  /** Unified context-object formatter shared with the other chart surfaces. The tooltip lists all
   *  five statistics, each formatted with its own `statistic`. */
  @property({ attribute: false }) formatter?: LyraChartFormatter | undefined;

  /**
   * True until the lazy-loaded `chart.js` + `@sgratzl/chartjs-chart-boxplot`
   * peer dependencies have settled (success or failure) — mirrors
   * `LyraChart`'s `loading` state.
   */
  @state() private loading = true;
  @state() private loadFailed = false;
  private canvasUnavailable = false;
  #needsSurfaceSync = false;

  @state() private visible = true;
  /** Position of the keyboard cursor within `boxDatums()`; clamped on every read, never persisted. */
  private keyboardDatumIndex = 0;
  @state() private keyboardDatumAnnouncement = '';
  readonly #intersectionObserver = new OwnedIntersectionObserver(this, (entries) => {
    const wasVisible = this.visible;
    this.visible = entries.at(-1)?.isIntersecting ?? true;
    if (this.visible && !wasVisible) this.drawIfVisible();
  });
  private readonly reducedMotionWatch = createReducedMotionWatch(this, () => this.drawIfVisible());

  @query('canvas') private canvasEl?: HTMLCanvasElement;
  private chart?: BoxPlotChartRuntime;
  #drawnSample?: ReturnType<LyraBoxPlot['dataTableSample']>;
  #stopAnnotationRegistrationWatch?: () => void;
  private chartJsModule?: ChartJsModule;
  #loadGeneration = 0;
  private rendererReady?: Promise<void>;
  #descriptionId = nextId('box-plot-description');
  #lastDrawnDirection?: 'ltr' | 'rtl';
  #lastDrawnLocale?: string;
  private readonly announcements = new AnnouncementSinkController(this);
  #lastDataTruncationAnnouncement = '';
  /** Gates the sampling notice so an initially supplied large dataset is described, not announced. */
  #isMounting = true;

  override connectedCallback(): void {
    super.connectedCallback();
    // A same-task DOM move keeps the drawn chart and its observers.
    if (this.detached.cancel()) return;
    if (this.#needsSurfaceSync) {
      this.#needsSurfaceSync = false;
      this.requestUpdate();
    }
    this.#stopAnnotationRegistrationWatch?.();
    this.#stopAnnotationRegistrationWatch = onAnnotationPluginRegistered(() =>
      this.#rebuildAfterAnnotationRegistration()
    );
    this.visible = !this.ownerWindow?.IntersectionObserver;
    this.reducedMotionWatch.arm();
    const generation = ++this.#loadGeneration;
    this.rendererReady = loadBoxPlotPlugin().then((boxMod) => this.onBoxPlotPluginLoaded(boxMod, generation));
    this.#intersectionObserver.observe(this);
    if (!this.#intersectionObserver.active) this.visible = true;
  }

  // Also guards against a disconnect while either lazy peer import is still
  // in flight: `this.isConnected` is re-checked after each `await` gap, so a
  // `<lr-box-plot>` removed before the load settles never constructs a
  // `Chart` bound to a (possibly detached) canvas.
  private async onBoxPlotPluginLoaded(
    boxMod: BoxPlotModule | null,
    generation = this.#loadGeneration,
  ): Promise<void> {
    if (generation !== this.#loadGeneration || !this.isConnected) return;
    // Preserve the server/client loading branch through the first update. A cached optional peer
    // can otherwise settle during upgrade and skip both the observable loading state and Lit's
    // declarative-shadow-DOM hydration boundary. The shared browser-state seam holds the ensuing
    // branch change until first-hydration observers have seen the claimed server nodes.
    try {
      await this.updateComplete;
    } catch {
      return;
    }
    await new Promise<void>((resolve) => this.updateBrowserDerivedState(resolve));
    if (generation !== this.#loadGeneration || !this.isConnected) return;
    this.loading = false;
    if (!boxMod) {
      this.loadFailed = true;
      this.discardChart();
      this.chartJsModule = undefined;
      return;
    }
    this.loadFailed = false;
    const chartMod = await loadChartJs();
    if (generation !== this.#loadGeneration || !this.isConnected) return;
    if (!chartMod) {
      this.loadFailed = true;
      this.discardChart();
      this.chartJsModule = undefined;
      return;
    }
    this.chartJsModule = chartMod;
    this.drawIfVisible();
  }

  private readonly detached = new DeferredTeardown(() => this.#teardownConnection());

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#snapshots.disconnect();
    this.detached.schedule();
  }

  #teardownConnection(): void {
    this.#stopAnnotationRegistrationWatch?.();
    this.#stopAnnotationRegistrationWatch = undefined;
    this.#lastDataTruncationAnnouncement = '';
    this.#isMounting = true;
    this.#loadGeneration += 1;
    if (this.canvasUnavailable) this.#needsSurfaceSync = true;
    this.canvasUnavailable = false;
    this.#keyboardBoxShown = false;
    this.forcedColorPatterns.clear();
    this.forcedColorSurface = undefined;
    this.discardChart();
    this.#intersectionObserver.clear();
    this.visible = true;
    this.reducedMotionWatch.disarm();
  }

  override adoptedCallback(): void {
    this.detached.flush();
    this.canvasTokens.clear();
    this.forcedColorPatterns.clear();
    this.forcedColorSurface = undefined;
    super.adoptedCallback();
    this.announcements.adopted();
    this.reducedMotionWatch.disarm();
    if (this.isConnected) this.reducedMotionWatch.arm();
    this.requestUpdate();
  }

  private get ownerWindow(): BrowserWindow | undefined {
    return hostWindow(this);
  }

  private effectiveHiddenDatasetIndexes(): number[] {
    return normalizeHiddenDatasets(this.hiddenDatasets, this.datasets.length) ?? [];
  }

  /** Synchronizes the public controlled visibility snapshot with Chart.js after data replacement. */
  private applyDatasetVisibility(chart: Pick<BoxPlotChartRuntime, 'getDatasetMeta' | 'setDatasetVisibility'> | undefined = this.chart, datasetCount = this.chart?.data.datasets?.length ?? 0): boolean {
    if (!chart) return false;
    const sourceSeriesIndexes = this.dataTableSample().seriesIndexes;
    const controlled = normalizeHiddenDatasets(this.hiddenDatasets, this.datasets.length);
    if (controlled === undefined) {
      for (let index = 0; index < datasetCount; index++) {
        const metadata = chart.getDatasetMeta?.(index);
        if (metadata) metadata.hidden = null;
      }
      return datasetCount > 0;
    }
    const hidden = new Set(controlled);
    for (let index = 0; index < datasetCount; index++) {
      chart.setDatasetVisibility(index, !hidden.has(sourceSeriesIndexes[index] ?? index));
    }
    return datasetCount > 0;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loading) ensureLazyChildren(this, 'box-plot');
    const appliedVisibility = this.#appliedLegendVisibility;
    this.#appliedLegendVisibility = undefined;
    if (!this.isConnected) return;
    const wasMounting = this.#isMounting;
    this.#isMounting = false;
    // The default empty datum state is part of the first update and must stay silent. Later
    // keyboard changes are appended once to the light-DOM sink; the shadow copy is aria-hidden.
    if (
      changed.has('keyboardDatumAnnouncement') &&
      changed.get('keyboardDatumAnnouncement') !== undefined &&
      this.keyboardDatumAnnouncement !== ''
    ) {
      this.announcements.announcePolite(this.keyboardDatumAnnouncement);
    }
    if (
      changed.has('loadFailed') &&
      changed.get('loadFailed') !== undefined &&
      this.loadFailed
    ) {
      this.announcements.announceAssertive(this.localize('boxPlotMissingLibrary'));
    }
    const dataTruncation = this.#dataTruncationMessage();
    if (wasMounting) this.#lastDataTruncationAnnouncement = dataTruncation;
    if (!this.loading && !this.loadFailed) {
      if (!wasMounting && dataTruncation !== this.#lastDataTruncationAnnouncement) {
        this.#lastDataTruncationAnnouncement = dataTruncation;
        if (dataTruncation) this.announcements.announcePolite(dataTruncation);
      }
    }
    this.setAttribute('aria-busy', String(this.loading));

    // Keep the public CSS hook consumer-owned; the property is only a private fallback.
    if (changed.has('height')) {
      syncChartHeight(this, this.height);
    }
    if (this.loading) return;
    const visibilityAlreadyApplied = appliedVisibility !== undefined &&
      appliedVisibility.chart === this.chart && appliedVisibility.hidden === this.hiddenDatasets;
    const contentChanged = boxContentKeys.some((name) =>
      changed.has(name) && (name !== 'hiddenDatasets' || !visibilityAlreadyApplied),
    );
    if (!this.visible) return;
    const direction = this.effectiveDirection;
    const locale = this.effectiveLocale;
    const contextChanged =
      (this.#lastDrawnDirection !== undefined && this.#lastDrawnDirection !== direction) ||
      (this.#lastDrawnLocale !== undefined && this.#lastDrawnLocale !== locale);
    this.#lastDrawnDirection = direction;
    this.#lastDrawnLocale = locale;
    if (!contentChanged && !contextChanged) return;
    this.drawIfVisible();
  }

  private themeColors(): ThemeColors { return this.canvasTokens.themeColors(false); }

  private seriesColor(index: number, palette: readonly string[] = this.canvasTokens.palette()): string {
    const fallback = palette[index % palette.length] ?? 'transparent';
    const series = this.datasets[index];
    return series?.color ? this.canvasTokens.resolve(series.color, fallback) : fallback;
  }

  #ownStyle(): CSSStyleDeclaration {
    return this.ownerWindow?.getComputedStyle(this) ?? this.style;
  }

  #readSeriesColorOverrides(
    kind: 'fill' | 'border',
    computed: CSSStyleDeclaration = this.#ownStyle(),
  ): readonly string[] {
    const overrides: string[] = [];
    for (let slot = 1; slot <= 8; slot++) {
      overrides.push(computed.getPropertyValue(`--lr-box-plot-${kind}-color-${slot}`).trim());
    }
    return overrides;
  }

  #resolveSeriesOverrideColor(
    base: string,
    index: number,
    overrides: readonly string[],
  ): string {
    const raw = overrides[index % 8];
    return raw ? this.canvasTokens.resolve(raw, base) : base;
  }

  /**
   * The forced-colors texture painted over a box's fill, or `undefined` while the user is on a
   * normal palette. Mirrors `<lr-chart>`'s accommodation for its proportional types: forced-colors
   * mode collapses the eight-color `--lr-color-chart-*` ramp onto a repeating three-value system
   * cycle, so series 1/4/7 paint in the same color and only texture keeps them apart. Box-and-
   * whisker elements read `backgroundColor` straight into `ctx.fillStyle`, so a `CanvasPattern` is
   * the channel available here — the peer's element has no border-dash or point-style option to
   * cycle the way a Chart.js line dataset does.
   */
  private forcedColorPatterns = new Map<string, CanvasPattern | string>();
  private forcedColorSurface?: string;

  private forcedColorFill(index: number, background: string): CanvasPattern | string {
    if (!this.ownerWindow || !forcedColorsActive(this.ownerWindow)) return background;
    const surface = this.forcedColorSurface ??= this.styleColor('--lr-color-surface', FALLBACK_TOOLTIP_BG);
    const key = `${index % 8}/${background}/${surface}`;
    const cached = this.forcedColorPatterns.get(key);
    if (cached !== undefined) return cached;
    const value = createForcedColorPattern(this.ownerDocument, index, background, surface);
    this.forcedColorPatterns.set(key, value);
    return value;
  }

  private styleColor(name: string, fallback: string): string {
    return this.canvasTokens.styleColor(name, fallback);
  }

  private styleNumber(name: string, fallback: number, fallbackToken?: string): number {
    return this.canvasTokens.styleNumber(name, fallbackToken, fallback);
  }

  /** Isolates each drawn tooltip line in its own first-strong direction (see chart-bidi.ts). */
  readonly #tooltipIsolationPlugin = {
    id: 'lyra-box-plot-bidi',
    beforeTooltipDraw: tooltipIsolationHook(() => this.effectiveDirection),
  };

  private buildConfig(sample = this.dataTableSample()): BoxPlotChartConfiguration {
    this.forcedColorPatterns.clear();
    this.forcedColorSurface = undefined;
    const theme = this.themeColors();
    const palette = this.canvasTokens.palette();
    const computed = this.#ownStyle();
    const fillOverrides = this.#readSeriesColorOverrides('fill', computed);
    const borderOverrides = this.#readSeriesColorOverrides('border', computed);
    const forced = Boolean(this.ownerWindow && forcedColorsActive(this.ownerWindow));
    let resolvedSurface: string | undefined;
    const surfaceColor = (): string =>
      resolvedSurface ??= forced
        ? (this.forcedColorSurface ??= this.styleColor('--lr-color-surface', FALLBACK_TOOLTIP_BG))
        : this.styleColor('--lr-color-surface', FALLBACK_TOOLTIP_BG);
    // Tick labels and titles are drawn in their own first-strong direction, so a number-first
    // formatted tick keeps its order on an RTL canvas; see chart-bidi.ts.
    const direction: ChartTextDirection = this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr';
    const afterTickToLabelConversion = (scale: { ticks?: unknown }) =>
      isolateScaleTickLabels(scale, direction);
    return {
      // boxplot isn't in chart.js's static ChartType union — same cast the seed uses.
      type: 'boxplot' as never,
      data: {
        labels: sample.rowIndexes.map((index) => this.#labelTexts[index] ?? ''),
        datasets: sample.seriesIndexes.map((sourceIndex) => {
          const s = this.datasets[sourceIndex]!;
          const baseColor = this.seriesColor(sourceIndex, palette);
          const hasFillOverride = Boolean(fillOverrides[sourceIndex % 8]);
          const fillColor = this.#resolveSeriesOverrideColor(baseColor, sourceIndex, fillOverrides);
          const borderColor = this.#resolveSeriesOverrideColor(baseColor, sourceIndex, borderOverrides);
          // An opaque fill matching borderColor obscures the median stroke drawn inside each box.
          // Default to a translucent tint so the outline, whiskers, and median line stay distinct;
          // keep explicit --lr-box-plot-fill-color-N overrides verbatim and contrast the median
          // against the fill when forced colors or identical opaque overrides would hide it.
          const backgroundColor = forced
            ? this.forcedColorFill(sourceIndex, fillColor)
            : hasFillOverride
              ? fillColor
              : this.canvasTokens.translucent(baseColor);
          const medianColor = forced || (hasFillOverride && fillColor === borderColor)
            ? surfaceColor()
            : borderColor;
          return {
            label: s.label,
            // The peer annotates each summary object in place. Never pass a caller-owned object
            // across that boundary, even when it is already valid.
            data: sample.rowIndexes.map((index) => {
              const point = s.data[index];
              return this.validPoint(point) ? summaryOf(point) : null;
            }),
            backgroundColor,
            borderColor,
            medianColor,
          };
        }),
      },
      options: {
        locale: this.effectiveLocale,
        responsive: true,
        maintainAspectRatio: false,
        animation: prefersReducedMotion(this) ? false : undefined,
        onClick: (event: unknown, _elements: unknown, chart: BoxPlotChartRuntime) =>
          this.handlePointClick(event, chart, sample),
        elements: {
          boxandwhiskers: {
            borderWidth: this.styleNumber('--lr-box-plot-border-width', 1, '--lr-border-width-thin'),
            itemRadius: this.styleNumber('--lr-box-plot-item-radius', 0),
          },
        },
        plugins: {
          // The normal-flow DOM legend below can wrap long public labels; a canvas legend cannot.
          legend: { display: false, labels: { color: theme.legend } },
          tooltip: {
            backgroundColor: theme.tooltipBg,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            footerColor: theme.tooltipText,
            ...((this.formatter || this.valueFormatter)
              ? {
                  callbacks: {
                    label: (context: {
                      dataset?: { label?: unknown };
                      raw?: unknown;
                      datasetIndex?: unknown;
                      dataIndex?: unknown;
                    }) => {
                      const raw = context.raw;
                      const point = this.validPoint(raw as LyraBoxPlotSummary)
                        ? (raw as LyraBoxPlotSummary)
                        : undefined;
                      if (!point) return undefined;
                      // The peer hands the hovered datum's VISUAL indexes to this callback; the
                      // formatter receives the source ones, as the table and CSV do.
                      const datasetIndex = Number.isInteger(context.datasetIndex)
                        ? sample.seriesIndexes[context.datasetIndex as number]
                        : undefined;
                      const index = Number.isInteger(context.dataIndex)
                        ? sample.rowIndexes[context.dataIndex as number]
                        : undefined;
                      // A formatter formats numbers; the tooltip keeps the five-number content,
                      // one statistic per line under the series name. Each value keeps its own
                      // direction inside its drawn sentence, so a number-first `12 ms` stays in
                      // order after an RTL-script statistic name.
                      const lines = this.#boxStatistics(point).map(([statistic, name, value]) =>
                        canvasSentence(
                          (sentenceValue) =>
                            this.localize('chartValueLabel', undefined, { label: name, value: sentenceValue }),
                          this.#formatValue(value, 'tooltip', {
                            ...(datasetIndex === undefined ? {} : { datasetIndex }),
                            ...(index === undefined
                              ? {}
                              : { index, label: this.#labelTexts[index] || undefined }),
                            ...(datasetIndex === undefined
                              ? {}
                              : { seriesLabel: this.datasets[datasetIndex]?.label }),
                            statistic,
                            axis: 'y',
                          }),
                        ));
                      const label = String(context.dataset?.label ?? '');
                      return label ? [label, ...lines] : lines;
                    },
                  },
                }
              : {}),
          },
        },
        scales: {
          x: {
            afterTickToLabelConversion,
            title: { display: !!this.xLabel, text: isolateCanvasLabel(this.xLabel, direction), color: theme.tick },
            ticks: { color: theme.tick, font: { size: theme.tickFontSize } },
            grid: { color: theme.grid },
          },
          y: {
            afterTickToLabelConversion,
            position: this.effectiveDirection === 'rtl' ? 'right' : 'left',
            beginAtZero: !this.withoutZeroBaseline,
            title: { display: !!this.yLabel, text: isolateCanvasLabel(this.yLabel, direction), color: theme.tick },
            ticks: {
              color: theme.tick,
              font: { size: theme.tickFontSize },
              ...((this.formatter || this.valueFormatter)
                ? {
                    callback: (value: unknown) =>
                      this.#formatValue(Number(value), 'tick', { axis: 'y' }),
                  }
                : {}),
            },
            grid: { color: theme.grid },
          },
        },
      } as never,
    };
  }

  private discardChart(): void {
    this.#appliedLegendVisibility = undefined;
    const retiring = this.chart;
    this.chart = undefined;
    this.#drawnSample = undefined;
    disposeChart(retiring);
  }

  readonly #withCanvasRenderer = guardCanvasRenderer(() => {
    this.discardChart();
    this.setCanvasUnavailable(true);
  });

  private draw(): void {
    this.#withCanvasRenderer(() => this.#drawCanvas());
  }

  #drawCanvas(): void {
    if (!this.chartJsModule || !this.canvasEl || !this.ownerWindow) return;
    if (!this.chart && !this.canvasEl.getContext('2d')) {
      this.setCanvasUnavailable(true);
      return;
    }
    this.canvasTokens.beginThemeDraw();
    const sample = this.dataTableSample();
    const config = this.buildConfig(sample);
    if (this.chart) {
      this.chart.data = config.data;
      this.chart.options = config.options;
      this.applyDatasetVisibility();
      this.chart.update('none');
      this.#drawnSample = sample;
      this.canvasTokens.rememberTheme();
      return;
    }
    const candidate = createCanvasChart(
      this.chartJsModule.Chart, this.canvasEl,
      { ...config, plugins: [this.#tooltipIsolationPlugin] } as never,
    ) as unknown as BoxPlotChartRuntime;
    const context = candidate as unknown as {
      canvas?: HTMLCanvasElement | null;
      ctx?: CanvasRenderingContext2D | null;
    };
    if (context.canvas === null || context.ctx === null) {
      disposeChart(candidate);
      this.setCanvasUnavailable(true);
      return;
    }
    this.chart = candidate;
    this.#drawnSample = sample;
    this.setCanvasUnavailable(false);
    if (this.hiddenDatasets !== undefined) {
      this.applyDatasetVisibility();
      this.chart.update('none');
    }
    this.canvasTokens.rememberTheme();
  }

  private setCanvasUnavailable(unavailable: boolean): void {
    if (this.canvasUnavailable === unavailable) return;
    this.canvasUnavailable = unavailable;
    // Drawing can run from updated(); render the fallback after that update has settled.
    queueMicrotask(() => {
      if (this.isConnected) this.requestUpdate();
    });
    if (unavailable) this.announcements.announceAssertive(this.localize('chartRenderUnavailable'));
  }

  private drawIfVisible(): void {
    if (!this.isConnected || !this.visible) return;
    this.draw();
  }

  /**
   * A sibling `<lr-chart>` registering `chartjs-plugin-annotation` globally leaves this instance
   * without the plugin's per-chart state (created only in `beforeInit`), so the plugin would throw
   * on the next update. Rebuild from the current configuration instead.
   */
  #rebuildAfterAnnotationRegistration(): void {
    if (!this.chart) return;
    this.discardChart();
    this.drawIfVisible();
  }

  /** Re-reads canvas theme custom properties after an out-of-band ancestor theme change. */
  refreshTheme(): void {
    this.canvasTokens.clear();
    this.drawIfVisible();
    if (this.withLegend) this.requestUpdate('canvasPresentation', null);
  }

  /** A blank/missing `series.label` must never reach an accessible name (legend toggle) or a
   *  rendered cell as empty text -- mirrors `LyraChart.datasetLabel()`'s fallback shape, reusing
   *  this file's own existing `chartSeriesLabel` fallback (see `markAnnouncement()`). */
  #seriesDisplayLabel(series: LyraBoxPlotSeries): string {
    return normalizeLabel(series.label) ?? this.localize('chartSeriesLabel');
  }

  #formatValue(
    value: number,
    surface: Exclude<LyraChartFormatSurface, 'export' | 'visual'>,
    metadata: LyraChartFormatterMetadata = {},
  ): string {
    const legacyContext: LyraChartValueFormatterContext = surface === 'spoken' ? 'table' : surface;
    return callerFormatterText(this.formatter, { value, surface, ...metadata }) ??
      callerFormatterText(this.valueFormatter, value, legacyContext) ??
      formatChartValue(value, this.effectiveLocale);
  }

  readonly #snapshots = new ChartSnapshotController();

  /** Renders the current box plot and theme to a PNG data URL on a detached canvas.
   * Omitted dimensions use the allocated plot size. Requires a connected element and its canvas peers. */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    return this.#snapshots.capture(this, options, async () => {
      await this.rendererReady;
      await this.updateComplete;
      return this.loadFailed ? undefined : this.chartJsModule;
    }, (module, canvas, encode) => {
      this.canvasTokens.clear();
      const config = { ...this.buildConfig(), plugins: [this.#tooltipIsolationPlugin] };
      return renderChartPng(module, canvas, config, encode, chart => {
        if (this.hiddenDatasets !== undefined) this.applyDatasetVisibility(chart, config.data.datasets.length);
      });
    });
  }

  /** Returns a spreadsheet-safe CSV snapshot or the current canvas PNG data URL.
   * CSV preserves raw summary precision unless `formatter` or `valueFormatter` supplies text.
   * `options.delimiter` (default `,`; `'auto'` follows the effective locale), `options.decimal`
   * (`'.'`, `','` or `'auto'`; defaults to `'auto'` with the auto delimiter, else `'.'`) and
   * `options.lineEnding` (default CRLF) shape the CSV text; PNG ignores them. */
  exportData(format: 'csv' | 'png', options: LyraCsvTextOptions = {}): string {
    if (format === 'png') {
      return (this.chart as BoxPlotChartRuntime & { toBase64Image?(): string } | undefined)
        ?.toBase64Image?.() ?? '';
    }
    const csv = resolveCsvTextOptions(options, this.effectiveLocale);
    const header = csvRow([
      'category',
      'series',
      'min',
      'q1',
      'median',
      'q3',
      'max',
    ], csv);
    const { datasets, formatter, valueFormatter } = this;
    const labels = this.#labelTexts;
    const fallbackSeriesLabel = this.localize('chartSeriesLabel');
    const statistics = ['min', 'q1', 'median', 'q3', 'max'] as const;
    const rows: string[] = [];
    datasets.forEach((series, datasetIndex) => {
      series.data.forEach((point, index) => {
        if (!this.validPoint(point)) return;
        const metadata: LyraChartFormatterMetadata = {
          datasetIndex,
          index,
          label: labels[index] || undefined,
          seriesLabel: series.label,
          axis: 'y',
        };
        rows.push(csvRow([
          labels[index] ?? '',
          normalizeLabel(series.label) ?? fallbackSeriesLabel,
          ...statistics.map(statistic => {
            const value = point[statistic];
            return callerFormatterCell(formatter, { value, surface: 'export', ...metadata, statistic }) ??
              callerFormatterCell(valueFormatter, value, 'table') ?? value;
          }),
        ], csv));
      });
    });
    return csvLines([header, ...rows], csv);
  }

  private descriptionMemo?: { keys: readonly unknown[]; value: string };

  private boxPlotDescription(): string {
    if (this.description) return this.description;
    const keys = [this.datasets, this.labels, this.effectiveLocale, this.strings, this.formatter, this.valueFormatter];
    if (this.descriptionMemo?.keys.every((key, index) => key === keys[index])) return this.descriptionMemo.value;
    const value = this.#buildBoxPlotDescription();
    this.descriptionMemo = { keys, value };
    return value;
  }

  #buildBoxPlotDescription(): string {
    const sample = this.dataTableSample();
    const summaries = sample.seriesIndexes.map((index) => {
      const series = this.datasets[index]!;
      let count = 0;
      let first = 0;
      let last = 0;
      let min = 0;
      let minIndex = 0;
      let max = 0;
      let maxIndex = 0;
      for (const pointIndex of sample.rowIndexes) {
        const point = series.data[pointIndex];
        if (!this.validPoint(point)) continue;
        if (count === 0) {
          first = point.median;
          min = point.median;
          minIndex = pointIndex;
          max = point.median;
          maxIndex = pointIndex;
        }
        last = point.median;
        if (point.median < min) {
          min = point.median;
          minIndex = pointIndex;
        }
        if (point.median > max) {
          max = point.median;
          maxIndex = pointIndex;
        }
        count++;
      }
      if (count === 0) {
        return this.localize('chartSeriesNoData', undefined, { label: this.#seriesDisplayLabel(series) });
      }
      const trend =
        last > first
          ? this.localize('chartTrendIncreasing')
          : last < first
            ? this.localize('chartTrendDecreasing')
            : this.localize('chartTrendFlat');
      return this.localize('boxPlotSeriesSummary', undefined, {
        label: this.#seriesDisplayLabel(series),
        count: getNumberFormat(this.effectiveLocale).format(count),
        min: this.#formatValue(min, 'spoken', {
          datasetIndex: index,
          index: minIndex,
          label: this.#labelTexts[minIndex] || undefined,
          seriesLabel: series.label,
          statistic: 'median',
          axis: 'y',
        }),
        max: this.#formatValue(max, 'spoken', {
          datasetIndex: index,
          index: maxIndex,
          label: this.#labelTexts[maxIndex] || undefined,
          seriesLabel: series.label,
          statistic: 'median',
          axis: 'y',
        }),
        trend,
      });
    });
    return summaries.length
      ? this.localize('boxPlotSummaryWithData', undefined, {
          summaries: summaries.join(this.localize('chartSummarySeparator')),
        })
      : this.localize('boxPlotSummaryEmpty');
  }

  /**
   * The addressable boxes of the visible series, in the series-major order of the generated data table.
   * Built from the table's bounded planner rather than a raw scan so the keyboard alternative can
   * never turn a very wide consumer data set into an unbounded pass.
   */
  #boxDatumsMemo?: { sample: ReturnType<LyraBoxPlot['dataTableSample']>; hidden: readonly number[] | undefined; value: BoxDatum[] };

  private boxDatums(): BoxDatum[] {
    const sample = this.dataTableSample();
    const previous = this.#boxDatumsMemo?.sample === sample ? this.#boxDatumsMemo : undefined;
    if (previous && previous.hidden === this.hiddenDatasets) return previous.value;
    const hidden = new Set(this.effectiveHiddenDatasetIndexes());
    const datums: BoxDatum[] = [];
    for (const datasetIndex of sample.seriesIndexes) {
      if (hidden.has(datasetIndex)) continue;
      // The sample is memoized on these datasets and indexes within their count.
      const series = this.datasets[datasetIndex]!;
      for (const index of sample.rowIndexes) {
        const point = series.data[index];
        if (!this.validPoint(point)) continue;
        datums.push({
          datasetIndex,
          index,
          label: this.#labelTexts[index] || undefined,
          value: summaryOf(point),
        });
      }
    }
    // Showing or hiding a series keeps the cursor on its box.
    const cursor = previous?.value[this.keyboardDatumIndex];
    this.keyboardDatumIndex = Math.max(0, cursor
      ? datums.findIndex((datum) => datum.datasetIndex === cursor.datasetIndex && datum.index === cursor.index)
      : this.keyboardDatumIndex);
    this.#boxDatumsMemo = { sample, hidden: this.hiddenDatasets, value: datums };
    return datums;
  }

  /** A box's five statistics in reading order, each with its localized name. */
  #boxStatistics(point: LyraBoxPlotSummary): Array<[LyraChartStatistic, string, number]> {
    return [
      ['min', this.localize('boxPlotMin'), point.min],
      ['q1', this.localize('boxPlotQ1'), point.q1],
      ['median', this.localize('boxPlotMedian'), point.median],
      ['q3', this.localize('boxPlotQ3'), point.q3],
      ['max', this.localize('boxPlotMax'), point.max],
    ];
  }

  /**
   * A box's spoken summary. The five numbers are the whole content of a box, so each is labeled
   * with its own existing localized term and joined through the shared separator — the same
   * composition `boxPlotDescription()` already uses — then interpolated into the family's mark
   * summary as that mark's value.
   */
  private boxAnnouncement(
    datum: BoxDatum,
    position: number,
    total: number,
  ): string {
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const point = datum.value;
    const parts = point ? this.#boxStatistics(point) : [];
    const summary = parts
      .filter(([, , value]) => Number.isFinite(value))
      .map(([statistic, label, value]) =>
        this.localize('chartValueLabel', undefined, {
          label,
          value: this.#formatValue(value, 'spoken', {
            datasetIndex: datum.datasetIndex,
            index: datum.index,
            label: datum.label,
            seriesLabel: this.datasets[datum.datasetIndex]?.label,
            statistic,
            axis: 'y',
          }),
        }),
      )
      .join(this.localize('chartSummarySeparator'));
    return this.localize('liteChartMarkSummary', undefined, {
      series: normalizeLabel(this.datasets[datum.datasetIndex]?.label) ?? this.localize('chartSeriesLabel'),
      label:
        normalizeLabel(datum.label) ??
        this.localize('chartPointLabel', undefined, {
          n: numberFormat.format(datum.index + 1),
        }),
      value: summary,
      index: numberFormat.format(position + 1),
      total: numberFormat.format(total),
    });
  }

  private activateBox(datum: BoxDatum): void {
    const datums = this.boxDatums();
    const position = datums.findIndex(
      (candidate) =>
        candidate.datasetIndex === datum.datasetIndex && candidate.index === datum.index,
    );
    if (position >= 0) {
      this.keyboardDatumIndex = position;
      this.keyboardDatumAnnouncement = this.boxAnnouncement(datum, position, datums.length);
    }
    this.emit('lr-datum-activate', { ...datum, kind: 'box' });
  }

  /**
   * `options.onClick`, wired in `buildConfig()`. Resolving which single box was clicked needs its
   * own `getElementsAtEventForMode('nearest', { intersect: true }, true)` lookup, so a click that
   * lands off every box reports nothing rather than firing for whatever happens to be nearest.
   */
  private handlePointClick(event: unknown, chart: BoxPlotChartRuntime, sample: ReturnType<LyraBoxPlot['dataTableSample']>): void {
    // The plot shows the data that `sample` was made for until the next draw.
    const current = () => this.isConnected && chart === this.chart && sample === this.dataTableSample();
    if (!current()) return;
    // Chart.js hands its own `ChartEvent` wrapper to `onClick`, but `getElementsAtEventForMode()`
    // types its first parameter as a DOM `Event`; at runtime only `.x`/`.y` are read, which the
    // wrapper already has, so the cast is a type-only correction.
    let hit: { datasetIndex: number; index: number } | undefined;
    try {
      hit = chart.getElementsAtEventForMode?.(
        event as Event,
        'nearest',
        { intersect: true },
        true,
      )?.[0];
    } catch { return; }
    if (!hit) return;
    const datasetIndex = sample.seriesIndexes[hit.datasetIndex];
    const index = sample.rowIndexes[hit.index];
    // Reading the hit can run foreign code too.
    if (datasetIndex === undefined || index === undefined || !current()) return;
    const point = this.datasets[datasetIndex]?.data[index];
    this.activateBox({
      datasetIndex,
      index,
      label: this.#labelTexts[index] || undefined,
      value: this.validPoint(point) ? summaryOf(point) : null,
    });
  }

  /** Shows the keyboard-current box the way a hover would; `undefined` clears a cue it showed. */
  #showKeyboardBox(datum: BoxDatum | undefined): void {
    if (!this.chart || (!datum && !this.#keyboardBoxShown)) return;
    const sample = this.dataTableSample();
    this.#keyboardBoxShown = showChartActiveDatum(this.chart, datum && {
      datasetIndex: (positionIndex(sample.seriesIndexes).get(datum.datasetIndex) ?? -1),
      index: (positionIndex(sample.rowIndexes).get(datum.index) ?? -1),
    });
  }

  #keyboardBoxShown = false;

  readonly #onCanvasBlur = (): void => {
    this.#showKeyboardBox(undefined);
  };

  #onCanvasFocus(event: FocusEvent): void {
    const datums = this.boxDatums();
    if (!datums.length) return;
    this.keyboardDatumIndex = Math.min(this.keyboardDatumIndex, datums.length - 1);
    if (isKeyboardFocusEvent(event)) this.#showKeyboardBox(datums[this.keyboardDatumIndex]);
    this.keyboardDatumAnnouncement = this.boxAnnouncement(
      datums[this.keyboardDatumIndex]!,
      this.keyboardDatumIndex,
      datums.length,
    );
  }

  #onCanvasKeyDown(event: KeyboardEvent): void {
    if (shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    if (event.key === 'Escape' && this.#keyboardBoxShown) { this.#showKeyboardBox(undefined); return; }
    const datums = this.boxDatums();
    if (!datums.length) return;
    this.keyboardDatumIndex = Math.min(this.keyboardDatumIndex, datums.length - 1);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isRepeatedActivationKey(event) || (this.#drawnSample && this.#drawnSample !== this.dataTableSample())) return;
      this.activateBox(datums[this.keyboardDatumIndex]!);
      return;
    }
    const next = chartKeyboardStep(
      event.key,
      this.effectiveDirection === 'rtl',
      this.keyboardDatumIndex,
      datums.length,
    );
    if (next === undefined) return;
    event.preventDefault();
    this.keyboardDatumIndex = next;
    this.#showKeyboardBox(datums[next]);
    this.keyboardDatumAnnouncement = this.boxAnnouncement(datums[next]!, next, datums.length);
  }

  private validPoint(point: LyraBoxPlotSummary | null | undefined): point is LyraBoxPlotSummary {
    return !!point &&
      [point.min, point.q1, point.median, point.q3, point.max].every(Number.isFinite) &&
      point.min <= point.q1 &&
      point.q1 <= point.median &&
      point.median <= point.q3 &&
      point.q3 <= point.max;
  }

  #accessibleName(fallback: string): string {
    const host = this.getAttribute('aria-label');
    return host === '' ? '' : normalizeLabel(host) ?? (this.label === '' ? '' : normalizeLabel(this.label) ?? fallback);
  }

  #sampleMemo?: {
    datasets: readonly LyraBoxPlotSeries[];
    labels: readonly string[];
    value: { rowCount: number; seriesCount: number } & ReturnType<typeof sampleChartTableIndexes>;
  };

  private dataTableSample() {
    if (this.#sampleMemo?.datasets === this.datasets && this.#sampleMemo.labels === this.labels) return this.#sampleMemo.value;
    // Avoid spreading an unbounded consumer-provided list into Math.max(); this
    // table remains the bounded accessible fallback even for very wide data.
    let rowCount = this.#labelTexts.length;
    for (const series of this.datasets) rowCount = Math.max(rowCount, series.data.length);
    const indexes = sampleChartTableIndexes(rowCount, this.datasets.length);
    const value = { rowCount, seriesCount: this.datasets.length, ...indexes };
    this.#sampleMemo = { datasets: this.datasets, labels: this.labels, value };
    return value;
  }

  private generatedDataIsSampled(): boolean {
    const sample = this.dataTableSample();
    if (sample.rowCount === 0 || sample.seriesCount === 0) return false;
    return sample.rowIndexes.length < sample.rowCount || sample.seriesIndexes.length < sample.seriesCount;
  }

  #dataTruncationMessage(): string {
    const inputLimit = this.#datasetsCut || publicCollectionTruncation(this, 'labels')
      ? this.localize('chartInputLimit') : '';
    if (!this.generatedDataIsSampled()) return inputLimit;
    const sampling = this.#hasCustomDataTable() ? this.localize('chartPlotSampled') : this.localize('chartDataSampled');
    return inputLimit ? [inputLimit, sampling].join(this.localize('chartSummarySeparator')) : sampling;
  }

  private dataTableRows?: Array<TemplateResult | typeof nothing>;

  private activationGeneration = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    const key = args[0];
    if (key === undefined || key === LYRA_CONTEXT_UPDATE) this.descriptionMemo = undefined;
    if (key === undefined || boxTableKeys.has(key)) this.dataTableRows = undefined;
    if (args[0] === undefined || boxActivationKeys.has(args[0])) this.activationGeneration++;
    super.requestUpdate(...args);
  }

  private renderDataTableRows(): Array<TemplateResult | typeof nothing> {
    if (this.dataTableRows) return this.dataTableRows;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const direction: ChartTextDirection = this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr';
    const sample = this.dataTableSample();
    return this.dataTableRows = sample.seriesIndexes.flatMap((seriesIndex) => {
      const series = this.datasets[seriesIndex]!;
      return sample.rowIndexes.map(
        (index) => {
          const point = series.data[index];
          const metadata: LyraChartFormatterMetadata = {
            datasetIndex: seriesIndex,
            index,
            label: this.#labelTexts[index] || undefined,
            seriesLabel: series.label,
            axis: 'y',
          };
          return this.validPoint(point) ? html`
          <tr>
            <th scope="row">${isolateHtml(normalizeLabel(this.#labelTexts[index]) ?? this.localize('chartPointLabel', undefined, {
              n: numberFormat.format(index + 1),
            }), direction)}</th>
            <td>${isolateHtml(this.#seriesDisplayLabel(series), direction)}</td>
            <td>${isolateHtml(this.#formatValue(point.min, 'table', { ...metadata, statistic: 'min' }), direction)}</td>
            <td>${isolateHtml(this.#formatValue(point.q1, 'table', { ...metadata, statistic: 'q1' }), direction)}</td>
            <td>${isolateHtml(this.#formatValue(point.median, 'table', { ...metadata, statistic: 'median' }), direction)}</td>
            <td>${isolateHtml(this.#formatValue(point.q3, 'table', { ...metadata, statistic: 'q3' }), direction)}</td>
            <td>${isolateHtml(this.#formatValue(point.max, 'table', { ...metadata, statistic: 'max' }), direction)}</td>
          </tr>
        ` : nothing;
        },
      );
    });
  }

  private renderDataTable(): TemplateResult {
    return html`
      <table class=${this.#dataTableVisible ? '' : 'sr-only'}>
        <caption>${this.#accessibleName(this.localize('boxPlotData'))}</caption>
        <thead>
          <tr>
            <th scope="col">${this.localize('chartCategory')}</th>
            <th scope="col">${this.localize('chartSeriesLabel')}</th>
            <th scope="col">${this.localize('boxPlotMin')}</th>
            <th scope="col">${this.localize('boxPlotQ1')}</th>
            <th scope="col">${this.localize('boxPlotMedian')}</th>
            <th scope="col">${this.localize('boxPlotQ3')}</th>
            <th scope="col">${this.localize('boxPlotMax')}</th>
          </tr>
        </thead>
        <tbody>
          ${this.renderDataTableRows()}
        </tbody>
      </table>
    `;
  }

  #hasCustomDataTable(): boolean {
    return hasSlottedChartDataTable(this);
  }

  private toggleDataset(index: number): void {
    const chart = this.chart;
    const generation = this.activationGeneration;
    if (!this.isConnected || index < 0 || index >= this.datasets.length) return;
    const toggle = proposeLegendToggle(
      index,
      this.effectiveHiddenDatasetIndexes(),
      (detail) => this.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      // A request listener may remove the plot or replace its data; the indexes above are then stale.
      () => !this.isConnected || (chart && this.chart !== chart) || this.activationGeneration !== generation,
    );
    if (!toggle) return;
    const { visible, nextHidden } = toggle;
    this.hiddenDatasets = nextHidden;
    const commit = () => {
      this.requestUpdate('canvasPresentation', null);
      this.emit('lr-legend-visibility-change', legendVisibilityDetail(index, visible, nextHidden));
    };
    // A plot that is not on screen, or not drawn yet, takes the state from its next draw.
    if (!chart || !this.visible) { commit(); return; }
    const appliedVisibility = { chart, hidden: this.hiddenDatasets };
    this.#withCanvasRenderer(() => {
      this.applyDatasetVisibility();
      chart.update('none');
    }, () => {
      this.#appliedLegendVisibility = appliedVisibility;
      commit();
    });
  }

  private renderLegend(): TemplateResult | typeof nothing {
    if (!this.withLegend) return nothing;
    const palette = this.canvasTokens.palette();
    const fillOverrides = this.#readSeriesColorOverrides('fill');
    const forced = forcedColorsActive(this.ownerWindow);
    const controlledHidden = normalizeHiddenDatasets(this.hiddenDatasets, this.datasets.length);
    const controlledHiddenSet = controlledHidden === undefined
      ? undefined
      : new Set(controlledHidden);
    const sample = this.dataTableSample();
    if (sample.seriesIndexes.length === 0) return nothing;
    return html`
      <div part="legend" role="group" aria-label=${this.localize('chartLegend')}>
        ${sample.seriesIndexes.map((index) => {
          const series = this.datasets[index]!;
          const color = this.#resolveSeriesOverrideColor(
            this.seriesColor(index, palette),
            index,
            fillOverrides,
          );
          // As in `LyraChart`, public controlled state replaces unobservable Chart.js metadata.
          const visible = controlledHiddenSet === undefined || !controlledHiddenSet.has(index);
          const encoding: ForcedColorEncodingName | undefined = forced
            ? forcedColorEncoding(index).name
            : undefined;
          return html`
            <button
              part=${visible ? 'legend-item' : 'legend-item legend-item-hidden'}
              type="button"
              aria-pressed=${visible ? 'true' : 'false'}
              @click=${() => this.toggleDataset(index)}
            >
              <span
                part="legend-swatch"
                data-encoding=${encoding ?? nothing}
                style=${styleMap({ 'background-color': color })}
              ></span>
              <span>${this.#seriesDisplayLabel(series)}</span>
            </button>
          `;
        })}
      </div>
    `;
  }

  override render(): TemplateResult {
    if (this.loading) {
      return html`
        <div part="base">
          <span class="sr-only">${this.localize('loading')}</span>
          <lr-skeleton shape="rect" .announce=${false} .strings=${this.strings}></lr-skeleton>
        </div>
      `;
    }
    const unavailable = this.loadFailed || this.canvasUnavailable;
    // A blank series label never reaches the name (" and Sales"); all blank uses the fallback.
    const boxLabels = this.dataTableSample().seriesIndexes
      .map((index) => normalizeLabel(this.datasets[index]!.label))
      .filter((label): label is string => label !== undefined);
    const label = this.#accessibleName(
      formatPlainList(this.effectiveLocale, boxLabels, { type: 'conjunction' }) || this.localize('boxPlot'),
    );
    const description = this.boxPlotDescription();
    const hasCustomDataTable = this.#hasCustomDataTable();
    const truncation = this.#dataTruncationMessage();
    const legend = unavailable ? nothing : this.renderLegend();
    return html`
      <div
        part="base"
        data-legend-position=${legend !== nothing
          ? chartChromeLegendPlacement(this.legendPosition)
          : nothing}
      >
        ${unavailable
          ? html`<div part="error">${this.localize(this.loadFailed ? 'boxPlotMissingLibrary' : 'chartRenderUnavailable')}</div>`
          : nothing}
        ${this.loadFailed ? nothing : html`<div part="plot" ?hidden=${unavailable}>
          <canvas
            part="canvas"
            role="application"
            aria-roledescription=${this.localize('boxPlot')}
            tabindex="0"
            aria-label=${label}
            aria-describedby=${this.#descriptionId}
            @focus=${this.#onCanvasFocus}
            @blur=${this.#onCanvasBlur}
            @keydown=${this.#onCanvasKeyDown}
          ></canvas>
        </div>`}
        ${legend}
        <p part="description" id=${this.#descriptionId} class="sr-only">${description}</p>
        <p class="sr-only" aria-hidden="true">${this.keyboardDatumAnnouncement}</p>
        ${renderChartDataTruncation(truncation)}
        ${renderChartDataTableToggle(this.dataTableToggle && !unavailable, this.#dataTableVisible,
          this.#dataTableId, this.localize('boxPlotData'), () => this.#toggleDataTable())}
        <div
          id=${this.#dataTableId}
          part="data-table"
          ?data-visually-hidden=${!this.#dataTableVisible}
        >
          <slot name="data-table" @slotchange=${() => this.requestUpdate()}></slot>
          ${hasCustomDataTable ? nothing : this.renderDataTable()}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-box-plot': LyraBoxPlot;
  }
}
