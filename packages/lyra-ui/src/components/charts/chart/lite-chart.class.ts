import type { LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
import type { LyraChartTimeUnit } from './lite-chart-calendar-ticks.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import type { LyraChartAnnotation } from './chart-types.js';
import type { LyraChartCategoryRange } from './chart-category-zoom.js';
import type { LyraLiteChartCategoryBand } from './lite-chart-category-bands.js';
import { tag } from '../../../internal/prefix.js';
import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { skipsLiteChartExportPreload, syncChartHeight } from './chart-surface-shared.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from '../../../internal/context-update.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { chartDataTableVisible, hasSlottedChartDataTable } from './chart-data-table.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, type ComplexAttributeConverter, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import type { PngSnapshotController, LyraChartSnapshotOptions } from '../../../internal/png-snapshot.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { styles } from './lite-chart.styles.js';
import { loadingBlockStyles } from '../../../internal/loading-block.styles.js';
import { bidiStyles, type ChartTextDirection } from './chart-bidi.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import {
  normalizeChartChromeLegendPosition,
  type LyraChartChromeLegendPosition,
} from './chart-chrome.js';
import type { LyraChartFormatter, LyraChartLegendDisplay } from './chart.class.js';
import { LiteChartModel, normalizeLiteChartAxisScale, normalizeLiteChartScale, normalizeLiteChartType, MAX_SCROLL_CONTENT_WIDTH } from './lite-chart-model.js';
import type { LiteChartZoom } from './lite-chart-zoom.js';
import { LiteChartPlot, liteChartParts } from './lite-chart-plot.js';
import { LiteChartInputs } from './lite-chart-inputs.js';
import { LiteChartLabelFit } from './lite-chart-label-fit.js';
import { mapFeatureLoader } from '../../../internal/map-feature-loader-core.js';
import { LiteChartTable } from './lite-chart-table.js';
import { exportLiteChartCsv } from './lite-chart-export-csv.js';
import { LiteChartObserver, resolvedValueAxisGutter } from './lite-chart-observer.js';
import { LiteChartCanvasController, LITE_CHART_STREAM_UPDATE } from './lite-chart-canvas-controller.js';
import { LiteChartPreparedController } from './lite-chart-prepared-controller.js';
import { LiteChartInteraction } from './lite-chart-interaction.js';
import {
  liteChartDataTruncationMessage,
  liteChartInputLimitMessage,
  liteChartZoomSamplingHint,
  renderLiteChartTemplate,
  type LiteChartMessageKey,
} from './lite-chart-template.js';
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
  LyraLiteChartExportOptions,
  LyraLiteChartTableCellFormatter,
  LyraLiteChartEventMap,
} from './lite-chart-host.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartAnnotationsUnavailable, LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointCoordinates, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_chartValuePercentageLabel, LYRA_DEFAULT_chartZoomUnavailable, LYRA_DEFAULT_liteChartBarLabel, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartInputLimitFirst, LYRA_DEFAULT_liteChartInputLimitLast, LYRA_DEFAULT_liteChartMarkSummary, LYRA_DEFAULT_liteChartOverviewEnd, LYRA_DEFAULT_liteChartOverviewStart, LYRA_DEFAULT_liteChartOverviewWindow, LYRA_DEFAULT_liteChartZoomRange, LYRA_DEFAULT_liteChartZoomReset, LYRA_DEFAULT_liteChartZoomSampled, LYRA_DEFAULT_liteChartZoomSelection } from '../../../internal/default-strings/charts.generated.js';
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
const loadLiteChartExportSvg = /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-export.js'));
const loadLiteChartExportPng = /* @__PURE__ */ mapFeatureLoader(() => import('./lite-chart-export-png.js'));
const liteActivationKeys = new Set<PropertyKey>(['barInteraction', 'missingCategories', 'hiddenDatasets', 'datasets', 'labels', 'preparedData', 'preparedView', 'type', 'maxRecords', 'stacked']);
/** Read at once, unlike prepared data, which keeps its shown model until the update. */
const liteDatumKeys = new Set<PropertyKey>(['datasets', 'labels', 'type']);

