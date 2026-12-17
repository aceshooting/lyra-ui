import { shadowFocusTarget } from '../../../internal/active-element.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { OwnedIntersectionObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { preparedDataChanged } from '../../../internal/chart-prepared-property.js';
import { truncatedChartInputs, projectHiddenDatasetIndexes, normalizeChartSeries, projectLegendPosition, projectChartPlugins, projectChartConfiguration } from './chart-input-projection.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import type { LyraSpatialBounds, LyraSpatialChartSource } from '../../../utilities/data-spatial.js';
import { SourceRequestController } from '../../../internal/source-request-controller.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { prepareChartModel, revealSeriesPoint, type LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { ChartSnapshotController, renderChartPng, type LyraChartSnapshotOptions } from './chart-snapshot.js';
import { createCanvasChart, createReducedMotionWatch, disposeChart, guardCanvasRenderer, resolveLegendGridPlacement, syncChartHeight } from './chart-surface-shared.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { loadChartJs, type ChartJsModule } from './chart-core-loader.js';
import { onAnnotationPluginRegistered } from '../../../internal/chart-annotation-registration.js';
import { normalizeChartGrid, type LyraChartGrid } from './chart-axis-options.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import {
  loadChartJsWithZoomResult,
  loadChartJsWithDataLabelsResult,
  loadChartJsWithAnnotationResult,
  type ChartFeatureLoadResult,
  type DataLabelsPlugin,
  type AnnotationPlugin,
  type ChartPluginCapability,
} from './chart-feature-loader.js';
import { styles } from './chart.styles.js';
import { chartSurfaceStyles } from './chart-surface.styles.js';
import { getListFormat } from '../../../internal/intl-cache.js';
import type { LyraCsvTextOptions } from '../../../internal/csv.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { excludedFromAxisFit, fitChartScaleToIncludedDatasets } from './chart-axis-fit.js';
import { chartBandOpacity, drawChartBands, extendChartBandLimits } from './chart-band.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { ChartTokenCache } from './chart-token-cache.js';
import { chartDataTableVisible } from './chart-data-table.js';
import type { LyraSize } from '../../../internal/variants.js';
import { type LyraChartLegendKey, nextLegendToggle, emitPreparedSourceSelection as emitSourceSelection, type LyraChartLegendVisibilityChangeDetail, type LyraChartDatumVisibilityChangeDetail } from './chart-legend-visibility.js';
import { enrichDatasetVisibilityProposal, resolveCanonicalHiddenDatasets } from './chart-keyed-visibility.js';
import { normalizeChartRecordLimit } from './chart-table-sampling.js';
import { tooltipIsolationHook, bidiStyles } from './chart-bidi.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import type { LyraChartZoomAxis, LyraChartZoomLimits, LyraChartAnnotation, LyraChartArea, LyraChartInstance, LyraChartConfiguration, LyraChartDatasetConfiguration, LyraChartIndexAxis, LyraChartPlugin, LyraChartPoint, LyraChartSeries, RuntimeChart } from './chart-types.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { ChartModel, type RuntimeChartConfiguration, normalizeChartType } from './chart-model.js';
import { ChartText } from './chart-text.js';
import { ChartPaint } from './chart-paint.js';
import { ChartLayout } from './chart-layout.js';
import { ChartSpatialPlot } from './chart-spatial-plot.js';
import { ChartInteraction } from './chart-interaction.js';
import { ChartCanvas } from './chart-canvas.js';
import { ChartSurface } from './chart-surface.js';
import { appendChartCategory, exportChartCsv } from './chart-records.js';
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
import { LYRA_DEFAULT_chart, LYRA_DEFAULT_chartCategory, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartPreparedSummary, LYRA_DEFAULT_chartPreparedUnavailable, LYRA_DEFAULT_chartSummary, LYRA_DEFAULT_chartSummarySeparator, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartTrendDecreasing, LYRA_DEFAULT_chartTrendFlat, LYRA_DEFAULT_chartTrendIncreasing, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_resetZoom } from '../../../internal/default-strings/shared.generated.js';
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
  LyraChartBandPoint,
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

let spatialTools: typeof import('./chart-spatial-data.js') | undefined;

const chartContentKeys = new Set<PropertyKey>([
  'preparedData', 'preparedView', 'spatialView', 'viewport', 'selectedPointId', 'type',
  'sampling', 'categoryWindow', 'maxRecords', 'samplingWidth', 'labels', 'datasets', 'hiddenDatasets', 'datasetKeys', 'hiddenDatasetKeys', 'grid',
  'axes', 'size', 'indexAxis', 'legendPosition', 'min', 'max',
  'scaleType', 'annotations', 'plugins', 'autoLegendPosition', 'valueFormatter', 'formatter',
  'tooltipTitleFormatter', 'tooltipFooterFormatter', 'area', 'height', 'xLabel', 'yLabel',
  'y2Label', 'withoutZeroBaseline', 'stacked', 'stackedAxes', 'withoutAnimation', 'withoutLegend',
  'withoutTooltip', 'syncGroup', 'dataLabels', 'stackTotals', 'config', 'slottedConfig',
  'zoomable', 'zoomAxis', 'zoomLimits', 'locale', 'strings', 'loading',
  // <lr-scatter-chart> color scale and point emphasis.
  'colorScale', 'colorMin', 'colorMax', 'colorMidpoint', 'colorSteps', 'colorLabel', 'selectedPoints', 'pinnedPoints',
]);
const preparedDataKeys = new Set<PropertyKey>(['preparedData', 'maxRecords', 'type', 'config', 'slottedConfig', 'scaleType']);
const chartTableKeys = new Set<PropertyKey>(['preparedData', 'preparedView', 'spatialView', 'viewport', 'selectedPointId', 'datasets', 'labels', 'values', 'bins', 'binLabelFormatter', 'seriesLabel', 'config', 'slottedConfig',
      'type', 'indexAxis', 'formatter', 'valueFormatter', 'locale', 'strings', 'stacked', 'stackedAxes', 'stackTotals',
      'xLabel', 'yLabel', 'y2Label', 'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride',
      'sampling', 'categoryWindow', 'maxRecords', 'samplingWidth', 'loadFailed', LYRA_CONTEXT_UPDATE,
      'colorScale', 'colorLabel', 'selectedPoints', 'pinnedPoints']);

function normalizeLegendPosition(value: unknown): LyraChartLegendPosition {
  if (
    value === 'left' ||
    value === 'top' ||
    value === 'right' ||
    value === 'bottom' ||
    value === 'center' ||
    value === 'chartArea' ||
    value === 'start' ||
    value === 'end' ||
    value === 'auto'
  ) {
    return value;
  }
  return projectLegendPosition(value) ?? 'top';
}
type ChartFeatureState = 'idle' | 'loading' | 'available' | 'unavailable';

