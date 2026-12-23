import { renderCartesianPlot } from './lite-chart-cartesian.js';
import { renderScatterPlot } from './lite-chart-scatter.js';
import { nearestTimeSample, type LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
import { resolveChartTimeZone, type LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import type { LyraChartAnnotation } from './chart-types.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import type { LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
import { emitPreparedSourceSelection, legendVisibilityDetail, proposeLegendToggle } from './chart-legend-visibility.js';
import { tag } from '../../../internal/prefix.js';
import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { syncChartHeight } from './chart-surface-shared.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { SourceRequestController } from '../../../internal/source-request-controller.js';
import { formatPreparedSeriesSummary, prepareChartModel, revealSeriesPoint, type LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from '../../../internal/context-update.js';
import type { ChartSyncPresentation } from './chart-sync.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { chartDataTableVisible, hasSlottedChartDataTable } from './chart-data-table.js';
import { renderChartDataTableToggle, renderChartDataTruncation } from '../../../internal/chart-data-table.js';
import { collectionSupport, snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { chartSeriesValueLimit, isNumericTypedArray } from './chart-series-bounds.js';
import { getRegisteredLyraLocaleKeys } from '../../../internal/localization-runtime.js';
import { html, nothing, type ComplexAttributeConverter, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { getDateTimeFormat, getListFormat } from '../../../internal/intl-cache.js';
import { callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { finiteCount, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import type { LyraCsvTextOptions } from '../../../internal/csv.js';
import { PngSnapshotController, type LyraChartSnapshotOptions } from '../../../internal/png-snapshot.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { styles } from './lite-chart.styles.js';
import { loadingBlockStyles } from '../../../internal/loading-block.styles.js';
import { bidiStyles, type ChartTextDirection, isolateHtml } from './chart-bidi.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { MAX_LITE_CHART_RECORDS, normalizeChartRecordLimit } from './chart-table-sampling.js';
import {
  chartChromeLegendPlacement,
  normalizeChartChromeLegendPosition,
  type LyraChartChromeLegendPosition,
} from './chart-chrome.js';
import type { LyraChartFormatter, LyraChartLegendDisplay } from './chart.class.js';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import { LiteChartModel, normalizeLiteChartAxisScale, normalizeLiteChartScale, normalizeLiteChartType, MAX_SCROLL_CONTENT_WIDTH, type InteractiveMark } from './lite-chart-model.js';
import { LiteChartZoom } from './lite-chart-zoom.js';
import { LiteChartPlot } from './lite-chart-plot.js';
import { LiteChartInputs } from './lite-chart-inputs.js';
import { LiteChartLabelFit } from './lite-chart-label-fit.js';
import { LiteChartTable } from './lite-chart-table.js';
import { captureLiteChartPngSnapshot, exportLiteChartData, exportLiteChartStandaloneSvg } from './lite-chart-export.js';
import { renderLiteChartLegend } from './lite-chart-legend.js';
import { LiteChartObserver, resolvedValueAxisGutter } from './lite-chart-observer.js';
import type { CanvasHitResult, LiteChartCanvasFast, LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';
import type {
  LyraLiteChartAxisScale,
  LyraLiteChartNullStyle,
  LyraLiteChartRenderer,
  LyraLiteChartDefaultWindow,
  LyraLiteChartSeriesColors,
  LyraLiteChartSeries,
  LyraLiteChartBarInteraction,
  LyraLiteChartType,
  LyraLiteChartCategoryAlignment,
  LyraLiteChartScale,
  LyraLiteChartLayout,
  LyraLiteChartExportFormat,
  LyraLiteChartTableCellFormatter,
  LyraLiteChartEventMap,
} from './lite-chart-host.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointCoordinates, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_liteChartBarLabel, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartInputLimitFirst, LYRA_DEFAULT_liteChartInputLimitLast, LYRA_DEFAULT_liteChartMarkSummary, LYRA_DEFAULT_liteChartOverviewEnd, LYRA_DEFAULT_liteChartOverviewStart, LYRA_DEFAULT_liteChartOverviewWindow, LYRA_DEFAULT_liteChartZoomRange, LYRA_DEFAULT_liteChartZoomReset, LYRA_DEFAULT_liteChartZoomSampled, LYRA_DEFAULT_liteChartZoomSelection } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraLiteChartAxisScale,
  LyraLiteChartNullStyle,
  LyraLiteChartNumericData,
  LyraLiteChartRenderer,
  LyraLiteChartZoomDetail,
  LyraLiteChartLastWindow,
  LyraLiteChartDefaultWindow,
  LyraLiteChartPoint,
  LyraLiteChartSeriesColors,
  LyraLiteChartSeries,
  LyraLiteChartBarInteraction,
  LyraLiteChartCategoryActivateDetail,
  LyraLiteChartType,
  LyraLiteChartCategoryAlignment,
  LyraLiteChartScale,
  LyraLiteChartLayout,
  LyraLiteChartExportFormat,
  LyraLiteChartExportOptions,
  LyraLiteChartTableCellKind,
  LyraLiteChartTableCellContext,
  LyraLiteChartTableCellFormatter,
  LyraLiteChartEventMap,
} from './lite-chart-host.js';

export type {} from '../../utility/live-region/live-region.class.js';
export type { LyraLiteChartTimeComparison, LyraLiteChartTimeReading } from './lite-chart-time-comparison.js';
export type { LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
export type { LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
export type { LyraPreparedSeriesData, LyraPreparedCategoryData, LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
export type { LyraChartSnapshotOptions } from '../../../internal/png-snapshot.js';

const markKeys = ['xRange', 'defaultWindow', 'timeComparison', 'timeAxis', 'barInteraction', 'missingCategories', 'hiddenDatasets', 'type', 'labels', 'datasets', 'skipZero', 'maxRecords', 'plotWidth', 'layout'];
const syncKeys = ['xRange', 'defaultWindow', 'withoutTooltip', 'missingCategories', 'categoryBands', 'hiddenDatasets', 'nullStyle', 'datasets', 'labels', 'type', 'skipZero', 'layout', 'maxRecords', 'preparedData', 'preparedView', 'loading'];
const nonGeometryKeys = new Set<PropertyKey>(['pendingZoom', 'selectedIndices', 'dataTableExpandedOverride', 'withDataTable', 'dataTableToggle', 'description', 'label', 'legendDisplay']);
const preparedDataKeys = new Set<PropertyKey>(['preparedData', 'type', 'maxRecords', 'stacked']);
const liteTableKeys = new Set<PropertyKey>([
  'xRange', 'defaultWindow', 'missingCategories', 'categoryBands', 'hiddenDatasets',
  'preparedData', 'preparedView', 'labels', 'datasets', 'type', 'stacked', 'tableTotals', 'formatter', 'tableCellFormatter',
  'pointText', 'skipZero', 'nullStyle', 'maxRecords', 'plotWidth', 'layout', 'locale', 'lang', 'dir', 'strings',
  'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride', LYRA_CONTEXT_UPDATE,
]);
const liteLabelKeys = new Set<PropertyKey>(['strings', 'locale', LYRA_CONTEXT_UPDATE]);
const liteActivationKeys = new Set<PropertyKey>(['barInteraction', 'missingCategories', 'hiddenDatasets', 'datasets', 'labels', 'preparedData', 'preparedView', 'type', 'maxRecords', 'stacked']);

const LITE_CHART_LAYOUT = literalSetConverter<LyraLiteChartLayout>(['fit', 'scroll'], 'fit');
const LITE_CHART_RENDERER = literalSetConverter<LyraLiteChartRenderer>(['auto', 'svg', 'canvas'], 'auto');
const LITE_CHART_LEGEND_DISPLAY = literalSetConverter<LyraChartLegendDisplay>(['auto', 'label', 'value', 'percentage', 'value-percentage'], 'auto');

let canvasFastCtor: (typeof import('./lite-chart-canvas-fast.js'))['LiteChartCanvasFast'] | undefined;
let canvasFastLoad: Promise<(typeof import('./lite-chart-canvas-fast.js'))['LiteChartCanvasFast']> | undefined;

const autoNumberConverter: ComplexAttributeConverter<number | 'auto' | undefined> = {
  fromAttribute: (value) => {
    if (value === null) return undefined;
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return trimmed.toLowerCase() === 'auto' ? 'auto' : Number(trimmed);
  },
};

const BAR_GROUP_GAP = 0.2;

/**
 * Peer-free SVG chart rendering grouped or stacked bars, multi-series lines, scatter plots, and
 * single-series pie or doughnut charts with keyboard activation, zoom/overview, prepared summaries,
 * and export.
 *
 * @customElement lr-lite-chart
 * @event lr-category-activate - Pointer or keyboard activation of a bar category.
 * @event lr-source-point-select - A prepared observation was activated.
 * @event lr-source-category-select - A prepared category aggregate was activated.
 * @event lr-legend-visibility-change-request - Cancelable legend toggle proposal.
 * @event lr-legend-visibility-change - Committed legend toggle change.
 * @event lr-datum-activate - Family-normalized datum activation event.
 * @event lr-point-activate - A bar, point, or slice was activated.
 * @event lr-zoom - Cancelable category x-window zoom, pan, or reset proposal.
 * @csspart reset-zoom-button - Restores the resting x range while zoomed.
 * @csspart zoom-selection - Decorative band over the category range being selected.
 * @csspart zoom-range - Sentence stating the zoomed window in the data alternative.
 * @csspart overview - The `with-overview` strip under the plot.
 * @csspart overview-track - Decorative whole-range sparkline inside the overview.
 * @csspart overview-line - One series' overview sparkline path.
 * @csspart overview-window - Slider panning the shown x window.
 * @csspart overview-handle - Either window-edge slider.
 * @csspart overview-handle-start - Slider for the window's first category.
 * @csspart overview-handle-end - Slider for the window's last category.
 * @csspart base - Layout wrapper around the plot, legend, and data alternative.
 * @csspart plot-canvas - Canvas 2D mark layer used for dense cartesian and scatter plots.
 * @csspart canvas-crosshair - Transform-positioned crosshair overlay for the canvas mark layer.
 * @csspart loading - Decorative skeleton shown while `loading` is set.
 * @csspart description - Accessible chart summary or prepared-input message.
 * @csspart error - Visible prepared-input failure message.
 * @csspart category-band - One accessible category band annotation.
 * @csspart category-band-fill - Category band rectangle.
 * @csspart category-band-edge - Boundaries of an outlined category band.
 * @csspart category-band-label - Visible label of a category band.
 * @csspart annotation - Labeled reference line or range on a cartesian axis.
 * @csspart grid-line - Each cartesian grid line.
 * @csspart axis-label - Each axis tick label.
 * @csspart axis-title - The x/y axis title text.
 * @csspart bar - Each rectangular or rounded bar mark.
 * @csspart slice - Each pie or doughnut sector mark.
 * @csspart center - Content over the center of a pie or doughnut.
 * @csspart line - Each series' stroked line path.
 * @csspart point - Each line series' per-point keyboard target.
 * @csspart legend - The legend row when `withLegend` is set.
 * @csspart legend-item - A legend toggle button (or non-interactive band entry).
 * @csspart legend-item-hidden - Added on a hidden series' legend button.
 * @csspart legend-swatch - Each legend entry's color, dash, band, or texture swatch.
 * @csspart legend-text - Formatted secondary text after a legend item's label.
 * @csspart live-region - Current mark announcement for keyboard users.
 * @csspart data-list - Sampled list of plotted points.
 * @csspart data-table-toggle - Disclosure button rendered by `dataTableToggle`.
 * @csspart data-table - Container for the accessible data alternative.
 * @csspart table - Generated semantic table inside `data-table`.
 * @csspart limit - Input-admission truncation notice.
 * @csspart data-truncation - Sampling notice or zoom hint.
 * @csspart time-band - Filled area between two prepared time series.
 * @csspart time-readout - Shared readout for pointer and keyboard time comparisons.
 * @csspart sync-crosshair - Decorative category crosshair during sync.
 * @csspart category-target - Named button containing a category's bars in category mode.
 * @csspart category-gap - Placeholder for an explicitly missing category.
 * @csspart gap-mark - Placeholder for a missing chart value.
 * @csspart sync-tooltip - Noninteractive tooltip showing matched sync category values.
 * @slot center - Optional center label or value for pie and doughnut charts.
 * @slot data-table - Optional consumer-provided accessible data alternative.
 * @cssprop [--lr-lite-chart-overview-window-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] - Fill of the overview window.
 * @cssprop [--lr-lite-chart-overview-window-border-color=var(--lr-color-brand)] - Edge of the overview window and handles.
 * @cssprop [--lr-lite-chart-overview-line-color=var(--lr-color-text-quiet)] - Overview sparkline stroke.
 * @cssprop [--lr-chart-reset-zoom-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the reset-zoom button.
 * @cssprop --lr-chart-reset-zoom-button-active-bg - Pressed background of the reset-zoom button.
 * @cssprop [--lr-lite-chart-zoom-selection-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] - Fill of the zoom selection band.
 * @cssprop [--lr-lite-chart-zoom-selection-border-color=var(--lr-color-brand)] - Edge of the zoom selection band.
 * @cssprop --lr-lite-chart-point-radius - Resting line point radius as a CSS length (default 4px).
 * @cssprop --lr-lite-chart-point-active-radius - Hovered, focused, or selected point radius.
 * @cssprop [--lr-lite-chart-plot-padding-inline=0px] - Symmetric inline inset inside the plot area for edge-aligned marks.
 * @cssprop --lr-lite-chart-max-bar-width - Maximum width (CSS length) for each individual bar mark when `maxBarWidth` is unset.
 * @cssprop [--lr-lite-chart-bar-stroke=none] - Resting stroke color for bar marks (e.g. stacked bar separation).
 * @cssprop [--lr-lite-chart-bar-stroke-width=0] - Resting stroke width for bar marks.
 * @cssprop [--lr-chart-category-band-edge-color=var(--lr-color-text-quiet)] - Category boundary stroke.
 * @cssprop [--lr-chart-category-band-fill=var(--lr-color-brand-quiet)] - Default category band fill.
 * @cssprop [--lr-lite-chart-data-table-toggle-border-color=var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border))] - Resting border color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-bg=var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface))] - Resting background of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-color=var(--lr-chart-data-table-toggle-color, var(--lr-color-text))] - Resting text color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-inline-size=var(--lr-chart-data-table-toggle-inline-size, auto)] - Inline size of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-justify=var(--lr-chart-data-table-toggle-justify, auto)] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-hover-bg=var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))] - Hover background of the data-table toggle.
 * @cssprop --lr-lite-chart-data-table-toggle-active-bg - Pressed background of the data-table toggle.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - Consumer-owned chart height.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Synchronized tooltip background.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Synchronized tooltip text color.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Grid-line color.
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Axis and legend-detail color.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-2xs)] - Axis tick-label font size.
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - Legend label color.
 * @cssprop [--lr-chart-legend-gap=var(--lr-space-s)] - Gap between legend items.
 * @cssprop [--lr-chart-legend-margin-block-start=0] - Block-start margin above the legend.
 * @cssprop [--lr-chart-legend-padding=var(--lr-space-xs)] - Block padding of the legend.
 * @cssprop [--lr-chart-legend-font-size=var(--lr-font-size-xs)] - Legend label font size.
 * @cssprop [--lr-chart-legend-swatch-size=var(--lr-size-0-7em)] - Legend swatch size.
 * @cssprop [--lr-chart-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch corner radius.
 * @cssprop [--lr-chart-legend-justify=center] - `justify-content` of the legend row.
 * @cssprop [--lr-chart-legend-item-min-height=var(--lr-icon-button-size)] - Minimum legend button block size.
 * @cssprop [--lr-chart-legend-item-padding=var(--lr-space-2xs)] - Legend button padding.
 * @cssprop [--lr-chart-legend-item-hover-bg=var(--lr-color-brand-quiet)] - Hovered legend button fill.
 * @cssprop --lr-chart-legend-item-active-bg - Pressed legend button fill.
 * @cssprop [--lr-chart-legend-item-line-height=inherit] - Line height of each legend item.
 * @cssprop [--lr-chart-legend-side-max=var(--lr-size-15rem)] - Maximum side-legend track size.
 * @cssprop [--lr-chart-color-1=var(--lr-color-chart-1)] - First series color.
 * @cssprop [--lr-chart-color-2=var(--lr-color-chart-2)] - Second series color.
 * @cssprop [--lr-chart-color-3=var(--lr-color-chart-3)] - Third series color.
 * @cssprop [--lr-chart-color-4=var(--lr-color-chart-4)] - Fourth series color.
 * @cssprop [--lr-chart-color-5=var(--lr-color-chart-5)] - Fifth series color.
 * @cssprop [--lr-chart-color-6=var(--lr-color-chart-6)] - Sixth series color.
 * @cssprop [--lr-chart-color-7=var(--lr-color-chart-7)] - Seventh series color.
 * @cssprop [--lr-chart-color-8=var(--lr-color-chart-8)] - Eighth series color.
 * @cssprop [--lr-lite-chart-selected-outline-color=var(--lr-color-brand)] - Stroke for selected bars/points.
 * @cssprop [--lr-lite-chart-selected-outline-width=var(--lr-border-width-medium)] - Stroke width for selected bars/points.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Forced-colors legend swatch pattern tile size.
 * @cssprop [--lr-lite-chart-gap-color=var(--lr-color-neutral-fill-quiet)] - Missing-value placeholder fill.
 * @cssprop [--lr-chart-sync-crosshair-color=var(--lr-color-text)] - Shared category crosshair color.
 * @cssprop [--lr-chart-sync-crosshair-width=var(--lr-border-width-thin)] - Shared category crosshair width.
 * @status stable
 * @since 4.0.0
 */
export class LyraLiteChart extends LyraElement<LyraLiteChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chart: LYRA_DEFAULT_chart,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartDataSampled: LYRA_DEFAULT_chartDataSampled,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartPlotSampled: LYRA_DEFAULT_chartPlotSampled,
    chartPointCoordinates: LYRA_DEFAULT_chartPointCoordinates,
    chartPreparedSummary: LYRA_DEFAULT_chartPreparedSummary,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSeriesLabel: LYRA_DEFAULT_chartSeriesLabel,
    chartSummary: LYRA_DEFAULT_chartSummary,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartTotal: LYRA_DEFAULT_chartTotal,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    liteChartBarLabel: LYRA_DEFAULT_liteChartBarLabel,
    liteChartCustomMarkSummary: LYRA_DEFAULT_liteChartCustomMarkSummary,
    liteChartInputLimitFirst: LYRA_DEFAULT_liteChartInputLimitFirst,
    liteChartInputLimitLast: LYRA_DEFAULT_liteChartInputLimitLast,
    liteChartMarkSummary: LYRA_DEFAULT_liteChartMarkSummary,
    liteChartOverviewEnd: LYRA_DEFAULT_liteChartOverviewEnd,
    liteChartOverviewStart: LYRA_DEFAULT_liteChartOverviewStart,
    liteChartOverviewWindow: LYRA_DEFAULT_liteChartOverviewWindow,
    liteChartZoomRange: LYRA_DEFAULT_liteChartZoomRange,
    liteChartZoomReset: LYRA_DEFAULT_liteChartZoomReset,
    liteChartZoomSampled: LYRA_DEFAULT_liteChartZoomSampled,
    liteChartZoomSelection: LYRA_DEFAULT_liteChartZoomSelection,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    resetZoom: LYRA_DEFAULT_resetZoom,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-datum-activate',
    'lr-legend-visibility-change-request', 'lr-legend-visibility-change',
  ]);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'categoryBands',
    'annotations',
    'missingCategories',
    'hiddenDatasets',
    'selectedIndices',
    'seriesColors',
  ]);

  static override styles = [LyraElement.styles, chartTokens, styles, srOnly, bidiStyles, loadingBlockStyles];

  // @renderController LazyChartSyncController
  private readonly chartSync = new LazyChartSyncController(
    this,
    (label, index) => this.syncPresentation(label, index),
    undefined,
    (target) => target.nodeType === 1 && (target as Element).hasAttribute('data-mark-index'),
    () => this.requestUpdate(),
  );

  #directionCache?: 'ltr' | 'rtl';
  private resolvedDirection(): 'ltr' | 'rtl' {
    return (this.#directionCache ??= this.effectiveDirection);
  }

  private readonly model = new LiteChartModel(this, {
    locale: () => this.effectiveLocale,
    direction: () => this.resolvedDirection(),
    localize: this.localize.bind(this),
    width: () => this.plotWidth,
  });

  private readonly inputs = new LiteChartInputs(this, this.model);
  private readonly labelsFit = new LiteChartLabelFit(this, this.model.view, () => this.svgEl);
  private readonly observer = new LiteChartObserver(this, this.labelsFit, {
    svg: () => this.svgEl,
    onPlotSize: (width, height) => {
      this.labelsFit.setObservedLayout(width > 0 && height > 0);
      if (!this.#keepHydratedFitGeometry || (width > 0 && height > 0)) {
        this.#keepHydratedFitGeometry = false;
        this.plotWidth = width;
        this.plotHeight = height;
      }
    },
  });

  // @renderController LiteChartTable
  private readonly table = new LiteChartTable(this, this.model, {
    visible: () => this.dataTableVisible,
    slotted: () => this.#hasCustomDataTable(),
    refresh: () => super.requestUpdate(),
  });

  // @renderController LiteChartZoom
  private readonly zoom = new LiteChartZoom(this, this.model, {
    svg: () => this.svgEl,
    selection: () => this.pendingZoom,
    select: selection => { this.pendingZoom = selection; },
    refocus: () => { this.#refocusMarkAfterUpdate = true; },
    announce: text => this.announcements.announcePolite(text),
    propose: detail => this.emit('lr-zoom', detail, { cancelable: true }),
  });

  // @renderController LiteChartPlot
  private readonly plot = new LiteChartPlot(this, this.model, this.zoom, {
    selectedMark: () => this.activeMarkIndex,
    activate: (dataset, index) => this.emitPoint(dataset, index),
    activateCategory: mark => this.#emitCategory(mark),
    focus: index => this.onMarkFocus(index),
    keyDown: (event, dataset, index, ordinal, category) => this.onPointKeyDown(event, dataset, index, ordinal, category),
    svg: () => this.svgEl,
    sync: this.chartSync,
    groupGap: () => finiteRange(this.barGapRatio ?? BAR_GROUP_GAP, BAR_GROUP_GAP, 0, 1),
    minHeight: () => this.#effectiveMinBarHeight(),
    maxBarWidth: () => this.#effectiveMaxBarWidth(),
    slotWidth: count => this.#fixedBarSlotWidth(count),
    scrollWidth: max => finiteRange(this.barWidth, 32, 0, max),
    plotMetrics: () => this.labelsFit.plotMetrics(),
    gutter: (ticks, width, size, font, valueAxisHidden) =>
      resolvedValueAxisGutter(this.valueAxisGutter, this.layout, this.ownerDocument, ticks, width, size, font, valueAxisHidden),
  });

  /** Rendering type (`'bar'`, `'line'`, `'scatter'`, `'pie'`, or `'doughnut'`). Pie and doughnut use one categorical series. Unknown values fall back to bar. */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartType(value) } })
  type: LyraLiteChartType = 'bar';
  /** Property-only immutable whole-source summary taking precedence over `labels` and `datasets`. */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;
  /** Colors for prepared series, as `[seriesId, color]` pairs. */
  @property({ attribute: false }) seriesColors: LyraLiteChartSeriesColors = [];

  #preparedInvalid = false;
  #announcedPreparedInvalid = false;
  private readonly preparedRequests = new SourceRequestController(this, {
    channels: ['point'] as const, onReset: () => { this.model.pending = false; }, deferDisconnect: true,
  });

  #refreshPreparedModel(): void {
    if (!this.model.dirty) return;
    this.model.dirty = false;
    this.model.changed = true;
    this.#preparedInvalid = false;
    this.model.failed = false;
    this.model.baseModel = this.model.prepared = undefined;
    this.model.preparedCache = undefined;
    this.model.polarScale = undefined;
    const input = this.preparedData;
    this.model.preparedActive = input !== null;
    try {
      if (input !== null) {
        const model = prepareChartModel(input, this.model.type, normalizeChartRecordLimit(this.maxRecords, MAX_LITE_CHART_RECORDS),
          { tableCells: Number.POSITIVE_INFINITY });
        if (model.kind === 'series' && this.stacked) throw new TypeError('Ordered series cannot be stacked');
        this.model.baseModel = this.model.prepared = model;
        this.preparedRequests.setSource(input, model.revision);
      } else this.preparedRequests.setSource(undefined, undefined);
    } catch {
      this.#preparedInvalid = true;
      this.preparedRequests.setSource(undefined, undefined);
    }
  }

  /** Resolves one original source position and adds a bounded isolated overlay. */
  revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean> {
    return revealSeriesPoint(this, this.model, this.preparedRequests, ref, () => {
      this.model.preparedCache = undefined;
      this.model.recordSampleMemo = undefined;
      this.model.tableSampleMemo = undefined;
      this.model.marksMemo = undefined;
      this.model.listedMarksMemo = undefined;
      this.table.rows = undefined;
    }, () => {
      this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    });
  }

  /** Compare prepared lines across independent timestamps, with bound pairs, dashes, and readouts. */
  @property({ attribute: false }) timeComparison?: LyraLiteChartTimeComparison;

  #showTimeReading(time?: number): void {
    const output = this.renderRoot.querySelector<HTMLElement>('[part="time-readout"]');
    if (!output) return;
    const series = this.model.prepared?.series;
    if (time === undefined || !series || !this.timeComparison || this.withoutTooltip) {
      output.textContent = '';
      return;
    }
    const rows = this.model.recordSample().seriesIndexes.filter(index => !this.model.boundOnly(index)).map(index => {
      const item = series[index]!;
      const tolerance = this.timeComparison?.series?.[item.id]?.tolerance;
      const nearest = nearestTimeSample(item, time, typeof tolerance === 'number' && Number.isFinite(tolerance) ? Math.max(0, tolerance) : Infinity);
      return { id: item.id, label: item.label, sampleTime: nearest?.x ?? null, value: nearest?.y ?? null };
    });
    const formatted = callerFormatterText(this.timeComparison.format, time, rows);
    const dateLabel = formatted === undefined && Number.isFinite(new Date(time).getTime())
      ? getDateTimeFormat(this.effectiveLocale, { dateStyle: 'medium', timeStyle: 'short', timeZone: resolveChartTimeZone(this.timeZone) }).format(time)
      : '';
    const text = formatted ?? rows.map(row =>
      this.localize('liteChartBarLabel', undefined, {
        series: row.label,
        label: dateLabel || formatChartValue(time, this.effectiveLocale),
        value: row.value === null ? this.localize('noData') : formatChartValue(row.value, this.effectiveLocale),
      })).join(this.localize('chartSummarySeparator'));
    if (output.textContent !== text) output.textContent = text;
  }

  #comparisonPointer(event: PointerEvent): void {
    const bounds = this.plot.comparisonBounds;
    if (!bounds || !bounds.width) return;
    const position = this.zoom.pointerSvgPosition(event);
    if (!position) return;
    const fraction = (position.x - bounds.left) / bounds.width;
    if (fraction < 0 || fraction > 1 || position.y < this.plot.syncPlot.y || position.y > this.plot.syncPlot.y + this.plot.syncPlot.height) {
      this.#showTimeReading();
      return;
    }
    const t = this.effectiveDirection === 'rtl' ? 1 - fraction : fraction;
    this.#showTimeReading((1 - t) * bounds.min + t * bounds.max);
  }

  #preparedDescription(): string {
    const model = this.model.prepared;
    if (!model) return this.description ?? '';
    return formatPreparedSeriesSummary({
      model,
      baseModel: this.model.baseModel,
      description: this.description,
      localize: (key, fallback, values) => this.localize(key, fallback, values),
      formatCount: (value) => formatChartValue(value, this.effectiveLocale),
      formatExtreme: (value, { datasetIndex, seriesLabel, statistic }) =>
        callerFormatterText(this.formatter, { value, surface: 'spoken', statistic, axis: 'y', datasetIndex, seriesLabel }) ??
        formatChartValue(value, this.effectiveLocale),
    });
  }

  /** Inclusive category ranges with label, fill, pattern, edge, and placement. */
  @property({ attribute: false }) categoryBands: readonly LyraLiteChartCategoryBand[] = [];
  /** Reference lines and ranges on the value axis or zero-based category indexes. */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];
  /** Explicit missing categories in bar and line charts. */
  @property({ attribute: false }) missingCategories: readonly (number | string)[] = [];

  /**
   * Category labels aligned by index with each series' `data`.
   * @default []
   */
  @property({ attribute: false })
  get labels(): readonly string[] {
    return this.inputs._labels;
  }
  set labels(value: readonly string[]) {
    if (this.inputs.datasetsSources.isRebind('labels', value, this.inputs._labels)) return;
    const previous = this.inputs._labels;
    this.inputs.admitLabels(value);
    this.requestUpdate('labels', previous);
  }

  /** Maximum sampled records across all series (default 1,000; hard maximum 5,000). */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;

  /** Series with an array `data` payload; clone-owned bounded snapshot. */
  @property({ attribute: false })
  get datasets(): readonly LyraLiteChartSeries[] {
    return this.inputs._datasets;
  }
  set datasets(value: readonly LyraLiteChartSeries[]) {
    if (this.inputs.datasetsSources.isRebind('datasets', value, this.inputs._datasets)) return;
    const previous = this.inputs._datasets;
    this.inputs.admitDatasets(value);
    this.requestUpdate('datasets', previous);
  }

  /** Renders the optional DOM legend row when enabled. */
  @property({ type: Boolean, attribute: 'with-legend' }) withLegend = false;
  /** Legend item readout mode: `'auto'`, `'label'`, `'value'`, `'percentage'`, or `'value-percentage'`. */
  @property({ attribute: 'legend-display', converter: LITE_CHART_LEGEND_DISPLAY })
  legendDisplay: LyraChartLegendDisplay = 'auto';
  /** Hidden original dataset indexes. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[];

  #toggleDatasets(indexes: readonly number[]): void {
    if (!indexes.length) return;
    if (indexes.length === 1) {
      this.#toggleDataset(indexes[0]!);
      return;
    }
    const generation = this.activationGeneration;
    const currentHidden = new Set(this.model.seriesVisibility().hidden);
    const anyVisible = indexes.some((index) => !currentHidden.has(index));
    const visible = !anyVisible;
    const next = new Set(currentHidden);
    for (const index of indexes) {
      if (visible) next.delete(index);
      else next.add(index);
    }
    const nextHidden = Object.freeze([...next].sort((a, b) => a - b));
    const detail = legendVisibilityDetail(indexes[0]!, visible, nextHidden);
    const proposal = this.emit('lr-legend-visibility-change-request', detail, { cancelable: true });
    if (proposal.defaultPrevented || !this.isConnected || generation !== this.activationGeneration) return;
    this.hiddenDatasets = nextHidden;
    this.emit('lr-legend-visibility-change', detail);
  }

  #toggleDataset(datasetIndex: number): void {
    const generation = this.activationGeneration;
    const toggle = proposeLegendToggle(datasetIndex, [...this.model.seriesVisibility().hidden],
      detail => this.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      () => !this.isConnected || generation !== this.activationGeneration);
    if (!toggle) return;
    this.hiddenDatasets = toggle.nextHidden;
    this.emit('lr-legend-visibility-change', legendVisibilityDetail(datasetIndex, toggle.visible, toggle.nextHidden));
  }

  /** Logical placement for the optional DOM legend (default `'bottom'`). */
  @property({ attribute: 'legend-position', converter: { fromAttribute: normalizeChartChromeLegendPosition } })
  legendPosition: LyraChartChromeLegendPosition = 'bottom';
  /** Renders a size-stable skeleton over the plot area and sets `aria-busy="true"`. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** CSS `height` fallback for the plot surface; `--lr-chart-height` takes precedence. */
  @property() height = '280px';
  /** Horizontal axis title. */
  @property({ attribute: 'x-label' }) xLabel = '';
  /** Vertical axis title. */
  @property({ attribute: 'y-label' }) yLabel = '';
  /** Lets the value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;
  /** Activation target for categorical bar charts (`'point'` or `'category'`). */
  @property({ attribute: 'bar-interaction', converter: literalSetConverter<LyraLiteChartBarInteraction>(['point', 'category'], 'point') })
  barInteraction: LyraLiteChartBarInteraction = 'point';
  /** Formats a category button's accessible name and lane tooltip in category mode. */
  @property({ attribute: false }) categoryText?: (label: string, index: number) => string;
  /** Stacks each category's bars into one segmented bar. */
  @property({ type: Boolean }) stacked = false;
  /** Formats a y-axis tick value for display. */
  @property({ attribute: false }) tickFormat?: (value: number) => string;
  /** Formats finite numeric cells in the built-in multi-series accessible table. */
  @property({ attribute: false }) tableCellFormatter?: LyraLiteChartTableCellFormatter;
  /** Unified context-object formatter shared with Chart.js chart surfaces. */
  @property({ attribute: false }) formatter?: LyraChartFormatter | undefined;
  /** Adds a localized total column to the built-in accessible table for stacked bars. */
  @property({ type: Boolean, attribute: 'table-totals' }) tableTotals = false;
  /** Makes the generated data table visible instead of screen-reader-only.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;
  /** Renders a disclosure button above the accessible data table; `withDataTable` sets its initial state.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle' }) dataTableToggle = false;
  @state() private dataTableExpandedOverride: boolean | null = null;
  readonly #dataTableId = nextId('lite-chart-data-table');

  private get dataTableVisible(): boolean {
    return chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }

  #layout: LyraLiteChartLayout = 'fit';
  /** `'fit'` squeezes into the host width; `'scroll'` gives every bar `barWidth` and scrolls horizontally. */
  @property({ reflect: true, converter: LITE_CHART_LAYOUT })
  get layout(): LyraLiteChartLayout { return this.#layout; }
  set layout(next: LyraLiteChartLayout) {
    const normalized = LITE_CHART_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this.#layout;
    if (old === normalized) return;
    this.#layout = normalized;
    this.requestUpdate('layout', old);
  }

  #renderer: LyraLiteChartRenderer = 'auto';
  /** Rendering backend: `'auto'` uses SVG for compact charts and Canvas 2D for dense cartesian/scatter plots; `'svg'` or `'canvas'` forces that backend. */
  @property({ reflect: true, converter: LITE_CHART_RENDERER })
  get renderer(): LyraLiteChartRenderer { return this.#renderer; }
  set renderer(next: LyraLiteChartRenderer) {
    const normalized = LITE_CHART_RENDERER.normalizeReflected(this, 'renderer', next);
    const old = this.#renderer;
    if (old === normalized) return;
    this.#renderer = normalized;
    this.requestUpdate('renderer', old);
  }

  /** Point-count threshold above which `renderer="auto"` switches eligible dense plots to Canvas 2D. */
  @property({ converter: blankNumberConverter(1_000), attribute: 'canvas-threshold' })
  canvasThreshold = 1_000;

  /** Fixed per-category bar width in px when `layout="scroll"`. */
  @property({ converter: blankNumberConverter(32), attribute: 'bar-width' }) barWidth = 32;
  /** Maximum width in px for each individual bar mark. Overrides `--lr-lite-chart-max-bar-width` when set. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'max-bar-width' }) maxBarWidth?: number;
  /** Fixed per-category slot pitch in px for `type="bar"` in `layout="fit"`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-slot-width' }) barSlotWidth?: number | undefined;
  /** Reverses horizontal category order (right-to-left) and matching keyboard navigation when enabled. */
  @property({ type: Boolean, attribute: 'reverse-categories', reflect: true }) reverseCategories = false;
  /** Caps how many x-axis category labels render (`number` or `'auto'`). */
  @property({ converter: autoNumberConverter, attribute: 'max-labels' }) maxLabels?: number | 'auto';
  /** Overrides per-category x-origin for `type="bar"`. */
  @property({ attribute: false }) barX?: ((index: number) => number) | undefined;
  /** Places categorical marks at band centers (`'band'`) or edge-to-edge (`'edge'`) for lines and bars. */
  @property({ attribute: 'category-alignment' }) categoryAlignment?: LyraLiteChartCategoryAlignment | undefined;
  /** Formats per-bar/per-point native `<title>` tooltip and accessible name. */
  @property({ attribute: false }) pointText?: (label: string, value: number, datasetIndex: number) => string;
  /** Formats extra per-item text appended in `<span part="legend-text">` for cartesian and polar legends. */
  @property({ attribute: false }) legendText?: (label: string, datasetIndex: number) => string;
  /** Visual-only override for a category-axis tick label (or `null` to omit that tick). */
  @property({ attribute: false }) axisLabelText?: ((
    label: string,
    index: number,
  ) => string | null) | undefined;
  /** Draws bar marks with rounded top corners. */
  @property({ type: Boolean, attribute: 'rounded-bars' }) roundedBars = false;
  /** Missing-value display mode (`'skip'` or `'gap-mark'`). */
  @property({ attribute: 'null-style' }) nullStyle: LyraLiteChartNullStyle = 'skip';
  /** Omits bar marks whose value is exactly `0`. */
  @property({ type: Boolean, attribute: 'skip-zero' }) skipZero = false;
  /** Calendar tick unit for prepared line series with epoch-millisecond x coordinates. */
  @property({ attribute: 'time-axis' }) timeAxis?: LyraChartTimeUnit;
  /** IANA time zone (or `'local'`) for `timeAxis` ticks and readouts; defaults to UTC. */
  @property({ attribute: 'time-zone' }) timeZone = '';
  /** Value-axis gutter width in px, or `'auto'` to measure rendered tick strings. */
  @property({ converter: autoNumberConverter, attribute: 'value-axis-gutter' }) valueAxisGutter?: number | 'auto';
  /** Fraction of a category slot reserved as inter-category gap (default `0.2`). */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-gap-ratio' }) barGapRatio?: number;
  /** Value mapping scale (`'linear'`, `'sqrt'` for bars, or `'logarithmic'`; attribute also accepts `'log'`). */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartScale(value) } }) scale: LyraLiteChartScale = 'linear';
  /** Alias of `scale` matching canvas charts. */
  @property({ attribute: 'scale-type', converter: { fromAttribute: (value) => normalizeLiteChartScale(value) } })
  get scaleType(): LyraLiteChartScale { return this.scale; }
  set scaleType(value: LyraLiteChartScale) { this.scale = value; }
  /** Horizontal numeric axis scale for `type="scatter"` (`'linear'` or `'logarithmic'`; attribute also accepts `'log'`). */
  @property({ attribute: 'x-scale', converter: { fromAttribute: (value) => normalizeLiteChartAxisScale(value) } })
  xScale: LyraLiteChartAxisScale = 'linear';
  /** Vertical numeric axis scale override (`'linear'`, `'sqrt'`, or `'logarithmic'`; attribute also accepts `'log'`). Overrides `scale` when set. */
  @property({ attribute: 'y-scale', converter: { fromAttribute: (value) => value === null ? undefined : normalizeLiteChartScale(value) } })
  yScale?: LyraLiteChartScale;
  /** Suppresses value-axis gridlines and tick labels. */
  @property({ type: Boolean, attribute: 'without-value-axis' }) withoutValueAxis = false;
  /** Visible cartesian axes (`'x' | 'y' | 'both' | 'none'`). */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value) } }) axes: LyraChartGrid = 'both';
  /** Visible cartesian grid lines (`'x' | 'y' | 'both' | 'none'`). */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value, 'y') } }) grid: LyraChartGrid = 'y';
  /** Minimum rendered bar/segment height in px for non-zero bar values. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'min-bar-height' }) minBarHeight?: number;
  /** Category indexes marked with `data-selected` and `aria-pressed="true"`. */
  @property({ attribute: false }) selectedIndices: readonly number[] = [];
  /** Accessible chart name; takes precedence over `label` and the default chart summary. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;
  /** Accessible chart name; a host `aria-label` wins. */
  @property() label: string | null = null;
  /** Optional accessible chart description. */
  @property() description: string | null = null;
  /** Enables category x-axis drag, keyboard, and reset zoom gestures. */
  @property({ type: Boolean }) zoomable = false;
  /** Applied x window in inclusive original category indexes, or `null` for resting view. */
  @property({ attribute: false }) xRange: LyraChartCategoryRange | null = null;
  /** Resting x window (`{ last }` or `{ startIndex, endIndex }`) when `xRange` is `null`. */
  @property({ attribute: false }) defaultWindow: LyraLiteChartDefaultWindow | null = null;
  /** Slides an applied `xRange` ending on the newest category as data appends. */
  @property({ type: Boolean, attribute: 'follow-latest' }) followLatest = false;
  /** Renders the overview sparkline strip with window-range sliders below the plot. */
  @property({ type: Boolean, attribute: 'with-overview' }) withOverview = false;
  @state() private pendingZoom: { anchor: number; focus: number } | null = null;

  /** Returns to the resting x window and emits cancelable `lr-zoom` when the window changes. */
  resetZoom(): void {
    this.zoom.reset();
  }

  @state() private plotWidth = 0;
  @state() private plotHeight = 0;
  @state() private fitMeasurementAvailable = false;
  #keepHydratedFitGeometry = false;
  #activeMarkIndex = 0;
  private get activeMarkIndex(): number { return this.#activeMarkIndex; }
  private set activeMarkIndex(index: number) {
    if (index === this.#activeMarkIndex) return;
    this.renderRoot?.querySelector(`[data-mark-index="${this.#activeMarkIndex}"]`)?.setAttribute('tabindex', '-1');
    this.#activeMarkIndex = index;
    this.renderRoot?.querySelector(`[data-mark-index="${index}"]`)?.setAttribute('tabindex', '0');
  }

  @query('svg') private svgEl?: SVGSVGElement;
  @query('canvas[part="plot-canvas"]') private canvasEl?: HTMLCanvasElement;
  @query('[part="canvas-crosshair"]') private crosshairEl?: HTMLElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  /** @internal */
  protected get resizeObserver(): ResizeObserver | undefined { return this.observer.resizeObserver; }

  #canvasFast?: LiteChartCanvasFast;
  #canvasGeometry?: LiteChartCanvasGeometry;
  #canvasPendingPaint?: Promise<void>;
  #canvasLastHit?: CanvasHitResult;
  #canvasCursorIndex = 0;

  readonly #themeWatcher = new ThemeWatcher(this, () => {
    const canvasThemeChanged = this.#canvasFast?.hasThemeChanged() ?? false;
    if (this.labelsFit.styleChanged() || canvasThemeChanged) {
      this.#directionCache = undefined;
      this.#canvasFast?.clearThemeCache();
      if (canvasThemeChanged && this.#canvasGeometry && this.canvasEl) this.#paintCanvas();
      requestContextUpdate(this);
    }
  });
  #refocusMarkAfterUpdate = false;
  #refocusChartAfterUpdate = false;
  #focusedHitGroup?: Element;

  #clearMarkFocusRing(): void {
    if (!this.#focusedHitGroup) return;
    this.#focusedHitGroup.removeAttribute('data-focus-visible');
    this.#focusedHitGroup = undefined;
  }

  #syncMarkFocusRing(target: EventTarget | null): void {
    const el = target && typeof (target as Node).nodeType === 'number' && (target as Node).nodeType === 1
      ? target as Element
      : null;
    const part = el?.getAttribute('part');
    const parent = el?.parentNode;
    const group = (part === 'bar' || part === 'point') && el!.matches(':focus-visible') &&
      parent && parent.nodeType === 1 && (parent as Element).classList.contains('mark-hit-group')
      ? parent as Element
      : null;
    if (this.#focusedHitGroup && this.#focusedHitGroup !== group) {
      this.#focusedHitGroup.removeAttribute('data-focus-visible');
    }
    this.#focusedHitGroup = group ?? undefined;
    if (group && !group.hasAttribute('data-focus-visible')) {
      group.setAttribute('data-focus-visible', '');
    }
  }
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  #lastDataTruncationAnnouncement = '';
  #isMounting = true;

  /** Appends one streamed category and retains a rolling window of the newest `maxPoints` categories. */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    const { inputs } = this;
    if (this.preparedData !== null) return;
    this.table.deferRows();
    this.table.streaming = true;
    const priorCount = this.model.recordCount();
    try {
      const bound = chartSeriesValueLimit(this.datasets.length, 1, inputs.mode().long);
      const requested = Math.max(0, finiteCount(maxPoints, 0));
      const limit = requested > 0 ? Math.min(requested, bound) : bound;
      let domainLength = this.labels.length;
      for (const series of this.datasets) domainLength = Math.max(domainLength, series.data.length);
      const retained = Math.min(domainLength + 1, limit);
      const start = domainLength + 1 - retained;
      const previousLabels = inputs._labels;
      const labels = new Array<string>(retained);
      for (let i = 0; i < retained - 1; i++) labels[i] = previousLabels[start + i] ?? '';
      labels[retained - 1] = typeof label === 'string'
        ? label
        : snapshotPublicCollection(label, this.ownerDocument?.defaultView) as string;
      inputs.seriesExtent = { count: this.datasets.length, domain: retained };
      inputs.setAppendedLabels(Object.freeze(labels));
      inputs.offsets.datasets = 0;
      inputs.sources.delete('datasets');
      this.requestUpdate('labels', previousLabels);
      const previous = inputs._datasets;
      inputs._datasets = Object.freeze(previous.map((series, index) => {
        const rawNext = values[index] ?? null;
        const nextValue = rawNext === null || typeof rawNext === 'number'
          ? rawNext
          : snapshotPublicCollection(rawNext, this.ownerDocument?.defaultView) as number | null;
        const colors = start && Array.isArray(series.colors) ? Object.freeze(series.colors.slice(start)) : series.colors;
        if (isNumericTypedArray(series.data)) {
          const Ctor = series.data instanceof Float32Array ? Float32Array : Float64Array;
          const nextTyped = new Ctor(retained);
          const copyLen = Math.max(0, Math.min(retained - 1, series.data.length - start));
          if (copyLen > 0) nextTyped.set(series.data.subarray(start, start + copyLen), 0);
          if (copyLen < retained - 1) nextTyped.fill(Number.NaN, copyLen, retained - 1);
          nextTyped[retained - 1] = typeof nextValue === 'number' && Number.isFinite(nextValue) ? nextValue : Number.NaN;
          return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: nextTyped });
        }
        const data = new Array<number | null>(retained);
        for (let i = 0; i < retained - 1; i++) data[i] = start + i < series.data.length ? series.data[start + i]! : null;
        data[retained - 1] = nextValue;
        return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: Object.freeze(data) });
      }));
      inputs.datasetsSources.isRebind('datasets', inputs._datasets, previous);
      inputs.datasetsTruncated = false;
      this.requestUpdate('datasets', previous);
      if (start > 0) inputs.shiftIndexes(start);
      this.zoom.followData(priorCount, retained, start);
      this.zoom.recordCount = retained;
    } finally {
      this.table.streaming = false;
    }
  }

  readonly #snapshots = new PngSnapshotController();

  /** Renders the current plot and theme to a PNG data URL on a detached canvas. */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    return captureLiteChartPngSnapshot(this, this.model, this.#snapshots, options, {
      svgEl: () => this.svgEl,
      canvasEl: () => this.#canvasGeometry ? this.canvasEl : undefined,
      awaitingFitMeasurement: () => this.awaitingFitMeasurement(),
      preparedInvalid: () => this.#preparedInvalid,
      setPlotSize: (width, height) => { this.plotWidth = width; this.plotHeight = height; },
    });
  }

  /** Returns a CSV snapshot, raw SVG markup, or synchronous PNG data URL. */
  exportData(format: LyraLiteChartExportFormat, options: LyraCsvTextOptions = {}): string {
    return exportLiteChartData(this, this.model, format, options, {
      locale: this.effectiveLocale,
      svgEl: this.svgEl,
      canvasEl: this.#canvasGeometry ? this.canvasEl : undefined,
      awaitingFitMeasurement: this.awaitingFitMeasurement(),
      refreshPreparedModel: () => this.#refreshPreparedModel(),
    });
  }

  /** Returns the rendered plot as a standalone SVG document, materializing assigned `slot="center"` text. */
  exportStandaloneSvg(): string {
    return exportLiteChartStandaloneSvg(this.svgEl, this.ownerDocument);
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (oldValue !== value && (name === 'dir' || name === 'lang')) {
      this.#directionCache = undefined;
    }
    if (oldValue !== value && (name === 'style' || name === 'class')) {
      this.#directionCache = undefined;
      this.labelsFit.invalidateStyle();
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitCategoryLabels();
      this.labelsFit.fitPlotLabels();
    }
  }

  /** Synchronizes the active category with categorical charts in the same document. */
  @property({ attribute: 'sync-group' }) syncGroup = '';
  /** Suppresses native mark titles and synchronized tooltips while keeping accessible names. */
  @property({ type: Boolean, attribute: 'without-tooltip' }) withoutTooltip = false;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.#detached.cancel()) {
      if (this.chartSync.enabled) this.chartSync.update(this.syncGroup, true);
      return;
    }
    this.requestUpdate();
    this.observer.arm();
  }

  readonly #detached = new DeferredTeardown(() => this.#teardownConnection());

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#snapshots.disconnect();
    this.#detached.schedule();
  }

  #teardownConnection(): void {
    if (this.plot.comparisonBounds) this.#showTimeReading();
    this.zoom.clearClickGuard();
    this.zoom.drag = undefined;
    this.zoom.overviewDrag = undefined;
    this.zoom.focusTarget = undefined;
    this.#refocusMarkAfterUpdate = false;
    this.#refocusChartAfterUpdate = false;
    this.zoom.refocusAfterReset = false;
    this.pendingZoom = null;
    this.preparedRequests.refresh();
    this.model.prepared = this.model.baseModel = undefined;
    this.model.preparedCache = undefined;
    this.model.dirty = true;
    this.table.clearDeferred();
    this.chartSync.disconnect();
    this.#lastDataTruncationAnnouncement = '';
    this.#isMounting = true;
    this.#clearMarkFocusRing();
    this.#directionCache = undefined;
    this.#canvasLastHit = undefined;
    this.#canvasGeometry = undefined;
    this.#canvasFast?.dispose();
    this.#canvasFast = undefined;
    this.labelsFit.invalidateStyle();
    this.observer.reset();
    this.requestUpdate('preparedView', null);
  }

  override adoptedCallback(): void {
    this.#detached.flush();
    this.preparedRequests.adopted();
    this.table.clearDeferred();
    this.chartSync.disconnect();
    super.adoptedCallback();
    this.#directionCache = undefined;
    this.labelsFit.invalidateStyle();
    this.requestUpdate();
    this.observer.reset();
    this.announcements.adopted();
    if (this.isConnected) this.#themeWatcher.hostConnected();
    else this.#themeWatcher.hostDisconnected();
    this.#refreshFitMeasurementAvailability();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.observer.arm();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const { model, zoom } = this;
    super.willUpdate(changed);
    if (changed.has('zoomable') || changed.has('withOverview') || changed.has('followLatest') || changed.has('timeAxis')) this.inputs.readmit();
    this.#refreshPreparedModel();
    const shouldSync = !this.loading && !this.#preparedInvalid && model.prepared?.kind !== 'series' && this.isConnected && typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '';
    if (this.chartSync.enabled !== shouldSync) this.chartSync.update(this.syncGroup, shouldSync);
    if (!this.hasUpdated) this.#keepHydratedFitGeometry = this.renderSlotPresence(false);
    this.seedFirstRenderState(() => { this.#refreshFitMeasurementAvailability(); });
    const marksChanged = this.model.changed || markKeys.some(name => changed.has(name));
    const recordCount = model.recordCount();
    if (marksChanged && !changed.has('xRange') && zoom.recordCount > 0 && recordCount !== zoom.recordCount) {
      zoom.followData(zoom.recordCount, recordCount, 0);
    }
    zoom.recordCount = recordCount;
    if ((marksChanged || changed.has('zoomable')) && !changed.has('pendingZoom') && this.pendingZoom) this.pendingZoom = null;
    if (!this.zoomable || !model.zoomSupported || (marksChanged && !changed.has('xRange'))) zoom.drag = undefined;
    if (!this.withOverview || !model.zoomSupported || (marksChanged && !changed.has('xRange'))) zoom.overviewDrag = undefined;
    if (!marksChanged) return;
    const active = shadowFocusTarget(this) ?? null;
    const hadFocusedMark = active?.hasAttribute('data-mark-index') ?? false;
    const priorPosition = Number(active?.getAttribute('data-mark-index') ?? this.activeMarkIndex);
    const datasetAttribute = active?.getAttribute('data-dataset-index');
    const indexAttribute = active?.getAttribute('data-index');
    const datasetIndex = datasetAttribute == null ? -1 : Number(datasetAttribute);
    const index = Number(indexAttribute);
    const marks = model.navigationMarks();
    const sameIdentity =
      hadFocusedMark && indexAttribute !== null && indexAttribute !== undefined
        ? marks.findIndex(
            (mark) => mark.index === index && (model.categoryInteraction || datasetAttribute == null || mark.datasetIndex === datasetIndex),
          )
        : -1;
    this.activeMarkIndex = marks.length
      ? sameIdentity >= 0
        ? sameIdentity
        : Math.min(Math.max(priorPosition, 0), marks.length - 1)
      : 0;
    this.#refocusMarkAfterUpdate = hadFocusedMark && marks.length > 0;
    this.#refocusChartAfterUpdate = hadFocusedMark && marks.length === 0;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('preparedData') || changed.has('timeComparison') || changed.has('hiddenDatasets') || changed.has('preparedView')) this.#showTimeReading();
    const wasMounting = this.#isMounting;
    this.model.changed = false;
    this.setAttribute('aria-busy', String(this.model.pending || this.loading));
    if (!wasMounting && this.#preparedInvalid && !this.#announcedPreparedInvalid) this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    this.#announcedPreparedInvalid = this.#preparedInvalid;
    this.#isMounting = false;
    if (changed.has('height')) syncChartHeight(this, this.height);
    const inputLimit = this.#inputLimitMessage();
    const sampling = this.#zoomSamplingHint() ? '' : this.#dataTruncationMessage();
    const dataTruncation = inputLimit && sampling ? [inputLimit, sampling].join(this.localize('chartSummarySeparator')) : inputLimit || sampling;
    if (wasMounting) {
      this.#lastDataTruncationAnnouncement = dataTruncation;
    } else if (dataTruncation !== this.#lastDataTruncationAnnouncement) {
      this.#lastDataTruncationAnnouncement = dataTruncation;
      if (dataTruncation) this.announcements.announcePolite(dataTruncation);
    }
    if (this.#refocusMarkAfterUpdate) {
      this.#refocusMarkAfterUpdate = false;
      this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${this.plot.normalizedMarkIndex()}"]`)?.focus();
    }
    if (this.#refocusChartAfterUpdate) {
      this.#refocusChartAfterUpdate = false;
      this.svgEl?.focus();
    }
    const panTarget = this.zoom.focusTarget;
    if (panTarget) {
      this.zoom.focusTarget = undefined;
      const marks = this.model.navigationMarks();
      let position = -1;
      marks.forEach((mark, i) => {
        if (this.model.categoryInteraction || mark.datasetIndex === panTarget.datasetIndex) {
          const best = marks[position];
          if (!best || Math.abs(mark.index - panTarget.index) < Math.abs(best.index - panTarget.index)) position = i;
        }
      });
      if (position >= 0) this.focusMark(position);
    }
    if (this.zoom.refocusAfterReset) {
      this.zoom.refocusAfterReset = false;
      const mark = this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${this.plot.normalizedMarkIndex()}"]`);
      if (mark) mark.focus();
      else this.svgEl?.focus();
    }
    let fitLabels = changed.size === 0;
    for (const name of changed.keys()) {
      if (!nonGeometryKeys.has(name)) { fitLabels = true; break; }
    }
    if (fitLabels) {
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitCategoryLabels();
      this.labelsFit.fitPlotLabels();
      this.labelsFit.syncStyleIfNeeded(this.model.forcedColors());
    }
    if (this.svgEl) this.observer.arm();
    else this.observer.reset();
    if (this.xLabel || this.yLabel || this.plot.bandRanges.length || this.annotations.length || this.observer.hasMeasuredTargets) {
      this.observer.syncMeasuredLabelTargets();
    }
    const dataChanged = syncKeys.some(name => changed.has(name));
    this.chartSync.update(this.syncGroup, !this.loading && !this.#preparedInvalid && this.model.prepared?.kind !== 'series', dataChanged);
    this.#syncCanvasPaint();
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    if (this.#canvasPendingPaint) await this.#canvasPendingPaint;
    return complete;
  }

  #useCanvasRenderer(): boolean {
    if (this.#renderer === 'svg') return false;
    if (this.loading || this.#preparedInvalid || this.awaitingFitMeasurement()) return false;
    const { model } = this;
    if (model.polar || this.#layout === 'scroll' || model.preparedActive) return false;
    if (model.type === 'bar' && (this.barX !== undefined || model.categoryInteraction)) return false;
    if (this.#renderer === 'canvas') return true;
    const threshold = finiteCount(this.canvasThreshold, 1_000);
    const zoom = model.zoomWindow();
    const windowLen = zoom ? zoom.end - zoom.start + 1 : model.recordCount();
    const visibleSeries = model.seriesVisibility().indexes.length;
    const totalPoints = windowLen * visibleSeries;
    if (totalPoints <= threshold) return false;
    return (
      this.inputs.hasTypedArrayData ||
      threshold !== 1_000 ||
      normalizeChartRecordLimit(this.maxRecords, MAX_LITE_CHART_RECORDS) > threshold ||
      model.type === 'scatter' ||
      (model.type === 'line' && !this.zoomable && !this.withOverview && totalPoints > 2_000)
    );
  }

  #paintCanvas(): void {
    const geom = this.#canvasGeometry;
    const canvas = this.canvasEl;
    if (!geom || !canvas || !this.#canvasFast) return;
    this.#canvasFast.paint(canvas, geom, this.model, this, {
      groupGap: finiteRange(this.barGapRatio ?? BAR_GROUP_GAP, BAR_GROUP_GAP, 0, 1),
      maxBarWidth: this.#effectiveMaxBarWidth(),
      minBarHeight: this.#effectiveMinBarHeight(),
      pointRadius: 4,
    });
  }

  #syncCanvasPaint(): void {
    if (!this.#canvasGeometry || !this.canvasEl) {
      this.#canvasLastHit = undefined;
      this.#canvasFast?.hideCrosshair(this.crosshairEl);
      return;
    }
    if (this.#canvasFast) {
      this.#paintCanvas();
      return;
    }
    if (canvasFastCtor) {
      this.#canvasFast = new canvasFastCtor(this);
      this.#paintCanvas();
      return;
    }
    canvasFastLoad ??= import('./lite-chart-canvas-fast.js').then(
      (mod) => (canvasFastCtor = mod.LiteChartCanvasFast),
      (error) => {
        canvasFastLoad = undefined;
        throw error;
      },
    );
    const pending = canvasFastLoad.then((Ctor) => {
      if (!this.isConnected || !this.#canvasGeometry || !this.canvasEl) return;
      this.#canvasFast ??= new Ctor(this);
      this.#paintCanvas();
    }, () => {});
    this.#canvasPendingPaint = pending.finally(() => {
      if (this.#canvasPendingPaint === pending) this.#canvasPendingPaint = undefined;
    });
  }

  readonly #onCanvasPointerMove = (event: PointerEvent): void => {
    const geom = this.#canvasGeometry;
    if (!geom || !this.#canvasFast) return;
    if (this.zoomable && this.model.zoomSupported) this.zoom.onPointerMove(event);
    if (this.zoom.drag) return;
    const pos = this.zoom.pointerSvgPosition(event);
    if (!pos) return;
    this.#canvasLastHit = this.#canvasFast.hoverAt(pos.x, pos.y, geom, this.model, this.crosshairEl);
  };

  readonly #onCanvasPointerLeave = (): void => {
    this.#canvasLastHit = undefined;
    this.#canvasFast?.hideCrosshair(this.crosshairEl);
  };

  readonly #onCanvasClick = (event: MouseEvent): void => {
    if (this.zoomable && this.model.zoomSupported) {
      this.zoom.clickCapture.handleEvent(event);
      if (event.defaultPrevented) return;
    }
    const geom = this.#canvasGeometry;
    if (!geom || !this.#canvasFast) return;
    const pos = this.zoom.pointerSvgPosition(event as PointerEvent);
    const hit = pos
      ? this.#canvasFast.hoverAt(pos.x, pos.y, geom, this.model, this.crosshairEl)
      : this.#canvasLastHit;
    if (!hit) return;
    this.#canvasLastHit = hit;
    this.emitPoint(hit.datasetIndex, hit.index);
  };

  readonly #onCanvasKeyDown = (event: KeyboardEvent): void => {
    const geom = this.#canvasGeometry;
    if (!geom || !this.#canvasFast) return;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') {
      this.#canvasLastHit = undefined;
      this.#canvasFast.hideCrosshair(this.crosshairEl);
      return;
    }
    const count = geom.endIndex - geom.startIndex + 1;
    if (count <= 0) return;
    const mirrored = this.model.categoriesReversed || (this.resolvedDirection() === 'rtl' && geom.kind === 'scatter');
    const forwardKey = mirrored ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = mirrored ? 'ArrowRight' : 'ArrowLeft';
    const current = Math.max(geom.startIndex, Math.min(geom.endIndex, this.#canvasCursorIndex));
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const datasetIndex = this.#canvasLastHit?.datasetIndex ?? this.model.seriesVisibility().indexes[0] ?? 0;
      this.emitPoint(datasetIndex, current);
      return;
    }
    let next = current;
    if (event.key === forwardKey || event.key === 'ArrowDown') next = Math.min(geom.endIndex, current + 1);
    else if (event.key === backwardKey || event.key === 'ArrowUp') next = Math.max(geom.startIndex, current - 1);
    else if (event.key === 'Home') next = geom.startIndex;
    else if (event.key === 'End') next = geom.endIndex;
    else return;
    event.preventDefault();
    this.#canvasCursorIndex = next;
    const datasetIndex = this.model.seriesVisibility().indexes[0] ?? 0;
    const rel = next - geom.startIndex;
    const pos = geom.reversed ? count - 1 - rel : rel;
    const x = geom.bandCentered
      ? geom.plotX + ((pos + 0.5) * geom.plotW) / count
      : count > 1
        ? geom.plotX + (pos / (count - 1)) * geom.plotW
        : geom.plotX + geom.plotW * 0.5;
    this.#canvasLastHit = { datasetIndex, index: next, x };
    this.#canvasFast.positionCrosshair(x, geom, this.crosshairEl);
    const label = this.model.datumLabel(datasetIndex, next);
    const rawVal = geom.kind === 'scatter'
      ? this.model.scatterPointAt(datasetIndex, next)?.y ?? null
      : this.model.datasets[datasetIndex]?.data[next] ?? null;
    const seriesLabel = normalizeLabel(this.model.datasets[datasetIndex]?.label) ?? this.localize('chartSeriesLabel');
    const announcement = this.localize('liteChartBarLabel', undefined, {
      series: seriesLabel,
      label,
      value: typeof rawVal === 'number' && Number.isFinite(rawVal)
        ? formatChartValue(rawVal, this.effectiveLocale)
        : this.localize('noData'),
    });
    this.liveRegion?.announce(announcement, { force: true });
  };

  #inputLimitMessage(): string {
    if (this.model.preparedActive) return '';
    if (!this.inputs.datasetsTruncated && !this.inputs.labelsTruncated) return '';
    const newest = this.inputs.admission.endsWith(':newest');
    if (this.#overridesSharedInputLimit(newest ? 'liteChartInputLimitLast' : 'liteChartInputLimitFirst')) {
      return this.localize('chartInputLimit');
    }
    return newest ? this.localize('liteChartInputLimitLast') : this.localize('liteChartInputLimitFirst');
  }

  #overridesSharedInputLimit(key: string): boolean {
    const has = (catalog: object, name: string) => Object.prototype.hasOwnProperty.call(catalog, name);
    if (has(this.strings, key)) return false;
    if (has(this.strings, 'chartInputLimit')) return true;
    const locale = this.renderMessageLocale;
    for (let tag = locale; tag; tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-')))) {
      const registered = getRegisteredLyraLocaleKeys(tag);
      if (registered.includes(key)) return false;
      if (registered.includes('chartInputLimit')) return true;
    }
    const english = getRegisteredLyraLocaleKeys('en');
    return english.includes('chartInputLimit') && !english.includes(key);
  }

  #zoomSamplingHint(): boolean {
    return (this.zoomable || this.withOverview) && this.model.zoomSupported && !this.#hasCustomDataTable() &&
      this.model.generatedDataIsSampled();
  }

  #dataTruncationMessage(): string {
    if (this.#zoomSamplingHint()) return this.localize('liteChartZoomSampled');
    if (this.model.generatedDataIsSampled()) {
      return this.localize(this.#hasCustomDataTable() ? 'chartPlotSampled' : 'chartDataSampled');
    }
    return this.model.generatedDataIsSampled(this.model.recordSample()) ? this.localize('chartPlotSampled') : '';
  }

  #hasCustomDataTable(): boolean {
    return !this.renderSlotPresence(false) && hasSlottedChartDataTable(this);
  }

  private awaitingFitMeasurement(): boolean {
    return (
      this.layout === 'fit' &&
      this.fitMeasurementAvailable &&
      !this.#keepHydratedFitGeometry &&
      (this.plotWidth <= 0 || this.plotHeight <= 0)
    );
  }

  #refreshFitMeasurementAvailability(): void {
    this.fitMeasurementAvailable = typeof this.ownerDocument?.defaultView?.ResizeObserver === 'function';
  }

  private activationGeneration = 0;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (!this.model) return super.requestUpdate(...args);
    if (args[0] === undefined || preparedDataKeys.has(args[0])) {
      this.model.dirty = true;
      this.preparedRequests?.refresh();
    }
    if (args[0] === undefined || args[0] === LYRA_CONTEXT_UPDATE || args[0] === 'locale' || args[0] === 'lang' || args[0] === 'dir' || args[0] === 'axes' || args[0] === 'type') {
      if (args[0] !== 'axes' && args[0] !== 'type') this.#directionCache = undefined;
      this.labelsFit?.invalidateStyle();
    }
    if (args[0] === 'missingCategories') this.model.preparedCache = undefined;
    if (args[0] !== undefined && liteLabelKeys.has(args[0])) this.model.marksMemo = this.model.listedMarksMemo = undefined;
    this.model.forcedColorsMemo = undefined;
    if (this.table && (args[0] === undefined || liteTableKeys.has(args[0]))) {
      this.table.rows = undefined;
      this.table.listMemo = undefined;
      if (!this.table.streaming || this.dataTableVisible) this.table.clearDeferred();
    }
    if (args[0] === undefined || liteActivationKeys.has(args[0])) this.activationGeneration++;
    super.requestUpdate(...args);
  }

  private onMarkFocus(index: number): void {
    const marks = this.model.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    this.plot.publishSyncMark(marks[index]!);
    if (this.plot.comparisonBounds) this.#showTimeReading(this.model.prepared?.series[marks[index]!.datasetIndex]?.samples[marks[index]!.index]?.x);
    const mark = marks[index]!;
    const announcement = this.model.categoryInteraction && mark.value !== null
      ? this.renderRoot.querySelector(`[data-mark-index="${index}"]`)?.getAttribute('aria-label')
      : this.plot.withBandContext(this.table.markAnnouncement(index, marks), mark.index);
    if (announcement) this.liveRegion?.announce(announcement, { force: true });
  }

  private focusMark(index: number): void {
    const marks = this.model.navigationMarks();
    if (!marks[index]) return;
    this.activeMarkIndex = index;
    void this.updateComplete.then(() => {
      const mark = this.renderRoot.querySelector<SVGGraphicsElement>(`[data-mark-index="${index}"]`);
      if (!mark) return;
      if (shadowFocusTarget(this) === mark) this.onMarkFocus(index);
      else mark.focus();
    });
  }

  #effectiveMinBarHeight(): number | undefined {
    return this.minBarHeight == null
      ? undefined
      : finiteRange(this.minBarHeight, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
  }

  #effectiveMaxBarWidth(): number | undefined {
    if (typeof this.maxBarWidth === 'number') {
      const explicit = finiteNumber(this.maxBarWidth, Number.NaN);
      if (Number.isFinite(explicit) && explicit > 0) {
        return finiteRange(explicit, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
      }
    }
    return this.labelsFit.plotMetrics().maxBarWidth;
  }

  #emitCategory({ index, label }: InteractiveMark): void {
    if (this.isConnected) this.emit('lr-category-activate', { index, label });
  }

  private emitPoint(datasetIndex: number, index: number): void {
    if (!this.isConnected) return;
    const generation = this.activationGeneration;
    const model = this.model.prepared;
    if (model && !emitPreparedSourceSelection((name, detail) => this.emit(name, detail), model, datasetIndex, index)) return;
    if (!this.isConnected || generation !== this.activationGeneration) return;
    const label = this.model.datumLabel(datasetIndex, index);
    const value = this.model.type === 'scatter'
      ? (this.model.scatterPointAt(datasetIndex, index)?.y ?? null)
      : (this.model.datasets[datasetIndex]?.data[index] ?? null);
    this.emit('lr-datum-activate', {
      kind: this.model.polar ? 'slice' : this.model.type === 'bar' ? 'bar' : 'point',
      datasetIndex,
      index,
      label,
      value,
    });
    if (!this.isConnected || generation !== this.activationGeneration) return;
    this.emit('lr-point-activate', { datasetIndex, index, label, value });
  }

  private syncPresentation(label: string, sourceIndex?: number): ChartSyncPresentation | undefined {
    const { model, plot } = this;
    const marks = model.interactiveMarks();
    let index = sourceIndex ?? undefined;
    if (index === undefined) {
      for (const mark of marks) {
        if (mark.label === label && (index === undefined || mark.index < index)) index = mark.index;
      }
    }
    if (!this.svgEl) return undefined;
    const gapMarks = this.svgEl.querySelectorAll<SVGRectElement>('[part="gap-mark"]');
    if (sourceIndex === undefined) {
      for (const gap of gapMarks) {
        const candidate = Number(gap.dataset['index']);
        if (model.labels[candidate] === label && (index === undefined || candidate < index)) index = candidate;
      }
    }
    if (sourceIndex === undefined && plot.bandRanges.length) {
      for (const candidate of plot.syncCategoryPositions.keys()) {
        if ((index === undefined || candidate < index) && model.labels[candidate] === label &&
          plot.bandRanges.some(range => range.start <= candidate && candidate <= range.end)) index = candidate;
      }
    }
    if (index === undefined || model.labels[index] !== label) return undefined;
    const matched = marks.filter((mark): mark is InteractiveMark & { value: number } =>
      mark.index === index && mark.value !== null);
    const context = plot.bandContext(index);
    const categoryGap = this.svgEl.querySelector<SVGRectElement>(`[part="category-gap"][data-index="${index}"]`);
    const gaps = Array.from(gapMarks).filter(gap => Number(gap.dataset['index']) === index);
    const target = categoryGap ?? gaps[0] ?? (matched.length ? this.svgEl.querySelector<SVGGraphicsElement>(
      `[data-dataset-index="${matched[0]!.datasetIndex}"][data-index="${index}"]`,
    ) : context.length && plot.syncCategoryPositions.has(index) ? this.svgEl : undefined);
    const container = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    if (!target || !container || !target.getClientRects().length) return undefined;
    const bounds = container.getBoundingClientRect();
    const matrix = this.svgEl.getScreenCTM();
    if (!matrix) return undefined;
    const presentation = {
      container,
      x: matrix.a * (plot.syncCategoryPositions.get(index) ?? 0) + matrix.e - bounds.left + container.scrollLeft,
      top: matrix.d * plot.syncPlot.y + matrix.f - bounds.top + container.scrollTop,
      height: Math.abs(matrix.d * plot.syncPlot.height),
    };
    if (this.withoutTooltip) return presentation;
    const rows = matched.map((mark) => {
      const series = model.datasets[mark.datasetIndex]?.label ?? '';
      return model.resolvePointText(mark.label, mark.value, mark.datasetIndex, mark.index) ??
        this.localize('liteChartBarLabel', undefined, {
          series, label: mark.label, value: formatChartValue(mark.value, this.effectiveLocale),
        });
    });
    for (const gap of gaps) rows.push(model.gapLabel(Number(gap.dataset['datasetIndex']), index));
    if (categoryGap) rows.push(this.localize('noData'));
    rows.push(...context);
    return { ...presentation, tooltip: { title: label, rows } };
  }

  private onPointKeyDown(e: KeyboardEvent, datasetIndex: number, index: number, markIndex: number, category?: InteractiveMark): void {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
    if (this.zoom.extendSelection(e, category?.index ?? index)) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isRepeatedActivationKey(e)) return;
      this.onMarkFocus(markIndex);
      if (category) this.#emitCategory(category);
      else if (datasetIndex >= 0) this.emitPoint(datasetIndex, index);
      return;
    }
    const marks = this.model.navigationMarks();
    if (!marks.length) return;
    const mirrored =
      (this.effectiveDirection === 'rtl' && (this.model.polar || this.model.prepared?.kind === 'series')) ||
      (!this.model.polar && this.model.prepared?.kind !== 'series' && this.model.categoriesReversed);
    const forwardKey = mirrored ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = mirrored ? 'ArrowRight' : 'ArrowLeft';
    let next = markIndex;
    if (e.key === forwardKey || e.key === 'ArrowDown') next = Math.min(marks.length - 1, markIndex + 1);
    else if (e.key === backwardKey || e.key === 'ArrowUp') next = Math.max(0, markIndex - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = marks.length - 1;
    else return;
    if (next === markIndex && e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && this.zoom.pan(e, marks[markIndex])) return;
    e.preventDefault();
    this.focusMark(next);
  }

  override render(): TemplateResult {
    this.plot.comparisonBounds = undefined;
    this.#refreshPreparedModel();
    if (this.loading) return html`<div part="base" data-loading><span class="lr-loading-block" part="loading" aria-hidden="true"></span></div>`;
    if (this.#preparedInvalid) return html`<div part="base"><p part="description error">${this.localize('chartPreparedUnavailable')}</p></div>`;
    return this.renderChart();
  }

  #fixedBarSlotWidth(n: number): number | undefined {
    const requested = typeof this.barSlotWidth === 'number'
      ? finiteNumber(this.barSlotWidth, 0)
      : 0;
    if (requested <= 0) return undefined;
    const maxSlot = n > 0 ? MAX_SCROLL_CONTENT_WIDTH / n : MAX_SCROLL_CONTENT_WIDTH;
    return finiteRange(requested, 0, 0, maxSlot);
  }

  private renderChart(): TemplateResult {
    const { model, zoom } = this;
    const direction: ChartTextDirection = this.resolvedDirection() === 'rtl' ? 'rtl' : 'ltr';
    const recordSample = model.recordSample();
    const awaitingFitMeasurement = this.awaitingFitMeasurement();
    const h = finiteRange(this.plotHeight || 200, 200, 0, MAX_SCROLL_CONTENT_WIDTH);
    const measuredWidth = finiteRange(this.plotWidth || 400, 400, 0, MAX_SCROLL_CONTENT_WIDTH);
    const canvasActive = this.#useCanvasRenderer();
    const plot = model.polar
      ? { width: measuredWidth, canvasGeometry: undefined, content: awaitingFitMeasurement ? nothing : this.plot.renderPolarPlot(measuredWidth, h) }
      : model.type === 'scatter'
        ? renderScatterPlot(this.plot, measuredWidth, h, awaitingFitMeasurement, canvasActive)
        : renderCartesianPlot(this.plot, measuredWidth, h, awaitingFitMeasurement, canvasActive);
    this.#canvasGeometry = canvasActive ? plot.canvasGeometry : undefined;
    const showCanvas = this.#canvasGeometry !== undefined;
    const datasetLabels = recordSample.seriesIndexes
      .filter((datasetIndex) => !model.boundOnly(datasetIndex))
      .map((datasetIndex) => normalizeLabel(model.datasets[datasetIndex]!.label))
      .filter((label): label is string => label !== undefined);
    const chartLabel =
      this.hostAccessibleLabel === '' ? '' : normalizeLabel(this.hostAccessibleLabel) ??
      (normalizeLabel(this.label) ||
        (datasetLabels.length
          ? getListFormat(this.effectiveLocale, { type: 'conjunction' }).format(datasetLabels)
          : '') ||
        this.localize('chart'));
    const marksForA11y = model.interactiveMarks();
    const showTableTotals = model.type === 'bar' && this.stacked && this.tableTotals;
    const dataTruncation = this.#dataTruncationMessage();
    const inputLimit = this.#inputLimitMessage();
    const hasCustomDataTable = this.#hasCustomDataTable();
    const tableSample = hasCustomDataTable ? undefined : model.tableSample();
    const description = this.#preparedDescription();
    const zoomEnabled = this.zoomable && model.zoomSupported;
    const resettable = (this.zoomable || this.withOverview) && model.zoomSupported && model.zoomResettable;
    const overview = model.polar ? nothing : zoom.renderOverview(model.recordCount(), zoom.bounds.x, zoom.bounds.width);
    const zoomRange = model.zoomWindow();

    return html`
      <div
        part="base"
        data-legend-position=${this.withLegend ? chartChromeLegendPlacement(this.legendPosition) : nothing}
        ?data-table-toggle=${this.dataTableToggle}
        ?data-overview=${overview !== nothing}
        ?data-zoom-chrome=${(this.zoomable || this.withOverview) && model.zoomSupported}
        @keydown=${zoom.onKeyDown}
      >
        <svg
          @focusin=${(e: FocusEvent) => this.#syncMarkFocusRing(e.target)}
          @pointerdown=${zoomEnabled ? zoom.onPointerDown : nothing}
          @pointermove=${showCanvas ? this.#onCanvasPointerMove : this.plot.comparisonBounds ? this.#comparisonPointer : zoomEnabled ? zoom.onPointerMove : nothing}
          @pointerup=${zoomEnabled ? zoom.onPointerUp : nothing}
          @pointercancel=${zoomEnabled ? zoom.onPointerCancel : nothing}
          @click=${showCanvas ? this.#onCanvasClick : zoomEnabled ? zoom.clickCapture : nothing}
          @dblclick=${zoomEnabled ? zoom.onDoubleClick : nothing}
          @pointerleave=${showCanvas ? this.#onCanvasPointerLeave : this.plot.comparisonBounds ? () => this.#showTimeReading() : nothing}
          @keydown=${showCanvas ? this.#onCanvasKeyDown : nothing}
          @focusout=${() => {
            this.#clearMarkFocusRing();
            if (showCanvas) this.#canvasFast?.hideCrosshair(this.crosshairEl);
            if (this.plot.comparisonBounds) this.#showTimeReading();
          }}
          ?data-zoomable=${zoomEnabled}
          ?data-forced-colors=${model.forcedColors()}
          viewBox="0 0 ${plot.width} ${h}"
          style=${styleMap(!model.polar && this.layout === 'scroll' ? { 'inline-size': `${plot.width}px` } : {})}
          role="group"
          aria-label=${chartLabel}
          aria-describedby=${description ? this.plot.descriptionId : nothing}
          tabindex=${!awaitingFitMeasurement && !showCanvas && marksForA11y.length ? '-1' : '0'}
        >
          ${this.plot.renderForcedColorPatterns()}
          ${plot.content}
        </svg>
        ${showCanvas ? html`<canvas part="plot-canvas" aria-hidden="true"></canvas><div part="canvas-crosshair" aria-hidden="true" hidden></div>` : nothing}
        ${overview}
        ${resettable ? html`<button part="reset-zoom-button" type="button" @click=${() => this.resetZoom()}><span>${this.localize('resetZoom')}</span></button>` : nothing}
        ${this.plot.comparisonBounds && !this.withoutTooltip ? html`<output part="time-readout" aria-live="off" id=${this.plot.comparisonOutputId}></output>` : nothing}
        <lr-live-region part="live-region"></lr-live-region>
        ${description ? html`<p part="description" id=${this.plot.descriptionId} class="sr-only">${description}</p>` : nothing}
        ${this.model.pending ? html`<p part="description">${this.localize('loading')}</p>` : nothing}
        ${this.model.failed ? html`<p part="description error">${this.localize('chartPreparedUnavailable')}</p>` : nothing}
        ${inputLimit || dataTruncation ? html`<div class="notices">
          ${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}
          ${renderChartDataTruncation(dataTruncation, this.#zoomSamplingHint())}
        </div>` : nothing}
        ${renderChartDataTableToggle(this.dataTableToggle, this.dataTableVisible, this.#dataTableId,
          this.dataTableToggle ? this.localize('chartData') : '', () => this.#toggleDataTable())}
        <div
          id=${this.#dataTableId}
          part="data-table"
          ?data-visually-hidden=${!this.dataTableVisible}
        >
          <slot name="data-table" @slotchange=${() => this.requestUpdate()}></slot>
          ${zoomRange && !hasCustomDataTable ? html`<p part="zoom-range" class=${this.dataTableVisible ? nothing : 'sr-only'}
            >${zoom.rangeText(zoomRange.start, zoomRange.end)}</p>` : nothing}
          ${hasCustomDataTable ? nothing : model.prepared?.kind !== 'series' && model.type !== 'scatter' &&
              (model.polar || tableSample!.missing.size > 0 || model.datasets.length > 1 || model.datasets.some(series => model.displaysGaps(series)))
          ? html`<table part="table" class=${this.dataTableVisible ? nothing : 'sr-only'}>
              <caption>${this.localize('chartData')}</caption>
              <thead>
                <tr>
                  <th scope="col">${this.localize('chartCategory')}</th>
                  ${tableSample!.seriesIndexes.map((datasetIndex) => {
                    const series = model.datasets[datasetIndex]!;
                    return html`<th scope="col">${isolateHtml(
                      normalizeLabel(series.label) ?? this.localize('chartSeriesLabel'),
                      direction,
                    )}</th>`;
                  })}
                  ${showTableTotals ? html`<th scope="col">${this.localize('chartTotal')}</th>` : nothing}
                </tr>
              </thead>
              <tbody>
                ${this.table.renderDataTableRows()}
              </tbody>
            </table>`
          : html`<ul
              part="data-list"
              class=${this.dataTableVisible ? nothing : 'sr-only'}
              aria-label=${this.localize('chartData')}
            >
              ${this.table.dataListItems(model.listedMarks())}
            </ul>`}
        </div>
        ${this.withLegend
          ? renderLiteChartLegend(this, model, {
              direction,
              locale: this.effectiveLocale,
              legendDisplay: this.legendDisplay,
              legendText: this.legendText,
              marks: marksForA11y,
              legendIndexes: recordSample.legendIndexes,
              focusMark: (ordinal) => this.focusMark(ordinal),
              toggleDatasets: (indexes) => this.#toggleDatasets(indexes),
              localize: (key) => this.localize(key),
            })
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-lite-chart': LyraLiteChart;
  }
}