const LITE_CHART_LAYOUT = literalSetConverter<LyraLiteChartLayout>(['fit', 'scroll'], 'fit');
const LITE_CHART_RENDERER = literalSetConverter<LyraLiteChartRenderer>(['auto', 'svg', 'canvas'], 'auto');
const LITE_CHART_LEGEND_DISPLAY = literalSetConverter<LyraChartLegendDisplay>(['auto', 'label', 'value', 'percentage', 'value-percentage'], 'auto');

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
 * @event lr-datum-activate - A bar, point, or slice was activated.
 * @event lr-zoom-request - Cancelable proposal of a category x-window zoom, pan, or reset, before `xRange` changes.
 * @event lr-zoom - The accepted x window was applied to `xRange`. Not cancelable.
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
 * @csspart error - Visible message for a failed prepared input, or for a plot, its bands or its annotations that could not load.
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
 * @cssprop [--lr-chart-data-table-toggle-border-color=var(--lr-color-border)] - Shared chart-family fallback for the resting border color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-bg=var(--lr-color-surface)] - Shared chart-family fallback for the resting background of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-color=var(--lr-color-text)] - Shared chart-family fallback for the resting text color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-inline-size=auto] - Shared chart-family fallback for the inline size of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-justify=auto] - Shared chart-family fallback for the grid inline alignment of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-hover-bg=var(--lr-color-brand-quiet)] - Shared chart-family fallback for the hover background of the data-table toggle.
 * @cssprop --lr-chart-data-table-toggle-active-bg - Shared chart-family fallback for the pressed background of the data-table toggle.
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
    chartAnnotationsUnavailable: LYRA_DEFAULT_chartAnnotationsUnavailable,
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
    chartValuePercentageLabel: LYRA_DEFAULT_chartValuePercentageLabel,
    chartZoomUnavailable: LYRA_DEFAULT_chartZoomUnavailable,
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
    (label, index) => this.plot.syncPresentation(label, index),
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
    stream: () => this.inputs.streamBuffer,
    polarModule: () => this.plot?.polarModule,
    categoryBandsModule: () => this.plot?.categoryBandsModule,
  });

  private readonly inputs = new LiteChartInputs(this, this.model);
  private readonly labelsFit = new LiteChartLabelFit(this, this.model.view, () => this.svgEl);
  private readonly observer = new LiteChartObserver(this, this.labelsFit, {
    svg: () => this.svgEl,
    // The size can arrive while hydration still waits for a plot part. The hydrating render must
    // match the server markup, so the size applies after it.
    onPlotSize: (width, height) => this.updateBrowserDerivedState(() => this.#setPlotSize(width, height)),
  });

  #setPlotSize(width: number, height: number): void {
    const hasBox = width > 0 && height > 0;
    this.labelsFit.setObservedLayout(hasBox);
    // Preserve the last measured plot geometry when hidden (0x0) so toggling visibility at an
    // unchanged allocation does not tear down and rebuild the SVG marks.
    if (!hasBox && this.plotWidth > 0 && this.plotHeight > 0 && this.isConnected) return;
    if (!this.#keepHydratedFitGeometry || hasBox) {
      const unchanged = !this.#keepHydratedFitGeometry && this.plotWidth === width && this.plotHeight === height;
      this.#keepHydratedFitGeometry = false;
      if (unchanged) {
        if (hasBox && this.labelsFit.consumeDeferredFit()) {
          this.labelsFit.fitAxisTitles();
          this.labelsFit.fitCategoryLabels();
          this.labelsFit.fitPlotLabels();
          this.labelsFit.syncStyleIfNeeded(this.model.forcedColors());
        }
        return;
      }
      this.plotWidth = width;
      this.plotHeight = height;
    }
  }

  // @renderController LiteChartTable
  private readonly table = new LiteChartTable(this, this.model, {
    visible: () => this.dataTableVisible,
    slotted: () => this.#hasCustomDataTable(),
    refresh: () => super.requestUpdate(),
  });

  // @renderController LiteChartZoom
  private zoom?: LiteChartZoom;
  #zoomRecordCount = -1;

  #createZoom(ZoomCtor: typeof LiteChartZoom): LiteChartZoom {
    const instance = new ZoomCtor(this, this.model, {
      svg: () => this.svgEl,
      available: () => {
        if (!this.isConnected || this.loading) return false;
        this.prepared.refreshModel();
        return !this.prepared.invalid && this.model.zoomSupported;
      },
      selection: () => this.pendingZoom,
      select: selection => { this.pendingZoom = selection; },
      refocus: () => { this.interaction.refocusMarkAfterUpdate = true; },
      announce: text => this.announcements.announcePolite(text),
      propose: detail => this.emit('lr-zoom-request', detail, { cancelable: true }),
      notify: detail => { this.emit('lr-zoom', detail); },
    });
    instance.bounds = this.plot.plotBounds;
    return instance;
  }

  #needsZoom(): boolean {
    return this.zoomable || this.withOverview || this.xRange !== null || this.defaultWindow !== null;
  }

  #loadedZoom(): LiteChartZoom | undefined {
    const Ctor = liteChartParts.zoom.loaded?.LiteChartZoom;
    if (!this.zoom && Ctor) this.zoom = this.#createZoom(Ctor);
    return this.zoom;
  }

  // @renderController LiteChartPlot
  private readonly plot = new LiteChartPlot(this, this.model, {
    zoom: () => this.zoom,
    preparedModule: () => this.prepared.loadedModule,
    selectedMark: () => this.interaction.activeMarkIndex,
    activate: (dataset, index) => this.interaction.emitPoint(dataset, index),
    activateCategory: mark => this.interaction.emitCategory(mark),
    focus: index => this.interaction.onMarkFocus(index),
    keyDown: (event, dataset, index, ordinal, category) =>
      this.interaction.onPointKeyDown(event, dataset, index, ordinal, category),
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

  private readonly prepared = new LiteChartPreparedController(this, this.model, this.plot, this.table, {
    svgEl: () => this.svgEl,
    updateComplete: () => this.updateComplete,
    effectiveLocale: () => this.effectiveLocale,
    effectiveDirection: () => this.effectiveDirection,
    localize: this.localize.bind(this),
    announceAssertive: (text) => this.announcements.announceAssertive(text),
  });

  private readonly interaction = new LiteChartInteraction(this, this.model, this.plot, this.table, {
    svgEl: () => this.svgEl,
    zoom: () => this.zoom,
    updateComplete: () => this.updateComplete,
    effectiveDirection: () => this.effectiveDirection,
    showTimeReading: (time) => this.prepared.showTimeReading(time),
    announceLive: (text) => announceVia(this.liveRegion, this.announcements, text),
    emit: this.emit.bind(this),
  });

  private readonly canvasCtrl = new LiteChartCanvasController(this, this.model, this.plot, this.inputs, this.table, {
    svgEl: () => this.svgEl,
    canvasEl: () => this.canvasEl,
    crosshairEl: () => this.crosshairEl,
    zoom: () => this.zoom,
    preparedInvalid: () => this.prepared.invalid,
    dataTableVisible: () => this.dataTableVisible,
    effectiveMaxBarWidth: () => this.#effectiveMaxBarWidth(),
    effectiveMinBarHeight: () => this.#effectiveMinBarHeight(),
    effectiveLocale: () => this.effectiveLocale,
    localize: this.localize.bind(this),
    emitPoint: (dataset, index) => this.interaction.emitPoint(dataset, index),
    announce: (text) => announceVia(this.liveRegion, this.announcements, text),
    requestStreamUpdate: () => super.requestUpdate(...LITE_CHART_STREAM_UPDATE),
  });

  /** Rendering type (`'bar'`, `'line'`, `'scatter'`, `'pie'`, or `'doughnut'`). Pie and doughnut use one categorical series. Unknown values fall back to bar. */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartType(value) } })
  type: LyraLiteChartType = 'bar';
  /** Property-only immutable whole-source summary taking precedence over `labels` and `datasets`. */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;
  /** Colors for prepared series, as `[seriesId, color]` pairs. */
  @property({ attribute: false }) seriesColors: LyraLiteChartSeriesColors = [];

  /** Resolves one original source position and adds a bounded isolated overlay. */
  revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean> {
    return this.prepared.revealSourcePoint(ref);
  }

  /** Compare prepared lines across independent timestamps, with bound pairs, dashes, and readouts. */
  @property({ attribute: false }) timeComparison?: LyraLiteChartTimeComparison;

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
    return this.inputs.streamBuffer ? this.inputs.streamBuffer.materializeLabels() : this.inputs._labels;
  }
  set labels(value: readonly string[]) {
    const hadStream = this.inputs.streamBuffer !== undefined;
    if (this.inputs.isRebind('labels', value)) return;
    const previous = this.labels;
    if (hadStream) {
      this.canvasCtrl.cancelStreamRepaint();
      this.inputs.materializeStreamBuffer(false, true);
    }
    this.inputs.admitLabels(value);
    this.requestUpdate('labels', previous);
  }

  /** Maximum sampled records across all series (default 1,000; hard maximum 5,000). */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;

  /** Series with an array `data` payload; clone-owned bounded snapshot. */
  @property({ attribute: false })
  get datasets(): readonly LyraLiteChartSeries[] {
    return this.inputs.streamBuffer ? this.inputs.streamBuffer.materializeDatasets() : this.inputs._datasets;
  }
  set datasets(value: readonly LyraLiteChartSeries[]) {
    const hadStream = this.inputs.streamBuffer !== undefined;
    if (this.inputs.isRebind('datasets', value)) return;
    const previous = this.datasets;
    if (hadStream) {
      this.canvasCtrl.cancelStreamRepaint();
      this.inputs.materializeStreamBuffer(true, false);
    }
    this.inputs.admitDatasets(value);
    this.requestUpdate('datasets', previous);
  }

  /**
   * Renders the optional DOM legend row when enabled. Deliberately opt-in (default `false`),
   * unlike `lr-chart`'s default-on `withoutLegend`, because single-series and compact lite charts
   * typically label marks directly without a legend row.
   */
  @property({ type: Boolean, attribute: 'with-legend', reflect: true }) withLegend = false;
  /** Legend item readout mode: `'auto'`, `'label'`, `'value'`, `'percentage'`, or `'value-percentage'`. */
  @property({ attribute: 'legend-display', converter: LITE_CHART_LEGEND_DISPLAY })
  legendDisplay: LyraChartLegendDisplay = 'auto';
  /** Hidden original dataset indexes. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[];

  /** Logical placement for the optional DOM legend (default `'bottom'`). */
  @property({ attribute: 'legend-position', converter: { fromAttribute: normalizeChartChromeLegendPosition } })
  legendPosition: LyraChartChromeLegendPosition = 'bottom';
  /** Renders a size-stable skeleton over the plot area and sets `aria-busy="true"`. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** CSS `height` fallback for the plot surface; `--lr-chart-height` takes precedence. */
  @property({ converter: declaredDefaultConverter('280px') }) height = '280px';
  /** Horizontal axis title. */
  @property({ attribute: 'x-label', converter: declaredDefaultConverter('') }) xLabel = '';
  /** Vertical axis title. */
  @property({ attribute: 'y-label', converter: declaredDefaultConverter('') }) yLabel = '';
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
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;
  /** Renders a disclosure button above the accessible data table; `withDataTable` sets its initial state.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;
  @state() private dataTableExpandedOverride: boolean | null = null;
  readonly #dataTableId = nextId('lite-chart-data-table');

  private get dataTableVisible(): boolean {
    return chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }

  /** `'fit'` squeezes into the host width; `'scroll'` gives every bar `barWidth` and scrolls horizontally. */
  @property({ reflect: true, converter: LITE_CHART_LAYOUT })
  layout: LyraLiteChartLayout = 'fit';

  /** Rendering backend: `'auto'` uses SVG for compact charts and Canvas 2D for dense cartesian/scatter plots; `'svg'` or `'canvas'` forces that backend. */
  @property({ reflect: true, converter: LITE_CHART_RENDERER })
  renderer: LyraLiteChartRenderer = 'auto';

  /** Point-count threshold above which `renderer="auto"` switches eligible dense plots to Canvas 2D. */
  // numeric-guard-exempt: isLiteChartCanvasEligible() in lite-chart-eligibility.ts normalizes canvasThreshold through finiteCount().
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
  @property({ attribute: 'category-alignment', converter: optionalStringConverter }) categoryAlignment?: LyraLiteChartCategoryAlignment | undefined;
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
  @property({ attribute: 'null-style', converter: declaredDefaultConverter('skip') }) nullStyle: LyraLiteChartNullStyle = 'skip';
  /** Omits bar marks whose value is exactly `0`. */
  @property({ type: Boolean, attribute: 'skip-zero' }) skipZero = false;
  /** Calendar tick unit for prepared line series with epoch-millisecond x coordinates. */
  @property({ attribute: 'time-axis', converter: optionalStringConverter }) timeAxis?: LyraChartTimeUnit;
  /** IANA time zone (or `'local'`) for `timeAxis` ticks and readouts; defaults to UTC. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';
  /** Value-axis gutter width in px, or `'auto'` to measure rendered tick strings. */
  @property({ converter: autoNumberConverter, attribute: 'value-axis-gutter' }) valueAxisGutter?: number | 'auto';
  /** Fraction of a category slot reserved as inter-category gap (default `0.2`). */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-gap-ratio' }) barGapRatio?: number;
  /** Value mapping scale (`'linear'`, `'sqrt'` for bars, or `'logarithmic'`; attribute also accepts `'log'`). */
  @property({ attribute: 'scale-type', converter: { fromAttribute: (value) => normalizeLiteChartScale(value) } })
  scaleType: LyraLiteChartScale = 'linear';
  /** Second spelling of `scaleType`.
   * @default 'linear'
   * @deprecated Use `scaleType` (`scale-type`). */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartScale(value) }, noAccessor: true })
  get scale(): LyraLiteChartScale { return this.scaleType; }
  set scale(value: LyraLiteChartScale) {
    warnDeprecatedUsage(this, 'property', 'scale', 'scale-type');
    this.scaleType = value;
  }
  /** Horizontal numeric axis scale for `type="scatter"` (`'linear'` or `'logarithmic'`; attribute also accepts `'log'`). */
  @property({ attribute: 'x-scale', converter: { fromAttribute: (value) => normalizeLiteChartAxisScale(value) } })
  xScale: LyraLiteChartAxisScale = 'linear';
  /** Vertical numeric axis scale override (`'linear'`, `'sqrt'`, or `'logarithmic'`; attribute also accepts `'log'`). Overrides `scaleType` when set. */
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

  /** Returns to the resting x window and emits `lr-zoom-request`, then `lr-zoom`, when the window changes. */
  resetZoom(): void {
    if (this.#loadedZoom()) {
      this.zoom!.reset();
      return;
    }
    if (!this.model.zoomResettable) return;
    this.plot.ensurePart('zoom');
    const { xRange } = this;
    // A range set while the module loads is newer than this reset.
    void liteChartParts.zoom().then(() => { if (this.isConnected && this.xRange === xRange) this.#loadedZoom()?.reset(); }, () => undefined);
  }

  @state() private plotWidth = 0;
  @state() private plotHeight = 0;
  @state() private fitMeasurementAvailable = false;
  #keepHydratedFitGeometry = false;

  @query('svg') private svgEl?: SVGSVGElement;
  @query('canvas[part="plot-canvas"]') private canvasEl?: HTMLCanvasElement;
  @query('[part="canvas-crosshair"]') private crosshairEl?: HTMLElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  /** @internal */
  protected get resizeObserver(): ResizeObserver | undefined { return this.observer.resizeObserver; }

  readonly #themeWatcher = new ThemeWatcher(this, () => {
    const canvasThemeChanged = this.canvasCtrl.hasThemeChanged();
    if (this.labelsFit.styleChanged() || canvasThemeChanged) {
      this.#directionCache = undefined;
      this.canvasCtrl.clearThemeCache();
      if (canvasThemeChanged && this.canvasCtrl.geometry && this.canvasEl) this.canvasCtrl.paint();
      requestContextUpdate(this);
    }
  });
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  #lastDataTruncationAnnouncement = '';
  #announcedPlotFailure = '';
  #isMounting = true;

  /** Appends one streamed category and retains a rolling window of the newest `maxPoints` categories. */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    if (this.preparedData !== null) return;
    this.table.streaming = true;
    try {
      const { usedStream, priorCount, retained, dropped } = this.inputs.appendCategory(
        label,
        values,
        maxPoints,
        () => this.table.deferRows(),
      );
      if (this.xRange !== null) this.model.followZoomData(priorCount, retained, dropped);
      this.#zoomRecordCount = retained;
      if (usedStream && this.canvasCtrl.canDirectStream()) {
        this.zoom?.reconcileGesture();
        this.canvasCtrl.scheduleDirectStream();
        return;
      }
      if (usedStream) {
        this.table.deferRows();
        this.requestUpdate(...LITE_CHART_STREAM_UPDATE);
      }
    } finally {
      this.table.streaming = false;
    }
  }

  #snapshots?: PngSnapshotController;
  #snapshotDisconnectGeneration = 0;

  /** Renders the current plot and theme to a PNG data URL on a detached canvas. */
  async snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    if (!this.isConnected) {
      throw new DOMException('The chart must be connected to capture a snapshot.', 'InvalidStateError');
    }
    const disconnectGeneration = this.#snapshotDisconnectGeneration;
    const { createLiteChartSnapshotController, captureLiteChartPngSnapshot } = await import('./lite-chart-snapshot.js');
    if (disconnectGeneration !== this.#snapshotDisconnectGeneration || !this.isConnected) {
      throw new DOMException('The chart was disconnected before the snapshot completed.', 'InvalidStateError');
    }
    this.#snapshots ??= createLiteChartSnapshotController();
    if (this.canvasCtrl.streamPending) this.canvasCtrl.flushStream();
    return captureLiteChartPngSnapshot(this, this.model, this.#snapshots, options, {
      svgEl: () => this.svgEl,
      canvasEl: () => this.canvasCtrl.geometry ? this.canvasEl : undefined,
      awaitingFitMeasurement: () => this.awaitingFitMeasurement(),
      preparedInvalid: () => this.prepared.invalid,
      measure: () => this.#measureForExport(),
    });
  }

  #pendingExportLoad?: Promise<void>;

  #ensureExportRuntimes(): void {
    if (loadLiteChartExportSvg.loaded && loadLiteChartExportPng.loaded) return;
    if (this.#pendingExportLoad) return;
    const pending = Promise.all([
      loadLiteChartExportSvg.loaded ? undefined : loadLiteChartExportSvg().catch(() => undefined),
      loadLiteChartExportPng.loaded ? undefined : loadLiteChartExportPng().catch(() => undefined),
    ]).then(() => undefined).finally(() => {
      if (this.#pendingExportLoad === pending) this.#pendingExportLoad = undefined;
    });
    this.#pendingExportLoad = pending;
  }

  #warnExportNotLoaded(method: string): void {
    if (DEV_DIAGNOSTICS) devWarnOnce(
      `lyra-lite-chart-export:${method}`,
      `<${this.localName}>: ${method} returned an empty string because its code is not loaded. Await \`updateComplete\` after the chart renders, then export again.`,
    );
  }

  /** An export can precede the first ResizeObserver callback. Draw the plot at its layout size in that case. */
  #measureForExport(): void {
    if (!this.fitMeasurementAvailable || (this.plotWidth > 0 && this.plotHeight > 0) || this.isUpdatePending || !this.isConnected) return;
    const svg = this.svgEl;
    const view = this.ownerDocument?.defaultView;
    if (!svg || !view) return;
    // Without a layout box the computed size is the authored one, such as a percentage.
    const box = svg.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return;
    const style = view.getComputedStyle(svg);
    const width = finiteNumber(Number.parseFloat(style.inlineSize), 0);
    const height = finiteNumber(Number.parseFloat(style.blockSize), 0);
    this.#setPlotSize(width, height);
    this.performUpdate();
  }

  #svgExportReady(): boolean {
    return !this.isUpdatePending && !this.awaitingFitMeasurement() && Boolean(this.svgEl) &&
      !this.loading && !this.model.pending && !this.model.failed;
  }

  /** Returns a CSV snapshot, standalone SVG markup (or raw SVG when `options.standalone === false`), or a PNG data URL.
   * Await `updateComplete` before exporting. A fit plot can measure itself on first export, before the first resize notification. */
  exportData(format: LyraLiteChartExportFormat, options: LyraLiteChartExportOptions = {}): string {
    if (format === 'csv') {
      return exportLiteChartCsv(this, this.model, options, {
        locale: this.effectiveLocale,
        refreshPreparedModel: () => this.prepared.refreshModel(),
      });
    }
    if (format === 'svg') {
      if (options.standalone === false) {
        const XMLSerializerCtor = this.ownerDocument?.defaultView?.XMLSerializer;
        if (!this.svgEl || typeof XMLSerializerCtor !== 'function') return '';
        this.#measureForExport();
        return new XMLSerializerCtor().serializeToString(this.svgEl);
      }
      return this.exportStandaloneSvg();
    }
    if (this.canvasCtrl.streamPending) this.canvasCtrl.flushStream();
    this.#measureForExport();
    const pngMod = loadLiteChartExportPng.loaded;
    if (!pngMod) {
      this.#warnExportNotLoaded("exportData('png')");
      this.#ensureExportRuntimes();
      return '';
    }
    return pngMod.exportLiteChartPng(this, this.model, {
      svgEl: this.svgEl,
      canvasEl: this.canvasCtrl.geometry ? this.canvasEl : undefined,
      awaitingFitMeasurement: this.awaitingFitMeasurement(),
    });
  }

  /** Returns the rendered plot as a standalone SVG document, compositing Canvas overlay marks and materializing `slot="center"` text.
   * Returns `''` until the plot has a layout and the export code has loaded. Await `updateComplete` first. */
  exportStandaloneSvg(): string {
    this.#measureForExport();
    if (!this.#svgExportReady()) return '';
    if (this.canvasCtrl.streamPending) this.canvasCtrl.flushStream();
    const svgMod = loadLiteChartExportSvg.loaded;
    if (!svgMod) {
      this.#warnExportNotLoaded('The standalone SVG export');
      this.#ensureExportRuntimes();
      return '';
    }
    return svgMod.exportLiteChartStandaloneSvg(this.svgEl, this.ownerDocument, {
      canvasEl: this.canvasCtrl.geometry ? this.canvasEl : undefined,
    });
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
  @property({ attribute: 'sync-group', converter: declaredDefaultConverter('') }) syncGroup = '';
  /** Suppresses native mark titles and synchronized tooltips while keeping accessible names. */
  @property({ type: Boolean, attribute: 'without-tooltip', reflect: true }) withoutTooltip = false;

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
    this.zoom?.cancelGesture();
    this.#snapshotDisconnectGeneration += 1;
    this.#snapshots?.disconnect();
    this.#detached.schedule();
  }

  #teardownConnection(): void {
    this.canvasCtrl.cancelStreamRepaint();
    this.inputs.materializeStreamBuffer(true, true);
    if (this.plot.comparisonBounds) this.prepared.showTimeReading();
    if (this.zoom) {
      this.zoom.clearClickGuard();
      this.zoom.focusTarget = undefined;
      this.zoom.refocusAfterReset = false;
    }
    this.interaction.refocusMarkAfterUpdate = false;
    this.interaction.refocusChartAfterUpdate = false;
    this.pendingZoom = null;
    this.prepared.refreshRequests();
    this.model.prepared = this.model.baseModel = undefined;
    this.model.preparedCache = undefined;
    this.model.dirty = true;
    this.table.clearDeferred();
    this.chartSync.disconnect();
    this.#lastDataTruncationAnnouncement = '';
    this.#isMounting = true;
    this.interaction.clearMarkFocusRing();
    this.#directionCache = undefined;
    this.canvasCtrl.dispose();
    this.labelsFit.invalidateStyle();
    this.observer.reset();
    this.requestUpdate('preparedView', null);
  }

  override adoptedCallback(): void {
    this.#detached.flush();
    this.prepared.adopted();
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

  #ensurePlotParts(): void {
    if (this.model.type === 'scatter') this.plot.ensurePart('scatter');
    if (this.model.polar) this.plot.ensurePart('polar');
    if (this.categoryBands.length > 0 || this.missingCategories.length > 0) this.plot.ensurePart('categoryBands');
    if (this.annotations.length > 0) this.plot.ensurePart('annotations');
    if (this.preparedData !== null || this.timeAxis !== undefined || this.timeComparison !== undefined) this.plot.ensurePart('prepared');
  }

  /** Names what is missing from the plot because its code could not be fetched. */
  #plotFailureMessage(): string {
    const { model, plot } = this;
    if (model.polar) return plot.partFailed('polar') ? this.localize('chartRenderUnavailable') : '';
    const scatter = model.type === 'scatter';
    if (scatter && plot.partFailed('scatter')) return this.localize('chartRenderUnavailable');
    const bands = !scatter && (this.categoryBands.length > 0 || this.missingCategories.length > 0);
    const time = model.prepared?.kind === 'series' && (this.timeAxis !== undefined || this.timeComparison !== undefined);
    const messages: string[] = [];
    if ((bands && plot.partFailed('categoryBands')) || (this.annotations.length > 0 && plot.partFailed('annotations')) ||
        (time && plot.partFailed('prepared'))) messages.push(this.localize('chartAnnotationsUnavailable'));
    if ((this.zoomable || this.withOverview) && model.zoomSupported && plot.partFailed('zoom')) messages.push(this.localize('chartZoomUnavailable'));
    return messages.join(this.localize('chartSummarySeparator'));
  }

  /** Server markup already contains the marks and the prepared summary, so the render that adopts it waits for their code. */
  protected override scheduleUpdate(): void | Promise<unknown> {
    if (this.hydratingRender) this.#ensurePlotParts();
    const pending = this.hydratingRender ? this.plot.pendingParts : undefined;
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const { model } = this;
    super.willUpdate(changed);
    if (changed.has('zoomable') || changed.has('withOverview') || changed.has('followLatest') || changed.has('timeAxis')) this.inputs.readmit();
    this.prepared.refreshModel();
    if (this.#needsZoom() && !this.#loadedZoom()) this.plot.ensurePart('zoom');
    this.#ensurePlotParts();
    const shouldSync = !this.loading && !this.prepared.invalid && model.prepared?.kind !== 'series' && this.isConnected && typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '';
    if (this.chartSync.enabled !== shouldSync) this.chartSync.update(this.syncGroup, shouldSync);
    if (!this.hasUpdated) this.#keepHydratedFitGeometry = this.renderSlotPresence(false);
    this.seedFirstRenderState(() => { this.#refreshFitMeasurementAvailability(); });
    const marksChanged = this.model.changed || markKeys.some(name => changed.has(name));
    this.canvasCtrl.preloadIfEligible();
    const recordCount = model.recordCount();
    if (marksChanged && !changed.has('xRange') && this.#zoomRecordCount > 0 && recordCount !== this.#zoomRecordCount) {
      this.model.followZoomData(this.#zoomRecordCount, recordCount, 0);
    }
    this.#zoomRecordCount = recordCount;
    this.zoom?.reconcileGesture();
    if (this.pendingZoom && !this.zoom?.drag && (changed.has('reverseCategories') ||
      ((marksChanged || changed.has('zoomable')) && !changed.has('pendingZoom')))) this.pendingZoom = null;
    if (marksChanged) this.interaction.reconcileFocusWillUpdate();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('preparedData') || changed.has('timeComparison') || changed.has('hiddenDatasets') || changed.has('preparedView')) this.prepared.showTimeReading();
    const wasMounting = this.#isMounting;
    this.model.changed = false;
    this.interaction.shownData = this.interaction.dataGeneration;
    this.setAttribute('aria-busy', String(this.model.pending || this.loading));
    if (!wasMounting && this.prepared.invalid && !this.prepared.announcedInvalid) this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    this.prepared.announcedInvalid = this.prepared.invalid;
    const plotFailure = this.#plotFailureMessage();
    if (!wasMounting && plotFailure && plotFailure !== this.#announcedPlotFailure) this.announcements.announceAssertive(plotFailure);
    this.#announcedPlotFailure = plotFailure;
    this.#isMounting = false;
    if (changed.has('height')) syncChartHeight(this, this.height);
    const hasCustomDataTable = this.#hasCustomDataTable();
    const inputLimit = liteChartInputLimitMessage(this, this.model, this.inputs.limitState, this.renderMessageLocale, (key) => this.localize(key));
    const sampling = liteChartZoomSamplingHint(this, this.model, hasCustomDataTable)
      ? ''
      : liteChartDataTruncationMessage(this, this.model, hasCustomDataTable, (key) => this.localize(key));
    const dataTruncation = inputLimit && sampling ? [inputLimit, sampling].join(this.localize('chartSummarySeparator')) : inputLimit || sampling;
    if (wasMounting) {
      this.#lastDataTruncationAnnouncement = dataTruncation;
    } else if (dataTruncation !== this.#lastDataTruncationAnnouncement) {
      this.#lastDataTruncationAnnouncement = dataTruncation;
      if (dataTruncation) this.announcements.announcePolite(dataTruncation);
    }
    this.interaction.applyPostUpdateFocus();
    let fitLabels = changed.size === 0;
    for (const name of changed.keys()) {
      if (!nonGeometryKeys.has(name)) { fitLabels = true; break; }
    }
    if (fitLabels) {
      this.labelsFit.consumeDeferredFit();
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
    this.chartSync.update(this.syncGroup, !this.loading && !this.prepared.invalid && this.model.prepared?.kind !== 'series', dataChanged);
    this.canvasCtrl.syncPaint(changed.size === 1 && changed.has('pendingZoom'));
    if (this.isConnected && this.svgEl && !skipsLiteChartExportPreload(this)) this.#ensureExportRuntimes();
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let complete = await super.getUpdateComplete();
    while (
      this.plot.pendingParts ||
      this.#pendingExportLoad
    ) {
      await Promise.all([
        this.plot.pendingParts,
        this.#pendingExportLoad,
      ]);
      complete = await super.getUpdateComplete();
    }
    return complete;
  }

  readonly #onSvgFocusIn = (event: FocusEvent): void => {
    this.interaction.syncMarkFocusRing(event.target);
    if (!this.canvasCtrl.geometry) this.plot.handleSvgMarkFocusIn(event);
  };

  readonly #onSvgPointerMove = (event: PointerEvent): void => {
    if (this.canvasCtrl.geometry) {
      this.canvasCtrl.onPointerMove(event);
      return;
    }
    if (this.plot.comparisonBounds) this.prepared.comparisonPointer(event);
    if (this.zoomable && this.model.zoomSupported) this.zoom?.onPointerMove(event);
    this.plot.handleSvgMarkPointerMove(event);
  };

  readonly #onSvgClick = (event: MouseEvent): void => {
    if (this.zoomable && this.model.zoomSupported && this.zoom?.consumeSuppressedClick(event)) return;
    if (this.#dataReplaced()) return;
    if (this.canvasCtrl.geometry) {
      this.canvasCtrl.onClick(event);
      return;
    }
    this.plot.handleSvgMarkClick(event);
  };

  /** A pending render can change which values the old marks name. Direct canvas streams flush
   *  before activation and do not advance this generation. */
  #dataReplaced(): boolean {
    return this.isUpdatePending && this.interaction.shownData !== this.interaction.dataGeneration;
  }

  readonly #onSvgKeyDown = (event: KeyboardEvent): void => {
    if ((event.key === 'Enter' || event.key === ' ') && this.#dataReplaced()) return;
    if (this.canvasCtrl.geometry) {
      this.canvasCtrl.onKeyDown(event);
      return;
    }
    this.plot.handleSvgMarkKeyDown(event);
  };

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

  /** @internal */
  protected onMarkFocus(index: number): void {
    this.interaction.onMarkFocus(index);
  }

  /** @internal */
  protected focusMark(index: number): void {
    this.interaction.focusMark(index);
  }

  /** @internal */
  protected emitPoint(datasetIndex: number, index: number): void {
    this.interaction.emitPoint(datasetIndex, index);
  }

  /** @internal */
  protected onPointKeyDown(
    event: KeyboardEvent,
    datasetIndex: number,
    index: number,
    markIndex: number,
  ): void {
    this.interaction.onPointKeyDown(event, datasetIndex, index, markIndex);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (!this.model) return super.requestUpdate(...args);
    // Lit skips unchanged settings, so no render would clear the prepared model's dirty flag.
    const key = args[0];
    if (args.length > 1 && (key === 'maxRecords' || key === 'type' || key === 'stacked') &&
        Object.is(this[key], args[1])) return super.requestUpdate(...args);
    // An explicit refresh can share an update with a brush move without adding a changed key.
    if (args[0] === undefined) this.canvasCtrl?.invalidatePaint();
    if (args[0] === undefined || preparedDataKeys.has(args[0])) {
      this.model.dirty = true;
      this.prepared.refreshRequests();
    }
    if (args[0] === undefined || args[0] === LYRA_CONTEXT_UPDATE || args[0] === 'locale' || args[0] === 'lang' || args[0] === 'dir' || args[0] === 'axes' || args[0] === 'type') {
      if (args[0] !== 'axes' && args[0] !== 'type') this.#directionCache = undefined;
      this.labelsFit?.invalidateStyle();
    }
    if (args[0] === undefined || liteLabelKeys.has(args[0])) this.plot?.pointTitles.clear();
    if (args[0] === 'missingCategories') this.model.preparedCache = undefined;
    if (args[0] !== undefined && liteLabelKeys.has(args[0])) this.model.marksMemo = this.model.listedMarksMemo = undefined;
    this.model.forcedColorsMemo = undefined;
    if (this.table && (args[0] === undefined || liteTableKeys.has(args[0]))) {
      this.table.rows = undefined;
      this.table.listMemo = undefined;
      this.table.sampledListMemo = undefined;
      if (!this.table.streaming || this.dataTableVisible) this.table.clearDeferred();
    }
    if (args[0] === undefined || liteActivationKeys.has(args[0])) this.interaction.activationGeneration++;
    if (args[0] !== undefined && liteDatumKeys.has(args[0])) this.interaction.dataGeneration++;
    super.requestUpdate(...args);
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

  #fixedBarSlotWidth(n: number): number | undefined {
    const requested = typeof this.barSlotWidth === 'number'
      ? finiteNumber(this.barSlotWidth, 0)
      : 0;
    if (requested <= 0) return undefined;
    const maxSlot = n > 0 ? MAX_SCROLL_CONTENT_WIDTH / n : MAX_SCROLL_CONTENT_WIDTH;
    return finiteRange(requested, 0, 0, maxSlot);
  }

  override render(): TemplateResult {
    this.plot.comparisonBounds = undefined;
    this.prepared.refreshModel();
    if (this.loading) return html`<div part="base" data-loading><span class="lr-loading-block" part="loading" aria-hidden="true"></span></div>`;
    if (this.prepared.invalid) return html`<div part="base"><p part="description error">${this.localize('chartPreparedUnavailable')}</p></div>`;
    const direction: ChartTextDirection = this.resolvedDirection() === 'rtl' ? 'rtl' : 'ltr';
    const hasCustomDataTable = this.#hasCustomDataTable();
    const localize = (key: LiteChartMessageKey, values?: Record<string, string>): string => this.localize(key, undefined, values);
    const renderedSource = this.model.baseModel;
    return renderLiteChartTemplate({
      host: this,
      model: this.model,
      plot: this.plot,
      table: this.table,
      zoom: this.zoom,
      direction,
      locale: this.effectiveLocale,
      hostAccessibleLabel: this.hostAccessibleLabel,
      plotWidth: this.plotWidth,
      plotHeight: this.plotHeight,
      awaitingFitMeasurement: this.awaitingFitMeasurement(),
      canvasEligible: this.canvasCtrl.isEligible(),
      setCanvasGeometry: (geometry) => { this.canvasCtrl.geometry = geometry; },
      dataTableId: this.#dataTableId,
      dataTableVisible: this.dataTableVisible,
      hasCustomDataTable,
      dataTruncation: liteChartDataTruncationMessage(this, this.model, hasCustomDataTable, localize),
      zoomSamplingHint: liteChartZoomSamplingHint(this, this.model, hasCustomDataTable),
      inputLimit: liteChartInputLimitMessage(this, this.model, this.inputs.limitState, this.renderMessageLocale, localize),
      description: this.prepared.description(),
      plotFailure: this.#plotFailureMessage(),
      localize,
      onSvgFocusIn: this.#onSvgFocusIn,
      onSvgPointerMove: this.#onSvgPointerMove,
      onSvgClick: this.#onSvgClick,
      onSvgKeyDown: this.#onSvgKeyDown,
      onCanvasPointerLeave: () => this.canvasCtrl.onPointerLeave(),
      onClearTimeReading: () => this.prepared.showTimeReading(),
      onClearFocusRing: () => this.interaction.clearMarkFocusRing(),
      onHideCrosshair: () => this.canvasCtrl.hideCrosshair(),
      onResetZoom: () => this.resetZoom(),
      onToggleDataTable: () => this.#toggleDataTable(),
      onDataTableSlotChange: () => this.requestUpdate(),
      onFocusMark: (ordinal) => this.interaction.focusMark(ordinal),
      onToggleDatasets: (indexes) => {
        // Visibility writes affect the next source even while marks still describe the old one.
        if (this.#dataReplaced() || renderedSource !== this.model.baseModel) return;
        if (this.model.dirty && (renderedSource || this.preparedData !== null)) return;
        this.interaction.toggleDatasets(indexes);
      },
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-lite-chart': LyraLiteChart;
  }
}