/**
 * `<lr-chart>` — the core Chart.js wrapper used directly and by the typed
 * Chart.js tags plus `<lr-histogram>`. `<lr-lite-chart>` and `<lr-box-plot>`
 * are independent implementations. Requires the optional peer dep `chart.js`; `chartjs-plugin-zoom`
 * (for `zoomable`) and `chartjs-plugin-datalabels` (for `data-labels`/`stack-totals`)
 * are further optional peers loaded only on demand.
 * With IntersectionObserver available, canvas construction waits for the first delivered
 * visibility decision; without it, drawing starts as soon as the peer and canvas are ready.
 * Simplified pie/doughnut datasets with magnitudes above Number.MAX_SAFE_INTEGER are uniformly
 * scaled for finite peer arc geometry. Legends, tooltips, data labels and semantic exports retain
 * original values; direct peer callbacks see scaled values. Explicit config.data is passed through.
 *
 * **API mirror note:** the real `wa-chart` docs page
 * (https://webawesome.com/docs/components/chart/) documents a `config:
 * ChartJS['config']` property alongside its simplified attributes — "a
 * flexible wrapper around Chart.js" supporting *both* simplified attributes
 * and full Chart.js configuration passthrough, not a `data`/`options` prop
 * pair. `lr-chart` mirrors that dual surface: the `LyraChartSeries`-based
 * `datasets`/`labels`/`type`/`withoutLegend`/`xLabel`/`yLabel`/`zoomable` attributes
 * below are the simplified surface (compatible with WA's `type`, `xLabel`,
 * `yLabel`, `withoutLegend`, etc.), and the additional
 * `config` property is the raw-passthrough escape hatch — a
 * `LyraChartConfiguration` deep-merged over the generated config in
 * `buildConfig()`, mirroring WA's `config` property without discarding the
 * `LyraChartSeries` shape the rest of this component family (subclasses, box-plot,
 * histogram) is built on.
 *
 * `datasets`, `annotations`, and `hiddenDatasets` take bounded, clone-owned readonly snapshots.
 * Create a new collection and reassign it after changes; mutating the assigned array does not
 * update the view. `labels` does not yet share this contract.
 *
 * Prepared inputs are immutable summaries of a complete source. Series preserve original x/y,
 * indices and gaps; category values represent named aggregates. Generated tables and synchronous
 * exportData contain the displayed summary, not every original observation.
 * Spatial scatter/bubble sources preserve complete density counts with bounded point overlays.
 * Spatial mode requires maxRecords >= 3 and linear axes; viewport and selectedPointId are
 * property-only controls. Density always includes all series, independently of point visibility. Exact point reveal
 * reads one original position and optionally requests an indexed neighborhood. Zoom itself remains
 * on the overview; it never guesses source indices from a numeric x coordinate.
 *
 * @customElement lr-chart
 * @event lr-zoom - Zoom state and optional inclusive range on x (y for vertical-only zoom), in original category indexes or numeric units.
 * @event lr-spatial-point-select - A spatial point was activated; detail preserves revision and original point identity, coordinates, series and radius.
 * @event lr-spatial-bin-select - A density region was activated; detail contains revision, bounds and count.
 * @event lr-source-point-select - A prepared observation was activated. Detail contains revision,
 *   seriesId, original sourceIndex and point { x, y }; legacy activation indices remain plotted indices.
 * @event lr-source-category-select - A prepared aggregate was activated. Detail contains revision,
 *   seriesId, categoryId, value and observationCount.
 * @event lr-point-activate - Fired when pointer input lands on a data point/segment, when a
 *   generated data-table value is activated, or when Enter/Space activates the keyboard-current
 *   canvas datum. `detail: { datasetIndex: number, index: number, label: string |
 *   undefined, value: unknown }`. For scatter/bubble data, `label` prefers the per-point label and
 *   `value` contains the complete `LyraChartPoint` (`x`, `y`, optional `r`, optional `id`, optional
 *   `label`). A primitive `id` is retained for application navigation and selection; unsafe or
 *   non-finite values are omitted. The heterogeneous event value is typed `unknown`; consumers
 *   must narrow the value itself before reading point fields.
 * @event lr-datum-activate - Family-normalized activation event. Its detail adds `kind`
 *   (`bar`, `point`, `segment`, or `slice`) to the `lr-point-activate` detail. For scatter/bubble
 *   points its `value` is the same `LyraChartPoint`, including a safe primitive `id` when present.
 * @event lr-legend-visibility-change-request - Cancelable proposal emitted before a DOM legend
 *   toggle changes state. `detail` contains the target `datasetIndex`, its proposed `visible`
 *   value, and the complete canonical proposed `hiddenDatasets` snapshot. With datasetKeys it also
 *   carries `datasetKey` and `hiddenDatasetKeys` (including absent keys). This request is the
 *   sole veto point for the gesture.
 * @event lr-legend-visibility-change - Emitted after an accepted DOM legend toggle commits the
 *   same detail. Programmatic `hiddenDatasets` changes reconcile without either event.
 * @event lr-datum-visibility-change-request - Cancelable category visibility proposal in datum
 *   legend mode. `detail: { index: number, visible: boolean, hiddenDatums: readonly number[] }`.
 *   With datumKeys the proposal also carries `datumKey` and `hiddenDatumKeys` (including absent keys).
 *   Source category indexes apply to every dataset/ring. The complete detail is frozen. This
 *   request is the sole veto point for the gesture.
 * @event lr-datum-visibility-change - Emitted after an accepted category toggle commits the same
 *   frozen detail. Programmatic `hiddenDatums` assignments are silent.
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
 * @csspart error - Static visible error shown instead of `canvas` when the optional `chart.js`
 *   peer dependency is not installed or the canvas context is unavailable. Canvas failure keeps
 *   the data table visible and retries on data updates or `refreshTheme()`; its transition is
 *   announced through a shared light-DOM alert.
 * @csspart notices - Wrapper for nonfatal feature warnings and generated-data truncation notices.
 * @csspart limit - Admission-limit disclosure when an input exceeds 10,000 entries.
 * @csspart data-truncation - Explanation shown when the generated accessible alternative samples
 *   a data set larger than its 1,000-record ceiling.
 * @csspart feature-warning - Static nonfatal warning when a requested optional feature peer is
 *   unavailable while the core chart remains usable.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - The plot region's `block-size` and the
 *   host's minimum block size. A visible data table or wrapping DOM legend grows the host in
 *   normal flow instead of overlapping following content. `height` supplies a private fallback;
 *   this public token always wins when a consumer sets it.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Grid-line color. Resolved via
 *   `getComputedStyle` on every draw (Chart.js paints to canvas and cannot consume `var()`).
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Axis tick-label color; also used
 *   for the `xLabel`/`yLabel`/`y2Label` axis-title text (there is no separate title-color token).
 *   Resolved via `getComputedStyle` on every draw.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-xs)] - Axis tick-label font size, in any
 *   CSS length unit. Defaults to `--lr-font-size-xs` (12px at the standard root) because that
 *   matches Chart.js's OWN built-in tick font size, so leaving it unset keeps that size rather than shrinking to
 *   `<lr-lite-chart>`'s SVG default. Also sizes the radar/polarArea `r`-scale `pointLabels` (the
 *   spoke labels), but ONLY once set: those default separately to Chart.js's OWN distinct
 *   `RadialLinearScale` `pointLabels` default (10px, not this token's 12px), and only adopt this
 *   token's size once the consumer explicitly sets it, at which point ticks and point labels match.
 *   Resolved via `getComputedStyle` on every draw, same constraint as every other `--lr-chart-*`
 *   token here (Chart.js paints to canvas and cannot consume `var()`).
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - Legend label color. Resolved via
 *   `getComputedStyle` on every draw.
 * @cssprop [--lr-chart-legend-side-max=var(--lr-size-15rem)] - Maximum inline size reserved for a
 *   side-positioned DOM legend; the track is also capped at one third of the chart allocation.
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
 * @cssprop [--lr-chart-band-opacity=0.2] - Fill alpha (0-1) of a `type: 'band'` series and its
 *   legend swatch. Resolved via `getComputedStyle` on every draw. A band's own `bandOpacity` wins.
 * @cssprop [--lr-chart-legend-item-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a
 *   legend visibility button.
 * @cssprop --lr-chart-legend-item-active-bg - Pressed background of a legend visibility button;
 *   defaults to the standard active mix of `--lr-color-brand-quiet`.
 * @cssprop [--lr-chart-data-table-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of an actionable generated-table value.
 * @cssprop --lr-chart-data-table-button-active-bg - Pressed background of an actionable generated-
 *   table value; defaults to the standard active mix of `--lr-color-brand-quiet`.
 * @cssprop [--lr-chart-data-table-toggle-border-color=var(--lr-color-border)] - Resting border color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-bg=var(--lr-color-surface)] - Resting background of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-color=var(--lr-color-text)] - Resting text color of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-inline-size=auto] - Inline size of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-justify=auto] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-chart-data-table-toggle-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of the `dataTableToggle` disclosure button.
 * @cssprop --lr-chart-data-table-toggle-active-bg - Pressed background of the `dataTableToggle`
 *   disclosure button; defaults to a mix of the hover background with the shared active mix
 *   partner.
 * @cssprop [--lr-chart-reset-zoom-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of the reset-zoom button.
 * @cssprop --lr-chart-reset-zoom-button-active-bg - Pressed background of the reset-zoom button;
 *   defaults to the standard active mix of `--lr-color-brand-quiet`.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Tooltip background color. Resolved
 *   via `getComputedStyle` on every draw.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Tooltip title, body and footer color. Resolved via
 *   `getComputedStyle` on every draw.
 * @cssprop [--lr-chart-canvas-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] - Width of the
 *   `[part='canvas']` hover-state outline.
 * @cssprop [--lr-chart-canvas-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))] - Color of the
 *   `[part='canvas']` hover-state outline. Follows a set `--lr-chart-grid-color`; left unset, it
 *   stays on the control-grade `--lr-color-border` instead of the grid lines' decorative default.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Tile size of the texture painted on
 *   `[part='legend-swatch']` while `forced-colors: active` matches, where every series collapses to
 *   one system color and the stripe/crosshatch pattern becomes the only channel keeping series
 *   apart. Declared on the swatch part rather than the host; the stripe width within a tile stays
 *   `--lr-border-width-thin`, so a larger step spaces the stripes further apart.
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
 * @slot - An optional `<script type="application/json">` containing a Chart.js configuration.
 * @slot data-table - An optional consumer-provided accessible table alternative. Use this escape
 *   hatch for a complete paginated or virtualized alternative when the generated 1,000-record
 *   sample is insufficient.
 * @slot center - Optional overlay content positioned at the chart area's center. Useful for
 *   doughnut and pie totals.
 * @csspart sync-crosshair - Decorative category crosshair shown while a sync group is active.
 * @cssprop [--lr-chart-sync-crosshair-color=var(--lr-color-text)] - Shared category crosshair color.
 * @cssprop [--lr-chart-sync-crosshair-width=var(--lr-border-width-thin)] - Shared category crosshair width.
 * @status stable
 * @since 4.0.0
 */
