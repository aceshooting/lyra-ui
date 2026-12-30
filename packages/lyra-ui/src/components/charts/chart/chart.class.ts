import { awaitLazyChildren } from '../../../internal/lazy-children.js';
import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { projectHiddenDatasetIndexes, normalizeChartSeries, projectChartPlugins, projectChartConfiguration } from './chart-input-projection.js';
import type { LyraSpatialBounds } from '../../../utilities/data-spatial.js';
import type { LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { chartTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import type { LyraChartSnapshotOptions } from './chart-snapshot.js';
import { resolveLegendGridPlacement } from './chart-surface-shared.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type { ChartJsModule } from './chart-core-loader.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { styles } from './chart.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import type { LyraCsvTextOptions } from '../../../internal/csv.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartTokenCache } from './chart-token-cache.js';
import { chartDataTableVisible } from './chart-data-table.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { type LyraChartLegendKey, emitPreparedSourceSelection as emitSourceSelection, type LyraChartLegendVisibilityChangeDetail } from './chart-legend-visibility.js';
import { enrichDatasetVisibilityProposal, resolveCanonicalHiddenDatasets } from './chart-keyed-visibility.js';
import { bidiStyles } from './chart-bidi.js';
import type { LyraChartZoomAxis, LyraChartZoomLimits, LyraChartAnnotation, LyraChartArea, LyraChartInstance, LyraChartConfiguration, LyraChartDatasetConfiguration, LyraChartIndexAxis, LyraChartPlugin, LyraChartPoint, LyraChartSeries } from './chart-types.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { ChartModel, loadChartPreparedRuntime, type RuntimeChartConfiguration, normalizeChartType } from './chart-model.js';
import { ChartText } from './chart-text.js';
import { renderChartUnavailable } from './chart-unavailable.js';
import type { ChartPaint } from './chart-paint.js';
import type { ChartLayout } from './chart-layout.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartInteraction } from './chart-interaction.js';
import type { ChartCanvas } from './chart-canvas.js';
import type { ChartSurface } from './chart-surface.js';
import { exportChartCsv } from './chart-records.js';
import type { ChartFeatureController, ChartFeatureState } from './chart-feature-controller.js';
import {
  ChartLifecycleController,
  collectSlottedChartConfig,
  hasChartContentChange,
  normalizeLegendPosition,
  resolveLegendPositionForConfig,
  resolveLegendPositionForLayout,
} from './chart-lifecycle.js';
import type {
  LyraChartType,
  LyraChartAxes,
  LyraChartSampling,
  LyraChartScaleType,
  LyraChartLayoutPosition,
  LyraChartLegendPosition,
  LyraChartLegendMode,
  LyraChartLegendDisplay,
  LyraChartValueFormatter,
  LyraChartFormatter,
  LyraChartTooltipGroupFormatter,
  LyraChartExportFormat,
  LyraChartDatumActivateDetail,
  LyraChartEventMap,
} from './chart-host.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chartAnnotationsUnavailable, LYRA_DEFAULT_chartAxisTotal, LYRA_DEFAULT_chartBandRange, LYRA_DEFAULT_chartBubblePointCoordinates, LYRA_DEFAULT_chartDataLabelsUnavailable, LYRA_DEFAULT_chartDataSampled, LYRA_DEFAULT_chartLabeledPoint, LYRA_DEFAULT_chartMissingLibrary, LYRA_DEFAULT_chartPlotSampled, LYRA_DEFAULT_chartPointCoordinates, LYRA_DEFAULT_chartPointLabel, LYRA_DEFAULT_chartPreparedSummaryZoom, LYRA_DEFAULT_chartPrimaryAxis, LYRA_DEFAULT_chartRenderUnavailable, LYRA_DEFAULT_chartSecondaryAxis, LYRA_DEFAULT_chartSeriesLabel, LYRA_DEFAULT_chartSeriesNoData, LYRA_DEFAULT_chartSpatialBin, LYRA_DEFAULT_chartSpatialDensityLegend, LYRA_DEFAULT_chartSpatialHidden, LYRA_DEFAULT_chartSpatialPoint, LYRA_DEFAULT_chartSpatialRadiusDomain, LYRA_DEFAULT_chartSpatialSummary, LYRA_DEFAULT_chartStackTotalsUnavailable, LYRA_DEFAULT_chartSummaryEmpty, LYRA_DEFAULT_chartSummaryWithData, LYRA_DEFAULT_chartTypeBar, LYRA_DEFAULT_chartTypeBubble, LYRA_DEFAULT_chartTypeDoughnut, LYRA_DEFAULT_chartTypeLine, LYRA_DEFAULT_chartTypePie, LYRA_DEFAULT_chartTypePolarArea, LYRA_DEFAULT_chartTypeRadar, LYRA_DEFAULT_chartTypeScatter, LYRA_DEFAULT_chartValuePercentageLabel, LYRA_DEFAULT_chartZoomUnavailable, LYRA_DEFAULT_liteChartCustomMarkSummary, LYRA_DEFAULT_liteChartMarkSummary } from '../../../internal/default-strings/charts.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraChartType,
  LyraChartAxes,
  LyraChartSampling,
  LyraChartScaleType,
  LyraChartLayoutPosition,
  LyraChartLegendPosition,
  LyraChartLegendMode,
  LyraChartLegendDisplay,
  LyraChartValueFormatterContext,
  LyraChartValueFormatter,
  LyraChartFormatSurface,
  LyraChartStatistic,
  LyraChartFormatterAxis,
  LyraChartFormatterContext,
  LyraChartFormatter,
  LyraChartTooltipGroupFormatter,
  LyraChartExportFormat,
  LyraChartDatumKind,
  LyraChartDatumActivateDetail,
  LyraChartEventMap,
} from './chart-host.js';

export type {} from '../../overlays/skeleton/skeleton.class.js';
export type { LyraSpatialBounds, LyraSpatialBin, LyraSpatialChartPoint, LyraSpatialChartSeries, LyraSpatialChartSource, LyraChartSpatialPointSelectDetail, LyraSpatialBinSelectDetail } from '../../../utilities/data-spatial.js';
export type { LyraChartPreparedData, LyraChartSourcePointSelectDetail, LyraChartSourceCategorySelectDetail } from './chart-prepared-data.js';
export type { LyraPreparedSeriesData, LyraPreparedCategoryData, LyraPreparedSeries, LyraSeriesSample, LyraSeriesPointRef, LyraSeriesObservation, LyraSeriesRangeRequest } from '../../../utilities/data-preparation.js';
export type { LyraChartSnapshotOptions } from './chart-snapshot.js';
export type { LyraChartGrid } from './chart-axis-options.js';
export type { LyraChartLegendKey, LyraChartLegendVisibilityChangeDetail, LyraChartDatumVisibilityChangeDetail } from './chart-legend-visibility.js';
export type { LyraChartCategoryRange } from './chart-category-zoom.js';
export type {
  ChartHit,
  RuntimeChart,
  LyraChartBandPoint,
  LyraChartBorderRadius,
  LyraChartZoomAxis,
  LyraChartZoomLimits,
  LyraChartArea,
  LyraChartInstance,
  LyraChartAnnotation,
  LyraChartConfiguration,
  LyraChartDataConfiguration,
  LyraChartDatasetConfiguration,
  LyraChartIndexAxis,
  LyraChartPlugin,
  LyraChartPoint,
  LyraChartSeries,
} from './chart-types.js';
export { createSeriesColorScale, seriesPalette, type SeriesColorScale, type SeriesColorScaleOptions } from './chart-colors.js';
export type { LyraCsvDecimalOption, LyraCsvTextOptions } from '../../../internal/csv.js';

let spatialPlotCtor: typeof ChartSpatialPlot | undefined;

/**
 * Core Chart.js wrapper supporting simplified `datasets`/`labels`/`type` inputs, prepared and
 * spatial summaries, and a raw `config` passthrough. Loads `chart.js` and optional zoom,
 * data-labels, and annotation plugins on demand.
 *
 * @customElement lr-chart
 * @event lr-zoom - Zoom state and optional inclusive range in original category indexes or numeric units.
 * @event lr-spatial-point-select - A spatial point was activated.
 * @event lr-spatial-bin-select - A spatial density bin was activated.
 * @event lr-source-point-select - A prepared observation was activated.
 * @event lr-source-category-select - A prepared category aggregate was activated.
 * @event lr-datum-activate - A datum was activated by pointer, keyboard, or generated table; `detail.kind` names its mark.
 * @event lr-legend-visibility-change-request - Cancelable dataset legend visibility proposal.
 * @event lr-legend-visibility-change - Committed dataset legend visibility change.
 * @event lr-datum-visibility-change-request - Cancelable datum legend visibility proposal.
 * @event lr-datum-visibility-change - Committed datum legend visibility change.
 * @csspart base - The chart wrapper.
 * @csspart plot - The fixed-height canvas/overlay region.
 * @csspart canvas - The Chart.js canvas.
 * @csspart legend - The wrapping DOM legend, rendered unless `withoutLegend` is set.
 * @csspart legend-item - A keyboard-operable dataset or category visibility toggle.
 * @csspart legend-item-hidden - Added while the legend item's dataset or category is hidden.
 * @csspart legend-swatch - The resolved dataset/category color swatch in a legend item.
 * @csspart reset-zoom-button - The reset-zoom control when zoom is active.
 * @csspart description - The accessible chart summary.
 * @csspart data-table-button - Activates a value in the generated table.
 * @csspart data-table - The optional generated or slotted data table.
 * @csspart data-table-toggle - The disclosure button rendered by `dataTableToggle`.
 * @csspart center - The chart-area-centered overlay wrapper for the `center` slot.
 * @csspart error - Static visible error shown instead of `canvas` when rendering is unavailable.
 * @csspart notices - Wrapper for nonfatal feature warnings and truncation notices.
 * @csspart limit - Admission-limit disclosure when an input exceeds 10,000 entries.
 * @csspart data-truncation - Explanation shown when the generated alternative samples above its record ceiling.
 * @csspart feature-warning - Nonfatal warning when an optional feature peer is unavailable.
 * @csspart sync-crosshair - Decorative category crosshair shown while a sync group is active.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - Plot block-size and host minimum block-size.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Grid-line color.
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Axis tick and title color.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-xs)] - Axis tick font size.
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - Legend label color.
 * @cssprop [--lr-chart-legend-side-max=var(--lr-size-15rem)] - Maximum inline size for a side legend.
 * @cssprop [--lr-chart-legend-gap=var(--lr-space-xs)] - Gap between DOM legend items.
 * @cssprop [--lr-chart-legend-margin-block-start=0] - Block-start margin above the DOM legend.
 * @cssprop [--lr-chart-legend-padding=var(--lr-space-xs)] - Block padding of the DOM legend.
 * @cssprop [--lr-chart-legend-font-size=1em] - DOM legend label font size.
 * @cssprop [--lr-chart-legend-item-min-height=var(--lr-icon-button-size)] - Minimum block size of a legend button.
 * @cssprop [--lr-chart-legend-item-padding=var(--lr-space-2xs)] - Padding of a legend button.
 * @cssprop [--lr-chart-legend-swatch-size=var(--lr-space-s)] - Legend swatch size.
 * @cssprop [--lr-chart-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch corner radius.
 * @cssprop [--lr-chart-legend-justify=normal] - `justify-content` of the legend row.
 * @cssprop [--lr-chart-legend-item-line-height=inherit] - Line height of each legend item.
 * @cssprop [--lr-chart-band-opacity=0.2] - Fill alpha (0-1) of `type: 'band'` series and swatches.
 * @cssprop [--lr-chart-legend-item-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a legend button.
 * @cssprop --lr-chart-legend-item-active-bg - Pressed background of a legend button.
 * @cssprop [--lr-chart-data-table-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a generated-table button.
 * @cssprop --lr-chart-data-table-button-active-bg - Pressed background of a generated-table button.
 * @cssprop [--lr-chart-data-table-toggle-border-color=var(--lr-color-border)] - Resting border color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-bg=var(--lr-color-surface)] - Resting background of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-color=var(--lr-color-text)] - Resting text color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-inline-size=auto] - Inline size of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-justify=auto] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the data-table toggle.
 * @cssprop --lr-chart-data-table-toggle-active-bg - Pressed background of the data-table toggle.
 * @cssprop [--lr-chart-reset-zoom-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the reset-zoom button.
 * @cssprop --lr-chart-reset-zoom-button-active-bg - Pressed background of the reset-zoom button.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Tooltip background color.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Tooltip text color.
 * @cssprop [--lr-chart-canvas-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Width of interactive `[part='canvas']` hover outline.
 * @cssprop [--lr-chart-canvas-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))] - Color of interactive `[part='canvas']` hover outline.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Forced-colors swatch pattern tile size.
 * @cssprop [--lr-chart-sync-crosshair-color=var(--lr-color-text)] - Shared category crosshair color.
 * @cssprop [--lr-chart-sync-crosshair-width=var(--lr-border-width-thin)] - Shared category crosshair width.
 * @cssprop [--border-color-1=var(--lr-color-chart-1)] - First dataset border color.
 * @cssprop [--border-color-2=var(--lr-color-chart-2)] - Second dataset border color.
 * @cssprop [--border-color-3=var(--lr-color-chart-3)] - Third dataset border color.
 * @cssprop [--border-color-4=var(--lr-color-chart-4)] - Fourth dataset border color.
 * @cssprop [--border-color-5=var(--lr-color-chart-5)] - Fifth dataset border color.
 * @cssprop [--border-color-6=var(--lr-color-chart-6)] - Sixth dataset border color.
 * @cssprop [--fill-color-1=var(--lr-color-chart-1)] - First dataset fill color.
 * @cssprop [--fill-color-2=var(--lr-color-chart-2)] - Second dataset fill color.
 * @cssprop [--fill-color-3=var(--lr-color-chart-3)] - Third dataset fill color.
 * @cssprop [--fill-color-4=var(--lr-color-chart-4)] - Fourth dataset fill color.
 * @cssprop [--fill-color-5=var(--lr-color-chart-5)] - Fifth dataset fill color.
 * @cssprop [--fill-color-6=var(--lr-color-chart-6)] - Sixth dataset fill color.
 * @cssprop [--border-radius=var(--lr-radius)] - Dataset element corner radius.
 * @cssprop [--border-width=var(--lr-border-width-thin)] - Dataset element border width.
 * @cssprop [--grid-border-width=var(--lr-border-width-thin)] - Axis and grid line width.
 * @cssprop [--grid-color=var(--lr-chart-grid-color)] - Grid line color.
 * @cssprop [--line-border-width=var(--lr-border-width-medium)] - Line dataset stroke width.
 * @cssprop [--point-radius=var(--lr-space-2xs)] - Line/scatter point radius.
 * @slot - Optional `<script type="application/json">` containing a Chart.js configuration.
 * @slot data-table - Optional consumer-provided accessible table alternative.
 * @slot center - Optional overlay content positioned at the chart area's center.
 * @status stable
 * @since 4.0.0
 */