export class LyraChart extends LyraElement<LyraChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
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

  // Preserve caller datum identity and copy the bin bounds.
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-datum-activate': Object.freeze(['value']),
  });

  // Keep caller data and point identities. Project labels lazily to reject a proxy revoked during admission.
  protected static override readonly ownedCollectionProperties = Object.freeze([
    'annotations',
    'hiddenDatasets',
    'datasetKeys',
    'datumKeys',
    'hiddenDatasetKeys',
    'hiddenDatumKeys',
  ]);

  static override styles = [LyraElement.styles, specialistTokens, chartSurfaceStyles, styles, srOnly, bidiStyles];

  constructor() {
    super();
    new ThemeWatcher(this, () => {
      if (this.chart && this.canvasTokens.hasThemeChanged()) this.refreshTheme();
    });
  }

  private readonly canvasTokens = new ChartTokenCache(this);

  // @renderController LazyChartSyncController
  private readonly chartSync = new LazyChartSyncController(this, (label, index) => this.interaction.syncPresentation(label, index), () => this.interaction.resetSyncTooltip(), (target) => target === this.canvasEl);

  private readonly model = new ChartModel(this, {
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    localize: this.localize.bind(this),
    config: () => this.effectiveConfig(),
    width: () => this.samplingWidth,
    hidden: () => this.canonicalHiddenDatasets(),
    slotted: () => this.slottedConfig,
    stacked: axis => this.axisStacked(axis),
    spatialTools: () => spatialTools!,
  });
  private readonly text = new ChartText(this, this.model, (point, surface) => this.pointDetailText(point, surface));
  private readonly paint = new ChartPaint(this, this.model, this.text, this.canvasTokens, {
    binColors: () => this.binColors(),
    decorate: (dataset, type, forced) => this.decoratePointDataset(dataset, type, forced),
    palette: () => this.seriesPalette(),
    hideRadialLabels: () => this.hidesRadialTickLabels,
    scaleBounds: () => this.#scaleBounds(),
  });
  private readonly layout = new ChartLayout(this, this.model, {
    zoom: (value) => { this.zoomed = value; },
    zoomed: () => this.zoomed,
    notify: detail => this.emit('lr-zoom', detail),
    supportsZoom: () => this.zoomFeatureState !== 'unavailable',
  });

  // @renderController ChartSpatialPlot
  private readonly spatialPlot = new ChartSpatialPlot(this, this.model, this.text, this.paint, this.layout, {
    emit: this.emit.bind(this),
    visible: () => this.dataTableVisible,
    canvas: () => this.canvasEl,
    announce: value => { this.keyboardDatumAnnouncement = value; },
  });
  private readonly interaction = new ChartInteraction(this, this.model, this.text, this.spatialPlot, {
    emit: this.emit.bind(this),
    activateBin: index => this.binActivation(index),
    selectSource: (dataset, index) => this.emitPreparedSourceSelection(dataset, index),
    announce: value => { this.keyboardDatumAnnouncement = value; },
    canvas: () => this.canvasEl,
    sync: this.chartSync,
  });
  private chartJsModule?: ChartJsModule;
  private readonly canvas = new ChartCanvas(this, this.model, this.text, this.paint, this.layout, this.interaction, {
    peer: () => this.chartJsModule,
    plugins: () => this.ownChartPlugins(),
    hasDetails: () => this.hasPointDetails,
    legendPosition: () => this.legendPositionForConfig(),
  });
  // @renderController ChartSurface
  private readonly surface = new ChartSurface(this, this.model, this.text, this.paint, this.interaction, this.spatialPlot, {
    visible: () => this.dataTableVisible,
    unavailable: () => this.canvasUnavailable,
    legend: () => !this.withoutLegend,
    legendPosition: () => this.legendPositionForLayout(),
    toggleDataset: index => this.toggleDataset(index),
    toggleDatum: index => this.#toggleDatum(index),
    summary: () => this.preparedSummary(),
    dependencies: () => this.descriptionDependencies(),
  });

  private buildConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration {
    return this.model.spatialActive
      ? this.spatialPlot.buildSpatialConfig(snapshotCanvas)
      : this.canvas.buildConfig();
  }

  /** Chart.js chart type (`bar` by default); an unrecognized attribute value falls back to `bar`. A `config.type` overrides it. */
  @property({ converter: { fromAttribute: (value) => normalizeChartType(value) } })
  type: LyraChartType = 'bar';
  /**
   * Property-only immutable whole-source summary. Takes precedence over labels, datasets and
   * config.data. Series require line/bar; categories require bar or a radial category chart.
   * Spatial sources require scatter/bubble, linear axes and maxRecords >= 3. Bubble sources
   * declare an exact full-source radiusDomain and a finite nonnegative radius on every point.
   * Spatial CSV exports bounded point/bin rows with original coordinates and identity.
   * All peer entries (including gap separators) must fit aggregate maxRecords, with two slots
   * reserved for an isolated exact-point overlay. Rectangular table cells stay at most 1,000;
   * semantic samples plus the overlay stay at most 9,000. Four samples without gaps need at
   * least six maxRecords slots; each line gap needs another slot. Oversized summaries fail visibly.
   * Reassign or explicitly requestUpdate after changing a host-authored descriptor/revision.
   */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;

  /** Specialized derived distributions may supply their own bounded semantic input. */
  protected preparedDataInput(): LyraChartPreparedData | null { return this.preparedData; }

  /** Full spatial viewport; null retains the exact global source bounds. */
  @property({ attribute: false }) viewport: LyraSpatialBounds | null = null;
  /** Controlled exact spatial selection, independent of reveal focus. */
  @property({ attribute: false }) selectedPointId = '';
  #spatialImport?: Promise<void>;

  private importSpatialTools(): Promise<typeof import('./chart-spatial-data.js')> {
    return import('./chart-spatial-data.js');
  }

  #loadSpatialTools(generation: object): void {
    this.model.pending = true;
    this.#spatialImport = this.importSpatialTools().then(module => {
      spatialTools = module;
      if (generation !== this.model.preparedGeneration) return;
      this.model.dirty = true;
      super.requestUpdate();
    }, () => {
      if (generation !== this.model.preparedGeneration) return;
      this.#preparedInvalid = true;
      this.model.pending = false;
      super.requestUpdate();
    });
  }

  #spatialWaiters = new Set<() => void>();
  #spatialRevealToken?: (result: false) => void;
  #spatialChanged(): void {
    this.model.changed = true;
    this.model.pending = this.model.spatial.loading;
    this.model.failed = this.model.spatial.error;
    this.model.spatialEffective = undefined;
    this.surface.descriptionMemo = this.surface.legendMemo = undefined;
    this.surface.dataTableRows = undefined;
    super.requestUpdate('spatialView', null);
    if (!this.model.spatial.loading || this.model.spatial.error) this.#wakeSpatialWaiters();
  }
  #wakeSpatialWaiters(): void {
    for (const resolve of this.#spatialWaiters ?? []) resolve();
    this.#spatialWaiters?.clear();
  }
  private invalidateSpatialReveal(): void {
    this.#spatialRevealToken?.(false);
    this.#spatialRevealToken = undefined;
    this.#wakeSpatialWaiters();
  }
  async #revealSpatialPoint(id: string): Promise<boolean> {
    this.invalidateSpatialReveal();
    const canceled = new Promise<false>(resolve => { this.#spatialRevealToken = resolve; });
    const token = this.#spatialRevealToken!;
    try { return await Promise.race([canceled, this.#focusSpatialPoint(id, token)]); }
    finally { if (this.#spatialRevealToken === token) this.#spatialRevealToken = undefined; }
  }
  async #focusSpatialPoint(id: string, token: (result: false) => void): Promise<boolean> {
    const { model } = this;
    if (this.model.dirty) await this.updateComplete;
    if (this.#spatialImport && !model.spatialActive) {
      await this.#spatialImport;
      await this.updateComplete;
    }
    if (!model.spatialActive) return false;
    const epoch = model.spatial.authority.epoch, binding = model.spatial.binding, owner = this.ownerDocument;
    const current = () => token === this.#spatialRevealToken && model.spatialActive && this.isConnected &&
      owner === this.ownerDocument && binding === model.spatial.binding && epoch === model.spatial.authority.epoch;
    const viewport = await spatialTools!.revealSpatialViewport(model.spatial, id, current, () => this.canonicalHiddenDatasets());
    if (viewport === undefined || !current()) return false;
    if (viewport !== this.viewport) this.viewport = viewport;
    await this.updateComplete;
    if (!current()) return false;
    if (model.spatial.loading) await new Promise<void>(resolve => this.#spatialWaiters.add(resolve));
    if (!current() || model.spatial.error) return false;
    await this.rendererReady;
    await this.updateComplete;
    if (!current()) return false;
    const index = this.spatialPlot.spatialKeyboardItems().findIndex(item => 'id' in item && item.id === id);
    const canvas = this.canvasEl;
    if (index < 0 || !canvas) return false;
    this.spatialPlot.spatialKeyboardIndex = index; canvas.focus();
    this.spatialPlot.showSpatialKeyboardCue();
    return current() && !model.spatial.error && !model.spatial.loading && this.canvasEl === canvas &&
      this.spatialPlot.spatialKeyboardItems().some(item => 'id' in item && item.id === id) && this.renderRoot.querySelector(':focus') === canvas;
  }

  #preparedInvalid = false;
  /** Whether the radial value scale hides its tick labels by default. The radar and polar-area tags
   *  set it; `config.options.scales.r.ticks.display = true` shows them again. */
  protected get hidesRadialTickLabels(): boolean { return false; }
  #announcedPreparedInvalid = false;
  #announcedPreparedRequestFailed = false;
  private readonly preparedRequests = new SourceRequestController(this, {
    channels: ['point'] as const, onReset: () => { this.model.pending = false; }, deferDisconnect: true,
  });

  #refreshPreparedModel(): void {
    if (!this.model.dirty) return;
    this.model.dirty = false;
    this.#preparedInvalid = false;
    this.model.failed = false;
    this.model.baseModel = this.model.prepared = undefined;
    this.model.preparedCache = undefined;
    this.model.spatialEffective = undefined;
    const generation = this.model.preparedGeneration;
    const input = this.preparedDataInput();
    // A keyless update rechecks mutable prepared data. Leaving prepared mode also needs a redraw.
    this.model.changed ||= this.model.preparedActive || input !== null;
    this.#spatialImport = undefined;
    this.model.pending = false;
    this.model.spatialActive = false;
    this.spatialPlot.spatialKeyboardFocused = false;
    this.model.preparedActive = input !== null;
    try {
      if (input !== null) {
        const kind = Object.getOwnPropertyDescriptor(input, 'kind');
        if (generation !== this.model.preparedGeneration) return;
        if (kind && 'value' in kind && kind.value === 'spatial') {
          const type = this.model.type();
          if ((type !== 'scatter' && type !== 'bubble') || this.scaleType !== 'linear') throw new TypeError('Incompatible spatial chart');
          if (!spatialTools) {
            if (this.isConnected) this.#loadSpatialTools(generation);
            return;
          }
          this.model.spatial ??= new spatialTools.SpatialSourceController(this, () => this.#spatialChanged(), () => this.effectiveLocale, { deferDisconnect: true });
          this.model.spatialActive = true;
          this.preparedRequests.setSource(undefined, undefined);
          this.model.spatial.bind(input as LyraSpatialChartSource, this.viewport, normalizeChartRecordLimit(this.maxRecords), this.selectedPointId, { type: type as 'scatter' | 'bubble' });
          if (generation !== this.model.preparedGeneration) return;
          this.#preparedInvalid = this.model.spatial.error;
          return;
        }
        const model = prepareChartModel(input, this.model.type(), normalizeChartRecordLimit(this.maxRecords));
        this.model.baseModel = this.model.prepared = model;
        this.preparedRequests.setSource(input, model.revision);
      } else this.preparedRequests.setSource(undefined, undefined);
    } catch {
      this.#preparedInvalid = true;
      this.preparedRequests.setSource(undefined, undefined);
    }
  }

  /** Reveals one spatial point by its id: brings it into the viewport and moves the canvas keyboard cursor to it. */
  revealSourcePoint(id: string): Promise<boolean>;
  /**
   * Resolves one original source position and adds a bounded isolated overlay. Returns false for
   * missing, invalid, canceled or obsolete points. It never interprets sourceIndex as a peer index
   * or scans the original source. An optional queryRange refines a bounded index neighborhood
   * around the revealed point. Zoom itself remains summary-only and never guesses an x/index map.
   */
  revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean>;
  /** Reveals one source point, given a spatial point id or a `{ seriesId, sourceIndex }` reference, as a bounded isolated overlay. Resolves `false` when the point is missing, invalid, canceled or obsolete. */
  revealSourcePoint(ref: LyraSeriesPointRef | string): Promise<boolean> {
    if (typeof ref === 'string') return this.#revealSpatialPoint(ref);
    return revealSeriesPoint(this, this.model, this.preparedRequests, ref, () => {
      this.model.preparedCache = undefined;
      this.surface.descriptionMemo = this.surface.legendMemo = undefined;
      this.surface.dataTableRows = undefined;
    }, () => {
      this.#announcedPreparedRequestFailed = true;
      this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    });
  }

  /** Category labels for the x axis (or slice/spoke names), aligned by index with each series' `data`. Property-only; assign a new array after changes. */
  @property({ attribute: false }) labels: string[] = [];
  /** Maximum rendered records across all series, clamped to 2–1,000. The plot width may lower
   * this bound. Numeric bucket extremes and both endpoints are retained when the budget permits.
   * Summaries and CSV exports retain the complete admitted input (at most 10,000 entries per array).
   * @default 1000
   */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;
  /** Draw every admitted category mark on line and bar charts up to 10,000 plotted records.
   * The generated table and keyboard model retain the maxRecords and plot width bounds. */
  @property() sampling: LyraChartSampling = 'auto';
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
    return this.#datasets;
  }
  set datasets(value: readonly LyraChartSeries[]) {
    if (Object.is(value, this.#datasetsSource) || Object.is(value, this.#datasets)) return;
    const previous = this.#datasets;
    this.#datasets = normalizeChartSeries(value);
    this.#datasetsSource = value;
    this.requestUpdate('datasets', previous);
  }
  /**
   * Complete controlled visibility state for DOM legend toggles. `undefined` (the default) honors
   * each effective dataset's `hidden` configuration; a defined array wins over those defaults, and
   * an empty array deliberately makes every dataset visible. Invalid, duplicate, and out-of-range
   * indexes are ignored when state is applied or emitted.
   */
  @property({ attribute: false }) hiddenDatasets?: readonly number[] | undefined;
  /** Stable identities aligned with every effective source dataset. A complete unique mapping enables keyed legend visibility. */
  @property({ attribute: false }) datasetKeys?: readonly LyraChartLegendKey[] | undefined;
  /** Stable identities aligned with every source category across all radial rings. A complete unique mapping enables keyed category visibility. */
  @property({ attribute: false }) datumKeys?: readonly LyraChartLegendKey[];
  /** Hidden dataset identities when datasetKeys is active. Absent identities are retained across data replacement. */
  @property({ attribute: false }) hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  /** Hidden category identities when datumKeys is active. Absent identities are retained across data replacement. */
  @property({ attribute: false }) hiddenDatumKeys?: readonly LyraChartLegendKey[];

  #hiddenDatums: readonly number[] = Object.freeze([]);
  /**
   * Controlled hidden source category indexes for pie/doughnut/polar-area charts, shared by all
   * datasets/rings. Clone-owned; invalid, duplicate and out-of-range indexes are ignored when
   * applied or emitted. Empty restores all categories. Does not alter dataset visibility or exports.
   * @default []
   */
  @property({ attribute: false })
  get hiddenDatums(): readonly number[] { return this.#hiddenDatums; }
  set hiddenDatums(value: readonly number[]) {
    // Declarative parents may commit the same array on every render.
    if (Object.is(value, this.#hiddenDatumsSource) || Object.is(value, this.#hiddenDatums)) return;
    const previous = this.#hiddenDatums;
    this.#hiddenDatums = projectHiddenDatasetIndexes(value) ?? Object.freeze([]);
    this.#hiddenDatumsSource = value;
    this.requestUpdate('hiddenDatums', previous);
  }
  #hiddenDatumsSource: unknown = this.#hiddenDatums;
  /**
   * `datum` renders category toggles for pie/doughnut/polar-area charts. Categories use the first
   * dataset's colors and values; a toggle affects that category in every ring. Other chart types
   * retain dataset legends. `auto` (the default) resolves to `datum` on pie/doughnut/polar-area
   * charts -- where a single-dataset legend would otherwise enumerate one entry for the whole
   * dataset instead of one per visible slice -- and to `dataset` everywhere else. `dataset` always
   * forces the dataset legend, even on a slice chart. Both non-`auto` modes use the generated
   * accessible-data sampling budget.
   * @default 'auto'
   */
  @property({ attribute: 'legend-mode', converter: {
    fromAttribute: (value) => value === 'datum' ? 'datum' : value === 'dataset' ? 'dataset' : 'auto',
  } }) legendMode: LyraChartLegendMode = 'auto';
  /**
   * `auto` retains optional legend formatting; `label` omits values even with a formatter; `value`
   * appends a formatted value. `percentage` uses locale percentages of the absolute represented
   * legend values, including hidden items (zero totals yield 0%). `value-percentage` appends both,
   * as `label: value (percentage)`. Dataset values are sampled sums; category values come from the
   * first dataset. The `formatter`/`valueFormatter` callback backing `value` and `value-percentage`
   * additionally receives that same `percentage` in its `surface: 'legend'` context, so a custom
   * formatter can build its own combined text without recomputing the share. Tooltip and axis
   * formatting are unchanged.
   */
  @property({ attribute: 'legend-display', converter: {
    fromAttribute: (value) =>
      ['label', 'value', 'percentage', 'value-percentage'].includes(value ?? '') ? value : 'auto',
  } }) legendDisplay: LyraChartLegendDisplay = 'auto';
  /**
   * Accessible chart description, which REPLACES the generated summary rather than adding to it.
   *
   * Left unset, the component builds an sr-only per-series summary from the actual data. Setting
   * this discards that summary entirely and substitutes your text -- a full override, which is the
   * right tool when you can describe the chart better than a generic walk of the series can.
   *
   * It is the wrong tool for adding a caveat ("excludes returns", "sampled hourly") on top of the
   * data summary: you would trade the whole summary for the caveat, and a consumer reasonably read
   * the old one-line doc as additive and did exactly that. For a caveat, prefer visible text beside
   * the chart -- a note only screen-reader users hear is worse for everyone than one everybody
   * sees -- or fold the data into your own `description` text if you are overriding anyway.
   */
  @property() description: string | null = null;
  /** Controls which cartesian grid axes are drawn. */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  grid: LyraChartGrid = 'both';
  /** Complete cartesian axis visibility, independent of grid. `y` also controls the y2 axis.
   * Radial charts ignore this setting. Explicit config scale options retain precedence. */
  @property({ converter: { fromAttribute: (value) => normalizeChartGrid(value) } })
  axes: LyraChartAxes = 'both';
  /**
   * Plot density on the shared size scale. `s` (and the smaller `xs`/`2xs`) renders a compact
   * cartesian plot: axes are hidden and automatic layout padding is removed. Set `height` and
   * `withoutLegend` too for a small histogram/sparkline. Data tables, tooltips and keyboard actions
   * are preserved; radial charts ignore the compact tier. `m` (the default) and larger keep the
   * full plot. Explicit config options retain precedence.
   */
  @property() size: LyraSize = 'm';
  /** Chart.js index axis. `'y'` is Chart.js's own mechanism for horizontal bars (it also flips
   *  line/area types onto a horizontal category axis). */
  @property({ attribute: 'index-axis' }) indexAxis: LyraChartIndexAxis = 'x';
  /** Accessible chart label. A host `aria-label` still has highest precedence. */
  @property() label: string | null = null;
  /** Legend placement. `auto` uses a right legend above 480px and a bottom legend below it. */
  @property({
    attribute: 'legend-position',
    converter: { fromAttribute: (value) => normalizeLegendPosition(value) },
  })
  legendPosition: LyraChartLegendPosition = 'top';
  /**
   * Scale type for the **value** axis (the categorical axis is unaffected). `'logarithmic'` plots
   * a dataset spanning several orders of magnitude honestly, where a linear axis collapses
   * everything below the maximum into the baseline. Inherited by `lr-line-chart`,
   * `lr-scatter-chart` and `lr-bar-chart`.
   *
   * A logarithmic axis cannot represent zero or negative values (`log(0)` is `-Infinity`), so
   * the zero baseline (`withoutZeroBaseline` unset) is not forwarded in that mode -- Chart.js
   * would otherwise be handed a bound it cannot place. Non-positive data points are dropped by
   * Chart.js's own log scale.
   */
  @property({ attribute: 'scale-type' }) scaleType: LyraChartScaleType = 'linear';
  /**
   * Declarative reference lines and shaded bands — a threshold, an event year, a regime change, a
   * highlighted period. Each entry marks either a single `value` or a `from`/`to` range on `axis`
   * (default `'y'`), with an optional `label` and semantic `tone`.
   *
   * Needs the optional `chartjs-plugin-annotation` peer, loaded on first actual demand so a page
   * with no annotated charts never downloads it. The plugin is registered globally, like
   * `chartjs-plugin-zoom` and unlike `chartjs-plugin-datalabels`: it draws nothing unless a chart
   * supplies annotation options, so the registration is unobservable to charts that set none, and
   * registration is also what installs the plugin's own element defaults. Without the peer
   * installed the chart still renders; a console warning plus a localized visible warning and
   * light-DOM announcement explain the no-op — the same fail-closed contract `data-labels` uses.
   *
   * Entries are included in the generated accessible description, mirroring `lr-heatmap`.
   */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];
  /** Maximum value-axis bound. Non-finite values are ignored. */
  @property({ converter: blankNumberConverter(null) }) max: number | null = null;
  /** Minimum value-axis bound. Non-finite values are ignored. */
  @property({ converter: blankNumberConverter(null) }) min: number | null = null;
  #plugins: readonly LyraChartPlugin[] = Object.freeze([]);
  #pluginsSource: unknown = this.#plugins;
  /** Chart.js plugins attached to this chart instance. Valid plugins retain their opaque identity.
   * @default [] */
  @property({ type: Array })
  get plugins(): readonly LyraChartPlugin[] {
    return this.#plugins;
  }
  set plugins(value: readonly LyraChartPlugin[]) {
    if (Object.is(value, this.#pluginsSource) || Object.is(value, this.#plugins))
      return;
    const previous = this.#plugins;
    this.#plugins = projectChartPlugins(value);
    this.#pluginsSource = value;
    this.requestUpdate('plugins', previous);
  }
  /**
   * Formats numeric (value-axis) ticks, tooltip values, legend values, and generated accessible
   * table cells from one callback.
   * Horizontal scalar tooltips use parsed x, including a raw config indexAxis override;
   * structured points retain their y-value contract. The context-object formatter shares this rule.
   * Never runs against the categorical x-axis's own labels (line/bar's `labels` strings) —
   * Chart.js's category scale passes the tick index to `ticks.callback`, not the label text,
   * so formatting it would corrupt the axis.
   */
  @property({ attribute: false }) valueFormatter?: LyraChartValueFormatter | undefined;
  /** Unified context-object formatter for visual, tooltip, table/export, and spoken values. */
  @property({ attribute: false }) formatter?: LyraChartFormatter;
  /**
   * Tooltip title formatter -- e.g. a scatter point's own name. Receives every item the hovered
   * tooltip covers, each in `formatter`'s `'tooltip'`-surface context shape. Unset (the default)
   * leaves Chart.js's own default title (the shared category label) in place.
   */
  @property({ attribute: false }) tooltipTitleFormatter?: LyraChartTooltipGroupFormatter | undefined;
  /**
   * Tooltip footer formatter -- e.g. a category's stack total under the items. Receives every
   * item the hovered tooltip covers, in the same shape as `tooltipTitleFormatter`. Unset (the
   * default) leaves Chart.js's own default (no footer).
   */
  @property({ attribute: false }) tooltipFooterFormatter?: LyraChartTooltipGroupFormatter;
  /** Chart-wide default fill-under-line setting for line-type series; a series's own `LyraChartSeries.fill` overrides it. */
  @property({ type: Boolean }) area = false;
  /** Enables wheel, drag and pinch zoom on the selected axes through the optional `chartjs-plugin-zoom`
   *  peer (loaded on first demand), and shows the `reset-zoom-button` while zoomed. */
  @property({ type: Boolean }) zoomable = false;

  /** Axes that accept wheel, drag and pinch zoom. Defaults to the horizontal axis. */
  @property({ attribute: 'zoom-axis' }) zoomAxis: LyraChartZoomAxis = 'x';
  /** Optional gesture limits in original axis units. Numeric bounds narrow the original extent. */
  @property({ attribute: false }) zoomLimits?: LyraChartZoomLimits;

  /** A CSS `height` for the chart surface (default `280px`); the public `--lr-chart-height` token takes precedence. */
  @property() height = '280px';
  /** Horizontal axis title. Unset (the default) renders no title. */
  @property({ attribute: 'x-label' }) xLabel: string | null = null;
  /** Vertical axis title. Unset (the default) renders no title. */
  @property({ attribute: 'y-label' }) yLabel: string | null = null;
  /** Secondary (inline-end) value axis title. Unset (the default) renders no title. */
  @property({ attribute: 'y2-label' }) y2Label: string | null = null;
  /** Lets a linear value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;

  /** Makes the generated data table visible; it remains screen-reader available when false. */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;

  /**
   * Render a disclosure button above the accessible data table so a sighted reader can reveal the
   * numbers behind the chart on demand. `withDataTable` alone is all-or-nothing -- the table is
   * either permanently screen-reader-only or permanently visible -- which left a consumer wrapping
   * a duplicated table in their own `<details>`.
   *
   * With this set, `withDataTable` becomes the disclosure's *initial* state rather than its whole
   * behavior. The table stays in the DOM in both states, so assistive technology never loses it.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle' }) dataTableToggle = false;

  // Until toggled, the disclosure follows changes to withDataTable.
  @state() private dataTableExpandedOverride: boolean | null = null;

  readonly #dataTableId = nextId('chart-data-table');

  private get dataTableVisible(): boolean {
    return this.loadFailed || this.canvasUnavailable || chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }
  /** Stacks the `x`/`y`(/`y2`) scale entries `buildScales()` returns; only meaningful for `bar` and `line` types. */
  @property({ type: Boolean }) stacked = false;
  /**
   * Per-value-axis override of `stacked`, keyed by `'y'`/`'y2'`. An axis absent from this record
   * -- including every axis when the whole property is unset -- falls back to the chart-wide
   * `stacked` value.
   * Lets a `stacked` bar series on the primary axis sit next to an unstacked overlay series on
   * `y2` (via `LyraChartSeries.axis: 'y2'`): set `stackedAxes` to `{ y2: false }` alongside
   * `stacked`, or spell out both axes explicitly. The shared categorical axis (`x` for a vertical
   * bar/line, or `y` when `indexAxis` is `'y'`) has no independent entry of its own -- it always
   * mirrors the resolved `'y'` value, matching Chart.js's own paired index/value-scale stacking
   * contract. Only meaningful for `bar`/`line` types, matching `stacked` itself.
   */
  @property({ attribute: false }) stackedAxes?: Partial<Record<'y' | 'y2', boolean>>;
  /** Disables Chart.js animation. */
  @property({ type: Boolean, attribute: 'without-animation', reflect: true })
  withoutAnimation = false;
  /** Hides the legend. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Hides Chart.js tooltips. */
  @property({ type: Boolean, attribute: 'without-tooltip', reflect: true }) withoutTooltip = false;
  /**
   * Draws each data point's value on the chart via the optional
   * `chartjs-plugin-datalabels` peer. Unset (the default) leaves labels off for
   * this chart; the peer is attached only to instances that opt in, and
   * `buildConfig()` keeps its per-chart options disabled until this is set. The
   * screen-reader equivalent is the always-present data table (see
   * `with-data-table`); labels are a purely visual, canvas-only addition.
   */
  @property({ type: Boolean, attribute: 'data-labels' }) dataLabels = false;
  /**
   * When the chart is `stacked` (bar/line only), draws the per-category stack
   * total above each stack, via the same optional `chartjs-plugin-datalabels`
   * peer as `data-labels`. Null/undefined points are skipped; a category whose
   * every value is null shows no total. The generated accessible data table
   * receives the same formatted total column (one per value axis). Unset (the
   * default) draws and adds nothing.
   */
  @property({ type: Boolean, attribute: 'stack-totals' }) stackTotals = false;

  #config?: LyraChartConfiguration;
  #configSource: unknown = undefined;
  /**
   * Dataset paint accepts scoped CSS colors in scalar, indexable and scriptable forms, resolved on theme redraw.
   * Raw Chart.js configuration passthrough — mirrors `wa-chart`'s `config`
   * property. Recursively deep-merged over the `LyraChartSeries`-derived
   * config in `buildConfig()` (any key at any nesting depth — e.g.
   * `config.options.scales.y.min` — wins over the generated equivalent
   * without discarding sibling keys the generated config set), for consumers
   * who need full Chart.js control beyond the simplified `LyraChartSeries` shape. Generated bar
   * borderWidth/borderRadius defer to authored bar option scopes; explicit series.width still wins.
   *
   * Caveat: the merge only recurses into plain objects — an *array* value
   * (e.g. `config.plugins` as an inline-plugin array, or `config.data.datasets`)
   * REPLACES the generated array wholesale rather than concatenating with it.
   * The public `plugins` array and Lyra's on-demand data-label plugin are then
   * appended without duplicate object identities, so required per-instance
   * plugins remain attached without global registration.
   *
   * When `config.data` supplies `labels` and/or `datasets`, those arrays are the effective data
   * model for canvas rendering, append mutation, CSV export, the accessible name/summary, keyboard
   * navigation/events, the DOM legend, and the fallback data table.
   */
  @property({ attribute: false })
  get config(): LyraChartConfiguration | undefined {
    return this.#config;
  }
  set config(value: LyraChartConfiguration | undefined) {
    if (Object.is(value, this.#configSource) || (value !== undefined && Object.is(value, this.#config)))
      return;
    const previous = this.#config;
    this.#config = projectChartConfiguration(value);
    this.#configSource = value;
    this.requestUpdate('config', previous);
  }

  @state() private slottedConfig?: LyraChartConfiguration;

  /** Subclass hook for removing raw peer keys that contradict a derived public contract. */
  protected normalizeEffectiveConfig(
    config: LyraChartConfiguration | undefined
  ): LyraChartConfiguration | undefined {
    return config;
  }

  private effectiveConfig(): LyraChartConfiguration | undefined {
    const config = this.normalizeEffectiveConfig(this.config ?? this.slottedConfig);
    if (this.preparedDataInput() === null || !config) return config;
    return { type: config.type, options: config.options, plugins: config.plugins };
  }

  private onConfigSlotChange(event: Event): void {
    const slot = event.currentTarget as HTMLSlotElement;
    // Ignore stale slot events after a renderer change or rejected input.
    if (slot !== this.configSlotEl) return;
    this.#collectConfigFromSlot(slot);
  }

  // Read JSON at mount too, since the initial slotchange may never fire.
  #collectConfigFromSlot(slot: HTMLSlotElement): void {
    const script = slot
      .assignedElements({ flatten: true })
      .find(
        (element): element is HTMLScriptElement =>
          element.localName === 'script' &&
          (element as HTMLScriptElement).type.trim().toLowerCase() === 'application/json'
      );
    let next: LyraChartConfiguration | undefined;
    if (script) {
      try {
        const parsed: unknown = JSON.parse(script.textContent!);
        next = projectChartConfiguration(parsed);
      } catch {
        next = undefined;
      }
    }
    if (!Object.is(this.slottedConfig, next)) this.slottedConfig = next;
  }

  /**
   * Appends one streamed category to numeric `data` series and optionally keeps only the newest
   * `maxPoints` categories. An explicitly supplied `config.data` member is updated at that same
   * source; generated members continue to update `labels`/`datasets`, preserving generated styling.
   * Point-based scatter/bubble series are left unchanged because their x/y/r coordinates need a
   * richer host-defined append contract. Inactive while preparedData is supplied.
   */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    if (this.preparedDataInput() !== null) return;
    this.withStreamedTableUpdate(() => {
      const next = appendChartCategory(this, this.model, label, values, maxPoints);
      if (!next) return;
      const previous = this.#config;
      this.#configSource = this.#config = next;
      this.requestUpdate('config', previous);
    });
  }

  /**
   * Returns a spreadsheet-safe CSV snapshot of the effective chart data. Point datasets expand to
   * x/y and, when present, radius/per-point-label/color columns so export never flattens point meaning.
   * `options.delimiter` (default `,`; `'auto'` follows the effective locale), `options.decimal`
   * (`'.'`, `','` or `'auto'`; defaults to `'auto'` with the auto delimiter, else `'.'`) and
   * `options.lineEnding` (default CRLF) shape the CSV text;
   * PNG ignores them.
   */
  exportData(format: LyraChartExportFormat, options: LyraCsvTextOptions = {}): string {
    if (format === 'png') return this.chart?.toBase64Image?.() ?? '';
    return exportChartCsv(this, this.model, this.text, options);
  }

  @state() private loading = true;

  // Peer loading failure shows and announces the error.
  @state() private loadFailed = false;
  private canvasUnavailable = false;
  private rendererReady?: Promise<void>;
  #dataLabelsReady?: Promise<void>;
  #annotationReady?: Promise<void>;

  private loadLibrary = (withZoom: boolean) => withZoom
    ? loadChartJsWithZoomResult().then(result => result.kind === 'core-unavailable' ? null : result.mod)
    : loadChartJs();
  private loadZoomFeature = loadChartJsWithZoomResult;
  private loadDataLabelsFeature = loadChartJsWithDataLabelsResult;
  private loadAnnotationFeature = loadChartJsWithAnnotationResult;

  #loadGeneration = 0;
  #zoomLoadGeneration = 0;
  #dataLabelsLoadGeneration = 0;
  #annotationLoadGeneration = 0;
  // Loading can begin in updated(). Only completion should trigger a render.
  private zoomFeatureState: ChartFeatureState = 'idle';
  private dataLabelsFeatureState: ChartFeatureState = 'idle';
  private annotationFeatureState: ChartFeatureState = 'idle';
  private stopAnnotationRegistrationWatch?: () => void;

  @state() private zoomed = false;

  @state() private visible = true;
  readonly #intersectionObserver = new OwnedIntersectionObserver(this, (entries) => {
    const wasVisible = this.visible;
    this.visible = entries.at(-1)?.isIntersecting ?? true;
    if (this.visible && !wasVisible) this.drawIfVisible();
  });
  private readonly reducedMotionWatch = createReducedMotionWatch(this, () => this.drawIfVisible());

  @query('canvas') private canvasEl?: HTMLCanvasElement;
  @query('slot.config-slot') private configSlotEl?: HTMLSlotElement;
  /** The current Chart.js instance. Read it only while the element is connected and loaded. */
  chart?: LyraChartInstance;
  private readonly resizeObserver = new OwnedResizeObserver(this, (entries) => {
    const width = entries[entries.length - 1]?.contentRect.width ?? this.getBoundingClientRect().width;
    if (
      Number.isFinite(width) &&
      this.lastObservedInlineSize !== undefined &&
      Math.abs(width - this.lastObservedInlineSize) < 0.5
    ) {
      return;
    }
    this.lastObservedInlineSize = width;
    if (!this.paint.ownerWindow || this.resizeDraw.pending) return;
    this.resizeDraw.schedule(() => {
      const samplingWidth = Number.isFinite(this.lastObservedInlineSize)
        ? Math.max(0, Math.floor(this.lastObservedInlineSize!)) : 0;
      if (samplingWidth !== this.samplingWidth) {
        this.samplingWidth = samplingWidth;
        this.updateAutoLegendPosition();
        return;
      }
      // A position change already schedules a draw through updated().
      if (!this.updateAutoLegendPosition()) this.drawIfVisible();
    });
  });
  private readonly resizeDraw = new OwnedFrame(this);
  private lastObservedInlineSize?: number;
  @state() private autoLegendPosition: 'right' | 'bottom' = 'right';
  readonly #chartAreaPlugin = {
    id: 'lyra-chart-area',
    // Chart.js calls onResize before layout. Track completed layouts even while drawing is suspended.
    afterLayout: (chart: RuntimeChart): void => { this.layout.updateChartArea(chart); this.layout.applyZoomLimits(chart); },
    afterUpdate: (chart: RuntimeChart): void => this.layout.updateDoughnutOpening(chart),
    // Isolate each canvas line so number-first values keep their order in RTL.
    beforeTooltipDraw: tooltipIsolationHook(() => this.effectiveDirection),
    // Exclude opt-out series from the fit, then include the remaining bands' lower bounds.
    afterDataLimits: (chart: RuntimeChart, args: { scale: Parameters<typeof extendChartBandLimits>[1] & Parameters<typeof fitChartScaleToIncludedDatasets>[1] }): void => {
      const refit = fitChartScaleToIncludedDatasets(chart, args.scale);
      extendChartBandLimits(chart, args.scale, refit ? excludedFromAxisFit : undefined);
    },
    beforeDatasetsDraw: (chart: RuntimeChart): void => drawChartBands(chart, () =>
      chartBandOpacity(this.paint.computedStyle().getPropertyValue('--lr-chart-band-opacity'))),
  };
  // Track the merged type because config.type can override the host type.
  #builtType?: string;
  #builtPlugins: LyraChartPlugin[] = [];
  #descriptionId = nextId('chart-description');
  @state() private keyboardDatumAnnouncement = '';
  // Announce at document level because some readers miss shadow-root live regions.
  private readonly announcements = new AnnouncementSinkController(this);
  #lastDataTruncationAnnouncement = '';
  // Describe initial sampling without announcing it.
  #isMounting = true;
  #announcedFeatureWarnings = new Set<string>();
  // Inherited dir/lang changes can trigger keyless updates.
  #lastDrawnDirection?: 'ltr' | 'rtl';
  #lastDrawnLocale?: string;

  /**
   * Synchronizes the visible active category with categorical vertical bar/line charts in the
   * same owner document. Trimmed, case-sensitive groups match exact nonempty category labels.
   * Duplicate labels choose the first eligible recipient category; unique labels are recommended.
   * Peer updates are visual only and never move focus, announce, activate or select data.
   */
  @property({ attribute: 'sync-group' }) syncGroup = '';

  override connectedCallback(): void {
    super.connectedCallback();
    // Keep the peer, zoom and observers across same-task moves.
    if (this.#detached.cancel()) {
      this.chartSync.update(
        this.syncGroup,
        typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '' && this.interaction.syncCompatible(),
      );
      return;
    }
    this.model.dirty = true;
    this.stopAnnotationRegistrationWatch?.();
    this.stopAnnotationRegistrationWatch = onAnnotationPluginRegistered(() =>
      this.#rebuildAfterAnnotationRegistration()
    );
    this.visible = !this.paint.ownerWindow?.IntersectionObserver;
    this.reducedMotionWatch.arm();
    this.resizeObserver.observe(this);
    this.updateAutoLegendPosition();
    this.syncRenderer();
    this.#intersectionObserver.observe(this);
    if (!this.#intersectionObserver.active) this.visible = true;
  }

  /** A specialized chart may supply its own renderer without requesting canvas peers. */
  protected get usesChartJs(): boolean { return true; }

  #activeCanvasRenderer?: boolean;

  #stopRenderer(): void {
    this.#loadGeneration++;
    this.#zoomLoadGeneration++;
    this.#dataLabelsLoadGeneration++;
    this.#annotationLoadGeneration++;
    this.zoomFeatureState = 'idle';
    this.dataLabelsFeatureState = 'idle';
    this.annotationFeatureState = 'idle';
    this.discardChart(false);
  }

  private syncRenderer(): void {
    if (this.#activeCanvasRenderer === this.usesChartJs) return;
    this.#activeCanvasRenderer = this.usesChartJs;
    this.loadFailed = false;
    if (!this.usesChartJs) {
      this.#stopRenderer();
      this.loading = false;
      return;
    }
    this.loading = true;
    const generation = ++this.#loadGeneration;
    if (this.zoomable) this.requestZoomFeature();
    const load = this.loadLibrary(this.zoomable);
    this.rendererReady = load.then(async (mod) => {
      // Let hydration claim the loading branch before a cached peer replaces it.
      try {
        await this.updateComplete;
      } catch {
        return;
      }
      await new Promise<void>((resolve) => this.updateBrowserDerivedState(resolve));
      if (generation !== this.#loadGeneration || !this.isConnected) return;
      this.loading = false;
      if (!mod) {
        this.loadFailed = true;
        return;
      }
      this.loadFailed = false;
      this.chartJsModule = mod;
      this.#requestFeaturesAssignedWhileLoading();
      this.drawIfVisible();
    });
    if (this.paint.needsDataLabels) {
      this.requestDataLabelsFeature();
    }
    if (this.paint.needsAnnotations) {
      this.requestAnnotationFeature();
    }
  }

  readonly #detached = new DeferredTeardown(() => this.teardownConnection());

  override disconnectedCallback(): void {
    this.spatialPlot.connectionGeneration += 1;
    super.disconnectedCallback();
    this.#snapshots.disconnect();
    this.#detached.schedule();
  }

  /** @internal A genuine disconnect's release, deferred a microtask so a same-task DOM move can cancel it. */
  protected teardownConnection(): void {
    const { model } = this;
    model.preparedGeneration = {};
    this.invalidateSpatialReveal(); model.spatial?.reset();
    this.preparedRequests.refresh();
    model.prepared = model.baseModel = undefined;
    model.preparedCache = undefined;
    model.spatialEffective = undefined;
    model.dirty = true;
    this.chartSync.disconnect();
    this.surface.cancelDeferredTable?.();
    this.surface.cancelDeferredTable = undefined;
    this.surface.deferredTableRows = undefined;
    this.stopAnnotationRegistrationWatch?.();
    this.stopAnnotationRegistrationWatch = undefined;
    this.#lastDataTruncationAnnouncement = '';
    this.#isMounting = true;
    this.#announcedFeatureWarnings.clear();
    this.resizeObserver.clear();
    this.resizeDraw.cancel();
    this.lastObservedInlineSize = undefined;
    this.#activeCanvasRenderer = undefined;
    this.#stopRenderer();
    this.#builtPlugins = [];
    this.#intersectionObserver.clear();
    this.visible = true;
    this.reducedMotionWatch.disarm();
  }

  override adoptedCallback(): void {
    this.#detached.flush();
    this.model.spatial?.authority.adopted(); this.invalidateSpatialReveal();
    this.preparedRequests.adopted();
    this.chartSync.disconnect();
    this.canvasTokens.clear();
    super.adoptedCallback();
    this.announcements.adopted();
    this.requestUpdate();
    this.reducedMotionWatch.disarm();
    if (this.isConnected) this.reducedMotionWatch.arm();
  }

  // Chart.js initializes plugin state at construction.
  #discardForPlugin(): void {
    this.discardChart(true);
    this.#builtType = undefined;
    this.#builtPlugins = [];
  }

  private applyDataLabelsPlugin(plugin: DataLabelsPlugin | undefined): void {
    this.canvas.dataLabelsPlugin = plugin;
    let rebuilt = false;
    if (plugin && this.paint.needsDataLabels && this.chart) {
      this.#discardForPlugin();
      rebuilt = true;
    }
    this.drawIfVisible();
    // Rebuilding resets visibility to configured defaults. Refresh aria-pressed after the asynchronous plugin
    // load.
    if (rebuilt && !this.withoutLegend) this.requestUpdate('canvasPresentation', null);
  }

  private featureWarningMessages(): string[] {
    if (this.loading || this.loadFailed) return [];
    const messages: string[] = [];
    if (this.zoomable && this.zoomFeatureState === 'unavailable') {
      messages.push(this.localize('chartZoomUnavailable'));
    }
    if (this.dataLabelsFeatureState === 'unavailable') {
      if (this.dataLabels) messages.push(this.localize('chartDataLabelsUnavailable'));
      if (this.stackTotals) messages.push(this.localize('chartStackTotalsUnavailable'));
    }
    if (this.paint.needsAnnotations && this.annotationFeatureState === 'unavailable') {
      messages.push(this.localize('chartAnnotationsUnavailable'));
    }
    return messages;
  }

  // Pick up features enabled while the core was loading.
  #requestFeaturesAssignedWhileLoading(): void {
    if (this.zoomable && this.zoomFeatureState === 'idle') this.requestZoomFeature();
    if (this.paint.needsDataLabels && this.dataLabelsFeatureState === 'idle') this.requestDataLabelsFeature();
    if (this.paint.needsAnnotations && this.annotationFeatureState === 'idle') this.requestAnnotationFeature();
  }

  #retainCore(result: ChartFeatureLoadResult<ChartPluginCapability>): void {
    if (result.kind !== 'core-unavailable' && !this.loading && !this.chartJsModule) {
      this.chartJsModule = result.mod;
    }
  }

  private requestZoomFeature(): void {
    const generation = ++this.#zoomLoadGeneration;
    if (!this.zoomable) {
      this.zoomFeatureState = 'idle';
      return;
    }
    this.zoomFeatureState = 'loading';
    void this.loadZoomFeature().then((result) => {
      if (generation !== this.#zoomLoadGeneration || !this.isConnected) return;
      if (!this.zoomable) {
        this.zoomFeatureState = 'idle';
        return;
      }
      this.zoomFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#retainCore(result);
      this.drawIfVisible();
      this.requestUpdate('canvasPresentation', null);
    });
  }

  private requestAnnotationFeature(): void {
    const generation = ++this.#annotationLoadGeneration;
    if (!this.paint.needsAnnotations) {
      this.annotationFeatureState = 'idle';
      return;
    }
    this.annotationFeatureState = 'loading';
    this.#annotationReady = this.loadAnnotationFeature().then((result) => {
      if (generation !== this.#annotationLoadGeneration || !this.isConnected) {
        return;
      }
      if (!this.paint.needsAnnotations) {
        this.annotationFeatureState = 'idle';
        return;
      }
      this.#retainCore(result);
      this.annotationFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#applyAnnotationPlugin(result.kind === 'available' ? result.plugin : undefined);
      this.requestUpdate('canvasPresentation', null);
    });
  }

  #applyAnnotationPlugin(plugin: AnnotationPlugin | undefined): void {
    this.canvas.annotationPlugin = plugin;
    if (plugin && this.paint.needsAnnotations && this.chart) {
      this.#discardForPlugin();
    }
    this.drawIfVisible();
  }

  // A sibling's global registration also requires per-chart initialization.
  #rebuildAfterAnnotationRegistration(): void {
    if (!this.chart || this.paint.needsAnnotations) return;
    this.#discardForPlugin();
    this.drawIfVisible();
  }

  private requestDataLabelsFeature(): void {
    const generation = ++this.#dataLabelsLoadGeneration;
    if (!this.paint.needsDataLabels) {
      this.dataLabelsFeatureState = 'idle';
      return;
    }
    this.dataLabelsFeatureState = 'loading';
    this.#dataLabelsReady = this.loadDataLabelsFeature().then((result) => {
      if (generation !== this.#dataLabelsLoadGeneration || !this.isConnected) {
        return;
      }
      if (!this.paint.needsDataLabels) {
        this.dataLabelsFeatureState = 'idle';
        return;
      }
      this.dataLabelsFeatureState = result.kind === 'available' ? 'available' : 'unavailable';
      this.#retainCore(result);
      this.applyDataLabelsPlugin(result.kind === 'available' ? result.plugin : undefined);
      this.requestUpdate('canvasPresentation', null);
    });
  }

  /**
   * Resets a stale `zoomed` flag before the render pass that's about to call
   * `draw()`: a `type` (or `config.type` override) change that lands on a
   * *different* effective Chart.js type makes `draw()` destroy the old
   * `Chart` instance and construct a brand-new one, which was never zoomed —
   * without this, `render()`'s reset-zoom-button stays visible for an
   * instance that has no zoom/pan state left to reset. Computed here (before
   * render), not in `updated()`/`draw()`, because setting `zoomed` — a
   * reactive `@state` property — from `updated()` would schedule a second,
   * redundant update pass; `willUpdate()` runs before this cycle's render is
   * considered complete, so the same set just folds into the render already
   * in progress.
   */
  protected override willUpdate(changed: PropertyValues): void {
    const { model } = this;
    super.willUpdate(changed);
    if (this.#activeCanvasRenderer !== undefined && this.isConnected) this.syncRenderer();
    this.#refreshPreparedModel();
    if (this.zoomed && ((!this.zoomable && !model.spatialActive) || changed.has('zoomAxis') || changed.has('zoomLimits'))) this.resetZoom();
    if (model.categoryWindow && (!this.zoomable || this.preparedDataInput() !== null || model.spatialActive ||
        model.type() !== this.#builtType || model.categoryAxis() !== 'x' ||
        model.categoryWindow.startIndex >= model.dataTableSample().rowCount || model.zoomMode === 'y' || changed.has('sampling') || changed.has('plugins'))) {
      this.layout.setCategoryWindow();
      this.zoomed = false;
      this.emit('lr-zoom', { zoomed: false });
    }
    if (model.spatialActive) { this.zoomed = this.viewport !== null; return; }
    if (!this.zoomed) return;
    if (model.type() !== this.#builtType) {
      this.zoomed = false;
      this.emit('lr-zoom', { zoomed: false });
    }
  }

  /**
   * happy-dom (through at least 20.14.5) never fires the default slot's INITIAL `slotchange` --
   * see `collectInitialSlotAssignment`'s own doc -- so an `<lr-chart>` whose
   * `<script type="application/json">` raw config already exists at connect (the ordinary
   * "render once data is ready" Lit pattern) would otherwise never pick it up. Collect once here
   * too, from the slot's current assignment; `collectConfigFromSlot()` simply recomputes and
   * overwrites `slottedConfig` from scratch each call, so a real browser firing the initial event
   * as well is naturally idempotent -- the second call reads back the same assigned elements and
   * writes the same value.
   * Deferred a microtask: `slottedConfig` is a reactive `@state`, so writing it synchronously
   * inside `firstUpdated()` -- after this same update has already been marked complete -- trips
   * Lit's "scheduled an update after an update completed" dev warning. Still guaranteed to land before any caller's own
   * `await el.updateComplete` continuation: that continuation is queued only once this update's
   * promise resolves, later in this same synchronous turn, so it always joins the microtask queue
   * behind the one queued here.
   */
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    queueMicrotask(() => {
      collectInitialSlotAssignment(this.configSlotEl, (s) => this.#collectConfigFromSlot(s));
    });
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.loading) ensureLazyChildren(this, 'chart');
    // A disconnect may precede this queued update.
    const appliedVisibility = this.model.appliedLegendVisibility;
    this.model.appliedLegendVisibility = undefined;
    if (!this.isConnected) return;
    let canvasChanges = changed;
    if (
      (changed.has('hiddenDatasets') || changed.has('hiddenDatasetKeys')) && appliedVisibility !== undefined &&
      appliedVisibility.chart === this.chart &&
      appliedVisibility.hidden === this.canonicalHiddenDatasets()
    ) {
      // The legend action already updated the peer. Keep other pending inputs, including subclass changes.
      canvasChanges = new Map(changed);
      canvasChanges.delete('hiddenDatasets');
      canvasChanges.delete('hiddenDatasetKeys');
    }
    const contentChanged = this.model.changed || this.chartContentChanged(canvasChanges);
    this.model.changed = false;
    const categoryVisibilityChanged = changed.has('hiddenDatums') || changed.has('datumKeys') || changed.has('hiddenDatumKeys');
    const syncDataChanged = contentChanged || changed.has('hiddenDatasets') || changed.has('hiddenDatasetKeys') || categoryVisibilityChanged;
    this.chartSync.update(this.syncGroup, typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '' && this.interaction.syncCompatible(), syncDataChanged);
    const wasMounting = this.#isMounting;
    this.#isMounting = false;
    if (!wasMounting && this.#preparedInvalid && !this.#announcedPreparedInvalid) this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    this.#announcedPreparedInvalid = this.#preparedInvalid;
    if (!wasMounting && this.model.failed && !this.#announcedPreparedRequestFailed) this.announcements.announceAssertive(this.localize('chartPreparedUnavailable'));
    this.#announcedPreparedRequestFailed = this.model.failed;

    // Skip the initial empty announcement.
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
      this.announcements.announceAssertive(this.localize('chartMissingLibrary'));
    }
    const dataTruncation = [this.inputLimitMessage(), this.surface.dataTruncationMessage()].filter(Boolean).join(this.localize('chartSummarySeparator'));
    if (wasMounting) {
      // Record the initial value so peer loading alone stays silent.
      this.#lastDataTruncationAnnouncement = dataTruncation;
    }
    if (!this.loading && !this.loadFailed) {
      const featureWarnings = this.featureWarningMessages();
      for (const warning of featureWarnings) {
        if (!this.#announcedFeatureWarnings.has(warning)) {
          this.announcements.announceAssertive(warning);
        }
      }
      this.#announcedFeatureWarnings = new Set(featureWarnings);
      if (!wasMounting && dataTruncation !== this.#lastDataTruncationAnnouncement) {
        this.#lastDataTruncationAnnouncement = dataTruncation;
        if (dataTruncation) this.announcements.announcePolite(dataTruncation);
      }
    }

    this.setAttribute('aria-busy', String(this.loading || this.model.pending));

    // Keep --lr-chart-height consumer-owned across invalid and unset property updates.
    if (changed.has('height')) {
      syncChartHeight(this, this.height);
    }
    if (this.loading || !this.usesChartJs) return;

    if (changed.has('zoomable')) {
      this.requestZoomFeature();
    }
    if (changed.has('dataLabels') || changed.has('stackTotals')) {
      this.requestDataLabelsFeature();
    }
    if (changed.has('annotations')) {
      this.requestAnnotationFeature();
    }
    if (!this.visible) return;
    const effectiveDirection = this.effectiveDirection;
    const effectiveLocale = this.effectiveLocale;
    const contextChanged =
      (this.#lastDrawnDirection !== undefined && this.#lastDrawnDirection !== effectiveDirection) ||
      (this.#lastDrawnLocale !== undefined && this.#lastDrawnLocale !== effectiveLocale);
    this.#lastDrawnDirection = effectiveDirection;
    this.#lastDrawnLocale = effectiveLocale;
    if (!contentChanged && !contextChanged) {
      // Native legend clicks already applied their visibility snapshot.
      if (categoryVisibilityChanged && this.visible) {
        this.#withCanvasRenderer(() => { if (this.model.applyDatumVisibility()) this.chart?.update('none'); });
      }
      return;
    }
    this.drawIfVisible();
  }

  /**
   * Subclass extension point for derived reactive inputs. Keeping this gate in the normal
   * visibility-checked update path prevents subclasses such as histogram from issuing a second,
   * unconditional post-update redraw.
   */
  protected chartContentChanged(changed: PropertyValues): boolean {
    for (const name of changed.keys()) {
      if (chartContentKeys.has(name)) return true;
    }
    return false;
  }

  /**
   * @internal Subclass hook over one generated dataset, after Lyra resolved its colors. `data`
   * holds the visual (possibly sampled) projected values in Chart.js order.
   */
  protected decoratePointDataset(
    dataset: LyraChartDatasetConfiguration,
    _datasetType: string,
    _forcedColors: boolean,
  ): LyraChartDatasetConfiguration {
    return dataset;
  }

  /** @internal Subclass-owned Chart.js plugins; keep each identity stable across draws. */
  protected ownChartPlugins(): readonly LyraChartPlugin[] { return []; }

  /** @internal Extra accessible text appended to one structured point's whole-point message. */
  protected pointDetailText(
    _point: LyraChartPoint,
    _surface: 'tooltip' | 'table' | 'spoken',
  ): string | undefined {
    return undefined;
  }

  /** @internal Whether `pointDetailText()` can return text, so the tooltip installs its callback. */
  protected get hasPointDetails(): boolean { return false; }

  /** @internal Live, theme-tracked canvas token resolution shared with subclasses. */
  protected get chartTokens(): ChartTokenCache { return this.canvasTokens; }

  /** @internal Subclass content rendered at the top of the notices region, below the legend. */
  protected renderChartSupplement(): TemplateResult | typeof nothing { return nothing; }

  /**
   * Resolves the categorical series palette (`--lr-color-chart-1..8`, declared in
   * `internal/tokens/specialist-tokens.styles.ts` as indirections through
   * `--lr-theme-color-chart-1..8`, with their own dark-theme ramp) via `getComputedStyle` —
   * same canvas-can't-read-`var()` constraint as `themeColors()`, and the same source
   * `<lr-lite-chart>` draws its default palette from. Feeds `seriesToDataset()` a concrete,
   * theme-aware default color for any series that sets no `color` of its own. Falls back to
   * the light-mode literals only if the custom properties can't be resolved (host detached).
   *
   * Public so app code can color its own chart-adjacent UI (legends, KPI tiles, annotations
   * fed through the raw `config` passthrough) from the same resolved ramp the chart itself
   * uses, instead of hand-resolving `--lr-color-chart-N` and drifting out of sync with the
   * active theme. Returns a fresh array on every call — mutating it does not affect the chart.
   */
  seriesPalette(): string[] {
    return this.canvasTokens.palette();
  }

  #scaleBounds(): { min?: number; max?: number } {
    const min = this.min !== null && Number.isFinite(this.min) ? finiteNumber(this.min, 0) : undefined;
    const max = this.max !== null && Number.isFinite(this.max) ? finiteNumber(this.max, 0) : undefined;
    return {
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
    };
  }

  /**
   * Resolves whether `axisId`'s scale should stack, folding `stackedAxes`'s per-axis override
   * over the chart-wide `stacked` default. `'x'` has no override of its own -- it mirrors the
   * resolved `'y'` value, since Chart.js's stacking contract needs the paired index and value
   * scales to agree (an unstacked value scale ignores an index scale marked `stacked`, and vice
   * versa). Every axis falls back to `stacked` when `stackedAxes` (or its own entry) is unset.
   */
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
    const position = normalizeLegendPosition(this.legendPosition);
    if (position === 'auto') return this.autoLegendPosition;
    if (position === 'start') {
      return this.effectiveDirection === 'rtl' ? 'right' : 'left';
    }
    if (position === 'end') {
      return this.effectiveDirection === 'rtl' ? 'left' : 'right';
    }
    return position;
  }

  private legendPositionForLayout(): 'top' | 'right' | 'bottom' | 'left' {
    const position = this.legendPositionForConfig();
    return position === 'top' || position === 'right' || position === 'left' ? position : 'bottom';
  }

  /**
   * The `data-legend-position` token that selects `[part='base']`'s grid template. Deliberately
   * *not* the physical side `legendPositionForLayout()` reports: CSS Grid numbers a two-column
   * template along the inline axis, so the template already mirrors itself under `dir="rtl"`.
   * The logical aliases
   * therefore pick a column outright and let the grid perform the single mirror, while a literal
   * `left`/`right` (the Chart.js-vocabulary passthrough) is pre-compensated so it stays on the
   * physical edge its name promises. `auto` keeps its existing reading-end placement.
   * @internal
   */
  protected legendGridPlacement():
    | 'top' | 'bottom' | 'inline-start' | 'inline-end' {
    return resolveLegendGridPlacement(
      normalizeLegendPosition(this.legendPosition),
      this.autoLegendPosition,
      this.effectiveDirection === 'rtl',
    );
  }

  /** The current Chart.js chart-area geometry in canvas-local coordinates. Read-only -- derived
   *  from the live Chart.js instance's own layout pass, never assignable. The setter is a
   *  documented no-op (matching `lr-histogram-core`'s `labels`/`datasets` pattern) so an accidental
   *  `.chartArea=${x}` Lit template binding degrades silently instead of throwing from inside
   *  lit-html's property-commit. */
  get chartArea(): LyraChartArea | undefined {
    return this.layout.resolvedChartArea;
  }
  set chartArea(_value: LyraChartArea | undefined) {
    /* read-only, derived from the live Chart.js instance; direct writes are silently ignored */
  }

  readonly #withCanvasRenderer = guardCanvasRenderer(() => {
    this.discardChart(false);
    this.setCanvasUnavailable(true);
  });

  private draw(): void {
    this.#withCanvasRenderer(() => this.#drawCanvas());
  }

  #drawCanvas(): void {
    const { model } = this;
    if (this.#spatialImport && !model.spatialActive || this.#preparedInvalid || model.spatialActive && model.spatial.error) {
      // The spatial viewport retains zoom across peer loss.
      this.discardChart(false, model.spatialActive && this.viewport !== null);
      return;
    }
    if (model.spatialActive && model.spatial.loading && this.chart) return;
    if (!this.chartJsModule || !this.canvasEl || !this.paint.ownerWindow) return;
    if (!this.chart && !this.canvasEl.getContext('2d')) {
      this.setCanvasUnavailable(true);
      return;
    }
    this.canvasTokens.beginThemeDraw();
    const config = this.buildConfig();
    model.scaleExtremeSlices(config);
    const effectiveType = config.type;
    const nextPlugins = projectChartPlugins(config.plugins);
    const samePlugins =
      nextPlugins.length === this.#builtPlugins.length &&
      nextPlugins.every((plugin, index) => plugin === this.#builtPlugins[index]);
    if (this.chart && this.#builtType === effectiveType && samePlugins) {
      const zoomedBounds = this.zoomed ? this.chart.getZoomedScaleBounds?.() : undefined;
      this.chart.data = config.data;
      this.chart.options = config.options ?? {};
      model.applyDatasetVisibility();
      this.chart.update('none');
      this.layout.restoreZoomedBounds(this.chart, zoomedBounds);
      this.layout.replacingCategoryWindow = false;
      if (model.applyDatumVisibility()) this.chart.update('none');
      this.layout.updateChartArea(this.chart);
      this.chartSync.update(this.syncGroup, typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '' && this.interaction.syncCompatible());
      this.canvasTokens.rememberTheme();
      return;
    }
    this.discardChart(!model.spatialActive, model.spatialActive && this.viewport !== null);
    const candidate = createCanvasChart(
      this.chartJsModule.Chart, this.canvasEl,
      { ...config, plugins: [...nextPlugins, this.#chartAreaPlugin] } as never
    ) as unknown as RuntimeChart;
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
    this.layout.replacingCategoryWindow = false;
    this.setCanvasUnavailable(false);
    this.#builtType = effectiveType;
    this.#builtPlugins = [...nextPlugins];
    // A new peer honors dataset.hidden. Only controlled visibility needs an extra draw.
    const datasetsControlled = this.canonicalHiddenDatasets() !== undefined;
    if (datasetsControlled) model.applyDatasetVisibility();
    if (model.applyDatumVisibility() || datasetsControlled) {
      this.chart.update('none');
    }
    this.layout.updateChartArea(this.chart);
    this.chartSync.update(this.syncGroup, typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '' && this.interaction.syncCompatible());
    this.canvasTokens.rememberTheme();
  }

  private setCanvasUnavailable(unavailable: boolean): void {
    if (this.canvasUnavailable === unavailable) return;
    this.canvasUnavailable = unavailable;
    this.surface.dataTableRows = undefined;
    this.surface.clearDeferredTable();
    // Defer fallback rendering when drawing from updated().
    queueMicrotask(() => {
      if (this.isConnected) this.requestUpdate('canvasPresentation', null);
    });
    if (unavailable) this.announcements.announceAssertive(this.localize('chartRenderUnavailable'));
  }

  private drawIfVisible(): void {
    if (!this.isConnected || !this.visible || !this.usesChartJs) return;
    this.draw();
  }

  private discardChart(announceZoomReset: boolean, preserveZoom = false): void {
    this.model.appliedLegendVisibility = undefined;
    this.chartSync.disconnect();
    const retiring = this.chart;
    this.chart = undefined;
    disposeChart(retiring);
    this.layout.resolvedChartArea = undefined;
    this.layout.doughnutOpening = undefined;
    if (preserveZoom || !this.zoomed) return;
    this.layout.setCategoryWindow();
    this.zoomed = false;
    if (announceZoomReset) this.emit('lr-zoom', { zoomed: false });
  }

  readonly #snapshots = new ChartSnapshotController();

  /** Renders the current plot and theme to a PNG data URL without scrolling or changing the live canvas.
   * Omitted dimensions use the allocated plot size. Rejects for an unavailable renderer, missing
   * dimensions or a failed draw. Requires a connected Chart.js-backed element. */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    const { model } = this;
    return this.#snapshots.capture(this, options, async () => {
      await this.updateComplete;
      if (!this.usesChartJs) return undefined;
      await this.rendererReady;
      await this.updateComplete;
      if (this.#spatialImport) { await this.#spatialImport; await this.updateComplete; }
      if (model.spatialActive && model.spatial.loading) await new Promise<void>(resolve => this.#spatialWaiters.add(resolve));
      await Promise.all([this.paint.needsAnnotations && this.#annotationReady, this.paint.needsDataLabels && this.#dataLabelsReady]);
      await this.updateComplete;
      if (this.#preparedInvalid || model.spatialActive && (model.spatial.loading || model.spatial.error)) {
        throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
      }
      return this.usesChartJs && !this.loadFailed ? this.chartJsModule : undefined;
    }, (module, canvas, encode) => {
      this.canvasTokens.clear();
      // Offscreen data can change before redraw. Use the live chart's sampling and scale mappings.
      const rows = model.visualRows;
      const series = model.visualSeries;
      const scaled = model.scaledSliceDatasets;
      model.scaledSliceDatasets = new Set();
      try {
        const config = this.buildConfig(canvas);
        model.scaleExtremeSlices(config);
        const { afterLayout: _liveArea, afterUpdate: _liveOpening, ...paint } = this.#chartAreaPlugin;
        config.plugins = [...projectChartPlugins(config.plugins), paint];
        return renderChartPng(module, canvas, config, encode, chart => {
          if (this.canonicalHiddenDatasets() !== undefined) model.applyDatasetVisibility(chart);
          model.applyDatumVisibility(chart);
        });
      } finally {
        model.visualRows = rows;
        model.visualSeries = series;
        model.scaledSliceDatasets = scaled;
      }
    });
  }

  /**
   * Renders or incrementally updates the current Chart.js instance from the effective public
   * properties/config. Offscreen/disconnected charts remain gated until visible/reconnected.
   */
  renderChart(): void {
    this.drawIfVisible();
  }

  /** Reset any active zoom/pan back to the original view. */
  resetZoom(): void {
    // Move focus before the reset button unmounts.
    const hadFocus = shadowFocusTarget(this)?.matches?.('[part="reset-zoom-button"]') === true;
    this.layout.setCategoryWindow();
    if (this.model.spatialActive) this.viewport = null;
    this.layout.suppressZoomComplete = true;
    try {
      (this.chart as unknown as { resetZoom?: () => void })?.resetZoom?.();
    } finally {
      this.layout.suppressZoomComplete = false;
    }
    this.zoomed = false;
    if (hadFocus) void this.updateComplete.then(() => restoreComposedFocus(this, true, this.canvasEl));
    this.emit('lr-zoom', { zoomed: false });
  }

  /**
   * Forces a redraw so `themeColors()` re-reads the `--lr-chart-*` custom
   * properties from the current computed style. A {@link ThemeWatcher} now
   * calls this automatically when `prefers-color-scheme` flips or an ancestor's
   * `class`/`style`/`data-theme`/`data-color-scheme` attribute mutates, so a
   * consumer flipping an upstream theme attribute no longer has to. It remains
   * public as the manual escape hatch for theme changes those signals can't
   * observe (e.g. a same-attribute value swap the observer already covers is
   * handled, but a fully out-of-band restyle is not).
   */
  refreshTheme(): void {
    this.canvasTokens.clear();
    this.drawIfVisible();
    // Refresh computed swatch colors without triggering another canvas draw.
    if (!this.withoutLegend) this.requestUpdate('canvasPresentation', null);
  }

  /** @internal Subclass inputs that reach `chartDescription()` beyond the base chart surface. */
  protected descriptionDependencies(): readonly unknown[] {
    return [];
  }

  protected inputLimitMessage(): string {
    if (this.model.preparedActive) return '';
    this.model.canonicalLabels();
    const values = [this.labels, this.datasets, this.config ?? this.slottedConfig];
    return values.some(value => typeof value === 'object' && value !== null && truncatedChartInputs.has(value))
      ? this.localize('chartInputLimit') : '';
  }

  /** Keep only stream-originated invalidations inside a coalesced table refresh. */
  protected withStreamedTableUpdate(update: () => void): void {
    this.surface.deferStreamedTable();
    this.surface.streamingTableUpdate = true;
    try { update(); } finally { this.surface.streamingTableUpdate = false; }
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    const { model, surface } = this;
    if (!surface) return super.requestUpdate(...args);
    const key = args[0];
    if (key === undefined || preparedDataKeys.has(key)) {
      model.preparedGeneration = {};
      this.invalidateSpatialReveal(); model.spatial?.reset();
      model.dirty = true;
      this.preparedRequests?.refresh();
      surface.descriptionMemo = surface.legendMemo = undefined;
    }
    if (model.spatialActive && model.spatial) {
      if (key === 'viewport') model.spatial.configure(this.viewport, normalizeChartRecordLimit(this.maxRecords));
      if (key === 'selectedPointId') model.spatial.setSelected(this.selectedPointId);
    }
    if (key === 'datasetKeys' || key === 'datumKeys' || key === 'hiddenDatasetKeys' || key === 'hiddenDatumKeys' ||
        key === 'hiddenDatums' || key === 'hiddenDatasets') model.legendDataGeneration = {};
    if (key === undefined || key === LYRA_CONTEXT_UPDATE) surface.descriptionMemo = surface.legendMemo = undefined;
    if (key === undefined || chartTableKeys.has(key)) {
      model.legendDataGeneration = {};
      surface.dataTableRows = undefined;
      if (!surface.streamingTableUpdate || this.dataTableVisible || this.canvasUnavailable) surface.clearDeferredTable();
    }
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

  private toggleDataset(datasetIndex: number): void {
    const { model } = this;
    const chart = this.chart;
    const generation = model.legendDataGeneration;
    if (!chart) return;
    const datasetCount = model.effectiveData().datasets.length;
    if (datasetIndex < 0 || datasetIndex >= datasetCount) return;
    const { visible, nextHidden } = nextLegendToggle(datasetIndex, model.effectiveHiddenDatasetIndexes());
    const detail = this.datasetVisibilityProposal({ datasetIndex, visible, hiddenDatasets: nextHidden });
    const proposed = this.emit('lr-legend-visibility-change-request', detail, { cancelable: true });
    if (proposed.defaultPrevented || !this.isConnected || this.chart !== chart || generation !== model.legendDataGeneration) return;
    // Include configured-hidden peers so the choice survives reconstruction.
    this.commitDatasetVisibility(detail);
    const appliedVisibility = { chart, hidden: this.canonicalHiddenDatasets() };
    this.#withCanvasRenderer(() => {
      model.applyDatasetVisibility();
      chart.update('none');
    }, () => {
      model.appliedLegendVisibility = appliedVisibility;
      this.requestUpdate('canvasPresentation', null);
      this.emit('lr-legend-visibility-change', detail);
    });
  }

  #toggleDatum(index: number): void {
    const { model } = this;
    const chart = this.chart;
    const generation = model.legendDataGeneration;
    if (!chart || !model.isSliceChart()) return;
    const count = model.dataTableSample().rowCount;
    if (index < 0 || index >= count) return;
    const { visible, nextHidden } = nextLegendToggle(index, model.hiddenDatumIndexes(count));
    const keyed = model.datumVisibilityByKey.resolve(this.datumKeys, this.hiddenDatumKeys, count)?.toggle(index, visible);
    const detail: LyraChartDatumVisibilityChangeDetail = {
      index, visible, hiddenDatums: nextHidden,
      ...(keyed && { datumKey: keyed.key, hiddenDatumKeys: keyed.hidden }),
    };
    const proposed = this.emit('lr-datum-visibility-change-request', detail, { cancelable: true });
    if (proposed.defaultPrevented || !this.isConnected || this.chart !== chart || generation !== model.legendDataGeneration) return;
    if (keyed) this.hiddenDatumKeys = keyed.hidden;
    else this.hiddenDatums = nextHidden;
    this.#withCanvasRenderer(() => {
      model.applyDatumVisibility();
      chart.update('none');
    }, () => {
      this.emit('lr-datum-visibility-change', detail);
    });
  }

  /** Specialized peer-free presentation, selected by usesChartJs. */
  protected renderBuiltinChart(): TemplateResult { return html``; }

  override render(): TemplateResult {
    this.#refreshPreparedModel();
    if (this.#preparedInvalid) return html`<div part="base"><div part="error">${this.localize('chartPreparedUnavailable')}</div></div>`;
    if (!this.usesChartJs) return this.renderBuiltinChart();
    const loading = this.loading || (this.#spatialImport !== undefined && !this.model.spatialActive);
    return html`
      <div
        part="base"
        data-legend-position=${!loading && !this.loadFailed && !this.canvasUnavailable && !this.withoutLegend
          ? this.legendGridPlacement()
          : nothing}
      >
        <slot class="config-slot" @slotchange=${this.onConfigSlotChange}></slot>
        ${loading
          ? html`<span class="sr-only">${this.localize('loading')}</span>
              <lr-skeleton shape="rect" .announce=${false}></lr-skeleton>`
          : this.renderCanvasChart()}
      </div>
    `;
  }

  private renderCanvasChart(): TemplateResult {
    const { surface, layout } = this;
    const unavailable = this.loadFailed || this.canvasUnavailable;
    const effective = this.model.effectiveData();
    const seriesLabels = this.model.dataTableSample(effective).semanticSeries.map((index) =>
      this.model.datasetLabel(effective.datasets[index]!, index)
    );
    const label = this.text.accessibleName(
      (seriesLabels.length
        ? getListFormat(this.effectiveLocale, { type: 'conjunction' }).format(seriesLabels)
        : '') || this.localize('chart')
    );
    const description = surface.chartDescription();
    const hasCustomDataTable = surface.hasCustomDataTable();
    return html`
      ${unavailable
        ? html`<div part="error">${this.localize(this.loadFailed ? 'chartMissingLibrary' : 'chartRenderUnavailable')}</div>`
        : nothing}
      ${this.loadFailed ? nothing : html`<div part="plot" ?hidden=${unavailable}>
        <canvas
          part="canvas"
          role="application"
          aria-roledescription=${this.localize('chart')}
          tabindex="0"
          aria-label=${label}
          aria-describedby=${this.#descriptionId}
          @pointermove=${this.interaction.onSyncPointerMove}
          @focus=${this.interaction.onCanvasFocus}
          @blur=${this.interaction.onCanvasBlur}
          @keydown=${this.interaction.onCanvasKeyDown}
        ></canvas>
        <div
          part="center"
          ?data-fitted=${layout.doughnutOpening !== undefined}
          style=${styleMap(
            layout.doughnutOpening ? {
              left: `${layout.doughnutOpening.x}px`, top: `${layout.doughnutOpening.y}px`,
              maxInlineSize: `${layout.doughnutOpening.size}px`, maxBlockSize: `${layout.doughnutOpening.size}px`,
            } : layout.resolvedChartArea
              ? {
                  left: `${layout.resolvedChartArea.left + layout.resolvedChartArea.width / 2}px`,
                  top: `${layout.resolvedChartArea.top + layout.resolvedChartArea.height / 2}px`,
                }
              : { left: '50%', top: '50%' }
          )}
        >
          <slot name="center"></slot>
        </div>
        ${this.zoomable && this.zoomFeatureState === 'available' && this.zoomed
          ? html`<button part="reset-zoom-button" type="button" @click=${() => this.resetZoom()}>
              ${this.localize('resetZoom')}
            </button>`
          : nothing}
      </div>`}
      ${unavailable ? nothing : surface.renderLegend()}
      <p part="description" id=${this.#descriptionId} class="sr-only">${description}</p>
      <p class="sr-only" aria-hidden="true">${this.keyboardDatumAnnouncement}</p>
      <div part="notices">
        ${this.renderChartSupplement()}
        ${this.model.spatialActive ? html`<p part="feature-warning">${this.localize('chartSpatialDensityLegend')}</p>` : nothing}
        ${this.model.pending ? html`<p part="feature-warning">${this.localize('loading')}</p>` : nothing}
        ${this.model.failed ? html`<p part="error">${this.localize('chartPreparedUnavailable')}</p>` : nothing}
        ${this.inputLimitMessage() ? html`<p part="limit">${this.inputLimitMessage()}</p>` : nothing}
        ${this.featureWarningMessages().map(
          (warning) => html`<p part="feature-warning">${warning}</p>`
        )}
        ${surface.dataTruncationMessage()
          ? html`<p part="data-truncation">${surface.dataTruncationMessage()}</p>`
          : nothing}
      </div>
      ${this.dataTableToggle && !unavailable
        ? html`<button
            part="data-table-toggle"
            type="button"
            aria-expanded=${this.dataTableVisible ? 'true' : 'false'}
            aria-controls=${this.#dataTableId}
            @click=${this.#toggleDataTable}
          >
            ${this.localize('chartData')}
          </button>`
        : nothing}
      <div
        id=${this.#dataTableId}
        part="data-table"
        ?data-visually-hidden=${!this.dataTableVisible && !unavailable}
      >
        <slot
          name="data-table"
          @slotchange=${() => this.requestUpdate('dataTableSlot', null)}
        ></slot>
        ${hasCustomDataTable ? nothing : surface.renderDataTable()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-chart': LyraChart;
  }
}