export class LyraChart extends LyraElement<LyraChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    chart: LYRA_DEFAULT_chart,
    chartAnnotationsUnavailable: LYRA_DEFAULT_chartAnnotationsUnavailable,
    chartAxisTotal: LYRA_DEFAULT_chartAxisTotal,
    chartBandRange: LYRA_DEFAULT_chartBandRange,
    chartBubblePointCoordinates: LYRA_DEFAULT_chartBubblePointCoordinates,
    chartCategory: LYRA_DEFAULT_chartCategory,
    chartData: LYRA_DEFAULT_chartData,
    chartDataLabelsUnavailable: LYRA_DEFAULT_chartDataLabelsUnavailable,
    chartDataSampled: LYRA_DEFAULT_chartDataSampled,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLabeledPoint: LYRA_DEFAULT_chartLabeledPoint,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartMissingLibrary: LYRA_DEFAULT_chartMissingLibrary,
    chartPlotSampled: LYRA_DEFAULT_chartPlotSampled,
    chartPointCoordinates: LYRA_DEFAULT_chartPointCoordinates,
    chartPointLabel: LYRA_DEFAULT_chartPointLabel,
    chartPreparedSummary: LYRA_DEFAULT_chartPreparedSummary,
    chartPreparedSummaryZoom: LYRA_DEFAULT_chartPreparedSummaryZoom,
    chartPreparedUnavailable: LYRA_DEFAULT_chartPreparedUnavailable,
    chartPrimaryAxis: LYRA_DEFAULT_chartPrimaryAxis,
    chartRenderUnavailable: LYRA_DEFAULT_chartRenderUnavailable,
    chartSecondaryAxis: LYRA_DEFAULT_chartSecondaryAxis,
    chartSeriesLabel: LYRA_DEFAULT_chartSeriesLabel,
    chartSeriesNoData: LYRA_DEFAULT_chartSeriesNoData,
    chartSpatialBin: LYRA_DEFAULT_chartSpatialBin,
    chartSpatialDensityLegend: LYRA_DEFAULT_chartSpatialDensityLegend,
    chartSpatialHidden: LYRA_DEFAULT_chartSpatialHidden,
    chartSpatialPoint: LYRA_DEFAULT_chartSpatialPoint,
    chartSpatialRadiusDomain: LYRA_DEFAULT_chartSpatialRadiusDomain,
    chartSpatialSummary: LYRA_DEFAULT_chartSpatialSummary,
    chartStackTotalsUnavailable: LYRA_DEFAULT_chartStackTotalsUnavailable,
    chartSummary: LYRA_DEFAULT_chartSummary,
    chartSummaryEmpty: LYRA_DEFAULT_chartSummaryEmpty,
    chartSummarySeparator: LYRA_DEFAULT_chartSummarySeparator,
    chartSummaryWithData: LYRA_DEFAULT_chartSummaryWithData,
    chartTotal: LYRA_DEFAULT_chartTotal,
    chartTrendDecreasing: LYRA_DEFAULT_chartTrendDecreasing,
    chartTrendFlat: LYRA_DEFAULT_chartTrendFlat,
    chartTrendIncreasing: LYRA_DEFAULT_chartTrendIncreasing,
    chartTypeBar: LYRA_DEFAULT_chartTypeBar,
    chartTypeBubble: LYRA_DEFAULT_chartTypeBubble,
    chartTypeDoughnut: LYRA_DEFAULT_chartTypeDoughnut,
    chartTypeLine: LYRA_DEFAULT_chartTypeLine,
    chartTypePie: LYRA_DEFAULT_chartTypePie,
    chartTypePolarArea: LYRA_DEFAULT_chartTypePolarArea,
    chartTypeRadar: LYRA_DEFAULT_chartTypeRadar,
    chartTypeScatter: LYRA_DEFAULT_chartTypeScatter,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    chartValuePercentageLabel: LYRA_DEFAULT_chartValuePercentageLabel,
    chartZoomUnavailable: LYRA_DEFAULT_chartZoomUnavailable,
    liteChartCustomMarkSummary: LYRA_DEFAULT_liteChartCustomMarkSummary,
    liteChartMarkSummary: LYRA_DEFAULT_liteChartMarkSummary,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    resetZoom: LYRA_DEFAULT_resetZoom,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-datum-activate',
    'lr-legend-visibility-change-request',
    'lr-legend-visibility-change',
    'lr-datum-visibility-change-request',
    'lr-datum-visibility-change',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-datum-activate': Object.freeze(['value']),
  });

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'annotations',
    'hiddenDatasets',
    'datasetKeys',
    'datumKeys',
    'hiddenDatasetKeys',
    'hiddenDatumKeys',
  ]);

  static override styles = [LyraElement.styles, chartTokens, chartSurfaceStyles, styles, srOnly, bidiStyles];

  constructor() {
    super();
    new ThemeWatcher(this, () => {
      if (this.chart && this.canvasTokens.hasThemeChanged()) this.refreshTheme();
    });
  }

  private readonly canvasTokens = new ChartTokenCache(this);
  private readonly announcements = new AnnouncementSinkController(this);

  // @renderController LazyChartSyncController
  private readonly chartSync = new LazyChartSyncController(
    this,
    (label, index) => this.lifecycle.getCanvasRuntime()?.interaction.syncPresentation(label, index),
    () => this.lifecycle.getCanvasRuntime()?.interaction.resetSyncTooltip(),
    (target) => target === this.canvasEl,
  );

  private readonly model = new ChartModel(this, {
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    localize: this.localize.bind(this),
    config: () => this.effectiveConfig(),
    width: () => this.samplingWidth,
    rawDatasets: () => this.#datasets,
    streamBuffer: () => this.lifecycle.streamBuffer,
    hidden: () => this.canonicalHiddenDatasets(),
    slotted: () => this.slottedConfig,
    stacked: axis => this.axisStacked(axis),
    spatialTools: () => loadChartPreparedRuntime.loaded!.loadedSpatialTools(),
  });
  private readonly text = new ChartText(this, this.model, (point, surface) => this.pointDetailText(point, surface));
  private readonly lifecycle = this.#createLifecycle();

  #createLifecycle(): ChartLifecycleController {
    const host = this;
    return new ChartLifecycleController({
      element: this,
      host: this,
      model: this.model,
      text: this.text,
      canvasTokens: this.canvasTokens,
      announcements: this.announcements,
      chartSync: this.chartSync,
      state: {
        get usesChartJs() { return host.usesChartJs; },
        get effectiveDirection() { return host.effectiveDirection; },
        get effectiveLocale() { return host.effectiveLocale; },
        get dataTableVisible() { return host.dataTableVisible; },
        get hasPointDetails() { return host.hasPointDetails; },
        get hidesRadialTickLabels() { return host.hidesRadialTickLabels; },
        get slottedConfig() { return host.slottedConfig; },
        get usesDefaultLibraryLoader() { return host.loadLibrary === host.#defaultLoadLibrary; },
        get loading() { return host.loading; },
        set loading(value) { host.loading = value; },
        get loadFailed() { return host.loadFailed; },
        set loadFailed(value) { host.loadFailed = value; },
        get canvasUnavailable() { return host.canvasUnavailable; },
        set canvasUnavailable(value) { host.canvasUnavailable = value; },
        get chartJsModule() { return host.chartJsModule; },
        set chartJsModule(value) { host.chartJsModule = value; },
        get rendererReady() { return host.rendererReady; },
        set rendererReady(value) { host.rendererReady = value; },
        get zoomed() { return host.zoomed; },
        set zoomed(value) { host.zoomed = value; },
        get visible() { return host.visible; },
        set visible(value) { host.visible = value; },
        get samplingWidth() { return host.samplingWidth; },
        set samplingWidth(value) { host.samplingWidth = value; },
        get keyboardDatumAnnouncement() { return host.keyboardDatumAnnouncement; },
        set keyboardDatumAnnouncement(value) { host.keyboardDatumAnnouncement = value; },
        localize: this.localize.bind(this),
        updateBrowserDerivedState: (fn) => host.updateBrowserDerivedState(fn),
        emit: this.emit.bind(this),
        requestBaseUpdate: (name, oldValue) => super.requestUpdate(name, oldValue),
        teardownConnection: () => host.teardownConnection(),
        canvas: () => host.canvasEl,
        spatialPlot: () => host.spatialPlot,
        ensureSpatialPlot: () => host.#ensureSpatialPlot(),
        syncSpatialPlot: () => host.#syncSpatialPlot(),
        importSpatialTools: () => host.importSpatialTools(),
        loadLibrary: (withZoom) => host.loadLibrary(withZoom),
        loadZoomFeature: () => host.loadZoomFeature(),
        loadDataLabelsFeature: () => host.loadDataLabelsFeature(),
        loadAnnotationFeature: () => host.loadAnnotationFeature(),
        chartContentChanged: (changed) => host.chartContentChanged(changed),
        preparedDataInput: () => host.preparedDataInput(),
        effectiveConfig: () => host.effectiveConfig(),
        canonicalHiddenDatasets: () => host.canonicalHiddenDatasets(),
        binColors: () => host.binColors(),
        decorate: (dataset, type, forced) => host.decoratePointDataset(dataset, type, forced),
        palette: () => host.seriesPalette(),
        activateBin: (index) => host.binActivation(index),
        selectSource: (dataset, index) => host.emitPreparedSourceSelection(dataset, index),
        plugins: () => host.ownChartPlugins(),
        legendPosition: () => host.legendPositionForConfig(),
        legendLayoutPosition: () => host.legendPositionForLayout(),
        updateAutoLegendPosition: () => host.updateAutoLegendPosition(),
        datasetVisibilityProposal: (detail) => host.datasetVisibilityProposal(detail),
        commitDatasetVisibility: (detail) => host.commitDatasetVisibility(detail),
        summary: () => host.preparedSummary(),
        dependencies: () => host.descriptionDependencies(),
        renderSupplement: () => host.renderChartSupplement(),
        toggleDataTable: () => host.#toggleDataTable(),
        inputLimitMessage: () => host.inputLimitMessage(),
        withStreamedTableUpdate: (update) => host.withStreamedTableUpdate(update),
        drawIfVisible: () => host.drawIfVisible(),
        buildConfig: (snapshotCanvas) => host.buildConfig(snapshotCanvas),
        resetZoom: () => host.resetZoom(),
        setRawLabels: (labels) => { host.#labels = labels; },
        setRawDatasets: (datasets) => { host.#datasets = datasets; host.#datasetsSource = datasets; },
        replaceConfig: (config) => {
          const previous = host.#config;
          host.#configSource = host.#config = config;
          host.requestUpdate('config', previous);
        },
      },
    });
  }

  // @renderController ChartSpatialPlot
  private spatialPlot?: ChartSpatialPlot;
  #spatialPlotLoad?: Promise<ChartSpatialPlot>;
  #spatialConnectionGeneration = 0;

  private loadSpatialPlot(): Promise<typeof import('./chart-spatial-plot.js')> {
    return import('./chart-spatial-plot.js');
  }

  #ensureSpatialPlot(): Promise<ChartSpatialPlot> {
    if (this.spatialPlot) return Promise.resolve(this.spatialPlot);
    const ready = this.#syncSpatialPlot();
    if (ready) return Promise.resolve(ready);
    // The plot is built from the canvas runtime, which can arrive after the spatial code.
    return this.#spatialPlotLoad ??= Promise.all([
      this.loadSpatialPlot(), this.lifecycle.withCanvasRuntime(() => Promise.resolve()),
    ]).then(([{ ChartSpatialPlot: Loaded }]) => {
      spatialPlotCtor = Loaded;
      this.#spatialPlotLoad = undefined;
      return this.spatialPlot ??= this.#createSpatialPlot(Loaded);
    }, (error) => {
      this.#spatialPlotLoad = undefined;
      throw error;
    });
  }

  #syncSpatialPlot(): ChartSpatialPlot | undefined {
    if (this.spatialPlot) return this.spatialPlot;
    if (!spatialPlotCtor || !this.lifecycle.getCanvasRuntime()) return undefined;
    return this.spatialPlot = this.#createSpatialPlot(spatialPlotCtor);
  }

  #createSpatialPlot(Ctor: typeof ChartSpatialPlot): ChartSpatialPlot {
    const runtime = this.lifecycle.requireCanvasRuntime();
    const plot = new Ctor(this, this.model, this.text, runtime.paint, runtime.layout, {
      emit: this.emit.bind(this),
      visible: () => this.dataTableVisible,
      canvas: () => this.canvasEl,
      announce: value => { this.keyboardDatumAnnouncement = value; },
    });
    plot.connectionGeneration = this.#spatialConnectionGeneration;
    return plot;
  }

  private chartJsModule?: ChartJsModule;
  /** @internal */ protected get paint(): ChartPaint { return this.lifecycle.requireCanvasRuntime().paint; }
  /** @internal */ protected get layout(): ChartLayout { return this.lifecycle.requireCanvasRuntime().layout; }
  /** @internal */ protected get interaction(): ChartInteraction { return this.lifecycle.requireCanvasRuntime().interaction; }
  /** @internal */ protected get canvas(): ChartCanvas { return this.lifecycle.requireCanvasRuntime().canvas; }
  /** @internal */ protected get surface(): ChartSurface { return this.lifecycle.requireCanvasRuntime().surface; }

  private buildConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration {
    return this.lifecycle.requireCanvasRuntime().buildConfig(this.model, this.spatialPlot, snapshotCanvas);
  }

  /** Chart.js chart type (`bar` by default); an unrecognized attribute falls back to `bar`. */
  @property({ converter: { fromAttribute: (value) => normalizeChartType(value) } })
  type: LyraChartType = 'bar';
  /** Property-only immutable whole-source summary taking precedence over `labels`, `datasets`, and `config.data`. */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;

  /** Specialized derived distributions may supply their own bounded semantic input. */
  protected preparedDataInput(): LyraChartPreparedData | null { return this.preparedData; }

  /** Full spatial viewport; null retains global source bounds. */
  @property({ attribute: false }) viewport: LyraSpatialBounds | null = null;
  /** Controlled exact spatial selection, independent of reveal focus. */
  @property({ attribute: false }) selectedPointId = '';

  private importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')> {
    return import('./chart-spatial-data.js');
  }

  /** Whether the radial value scale hides its tick labels by default. */
  protected get hidesRadialTickLabels(): boolean { return false; }

  /** Reveals one spatial point by its id: brings it into the viewport and moves the canvas keyboard cursor to it. */
  revealSourcePoint(id: string): Promise<boolean>;
  /** Resolves one original source position and adds a bounded isolated overlay. */
  revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean>;
  /** Reveals one source point by spatial id or `{ seriesId, sourceIndex }` reference. */
  revealSourcePoint(ref: LyraSeriesPointRef | string): Promise<boolean> {
    return this.lifecycle.revealSourcePoint(ref);
  }

  #labels: string[] = [];
  /** Category labels for the x axis (or slice/spoke names), aligned by index with each series' `data`.
   * @default []
   */
  @property({ attribute: false })
  get labels(): string[] {
    return this.lifecycle.streamBuffer ? (this.lifecycle.streamBuffer.materializeLabels() as string[]) : this.#labels;
  }
  set labels(value: string[]) {
    const previous = this.labels;
    if (Object.is(value, previous)) return;
    this.lifecycle.materializeAndClearStreamBuffer(false, true);
    this.#labels = value;
    this.requestUpdate('labels', previous);
  }
  /** Maximum rendered records across all series, clamped to 2–1,000.
   * @default 1000
   */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;
  /** Draw every admitted category mark on line and bar charts up to 10,000 plotted records when `'none'`. */
  @property({ converter: declaredDefaultConverter('auto') }) sampling: LyraChartSampling = 'auto';
  @state() private samplingWidth = 0;

  /** @internal Current source indexes for either legend contract. */
  protected canonicalHiddenDatasets(): readonly number[] | undefined {
    const resolved = resolveCanonicalHiddenDatasets(this.model.keyedDatasets(), this.hiddenDatasets, this.model.hiddenDatasetsSnapshot);
    this.model.hiddenDatasetsSnapshot = resolved.snapshot;
    return resolved.value;
  }

  #datasets: readonly LyraChartSeries[] = Object.freeze([]);
  #datasetsSource: unknown = this.#datasets;
  /** Simplified chart series. Non-record entries are dropped while valid sibling series remain. */
  @property({ attribute: false })
  get datasets(): readonly LyraChartSeries[] {
    return this.lifecycle.streamBuffer ? this.lifecycle.streamBuffer.materializeDatasets() : this.#datasets;
  }
  set datasets(value: readonly LyraChartSeries[]) {
    if (!this.lifecycle.streamBuffer && (Object.is(value, this.#datasetsSource) || Object.is(value, this.#datasets))) return;
    const previous = this.lifecycle.streamBuffer ? this.lifecycle.streamBuffer.materializeDatasets() : this.#datasets;
    this.lifecycle.materializeAndClearStreamBuffer(true, false);
    this.#datasets = normalizeChartSeries(value);
    this.#datasetsSource = value;
    this.requestUpdate('datasets', previous);
  }
  /** Complete controlled visibility state for DOM legend toggles; `undefined` honors dataset defaults. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[] | undefined;
  /** Stable identities aligned with every effective source dataset for keyed legend visibility. */
  @property({ attribute: false }) datasetKeys?: readonly LyraChartLegendKey[] | undefined;
  /** Stable identities aligned with every source category across all radial rings. */
  @property({ attribute: false }) datumKeys?: readonly LyraChartLegendKey[];
  /** Hidden dataset identities when `datasetKeys` is active. */
  @property({ attribute: false }) hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  /** Hidden category identities when `datumKeys` is active. */
  @property({ attribute: false }) hiddenDatumKeys?: readonly LyraChartLegendKey[];

  #hiddenDatums: readonly number[] = Object.freeze([]);
  #hiddenDatumsSource: unknown = this.#hiddenDatums;
  /** Controlled hidden source category indexes for pie/doughnut/polar-area charts.
   * @default []
   */
  @property({ attribute: false })
  get hiddenDatums(): readonly number[] { return this.#hiddenDatums; }
  set hiddenDatums(value: readonly number[]) {
    if (Object.is(value, this.#hiddenDatumsSource) || Object.is(value, this.#hiddenDatums)) return;
    const previous = this.#hiddenDatums;
    this.#hiddenDatums = projectHiddenDatasetIndexes(value) ?? Object.freeze([]);
    this.#hiddenDatumsSource = value;
    this.requestUpdate('hiddenDatums', previous);
  }

  /** Legend grouping: `'auto'` picks `'datum'` on radial slice charts and `'dataset'` elsewhere.
   * @default 'auto'
   */
  @property({ attribute: 'legend-mode', converter: {
    fromAttribute: (value) => value === 'datum' ? 'datum' : value === 'dataset' ? 'dataset' : 'auto',
  } }) legendMode: LyraChartLegendMode = 'auto';
  /** Legend item readout mode: `'auto'`, `'label'`, `'value'`, `'percentage'`, or `'value-percentage'`. */
  @property({ attribute: 'legend-display', converter: {
    fromAttribute: (value) =>
      ['label', 'value', 'percentage', 'value-percentage'].includes(value ?? '') ? value : 'auto',
  } }) legendDisplay: LyraChartLegendDisplay = 'auto';
  /** Accessible chart description replacing the generated summary. */
  @property() description: string | null = null;
  /** Controls which cartesian grid axes are drawn. */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  grid: LyraChartGrid = 'both';
  /** Complete cartesian axis visibility, independent of grid (`y` also controls `y2`). */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  axes: LyraChartAxes = 'both';
  /** Plot density on the shared size scale (`s` and smaller use compact cartesian layout).
   * @default 'm' */
  @property({ reflect: true, useDefault: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';
  /** Chart.js index axis (`'y'` renders horizontal bars/lines). */
  @property({ attribute: 'index-axis', converter: declaredDefaultConverter('x') }) indexAxis: LyraChartIndexAxis = 'x';
  /** Accessible chart label. A host `aria-label` still has highest precedence. */
  @property() label: string | null = null;
  /** Legend placement. `auto` uses a right legend above 480px and a bottom legend below it. */
  @property({
    attribute: 'legend-position',
    converter: { fromAttribute: (value) => normalizeLegendPosition(value) },
  })
  legendPosition: LyraChartLegendPosition = 'top';
  /** Scale type for the value axis (`'linear'` or `'logarithmic'`). */
  @property({ attribute: 'scale-type', converter: declaredDefaultConverter('linear') }) scaleType: LyraChartScaleType = 'linear';
  /** Declarative reference lines (`value`) and shaded bands (`from`/`to`) on an axis.
   *  Some hundred entries are fine; with thousands every change takes noticeably long. */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];
  /** Maximum value-axis bound. Non-finite values are ignored. */
  // numeric-guard-exempt: resolveChartScaleBounds() in chart-lifecycle.ts normalizes bounds through finiteNumber().
  @property({ converter: blankNumberConverter(null) }) max: number | null = null;
  /** Minimum value-axis bound. Non-finite values are ignored. */
  // numeric-guard-exempt: resolveChartScaleBounds() in chart-lifecycle.ts normalizes bounds through finiteNumber().
  @property({ converter: blankNumberConverter(null) }) min: number | null = null;

  #plugins: readonly LyraChartPlugin[] = Object.freeze([]);
  #pluginsSource: unknown = this.#plugins;
  /** Chart.js plugins attached to this chart instance.
   * @default [] */
  @property({ type: Array })
  get plugins(): readonly LyraChartPlugin[] {
    return this.#plugins;
  }
  set plugins(value: readonly LyraChartPlugin[]) {
    if (Object.is(value, this.#pluginsSource) || Object.is(value, this.#plugins)) return;
    const previous = this.#plugins;
    this.#plugins = projectChartPlugins(value);
    this.#pluginsSource = value;
    this.requestUpdate('plugins', previous);
  }
  /** Formats numeric ticks, tooltip values, legend values, and table cells; receives `(value, context, axis?)`. */
  @property({ attribute: false }) valueFormatter?: LyraChartValueFormatter | undefined;
  /** Optional formatter dedicated to the secondary `y2` axis; falls back to `valueFormatter` when unset. */
  @property({ attribute: false }) y2ValueFormatter?: LyraChartValueFormatter | undefined;
  /** Unified context-object formatter for visual, tooltip, table/export, and spoken values. */
  @property({ attribute: false }) formatter?: LyraChartFormatter;
  /** Tooltip title formatter receiving every hovered item's context. */
  @property({ attribute: false }) tooltipTitleFormatter?: LyraChartTooltipGroupFormatter | undefined;
  /** Tooltip footer formatter receiving every hovered item's context. */
  @property({ attribute: false }) tooltipFooterFormatter?: LyraChartTooltipGroupFormatter;
  /** Chart-wide default for filling the area of line and radar series. */
  @property({ type: Boolean }) area = false;
  /** Enables wheel, drag, and pinch zoom via `chartjs-plugin-zoom` and shows `reset-zoom-button` while zoomed. */
  @property({ type: Boolean }) zoomable = false;
  /** Axes that accept zoom gestures (`'x'`, `'y'`, or `'xy'`). */
  @property({ attribute: 'zoom-axis', converter: declaredDefaultConverter('x') }) zoomAxis: LyraChartZoomAxis = 'x';
  /** Optional zoom gesture limits in original axis units. */
  @property({ attribute: false }) zoomLimits?: LyraChartZoomLimits;
  /** CSS `height` fallback for the chart surface (default `280px`); `--lr-chart-height` takes precedence. */
  @property({ converter: declaredDefaultConverter('280px') }) height = '280px';
  /** Horizontal axis title. */
  @property({ attribute: 'x-label' }) xLabel: string | null = null;
  /** Vertical axis title. */
  @property({ attribute: 'y-label' }) yLabel: string | null = null;
  /** Secondary (inline-end) value axis title. */
  @property({ attribute: 'y2-label' }) y2Label: string | null = null;
  /** Lets a linear value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;
  /** Shows the accessible data table visually. */
  @property({ type: Boolean, attribute: 'with-data-table', reflect: true }) withDataTable = false;
  /** Renders a disclosure button for the data table; `withDataTable` sets its initial state. */
  @property({ type: Boolean, attribute: 'data-table-toggle', reflect: true }) dataTableToggle = false;
  @state() private dataTableExpandedOverride: boolean | null = null;
  readonly #dataTableId = nextId('chart-data-table');

  private get dataTableVisible(): boolean {
    return this.loadFailed || this.canvasUnavailable || chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }

  /** Stacks the `x`/`y`(/`y2`) scale entries for `bar` and `line` charts. */
  @property({ type: Boolean }) stacked = false;
  /** Per-value-axis override of `stacked`, keyed by `'y'`/`'y2'`. */
  @property({ attribute: false }) stackedAxes?: Partial<Record<'y' | 'y2', boolean>>;
  /** Disables Chart.js animation. */
  @property({ type: Boolean, attribute: 'without-animation', reflect: true }) withoutAnimation = false;
  /** Hides the legend. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Hides Chart.js tooltips. */
  @property({ type: Boolean, attribute: 'without-tooltip', reflect: true }) withoutTooltip = false;
  /** Draws each data point's value via `chartjs-plugin-datalabels`. */
  @property({ type: Boolean, attribute: 'data-labels' }) dataLabels = false;
  /** Draws per-category stack totals on stacked bar/line charts and adds table total columns. */
  @property({ type: Boolean, attribute: 'stack-totals' }) stackTotals = false;

  #config?: LyraChartConfiguration;
  #configSource: unknown = undefined;
  /** Raw Chart.js configuration passthrough deep-merged over the generated configuration. */
  @property({ attribute: false })
  get config(): LyraChartConfiguration | undefined {
    return this.#config;
  }
  set config(value: LyraChartConfiguration | undefined) {
    if (Object.is(value, this.#configSource) || (value !== undefined && Object.is(value, this.#config))) return;
    const previous = this.#config;
    this.#config = projectChartConfiguration(value);
    this.#configSource = value;
    this.requestUpdate('config', previous);
  }

  @state() private slottedConfig?: LyraChartConfiguration;

  /** Subclass hook for removing raw peer keys that contradict a derived public contract. */
  protected normalizeEffectiveConfig(config: LyraChartConfiguration | undefined): LyraChartConfiguration | undefined {
    return config;
  }

  private effectiveConfig(): LyraChartConfiguration | undefined {
    const config = this.normalizeEffectiveConfig(this.config ?? this.slottedConfig);
    if (this.preparedDataInput() === null || !config) return config;
    return { type: config.type, options: config.options, plugins: config.plugins };
  }

  private onConfigSlotChange(event: Event): void {
    const slot = event.currentTarget as HTMLSlotElement;
    if (slot !== this.configSlotEl) return;
    this.#collectConfigFromSlot(slot);
  }

  #collectConfigFromSlot(slot: HTMLSlotElement): void {
    const next = collectSlottedChartConfig(slot);
    if (!Object.is(this.slottedConfig, next)) this.slottedConfig = next;
  }

  /** Appends one streamed category to numeric `data` series and optionally keeps the newest `maxPoints` entries. */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    this.lifecycle.appendData(label, values, maxPoints);
  }

  /** Returns a spreadsheet-safe CSV snapshot or the current canvas PNG data URL. */
  exportData(format: LyraChartExportFormat, options: LyraCsvTextOptions = {}): string {
    // Prepared data replaced twice within a frame waits for the next one; an export shows the latest.
    this.lifecycle.canvasRuntime?.canvasRenderer.flushPreparedUpdate();
    if (this.isConnected) this.lifecycle.syncPreparedModel();
    if (format === 'png') {
      return this.lifecycle.preparedUnavailable ? '' : this.chart?.toBase64Image?.() ?? '';
    }
    return exportChartCsv(this, this.model, this.text, options);
  }

  @state() private loading = true;
  @state() private loadFailed = false;
  private canvasUnavailable = false;
  private rendererReady?: Promise<void>;

  readonly #defaultLoadLibrary = (withZoom: boolean): Promise<ChartJsModule | null> =>
    this.lifecycle.withCanvasRuntime((rt) => (withZoom ? rt.loadChartCoreWithZoom() : rt.loadChartJs()));
  private loadLibrary: (withZoom: boolean) => Promise<ChartJsModule | null> = this.#defaultLoadLibrary;
  private loadZoomFeature = () => this.lifecycle.withCanvasRuntime((rt) => rt.loadChartZoomFeature());
  private loadDataLabelsFeature = () => this.lifecycle.withCanvasRuntime((rt) => rt.loadChartDataLabelsFeature());
  private loadAnnotationFeature = () => this.lifecycle.withCanvasRuntime((rt) => rt.loadChartAnnotationFeature());

  /** @internal */
  get zoomFeatureState(): ChartFeatureState { return this.lifecycle.canvasRuntime?.features.zoomFeatureState ?? 'idle'; }
  /** @internal */
  get dataLabelsFeatureState(): ChartFeatureState { return this.lifecycle.canvasRuntime?.features.dataLabelsFeatureState ?? 'idle'; }
  /** @internal */
  get annotationFeatureState(): ChartFeatureState { return this.lifecycle.canvasRuntime?.features.annotationFeatureState ?? 'idle'; }
  /** @internal */
  syncRenderer(): void {
    if (this.usesChartJs) this.lifecycle.ensureCanvasRuntime();
    else this.lifecycle.canvasRuntime?.features.syncRenderer();
  }
  /** @internal */
  requestZoomFeature(): void { this.lifecycle.getCanvasRuntime()?.features.requestZoomFeature(); }
  /** @internal */
  requestDataLabelsFeature(): void { this.lifecycle.getCanvasRuntime()?.features.requestDataLabelsFeature(); }
  /** @internal */
  requestAnnotationFeature(): void { this.lifecycle.getCanvasRuntime()?.features.requestAnnotationFeature(); }
  /** @internal */
  featureWarningMessages(): string[] { return this.lifecycle.canvasRuntime?.features.featureWarningMessages() ?? []; }
  /** @internal */
  applyDataLabelsPlugin(plugin: Parameters<ChartFeatureController['applyDataLabelsPlugin']>[0]): void {
    this.lifecycle.requireCanvasRuntime().features.applyDataLabelsPlugin(plugin);
  }
  /** @internal */
  discardChart(announceZoomReset: boolean, preserveZoom = false): void {
    this.lifecycle.discardChart(announceZoomReset, preserveZoom);
  }
  /** @internal */
  draw(): void { this.lifecycle.getCanvasRuntime()?.canvasRenderer.draw(); }

  @state() private zoomed = false;
  @state() private visible = true;

  @query('canvas') private canvasEl?: HTMLCanvasElement;
  @query('slot.config-slot') private configSlotEl?: HTMLSlotElement;
  /** The current Chart.js instance. Read it only while the element is connected and loaded. */
  chart?: LyraChartInstance;

  /** @internal */ protected get reducedMotionWatch() { return this.lifecycle.reducedMotionWatch; }
  /** @internal */ protected get resizeDraw() { return this.lifecycle.resizeDraw; }
  /** @internal */ protected get lastObservedInlineSize() { return this.lifecycle.lastObservedInlineSize; }

  @state() private autoLegendPosition: 'right' | 'bottom' = 'right';
  #descriptionId = nextId('chart-description');
  @state() private keyboardDatumAnnouncement = '';

  /** Synchronizes the active category with categorical vertical bar/line charts in the same document. */
  @property({ attribute: 'sync-group', converter: declaredDefaultConverter('') }) syncGroup = '';

  /** A specialized chart may supply its own renderer without requesting canvas peers. */
  protected get usesChartJs(): boolean { return true; }

  override connectedCallback(): void {
    super.connectedCallback();
    this.lifecycle.connected();
  }

  override disconnectedCallback(): void {
    this.#spatialConnectionGeneration += 1;
    if (this.spatialPlot) this.spatialPlot.connectionGeneration = this.#spatialConnectionGeneration;
    super.disconnectedCallback();
    this.lifecycle.disconnected();
  }

  /** @internal A genuine disconnect's release, deferred a microtask so a same-task DOM move can cancel it. */
  protected teardownConnection(): void {
    this.lifecycle.teardown();
  }

  override adoptedCallback(): void {
    this.lifecycle.beforeAdopted();
    super.adoptedCallback();
    this.lifecycle.afterAdopted();
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    super.shouldUpdate(changed);
    return this.lifecycle.shouldUpdate(changed);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.lifecycle.willUpdate(changed);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    queueMicrotask(() => {
      collectInitialSlotAssignment(this.configSlotEl, (s) => this.#collectConfigFromSlot(s));
    });
  }

  protected override getUpdateComplete(): Promise<boolean> {
    const base = awaitLazyChildren(this, super.getUpdateComplete());
    return this.lifecycle.getUpdateComplete(base, () => awaitLazyChildren(this, super.getUpdateComplete()));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.lifecycle.updated(changed);
  }

  /** Subclass extension point for derived reactive inputs. */
  protected chartContentChanged(changed: PropertyValues): boolean {
    return hasChartContentChange(changed);
  }

  /** @internal Subclass hook over one generated dataset. */
  protected decoratePointDataset(dataset: LyraChartDatasetConfiguration, _datasetType: string, _forcedColors: boolean): LyraChartDatasetConfiguration {
    return dataset;
  }

  /** @internal Subclass-owned Chart.js plugins. */
  protected ownChartPlugins(): readonly LyraChartPlugin[] { return []; }

  /** @internal Extra accessible text appended to one structured point's whole-point message. */
  protected pointDetailText(_point: LyraChartPoint, _surface: 'tooltip' | 'table' | 'spoken'): string | undefined { return undefined; }

  /** @internal Whether `pointDetailText()` can return text. */
  protected get hasPointDetails(): boolean { return false; }

  /** @internal Live, theme-tracked canvas token resolution shared with subclasses. */
  protected get chartTokens(): ChartTokenCache { return this.canvasTokens; }

  /** @internal Subclass content rendered at the top of the notices region, below the legend. */
  protected renderChartSupplement(): TemplateResult | typeof nothing { return nothing; }

  /** Resolves the categorical series palette (`--lr-color-chart-1..8`) from current computed styles. */
  seriesPalette(): string[] {
    return this.canvasTokens.palette();
  }

  /** Resolves whether `axisId`'s scale should stack, folding `stackedAxes` over `stacked`. */
  protected axisStacked(axisId: 'x' | 'y' | 'y2'): boolean {
    if (axisId === 'y2') return this.stackedAxes?.y2 ?? this.stacked;
    return this.stackedAxes?.y ?? this.stacked;
  }

  /** @internal Specialized distributions may retain only their existing aggregate activation. */
  protected emitPreparedSourceSelection(datasetIndex: number, index: number): void {
    emitSourceSelection((name, detail) => this.emit(name, detail), this.model.prepared, datasetIndex, index);
  }

  /** @internal Specialized distributions may describe observations outside their plotted bins. */
  protected preparedSummary(): string | undefined { return undefined; }

  /** Optional per-bin paint supplied by a distribution chart. */
  protected binColors(): readonly string[] | undefined { return undefined; }

  /** Histogram specializations add their numeric bin interval. */
  protected binActivation(_index: number): Pick<LyraChartDatumActivateDetail, 'binRange' | 'upperInclusive'> | undefined {
    return undefined;
  }

  private updateAutoLegendPosition(): boolean {
    const width = this.getBoundingClientRect().width || this.clientWidth;
    const next: 'right' | 'bottom' = width > 0 && width < 480 ? 'bottom' : 'right';
    if (next === this.autoLegendPosition) return false;
    this.autoLegendPosition = next;
    return true;
  }

  private legendPositionForConfig(): LyraChartLayoutPosition {
    return resolveLegendPositionForConfig(this.legendPosition, this.autoLegendPosition, this.effectiveDirection);
  }

  private legendPositionForLayout(): 'top' | 'right' | 'bottom' | 'left' {
    return resolveLegendPositionForLayout(this.legendPosition, this.autoLegendPosition, this.effectiveDirection);
  }

  /** @internal The `data-legend-position` token that selects `[part='base']`'s grid template. */
  protected legendGridPlacement(): 'top' | 'bottom' | 'inline-start' | 'inline-end' {
    return resolveLegendGridPlacement(
      normalizeLegendPosition(this.legendPosition),
      this.autoLegendPosition,
      this.effectiveDirection === 'rtl',
    );
  }

  /** Read-only Chart.js chart-area geometry in canvas-local coordinates. */
  get chartArea(): LyraChartArea | undefined {
    return this.lifecycle.canvasRuntime?.layout.resolvedChartArea;
  }
  set chartArea(_value: LyraChartArea | undefined) {
    /* read-only, derived from the live Chart.js instance; direct writes are silently ignored */
  }

  private drawIfVisible(): void {
    this.lifecycle.drawIfVisible();
  }

  /** Renders the current plot and theme to a PNG data URL without changing the live canvas. */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    return this.lifecycle.snapshotPng(options);
  }

  /** Renders or incrementally updates the current Chart.js instance from effective inputs. */
  renderChart(): void {
    this.drawIfVisible();
  }

  /** Reset any active zoom/pan back to the original view. */
  resetZoom(): void {
    this.lifecycle.resetZoom();
  }

  /** Forces a redraw so canvas tokens re-read the current computed styles. */
  refreshTheme(): void {
    this.canvasTokens.clear();
    this.drawIfVisible();
    if (!this.withoutLegend) this.requestUpdate('canvasPresentation', null);
  }

  /** @internal Subclass inputs that reach `chartDescription()` beyond the base chart surface. */
  protected descriptionDependencies(): readonly unknown[] { return []; }

  protected inputLimitMessage(): string {
    return this.lifecycle.inputLimitMessage()
      || (publicCollectionTruncation(this, 'annotations') || (this.model.isSliceChart() && publicCollectionTruncation(this, 'datumKeys'))
        ? this.localize('chartInputLimit') : '');
  }

  /** Keep only stream-originated invalidations inside a coalesced table refresh. */
  protected withStreamedTableUpdate(update: () => void): void {
    this.lifecycle.withStreamedTableUpdate(update);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (!this.lifecycle) return super.requestUpdate(...args);
    // Lit skips unchanged settings, so no render would clear the prepared model's dirty flag.
    const key = args[0];
    if (args.length > 1 && (key === 'maxRecords' || key === 'type' || key === 'scaleType' || key === 'config') &&
        Object.is(this[key], args[1])) return super.requestUpdate(...args);
    this.lifecycle.requestUpdateInvalidation(args[0]);
    super.requestUpdate(...args);
  }

  /** @internal Commits an accepted dataset legend interaction. */
  protected commitLegendVisibility(hidden: readonly number[]): void {
    this.hiddenDatasets = hidden;
  }

  /** @internal Adds stable identities to an index-based proposal for a dataset renderer. */
  protected datasetVisibilityProposal(detail: LyraChartLegendVisibilityChangeDetail): LyraChartLegendVisibilityChangeDetail {
    return enrichDatasetVisibilityProposal(this.model.keyedDatasets(), detail);
  }

  /** @internal Writes an accepted preference to the active visibility contract. */
  protected commitDatasetVisibility(detail: LyraChartLegendVisibilityChangeDetail): void {
    if (detail.hiddenDatasetKeys !== undefined) this.hiddenDatasetKeys = detail.hiddenDatasetKeys;
    else this.commitLegendVisibility(detail.hiddenDatasets);
  }

  /** @internal */
  protected toggleDataset(datasetIndex: number): void {
    this.lifecycle.canvasRuntime?.toggleDataset(datasetIndex);
  }

  /** Specialized peer-free presentation, selected by usesChartJs. */
  protected renderBuiltinChart(): TemplateResult { return html``; }

  override render(): TemplateResult {
    const hasPrepared = this.preparedDataInput() !== null || this.model.preparedActive;
    const prepared = hasPrepared ? this.lifecycle.getPreparedController() : undefined;
    if (hasPrepared) {
      if (prepared) prepared.refreshPreparedModel();
      else {
        this.lifecycle.ensurePreparedRuntime();
        if (!this.lifecycle.preparedLoadFailed) return html`<div part="base"><span class="sr-only">${this.localize('loading')}</span>
          <lr-skeleton shape="rect" .announce=${false} .strings=${this.strings}></lr-skeleton></div>`;
      }
    }
    if (hasPrepared && (!prepared || prepared.preparedInvalid)) return html`<div part="base"><div part="error">${this.localize('chartPreparedUnavailable')}</div></div>`;
    if (!this.usesChartJs) return this.renderBuiltinChart();
    const runtime = this.lifecycle.getCanvasRuntime();
    if (!runtime) this.lifecycle.ensureCanvasRuntime();
    const unavailable = !runtime && this.loadFailed;
    const loading = !unavailable && (!runtime || this.loading || (prepared?.spatialImport !== undefined && !this.model.spatialActive));
    const legend = runtime && !loading && !this.loadFailed && !this.canvasUnavailable
      ? runtime.surface.renderLegend()
      : nothing;
    return html`
      <div part="base" data-legend-position=${legend === nothing ? nothing : this.legendGridPlacement()}>
        <slot class="config-slot" @slotchange=${this.onConfigSlotChange}></slot>
        ${loading
          ? html`<span class="sr-only">${this.localize('loading')}</span>
              <lr-skeleton shape="rect" .announce=${false} .strings=${this.strings}></lr-skeleton>`
          : runtime
            ? runtime.renderCanvasChart(this.#descriptionId, this.#dataTableId, legend)
            : renderChartUnavailable(this, this.model, this.text)}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-chart': LyraChart;
  }
}
