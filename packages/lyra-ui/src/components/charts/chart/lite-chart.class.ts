import { renderCartesianPlot } from './lite-chart-cartesian.js';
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
import { prepareChartModel, revealSeriesPoint, type LyraChartPreparedData } from './chart-prepared-data.js';
import type { LyraSeriesPointRef } from '../../../utilities/data-preparation.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { LYRA_CONTEXT_UPDATE, requestContextUpdate } from '../../../internal/context-update.js';
import type { ChartSyncPresentation } from './chart-sync.js';
import { LazyChartSyncController } from './chart-sync-lazy.js';
import { chartDataTableVisible, hasSlottedChartDataTable } from './chart-data-table.js';
import { renderChartDataTableToggle, renderChartDataTruncation } from '../../../internal/chart-data-table.js';
import { collectionSupport, snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { chartSeriesValueLimit } from './chart-series-bounds.js';
import { getRegisteredLyraLocaleKeys } from '../../../internal/localization-runtime.js';
import {
  html,
  nothing,
  type ComplexAttributeConverter,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { getDateTimeFormat, getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { callerFormatterCell, callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { finiteAdd, finiteCount, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import { PngSnapshotController, type LyraChartSnapshotOptions, type SnapshotLegendCompositor } from '../../../internal/png-snapshot.js';
import { paintSvgToCanvas, rasterizeSvgPng, svgRasterBox, svgRasterSupported } from '../../../internal/svg-raster.js';
import { serializeStandaloneSvg } from '../../../internal/svg-standalone.js';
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
import type { LyraChartFormatter } from './chart.class.js';
import { isRepeatedActivationKey } from '../../../internal/list-navigation.js';
import { LiteChartModel, normalizeLiteChartType, MAX_SCROLL_CONTENT_WIDTH, type InteractiveMark } from './lite-chart-model.js';
import { LiteChartZoom } from './lite-chart-zoom.js';
import { LiteChartPlot, VALUE_AXIS_TICK_OFFSET, type FormattedValueAxisTick } from './lite-chart-plot.js';
import { LiteChartInputs } from './lite-chart-inputs.js';
import { LiteChartLabelFit } from './lite-chart-label-fit.js';
import { LiteChartTable } from './lite-chart-table.js';
import type {
  LyraLiteChartNullStyle,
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
  LyraLiteChartNullStyle,
  LyraLiteChartZoomDetail,
  LyraLiteChartLastWindow,
  LyraLiteChartDefaultWindow,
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
const nonGeometryKeys = new Set<PropertyKey>(['pendingZoom', 'selectedIndices', 'dataTableExpandedOverride', 'withDataTable', 'dataTableToggle', 'description', 'label']);
const preparedDataKeys = new Set<PropertyKey>(['preparedData', 'type', 'maxRecords', 'stacked']);
const liteTableKeys = new Set<PropertyKey>(['xRange', 'defaultWindow', 'missingCategories', 'categoryBands', 'hiddenDatasets',
      'preparedData', 'preparedView', 'labels', 'datasets', 'type', 'stacked', 'tableTotals', 'formatter', 'tableCellFormatter',
      'pointText', 'skipZero', 'nullStyle', 'maxRecords', 'plotWidth', 'layout', 'locale', 'lang', 'dir', 'strings',
      'withDataTable', 'dataTableToggle', 'dataTableExpandedOverride', LYRA_CONTEXT_UPDATE,
    ]);
/** Changes to the localized text that a mark label can hold. */
const liteLabelKeys = new Set<PropertyKey>(['strings', 'locale', LYRA_CONTEXT_UPDATE]);
const liteActivationKeys = new Set<PropertyKey>(['barInteraction', 'missingCategories', 'hiddenDatasets', 'datasets', 'labels', 'preparedData', 'preparedView', 'type', 'maxRecords', 'stacked']);

const LITE_CHART_LAYOUT = literalSetConverter<LyraLiteChartLayout>(['fit', 'scroll'], 'fit');

/** Numeric chart extents may opt into the component's deterministic label-width estimator. */
const autoNumberConverter: ComplexAttributeConverter<number | 'auto' | undefined> = {
  fromAttribute: (value) => {
    if (value === null) return undefined;
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return trimmed.toLowerCase() === 'auto' ? 'auto' : Number(trimmed);
  },
};

const PAD_LEFT = 36;
const BAR_GROUP_GAP = 0.2; // fraction of a category slot left as gap between categories
const AUTO_VALUE_AXIS_SAFETY_INSET = 8;
/** Bounds automatic value-axis growth without weakening an explicit numeric request. */
const MAX_AUTO_VALUE_AXIS_GUTTER = 240;
const MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION = 0.4;

/** One measuring context per owner document, whose fonts decide the widths. A missing context is
 *  never cached, so a first call without a document or canvas does not disable later measurement. */
const tickMeasureContexts = new WeakMap<Document, CanvasRenderingContext2D>();

function tickMeasureContext(ownerDocument: Document | undefined): CanvasRenderingContext2D | undefined {
  if (!ownerDocument) return undefined;
  const cached = tickMeasureContexts.get(ownerDocument);
  if (cached) return cached;
  try {
    const context = ownerDocument.createElement('canvas').getContext('2d');
    if (!context) return undefined;
    tickMeasureContexts.set(ownerDocument, context);
    return context;
  } catch {
    return undefined;
  }
}

/**
 * The rendered width of a value-axis tick label in `font`, measured with the 2D canvas
 * context of `ownerDocument`. Without a canvas (server rendering, or a browser that refuses one) it falls back to a
 * per-glyph estimate of about 0.6em (1em for wide CJK-range glyphs).
 */
function measureTickLabel(label: string, font: string, fontSize: number, ownerDocument: Document | undefined): number {
  const context = tickMeasureContext(ownerDocument);
  if (context) {
    // Canvas ignores invalid fonts. Reset first to avoid inheriting another chart's font.
    context.font = `${fontSize}px sans-serif`;
    context.font = font;
    const width = context.measureText(label).width;
    if (Number.isFinite(width)) return width;
  }
  let width = 0;
  for (const glyph of label) {
    width += (glyph.codePointAt(0)! >= 0x2e80 ? 1 : 0.6) * fontSize;
  }
  return width;
}
/**
 * `<lr-lite-chart>` renders grouped or stacked bars, multi-series lines, and single-series
 * pie or doughnut charts in SVG with zero peer dependencies. Marks support pointer and keyboard
 * activation, native titles and positioned tooltips in a sync group.
 *
 * Because this renders real DOM (not canvas), it reuses `lr-chart`'s
 * `--lr-chart-*` theme tokens directly via CSS `var()` — no
 * `getComputedStyle()`-based re-theming step is needed the way `chart.class.ts`
 * needs one for its canvas.
 *
 * By default (`layout="fit"`) the plot always squeezes to the measured host
 * width. Three independent, opt-in escape hatches for dense/aligned data:
 * `layout="scroll"` (+ `barWidth`) gives every bar a fixed pixel width and
 * lets the plot overflow the host horizontally (scrollable) instead of
 * squeezing; `maxLabels` decimates which x-axis text labels render (bars
 * always still render) once there are more categories than that, with
 * `maxLabels="auto"` deriving the cap from the allocated plot width; and
 * `barX` lets a consumer hand in its own per-category x-coordinate function
 * — e.g. to pixel-align this chart's bars with a sibling `lr-heatmap`'s
 * calendar columns — overriding the internal slot math for both bars and
 * their labels. All three are additive and no-ops when left unset. For that
 * heatmap alignment, pair `barX` with `barSlotWidth` set to the heatmap's
 * cell pitch: it fixes the per-category slot (and so each bar's width) in the
 * default `layout="fit"` without making the plot overflow or scroll.
 *
 * Seven further additive, opt-in properties: `pointText` overrides the
 * per-bar/per-point `<title>` tooltip and accessible-name text (mirrors
 * `lr-heatmap`'s `cellText` hook), falling back to the built-in raw-value
 * template when unset; `roundedBars` draws bars as a rounded-top path
 * instead of a square-cornered rect; `skipZero` omits a bar entirely (not
 * just zero-height) for an exactly-`0` value; `valueAxisGutter`/`barGapRatio`
 * override the internal `PAD_LEFT`/`BAR_GROUP_GAP` layout constants, while
 * `valueAxisGutter="auto"` sizes the gutter from the rendered tick strings; `scale="sqrt"`
 * (`type="bar"` only) switches the bar-height mapping from the default
 * linear `niceDomain` fraction to a `Math.sqrt(value / domainMax)`
 * compression (mirroring `lr-heatmap`'s matrix-mode `sqrt` scale) so a
 * skewed dataset's smaller bars don't get washed out by one dominant value
 * — gridlines/tick labels stay on the linear domain regardless, only the bar
 * marks' own height changes, and `type="line"` ignores `'sqrt'` entirely (`scale="logarithmic"`
 * maps bars, line points and gridlines alike); and
 * `withoutValueAxis` suppresses `renderGrid()`'s gridlines/tick labels altogether
 * (x-axis category labels, rendered separately, are unaffected). An eighth,
 * `legendText`, appends a formatter-supplied string after each series' label in the
 * built-in legend row (e.g. a value or share) — no-op while `withLegend` is unset, matching the
 * same fallback-to-unchanged convention as every other hook here. The built-in multi-series
 * accessible table can independently format its finite numeric cells through
 * `tableCellFormatter`; for a stacked bar chart, `tableTotals` adds an opt-in localized total
 * column. Both are no-ops when unset.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Two `lr-chart` surfaces have no counterpart here, deliberately: a per-series `stack` group id
 * and a per-axis `stackedAxes` override. This chart has exactly one value scale (no `y2`), so "an
 * unstacked overlay on a second axis" has no equivalent shape, and `stacked` already sums the
 * whole category into one segmented bar; a per-series stack-group id would need the bar-geometry
 * pass below to track independent running offsets per group instead of one per category. Tooltip
 * title/footer formatters are likewise absent: the default hover tooltip is a native SVG `<title>`
 * per mark (`pointText`), not a multi-item tooltip with separate regions for several datasets
 * sharing a hovered category.
 *
 * Prepared inputs replace legacy normalization with bounded whole-source summaries. Series use
 * original numeric x coordinates and original source indices, and reject stacking. Generated lists
 * and synchronous CSV/SVG export contain only the displayed summary/refinement. CSV keeps its
 * label/series columns and writes each independently indexed observation on its own row, with
 * original index and coordinates in the label. barX/barSlotWidth apply only to legacy/categories.
 *
 * `zoomable` opts bar and line charts with a category x axis into x zoom: drag across the plot
 * (touch drags horizontally, so vertical page scrolling keeps working) to select a category range
 * and release to zoom to it; or, from a focused mark, extend a selection with Shift+ArrowLeft/
 * ArrowRight (Shift+Home/End reach the window's ends) and press Enter to apply it. Double-click on
 * the plot, Escape or the `reset-zoom-button` restore the full range. The arrows follow the painted
 * order, which category plots keep left-to-right under RTL. `xRange` is the applied window in
 * original category indexes; assign it to set or restore the window programmatically (silently).
 * The marks, x labels, value axis, bands and the generated data table or list all follow the
 * window, and `zoom-range` states it. Pie, doughnut and prepared ordered series ignore zoom.
 * While zoomed, Shift+drag on the plot pans the window; at the first or last rendered mark,
 * ArrowLeft/ArrowRight pan it one category and Home/End pan it to the data's ends; `-` widens and
 * `+` narrows it by a factor of two. `defaultWindow` sets the resting window (`{ last: n }` or a
 * range) that `xRange = null`, reset, double-click and Escape show; `follow-latest` slides a window
 * ending on the newest category along with appended data. `with-overview` adds a strip under the
 * plot with a whole-range sparkline and start, window and end sliders. Either mode admits a long
 * history (200,000 labels and values per series; see `datasets`), reserves a row above the plot for
 * the reset control, and phrases a sampled window's notice as a zoom hint.
 *
 * @customElement lr-lite-chart
 * @event lr-category-activate - Pointer or keyboard activation of a bar category. Detail carries
 * its data index and original label. The application controls selection through selectedIndices.
 * @event lr-source-point-select - A prepared observation was activated; detail contains revision,
 * seriesId, sourceIndex and point { x, y }.
 * @event lr-source-category-select - A prepared category was activated; detail contains revision,
 * seriesId, categoryId, value and observationCount.
 * @event lr-legend-visibility-change-request - Cancelable legend proposal with datasetIndex, visible, and the complete hiddenDatasets snapshot.
 * @event lr-legend-visibility-change - An accepted user toggle committed that visibility snapshot. Programmatic writes are silent.
 * @event lr-datum-activate - Fired when a bar, point or slice is activated. The
 *   normalized detail includes `kind`, `datasetIndex`, `index`, `label`, and
 *   `value` across the chart family.
 * @event lr-point-activate - Fired when a bar, point or slice is activated (click, or
 *   Enter/Space while focused). `detail: { datasetIndex: number, index:
 *   number, label: string | undefined, value: number | null }` — same shape
 *   as `lr-chart`'s `lr-point-activate`.
 * @event lr-zoom - A user zoom, pan, step, overview change or reset proposes a new x window. `detail: { zoomed, range? }`, with
 *   `range: { startIndex, endIndex }` in inclusive original category indexes while zoomed (the
 *   same shape as `lr-chart`'s category zoom). Cancelable: `preventDefault()` keeps `xRange`
 *   unchanged so a controlling host can apply the window itself.
 * @csspart reset-zoom-button - The control that restores the full x range, shown while zoomed, in
 *   the row reserved above the plot.
 * @csspart zoom-selection - The decorative band over the category range being selected.
 * @csspart zoom-range - The sentence stating the zoomed window, in the data alternative.
 * @csspart overview - The `with-overview` strip under the plot.
 * @csspart overview-track - The decorative whole-range sparkline inside the overview.
 * @csspart overview-line - One series' sparkline path.
 * @csspart overview-window - The shown x window; a slider that pans it.
 * @csspart overview-handle - Either window-edge slider; also `overview-handle-start` or `overview-handle-end`.
 * @csspart overview-handle-start - The slider for the window's first category.
 * @csspart overview-handle-end - The slider for the window's last category.
 * @cssprop [--lr-lite-chart-overview-window-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] -
 *   Fill of the overview window.
 * @cssprop [--lr-lite-chart-overview-window-border-color=var(--lr-color-brand)] - Edge of the overview
 *   window and its handle grips.
 * @cssprop [--lr-lite-chart-overview-line-color=var(--lr-color-text-quiet)] - Overview sparkline stroke.
 * @cssprop [--lr-chart-reset-zoom-button-hover-bg=var(--lr-color-brand-quiet)] - Hover background
 *   of the reset-zoom button; shared with `lr-chart`.
 * @cssprop --lr-chart-reset-zoom-button-active-bg - Pressed background of the reset-zoom button;
 *   shared with `lr-chart`.
 * @cssprop [--lr-lite-chart-zoom-selection-fill=color-mix(in srgb, var(--lr-color-brand) 18%, transparent)] -
 *   Fill of the zoom selection band.
 * @cssprop [--lr-lite-chart-zoom-selection-border-color=var(--lr-color-brand)] - Edge of the zoom
 *   selection band.
 * @csspart base - The host's flex layout wrapper.
 * @cssprop --lr-lite-chart-point-radius - Resting line point radius as a CSS length. Defaults to 4px.
 * @cssprop --lr-lite-chart-point-active-radius - Hovered, focused or selected point radius. Defaults to the resting radius.
 * @csspart loading - The decorative skeleton shown over the plot area while `loading` is set.
 * @csspart description - Accessible chart summary; also the visible prepared-input loading/error message.
 * @csspart error - The visible prepared-input failure message; the same element also carries `description`.
 * @csspart category-band - One accessible category annotation.
 * @csspart category-band-fill - The annotation rectangle.
 * @csspart category-band-edge - The start and end boundaries of an outlined category range.
 * @cssprop [--lr-chart-category-band-edge-color=var(--lr-color-text-quiet)] - Category boundary stroke.
 * @csspart category-band-label - The annotation's visible label.
 * @cssprop [--lr-chart-category-band-fill=var(--lr-color-brand-quiet)] - Default annotation color.
 * @csspart annotation - A labeled reference line or range on a cartesian axis.
 * @csspart grid-line - Each cartesian grid line.
 * @csspart axis-label - Each axis tick label.
 * @csspart axis-title - The x/y axis title text, when set.
 * @csspart bar - Each rectangular or rounded bar. Selected bars carry `data-selected`. The point
 *   or category button exposes `aria-pressed`. While `forced-colors: active` matches, its fill
 *   is a per-series SVG texture instead of a flat color, so series that collapse onto the same
 *   system color stay distinguishable.
 * @csspart slice - One keyboard-accessible pie or doughnut sector.
 * @csspart center - Content over the center of a pie or doughnut.
 * @slot center - Optional center label or value for pie and doughnut charts.
 * @csspart line - Each series' stroked line path (type="line"). While `forced-colors: active`
 *   matches, it carries a per-series `stroke-dasharray` for the same reason.
 * @csspart point - Each series' per-point keyboard target (type="line"). Carries
 *   `data-selected` and explicit `aria-pressed` state.
 * @csspart legend - The legend row, when `withLegend` is set.
 * @csspart legend-item - A series visibility button on Cartesian charts or a category button that focuses a slice.
 * @csspart legend-item-hidden - A legend button for a hidden series.
 * @csspart legend-swatch - Each legend entry's color swatch. While `forced-colors: active`
 *   matches, it carries a `data-encoding` attribute selecting the CSS texture that matches its
 *   series or slice encoding.
 * @csspart legend-text - Extra per-item text after the series label, rendered only when `legendText` is set.
 * @csspart live-region - The current mark announcement for keyboard users.
 * @csspart data-list - A visually hidden sampled list of plotted data points (single-series, or
 *   prepared ordered series).
 * @csspart data-table-toggle - The disclosure button rendered by `dataTableToggle`.
 * @cssprop [--lr-lite-chart-data-table-toggle-border-color=var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border))] - Resting border color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-bg=var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface))] - Resting background of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-color=var(--lr-chart-data-table-toggle-color, var(--lr-color-text))] - Resting text color of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-inline-size=var(--lr-chart-data-table-toggle-inline-size, auto)] - Inline size of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-justify=var(--lr-chart-data-table-toggle-justify, auto)] - Grid inline alignment of the data-table toggle.
 * @cssprop [--lr-lite-chart-data-table-toggle-hover-bg=var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))] -
 *   Hover background of the `dataTableToggle` disclosure button; falls back to the chart family's
 *   shared token.
 * @cssprop --lr-lite-chart-data-table-toggle-active-bg - Pressed background of the
 *   `dataTableToggle` disclosure button; defaults to the chart family's shared
 *   `--lr-chart-data-table-toggle-active-bg`, then a mix of the hover background with the shared
 *   active mix partner.
 * @csspart data-table - Container for the accessible data alternative. Pie and doughnut always use a category table.
 * @csspart table - The generated semantic table inside the `data-table` container.
 * @csspart limit - Explanation shown when admission retains only part of the supplied input; it says
 *   which end was dropped.
 * @csspart data-truncation - Explanation shown when built-in marks/data alternatives sample
 *   the retained input within the record and width budgets; a quiet, unannounced zoom hint
 *   (`data-hint`) while the chart can zoom.
 * @slot data-table - An optional consumer-provided complete/paginated accessible data alternative.
 * @cssprop [--lr-chart-height=var(--lr-size-280px)] - Consumer-owned chart height. The `height`
 *   property supplies only a private fallback, so this public token always wins when set.
 * @cssprop [--lr-chart-tooltip-bg=var(--lr-color-surface)] - Synchronized tooltip background.
 * @cssprop [--lr-chart-tooltip-color=var(--lr-color-text)] - Synchronized tooltip text color.
 * @cssprop [--lr-chart-grid-color=var(--lr-color-border-subtle)] - Grid-line color.
 * @cssprop [--lr-chart-tick-color=var(--lr-color-text-quiet)] - Axis and legend-detail color.
 * @cssprop [--lr-chart-tick-font-size=var(--lr-font-size-2xs)] - Axis tick-label font size. Same
 *   token name as `lr-chart`'s canvas equivalent, so theming either retunes both.
 * @cssprop [--lr-chart-legend-color=var(--lr-color-text)] - Legend label color.
 * @cssprop [--lr-chart-legend-gap=var(--lr-space-s)] - Gap between legend items.
 * @cssprop [--lr-chart-legend-padding=var(--lr-space-xs)] - Block padding of the legend.
 * @cssprop [--lr-chart-legend-font-size=var(--lr-font-size-xs)] - Legend label font size.
 * @cssprop [--lr-chart-legend-swatch-size=var(--lr-size-0-7em)] - Legend swatch inline and block size.
 * @cssprop [--lr-chart-legend-swatch-radius=var(--lr-radius-xs)] - Legend swatch corner radius.
 * @cssprop [--lr-chart-legend-justify=center] - `justify-content` of the legend row, for example
 *   `center` or `flex-end`.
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
 * @cssprop [--lr-lite-chart-selected-outline-color=var(--lr-color-brand)] - Stroke for a bar/point whose category index is in `selectedIndices`.
 * @cssprop [--lr-lite-chart-selected-outline-width=var(--lr-border-width-medium)] - Stroke width for a bar/point whose category index is in `selectedIndices`.
 * @cssprop [--lr-chart-pattern-step=var(--lr-space-2xs)] - Tile size of the texture painted on
 *   `[part='legend-swatch']` while `forced-colors: active` matches, where the eight-color series
 *   ramp collapses onto a repeating system-color cycle and the texture becomes the only channel
 *   keeping series apart. Declared on the swatch part rather than the host; the stripe width within
 *   a tile stays `--lr-border-width-thin`, so a larger step spaces the stripes further apart.
 *   Shared verbatim with `<lr-chart>` and `<lr-box-plot>`.
 * @csspart time-band - Filled area between two prepared time series.
 * @csspart time-readout - Shared readout for pointer and keyboard time comparisons.
 * @csspart sync-crosshair - Decorative category crosshair shown while a sync group is active.
 * @csspart category-target - The named button containing a category's bars in category interaction mode.
 * @csspart category-gap - One full-height placeholder for an explicitly missing category.
 * @csspart gap-mark - Noninteractive full-height placeholder for a missing chart value.
 * @cssprop [--lr-lite-chart-gap-color=var(--lr-color-neutral-fill-quiet)] - Fill color of a missing-value placeholder.
 * @csspart sync-tooltip - Noninteractive text tooltip showing this chart's matched category values.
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

  // Dataset and label setters apply their own bounds before snapshotting.
  protected static override readonly ownedCollectionProperties = Object.freeze([
    'categoryBands',
    'annotations',
    'missingCategories',
    'hiddenDatasets',
    'selectedIndices',
    'seriesColors',
  ]);

  static override styles = [LyraElement.styles, specialistTokens, styles, srOnly, bidiStyles, loadingBlockStyles];

  // @renderController LazyChartSyncController
  private readonly chartSync = new LazyChartSyncController(this, (label, index) => this.syncPresentation(label, index), undefined,
    (target) => target.nodeType === 1 && (target as Element).hasAttribute('data-mark-index'),
    () => this.requestUpdate());

  private readonly model = new LiteChartModel(this, {
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    localize: this.localize.bind(this),
    width: () => this.plotWidth,
  });

  private readonly inputs = new LiteChartInputs(this, this.model);
  private readonly labelsFit = new LiteChartLabelFit(this, this.model.view, () => this.svgEl);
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
    slotWidth: count => this.#fixedBarSlotWidth(count),
    scrollWidth: max => finiteRange(this.barWidth, 32, 0, max),
    gutter: (ticks, width, size, font) => this.#resolvedValueAxisGutter(ticks, width, size, font),
  });

  /** Rendering type. Pie and doughnut use one categorical series. Unknown values fall back to bar. */
  @property({ converter: { fromAttribute: (value) => normalizeLiteChartType(value) } })
  type: LyraLiteChartType = 'bar';
  /**
   * Property-only immutable whole-source summary. Takes precedence over labels and datasets.
   * Series require line/bar. Categories support bar, pie and doughnut.
   * All render entries (including gap separators) must fit aggregate maxRecords, with two slots
   * reserved for an isolated exact-point overlay. Semantic samples plus the overlay stay at most
   * 9,000; unlike lr-chart, no separate rows x series table-cell ceiling applies. Four samples without gaps need at
   * least six maxRecords slots; each line gap needs another slot. Oversized summaries fail visibly.
   * Ordered series use original numeric x positions and reject stacked=true. barX and
   * barSlotWidth and category synchronization affect only legacy/category data. CSV exports one displayed observation per
   * row with source index and coordinates in its label; other series cells remain empty.
   * Reassign or explicitly requestUpdate after changing a host-authored descriptor/revision.
   */
  @property({ attribute: false, hasChanged: preparedDataChanged })
  preparedData: LyraChartPreparedData | null = null;

  /** Colors for prepared series, as `[seriesId, color]` pairs keyed by prepared series or category
   * series ID. Each color is a CSS color, including `var()` and `color-mix()`, painting the series'
   * marks, legend swatch and any time band whose lower bound it is. The first pair for an ID wins.
   * Unlisted IDs and invalid colors use the eight-color `--lr-chart-color-N` palette, which cycles
   * from the ninth series onward. Raw `datasets` take a `color` per series instead. */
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
        // Prepared rows use the bounded mark sample, so the rows-by-series table budget does not apply.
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

  /**
   * Resolves one original source position and adds a bounded isolated overlay. Returns false for
   * missing, invalid, canceled or obsolete points. It never interprets sourceIndex as a peer index
   * or scans the original source. An optional queryRange refines a bounded index neighborhood
   * around the revealed point; no source index is inferred from an x coordinate.
   */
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
  /** Compare prepared lines across independent timestamps, with bound pairs, dashes and nearest-sample readouts. */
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
      this.localize('liteChartBarLabel', undefined, { series: row.label, label: dateLabel || formatChartValue(time, this.effectiveLocale),
        value: row.value === null ? this.localize('noData') : formatChartValue(row.value, this.effectiveLocale) })).join(this.localize('chartSummarySeparator'));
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
    const summary = this.localize('chartPreparedSummary', undefined, {
      validCount: formatChartValue(model.validCount, this.effectiveLocale),
      invalidCount: formatChartValue(model.invalidCount, this.effectiveLocale),
      displayedCount: formatChartValue(model.displayedCount, this.effectiveLocale),
    });
    // prepared is only ever set together with, or derived from, baseModel.
    const domains = this.model.baseModel!.series.flatMap((series, datasetIndex) => {
      if (!series.yDomain) return [];
      const first = series.samples[0]?.y ?? 0, last = series.samples.at(-1)?.y ?? 0;
      const formatExtreme = (value: number, statistic: 'min' | 'max') =>
        callerFormatterText(this.formatter, { value, surface: 'spoken', statistic, axis: 'y', datasetIndex, seriesLabel: series.label }) ??
        formatChartValue(value, this.effectiveLocale);
      return [this.localize('chartSummary', undefined, { label: series.label,
        count: formatChartValue(series.counts.validCount, this.effectiveLocale),
        min: formatExtreme(series.yDomain.min, 'min'), max: formatExtreme(series.yDomain.max, 'max'),
        trend: this.localize(last > first ? 'chartTrendIncreasing' : last < first ? 'chartTrendDecreasing' : 'chartTrendFlat'),
      })];
    });
    return [this.description, ...domains, summary].filter(Boolean).join(this.localize('chartSummarySeparator'));
  }

  /** Inclusive category ranges with a label, optional accessibleLabel, fill, pattern and edge.
   * Labels shift inward at plot edges and are ellipsized if wider than the plot.
   * Set labelVisible to false to keep just the accessible name and tooltip context.
   * The default placement paints behind the marks. Strip placement reserves one row above them.
   * Bands apply to bar charts and categorical line charts. Invalid ranges are omitted. */
  @property({ attribute: false }) categoryBands: readonly LyraLiteChartCategoryBand[] = [];

  /** Reference lines and ranges on the value axis or zero-based category indexes. Polar charts
   * ignore annotations. Numeric series support value-axis annotations only. Labelled category
   * annotations get reserved rows above the plot, so their labels never cover the marks or each
   * other; on bar charts a category range covers whole categories. */
  @property({ attribute: false }) annotations: readonly LyraChartAnnotation[] = [];

  /** Explicit missing categories in bar and line charts. Each sampled category draws one
   * placeholder and one localized table entry. Use a zero-based index, first exact raw label,
   * or prepared category ID. Raw categories with a finite value and prepared categories with
   * observations keep their data. Ordered numeric series have no categories. */
  @property({ attribute: false }) missingCategories: readonly (number | string)[] = [];
  /**
   * Category labels for the x axis, aligned by index with each series' `data`. Property-only; assign
   * a new array after changes. A bounded, clone-owned readonly snapshot of at most 10,000 labels, or
   * 200,000 while the chart is `zoomable` or `with-overview` (see `datasets`); `follow-latest` or
   * `time-axis` keeps the newest labels of a longer array instead of the first ones.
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
  /** Maximum sampled records across all series (default 1,000). Values from 2 up to the hard maximum
   * of 5,000 are honored; larger values clamp to 5,000, and blank or non-numeric values use the
   * default. Raise it only for a many-series comparison that needs the room: every record is an SVG
   * mark plus a data-table or data-list entry, so render cost grows faster than linearly with it.
   * Fit layouts also thin the plotted marks to the measured width; the generated data table and
   * data list are bounded by this budget alone. Sampling retains endpoints and bucket extrema;
   * callbacks and events continue to use source indexes. */
  // numeric-guard-exempt: normalizeChartRecordLimit() in chart-table-sampling.ts normalizes render budgets through finiteCount().
  @property({ converter: blankNumberConverter(1_000), attribute: 'max-records' }) maxRecords = 1_000;
  /**
   * Series with an array `data` payload. Malformed entries are dropped without hiding siblings.
   * A bounded, clone-owned readonly snapshot: each series keeps its first 10,000 values (fewer
   * when more than four series share the 45,000-value bound) rather than being dropped.
   *
   * A `zoomable` or `with-overview` chart holds a long history instead: up to 200,000 values per
   * series and 1,000,000 across all series (about 8 MB of numbers, plus the labels), because its
   * overview is bucketed and its plot and table sample only the shown window. Wherever a bound
   * still applies, `follow-latest` or `time-axis` keeps the newest values instead of the first
   * ones (`labels` and every series drop the same leading categories, so they stay aligned), and
   * the `limit` notice says which end was dropped. Turning these modes on or off
   * re-admits the last assigned arrays while the host still holds them.
   */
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
  /**
   * Deliberately opt-in (default `false`), unlike `lr-chart`'s negative-polarity `withoutLegend`
   * (legend shown by default): `lr-lite-chart`'s typical single-series sparkline-adjacent usage is
   * more often legend-redundant than `lr-chart`'s typical multi-dataset case.
   */
  @property({ type: Boolean, attribute: 'with-legend' }) withLegend = false;

  /** Hidden original dataset indexes. Unset or empty shows every series. Programmatic writes do not emit legend events. */
  @property({ attribute: false }) hiddenDatasets?: readonly number[];

  private toggleDataset(datasetIndex: number): void {
    const generation = this.activationGeneration;
    const toggle = proposeLegendToggle(datasetIndex, [...this.model.seriesVisibility().hidden],
      detail => this.emit('lr-legend-visibility-change-request', detail, { cancelable: true }),
      () => !this.isConnected || generation !== this.activationGeneration);
    if (!toggle) return;
    this.hiddenDatasets = toggle.nextHidden;
    this.emit('lr-legend-visibility-change', legendVisibilityDetail(datasetIndex, toggle.visible, toggle.nextHidden));
  }

  /** Logical placement for the optional DOM legend. Deliberately `'bottom'`, unlike `lr-chart`'s
   *  `'top'` default -- shared with `lr-box-plot` via `chart-chrome.ts`'s
   *  `normalizeChartChromeLegendPosition()` default. */
  @property({
    attribute: 'legend-position',
    converter: { fromAttribute: normalizeChartChromeLegendPosition },
  })
  legendPosition: LyraChartChromeLegendPosition = 'bottom';
  /** Renders a size-stable skeleton over the plot area (the chart's height) instead of the marks,
   *  sets `aria-busy="true"`, and respects reduced motion. `false` (the default). */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** A CSS `height`; invalid values leave the default height token in control. The public
   * `--lr-chart-height` token always takes precedence over this private fallback. */
  @property() height = '280px';
  /** Horizontal axis title. Long titles ellipsize to fit while retaining their full accessible name. */
  @property({ attribute: 'x-label' }) xLabel = '';
  /** Vertical axis title. Long titles ellipsize to fit while retaining their full accessible name. */
  @property({ attribute: 'y-label' }) yLabel = '';
  /** Lets the value axis start at the data minimum instead of always including zero. */
  @property({ type: Boolean, attribute: 'without-zero-baseline' }) withoutZeroBaseline = false;

  /** Choose one button per visible bar (point) or one full-height lane per rendered category
   * (category). Empty categories stay inactive. Applies to grouped and stacked categorical bars. */
  @property({ attribute: 'bar-interaction', converter: literalSetConverter<LyraLiteChartBarInteraction>(['point', 'category'], 'point') })
  barInteraction: LyraLiteChartBarInteraction = 'point';
  /** Formats a category button's accessible name and lane tooltip. A blank or unavailable name
   * falls back to the original category label, then its localized one-based position. */
  @property({ attribute: false }) categoryText?: (label: string, index: number) => string;

  /** Stacks each category's bars into one segmented bar. Ignored for `type="line"`. */
  @property({ type: Boolean }) stacked = false;
  /** Formats a y-axis tick value for display (e.g. `(v) => \`$${v.toFixed(2)}\``). Falls back to the
   *  built-in nice-number formatter when unset. */
  @property({ attribute: false }) tickFormat?: (value: number) => string;
  /** Formats finite numeric cells in the built-in multi-series accessible table, including its
   *  opt-in total cells. Unset preserves locale-aware number formatting. */
  @property({ attribute: false }) tableCellFormatter?: LyraLiteChartTableCellFormatter;
  /** Unified context-object formatter shared with the Chart.js-backed chart surfaces. */
  @property({ attribute: false }) formatter?: LyraChartFormatter | undefined;
  /** Adds a localized total column to the built-in multi-series accessible table for a stacked
   *  bar chart. Ignored for grouped bars and line charts. */
  @property({ type: Boolean, attribute: 'table-totals' }) tableTotals = false;

  /**
   * Makes the generated data table visible; it stays screen-reader available when false. Same
   * meaning as `<lr-chart>`'s property of the same name.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-data-table' }) withDataTable = false;

  /**
   * Render a disclosure button above the accessible data table so a sighted reader can reveal the
   * numbers on demand, turning `withDataTable` into the disclosure's INITIAL state rather than its
   * whole behavior. The table stays in the DOM in both states, so assistive technology never loses
   * it.
   *
   * Matters more here than on `<lr-chart>`: this component exists to avoid the Chart.js peers, so
   * without it an app that chose it for that reason had to either hand-roll a `<details>` around a
   * duplicated table or adopt `<lr-chart>` and pull in Chart.js for a button — the cheap component
   * stuck with the expensive workaround.
   * @default false
   */
  @property({ type: Boolean, attribute: 'data-table-toggle' }) dataTableToggle = false;

  // Follow withDataTable until the user toggles it.
  @state() private dataTableExpandedOverride: boolean | null = null;

  readonly #dataTableId = nextId('lite-chart-data-table');

  private get dataTableVisible(): boolean {
    return chartDataTableVisible(this.withDataTable, this.dataTableToggle, this.dataTableExpandedOverride);
  }

  #toggleDataTable(): void {
    this.dataTableExpandedOverride = !this.dataTableVisible;
  }
  #layout: LyraLiteChartLayout = 'fit';

  /** `'fit'` (default) squeezes the plot into the measured host width. `'scroll'` gives every bar
   *  a fixed `barWidth` instead, letting the plot's content width exceed the host's — the host
   *  becomes horizontally scrollable (`overflow-x: auto`) so every bar stays exactly `barWidth`
   *  wide regardless of category count. Reflects to the `layout` attribute (e.g. for
   *  `:host([layout='scroll'])` host styling). */
  @property({ reflect: true, converter: LITE_CHART_LAYOUT })
  get layout(): LyraLiteChartLayout {
    return this.#layout;
  }
  set layout(next: LyraLiteChartLayout) {
    const normalized = LITE_CHART_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this.#layout;
    if (old === normalized) return;
    this.#layout = normalized;
    this.requestUpdate('layout', old);
  }
  /** Fixed per-category bar width in px, used only when `layout="scroll"`. Ignored in `layout="fit"`, the
   *  default. Scroll content is capped at 1,000,000px,
   *  so an excessive requested width is reduced as needed to keep SVG and CSS geometry finite. */
  @property({ converter: blankNumberConverter(32), attribute: 'bar-width' }) barWidth = 32;
  /** Fixed per-category slot width (the category pitch) in px for `type="bar"` in `layout="fit"`,
   *  replacing the derived `plotW / labels.length` slot. Each bar group's width follows from this
   *  slot and `barGapRatio` exactly as it does from the derived slot, and default category
   *  x-origins stay `plotX + index * barSlotWidth` -- so bars can share an external column pitch
   *  such as a sibling `lr-heatmap`'s cell pitch without switching to `layout="scroll"`. The plot
   *  never overflows or scrolls: the SVG keeps the measured host width, gridlines still span the
   *  whole plot, and a pitch too wide for the host is clipped at the chart's edge. `barX` still
   *  overrides each category's x-origin. Category order stays physical left-to-right under
   *  `dir="rtl"`, where the plot starts after the small left-hand pad because the value axis sits
   *  on the right, exactly like the derived slot. Ignored by `layout="scroll"`, where `barWidth`
   *  sets the pitch, and by `type="line"`. Unset (the default) reads `undefined` and keeps the
   *  derived slot; a non-finite, zero or negative value falls back to it too, and a finite value is
   *  capped so the whole category run stays within 1,000,000px. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-slot-width' }) barSlotWidth?: number | undefined;
  /** Caps how many x-axis category labels render text once `this.displayLabels.length` exceeds it,
   *  decimating roughly evenly while always keeping the first and last label. `'auto'` derives a
   *  deterministic cap from the resolved plot width and widest rendered category label using the
   *  same width estimate as label ellipsis. Bars themselves always render regardless — only the
   *  axis text is decimated. An explicit number is authoritative. Unset (the default) renders every
   *  label. Works in either `layout` mode. */
  @property({ converter: autoNumberConverter, attribute: 'max-labels' })
  maxLabels?: number | 'auto';
  /** Overrides the x-origin `renderBars()`/the category labels would otherwise compute internally
   *  for a given category index, for `type="bar"` only (bars and their axis labels stay
   *  consistent with each other either way). Lets a consumer pixel-align this chart's bars with,
   *  e.g., a sibling `lr-heatmap`'s calendar columns by handing both components the same
   *  coordinate function. Unset (the default) uses the internal per-category slot math. The
   *  callback resolves once per rendered category
   *  per render and its finite result is shared by bars and labels; a non-finite result falls back
   *  to normal slot placement. */
  @property({ attribute: false }) barX?: ((index: number) => number) | undefined;
  /** Place categorical line points at band centers or spread them edge to edge. Unset uses band
   * centers for a nonblank sync-group and edges for standalone lines. Bars always use band centers;
   * prepared ordered series keep their numeric x coordinates. */
  @property({ attribute: 'category-alignment' }) categoryAlignment?: LyraLiteChartCategoryAlignment | undefined;
  /** Formats the per-bar/per-point `<title>` tooltip and accessible-name text — receives the category
   *  label, the raw value, and the dataset index. Falls back to the built-in raw-value template
   *  when unset (mirrors `lr-heatmap`'s `cellText` hook). */
  @property({ attribute: false }) pointText?: (label: string, value: number, datasetIndex: number) => string;
  /** Formats extra per-item text appended after a series' label in the built-in legend row (e.g. a
   *  value or percentage share) — receives the series label and its dataset index. Falls back to
   *  rendering the label alone when unset, mirroring `pointText`'s and
   *  `tickFormat`'s existing opt-in-hook convention. Has no effect while `withLegend` is `false`. */
  @property({ attribute: false }) legendText?: (label: string, datasetIndex: number) => string;
  /**
   * Visual-only override for one category-axis tick's text — receives that category's own `labels`
   * entry and its index, and returns the string to draw, or `null` to draw no tick there at all.
   *
   * Display, not data: `labels` stays the single authoritative source for the generated accessible
   * table's row headers, the per-mark `<title>`/accessible name, the live announcement and CSV
   * export, so blanking a tick here never blanks the same category anywhere a reader or a
   * spreadsheet needs it. That separation is the whole point — folding the same intent into
   * `labels` (passing `''` for the categories that should carry no tick) empties the table row
   * header too, so boundary-aligned ticks need this separate display hook.
   *
   * Complements `maxLabels` rather than replacing it: `maxLabels` decimates evenly to prevent
   * label collision and is applied FIRST, so a category it already dropped never reaches this
   * callback. Use this one for ticks that must line up with an external grouping boundary (a
   * month, a release, a shift change) instead of an even stride, and leave `maxLabels` unset there.
   *
   * The returned string is ellipsized to the tick's own slot exactly like a source label, with the
   * full text kept as the tick's accessible name; a return value that is neither a string nor
   * `null` falls back to the source label rather than reaching the DOM. A sparse tick may first
   * grow into adjacent ticks whose resolved text is `null` or empty (in either `layout`): a centered
   * tick grows symmetrically, up to half the gap to the nearest labelled tick on each side, so it
   * never reaches into a labelled neighbor's slot. A tick whose adjacent ticks are all labelled is ellipsized.
   * When no rendered tick has text and there is no `xLabel`, the category-axis band below the plot
   * collapses so the marks fill the height.
   */
  @property({ attribute: false }) axisLabelText?: ((
    label: string,
    index: number,
  ) => string | null) | undefined;
  /** `type="bar"` only: draws each bar as a rounded-top-corner shape instead of the default
   *  square-cornered rect. Default `false` renders a plain `<rect>`. */
  @property({ type: Boolean, attribute: 'rounded-bars' }) roundedBars = false;
  /** Draws and labels a full-height placeholder for sampled null values in bar and line charts.
   * Each series can override this setting. */
  @property({ attribute: 'null-style' }) nullStyle: LyraLiteChartNullStyle = 'skip';

  /** `type="bar"` only: omits a bar entirely (no mark, no `tabindex`, no tooltip) for a value that
   *  is exactly `0`. Missing values follow nullStyle. Default
   *  `false` keeps a zero-height but focusable/titled bar. */
  @property({ type: Boolean, attribute: 'skip-zero' }) skipZero = false;
  /** Draw locale-formatted calendar ticks (UTC unless `timeZone` is set) on prepared line series with epoch-millisecond x coordinates.
   *  It also marks the input as a chronology: an over-long `labels`/`datasets` array keeps its newest
   *  entries instead of the first ones. */
  @property({ attribute: 'time-axis' }) timeAxis?: LyraChartTimeUnit;
  /** IANA time zone, or `local` for the browser's zone, in which `timeAxis` ticks fall on hour, day
   * and month boundaries and in which tick labels and the default time readout are formatted.
   * Blank or unset keeps UTC; a zone the browser cannot resolve also falls back to UTC. Across a
   * daylight-saving change a skipped boundary starts at the transition and a repeated wall-clock
   * hour is labelled once. Elapsed-time positions of the marks never change. */
  @property({ attribute: 'time-zone' }) timeZone = '';
  /** Overrides the internal `PAD_LEFT` (36px) axis-gutter constant, or accepts `'auto'` to size the
   *  gutter from the exact formatted tick strings rendered in the current pass. Automatic sizing
   *  never shrinks below 36px. Fit layout bounds it to the smaller of 240px or 40% of the measured
   *  SVG width; scroll layout bounds it at 240px without feeding the explicitly-sized SVG's own
   *  width back into its gutter. An explicit numeric value is authoritative and retains the
   *  established 0..1,000,000px finite guard. The gutter is on the left in LTR and the right in
   *  RTL, keeping the y axis at logical start. Tick labels are measured with the resolved tick font.
   *  Unset keeps the 36px default unless a measured tick label would be clipped by it, in which
   *  case it widens just enough, within the automatic bounds. */
  @property({ converter: autoNumberConverter, attribute: 'value-axis-gutter' })
  valueAxisGutter?: number | 'auto';
  /** Overrides the internal `BAR_GROUP_GAP` (0.2) fraction of a category slot left as a gap between
   *  categories. Grouped bars share the remaining width with bounded internal gaps; ratios below
   *  1 retain positive bar widths. Unset (the default) keeps the 0.2 category gap. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'bar-gap-ratio' }) barGapRatio?: number;
  /** `'linear'` (default) maps values through the standard domain fraction. `'sqrt'` compresses
   *  bar magnitudes while keeping line points and gridlines linear; stacked bars compress each
   *  signed total once and split it proportionally. `'logarithmic'` maps bars, line points and
   *  gridlines onto the same log axis with positive, bounded logarithmic ticks. Logarithmic stacks
   *  map the finite positive total once and
   *  split its extent by raw positive shares; nonpositive segments have zero natural log height.
   *  With minBarHeight unset, the natural logarithmic stack remains within the plot. */
  @property() scale: LyraLiteChartScale = 'linear';

  /** Alias of `scale` matching the value-axis setting on canvas charts. */
  @property({ attribute: 'scale-type' })
  get scaleType(): LyraLiteChartScale { return this.scale; }
  set scaleType(value: LyraLiteChartScale) { this.scale = value; }
  /** Suppresses `renderGrid()` entirely — no gridlines, no y-axis tick labels. x-axis category
   *  labels (rendered separately) are unaffected. Default `false` keeps the value axis. */
  @property({ type: Boolean, attribute: 'without-value-axis' }) withoutValueAxis = false;

  /** Which cartesian axes show tick labels and titles. Hiding the x axis (`'y'` or `'none'`) also
   *  releases the category-label band below the plot. */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value) } })
  axes: LyraChartGrid = 'both';

  /** Which visible cartesian axes draw grid lines. The x grid applies to categories. */
  @property({ converter: { fromAttribute: value => normalizeChartGrid(value, 'y') } })
  grid: LyraChartGrid = 'y';
  /** A pixel floor for a bar/stacked-segment's rendered height, for a nonzero value that would
   *  otherwise round to sub-pixel and become visually indistinguishable from absent (while still
   *  being focusable/tab-stoppable/announced) — a real accessibility/visibility gap for
   *  heterogeneous-magnitude stacked data. `type="bar"` only; a value of exactly `0` is unaffected
   *  (that's `skipZero`'s job, not this one's). Finite values are capped at 1,000,000px to keep
   *  derived SVG geometry practical. Unset (the default) uses `Math.max(0, y2 - y1)` exactly, with no floor. Authored floors can exceed the available plot height. Linear, square-root and
   *  logarithmic stacks push subsequent segments along their signed pixel cursor. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'min-bar-height' }) minBarHeight?: number;
  /** Category indexes to mark `data-selected` on bars and points across every dataset. The
   *  interactive point or category button exposes `aria-pressed="true"` for a selected index.
   *  An empty array (the default) selects no marks. Style the highlight
   *  via the `--lr-lite-chart-selected-outline-color` and
   *  `--lr-lite-chart-selected-outline-width` custom properties -- selectors such as
   *  `::part(bar)[data-selected]` and `::part(point)[data-selected]` are invalid CSS (Shadow Parts
   *  forbids an attribute selector after `::part()`), so the outline is
   *  painted inside the shadow root and exposed through that token. This component takes no opinion
   *  on what the highlight looks like, only which marks it applies to. */
  @property({ attribute: false }) selectedIndices: readonly number[] = [];
  /** The host `aria-label`, which names the chart ahead of every other source. Declared so a
   *  later change re-renders the `<svg>` name. */
  @property({ attribute: 'aria-label' }) private hostAccessibleLabel: string | null = null;
  /** Accessible chart name. A host `aria-label` wins. */
  @property() label: string | null = null;
  /** Optional accessible chart description. */
  @property() description: string | null = null;

  /** Enables drag, keyboard and reset gestures that zoom the category x axis of bar and line charts.
   *  Same name as `lr-chart`'s `zoomable`; this chart needs no peer dependency for it. */
  @property({ type: Boolean }) zoomable = false;

  /** The zoomed x window in inclusive original category indexes, or `null` for the resting view
   *  (`defaultWindow`, else the full range). A user zoom, pan or reset updates it unless the
   *  cancelable `lr-zoom` is prevented, so a host can treat it as controlled or uncontrolled.
   *  Programmatic writes are silent; endpoints clamp to the data, and a window covering every
   *  category shows the full range. Pie, doughnut and prepared ordered series ignore it. */
  @property({ attribute: false }) xRange: LyraChartCategoryRange | null = null;

  /** The resting x window shown while `xRange` is `null`, and the one `resetZoom()`, double-click
   *  and Escape return to: `{ last: n }` keeps the newest `n` categories in view (it slides as data
   *  is appended), a `{ startIndex, endIndex }` range stays on fixed indexes. `null` rests on the
   *  full range, as does a count or range covering every category or an invalid value. */
  @property({ attribute: false }) defaultWindow: LyraLiteChartDefaultWindow | null = null;

  /** Slides an applied `xRange` that ends on the newest category along with appended data
   *  (`appendData()` or longer `labels`/`datasets`), keeping its width, so a live chart keeps
   *  showing the latest stretch. The move is silent, like a programmatic write. Without it a
   *  window stays on its categories. It also keeps the newest entries of an over-long
   *  `labels`/`datasets` array instead of the first ones. */
  @property({ type: Boolean, attribute: 'follow-latest' }) followLatest = false;

  /** Shows an overview strip under bar and line category plots: a sparkline of the whole range with
   *  the current x window and two keyboard-operable handles (`role="slider"`) for its ends, plus a
   *  slider that pans the window. Works with or without `zoomable`, which gates the plot gestures. */
  @property({ type: Boolean, attribute: 'with-overview' }) withOverview = false;

  /** Anchor and moving end of a zoom selection in progress, as original category indexes. */
  @state() private pendingZoom: { anchor: number; focus: number } | null = null;

  /** Returns to the resting x window: `defaultWindow`, else the full range. Emits `lr-zoom` (with
   *  the resting window's range, or `{ zoomed: false }`) when the shown window differs from it. */
  resetZoom(): void {
    this.zoom.reset();
  }

  @state() private plotWidth = 0;
  @state() private plotHeight = 0;
  // Preserve server geometry through hydration before measuring fit.
  @state() private fitMeasurementAvailable = false;
  #keepHydratedFitGeometry = false;
  /** One roving tab stop across all bar/point marks. */
  #activeMarkIndex = 0;
  private get activeMarkIndex(): number { return this.#activeMarkIndex; }
  private set activeMarkIndex(index: number) {
    if (index === this.#activeMarkIndex) return;
    this.renderRoot?.querySelector(`[data-mark-index="${this.#activeMarkIndex}"]`)?.setAttribute('tabindex', '-1');
    this.#activeMarkIndex = index;
    this.renderRoot?.querySelector(`[data-mark-index="${index}"]`)?.setAttribute('tabindex', '0');
  }

  @query('svg') private svgEl?: SVGSVGElement;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private resizeObserver?: ResizeObserver;
  #resizeObserverDocument?: Document;
  #resizeObserverTarget?: SVGSVGElement;
  #resizeObserverGeneration = 0;
  #measuredLabelTargets = new Set<SVGTextElement>();
  readonly #measuredLabelFrame = new OwnedFrame(this);
  readonly #themeWatcher = new ThemeWatcher(this, () => {
    // Not a content refresh, so the prepared data and a gesture in progress stay.
    if (this.labelsFit.styleChanged()) requestContextUpdate(this);
  });
  #refocusMarkAfterUpdate = false;
  #refocusChartAfterUpdate = false;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  #lastDataTruncationAnnouncement = '';
  // Describe the initial sample without announcing it.
  #isMounting = true;

  /**
   * Appends one streamed category to every series and keeps a rolling window of the newest
   * `maxPoints` categories. The window never exceeds the `datasets` bound (10,000 values per
   * series, fewer when more than four series share 45,000 values; 200,000 per series and
   * 1,000,000 in all while `zoomable` or `with-overview`), which is also the default.
   * This is a controlled convenience method: it replaces `labels`/`datasets` with new arrays, so a
   * host can listen for the property update or continue treating the chart as a normal controlled
   * component. Work is O(retained window). Missing series values become `null` rather than shifting alignment.
   * When the window drops categories, index-based properties follow their categories: numeric
   * `selectedIndices`, `missingCategories` and `categoryBands` endpoints and x-axis `annotations`
   * shift down by the dropped count, and entries left entirely outside the window are removed.
   * Visually hidden multi-series table formatting coalesces until idle (at most 250 ms); visible
   * tables, single-series lists, keyboard summaries and exports always use current data.
   * Inactive while preparedData is supplied.
   */
  appendData(label: string, values: (number | null)[], maxPoints: number = 0): void {
    const { inputs } = this;
    if (this.preparedData !== null) return;
    this.table.deferRows();
    this.table.streaming = true;
    const priorCount = this.model.recordCount();
    try {
      // Drop oldest entries on append so first-entry admission cannot freeze the stream.
      const bound = chartSeriesValueLimit(this.datasets.length, 1, inputs.mode().long);
      const requested = Math.max(0, finiteCount(maxPoints, 0));
      const limit = requested > 0 ? Math.min(requested, bound) : bound;
      let domainLength = this.labels.length;
      for (const series of this.datasets) domainLength = Math.max(domainLength, series.data.length);
      const retained = Math.min(domainLength + 1, limit);
      const start = domainLength + 1 - retained;
      const labels = new Array<string>(retained);
      for (let i = 0; i < retained - 1; i++) labels[i] = this.labels[start + i] ?? '';
      labels[retained - 1] = label;
      inputs.seriesExtent = { count: this.datasets.length, domain: retained };
      inputs.offsets.datasets = 0;
      inputs.sources.delete('datasets');
      this.labels = labels;
      const previous = inputs._datasets;
      inputs._datasets = Object.freeze(previous.map((series, index) => {
        const data = new Array<number | null>(retained);
        for (let i = 0; i < retained - 1; i++) data[i] = start + i < series.data.length ? series.data[start + i]! : null;
        // Retained values are already owned.
        data[retained - 1] = snapshotPublicCollection(values[index] ?? null, this.ownerDocument?.defaultView) as number | null;
        const colors = start && Array.isArray(series.colors) ? Object.freeze(series.colors.slice(start)) : series.colors;
        return Object.freeze({ ...series, ...(colors ? { colors } : {}), data: Object.freeze(data) });
      }));
      inputs.datasetsSources.isRebind('datasets', inputs._datasets, previous);
      inputs.datasetsTruncated = false;
      this.requestUpdate('datasets', previous);
      if (start > 0) inputs.shiftIndexes(start);
      // The x window follows its categories here, where the dropped count is known.
      this.zoom.followData(priorCount, retained, start);
      this.zoom.recordCount = retained;
    } finally {
      this.table.streaming = false;
    }
  }

  readonly #snapshots = new PngSnapshotController();

  /**
   * Renders the current plot, data and theme to a PNG data URL on a detached canvas, preserving
   * page focus, scroll position and the live SVG. It waits for pending updates first. Omitted
   * dimensions use the rendered plot size at one device pixel per CSS pixel; a supplied size
   * scales the current view uniformly and centres it rather than re-laying it out. `background`
   * paints a resolved CSS color under the image (transparent when omitted) and `includeLegend`
   * appends the rendered legend below the plot. Colors are the computed theme values and text
   * uses the document's loaded fonts; a web font still loading paints in its fallback. Slotted center content
   * and the overview strip are not reproduced. Rejects with
   * `InvalidStateError` for a disconnected chart, unavailable data or a plot without a layout
   * box, `NotSupportedError` where the browser cannot rebuild SVG geometry, `RangeError` for
   * invalid dimensions or background, and `OperationError` when the canvas cannot draw or encode.
   */
  snapshotPng(options: LyraChartSnapshotOptions = {}): Promise<string> {
    return this.#snapshots.capture(this, options, {
      ready: async () => {
        await this.updateComplete;
        if (this.svgEl && this.awaitingFitMeasurement() && svgRasterBox(this.svgEl)) {
          // The viewport may mount before ResizeObserver fires. Render at its size before measuring marks.
          const style = this.ownerDocument.defaultView!.getComputedStyle(this.svgEl);
          this.plotWidth = finiteNumber(Number.parseFloat(style.inlineSize), 0);
          this.plotHeight = finiteNumber(Number.parseFloat(style.blockSize), 0);
          await this.updateComplete;
        }
        if (this.loading || this.#preparedInvalid || this.model.pending || this.model.failed || !this.svgEl) {
          throw new DOMException('Chart data is unavailable for the snapshot.', 'InvalidStateError');
        }
        if (this.awaitingFitMeasurement() || !svgRasterBox(this.svgEl)) throw new DOMException('The chart has no rendered plot to rasterize.', 'InvalidStateError');
        return svgRasterSupported(this.svgEl) ? this.svgEl : undefined;
      },
      allocation: () => this.svgEl && svgRasterBox(this.svgEl),
      draw: (svg, canvas, encode) => {
        const context = canvas.getContext('2d');
        if (!context) throw new DOMException('The snapshot canvas could not acquire a 2D context.', 'OperationError');
        paintSvgToCanvas(svg, context, canvas.width, canvas.height);
        return encode();
      },
      legend: async (): Promise<SnapshotLegendCompositor> => (await import('./chart-snapshot-legend.js')).appendSnapshotLegend,
    });
  }

  /**
   * Returns a spreadsheet-safe CSV snapshot over the complete canonical record domain: the
   * greatest of the label count and every series' data count. Missing labels and values become
   * empty aligned cells, so a longer or ragged series is never truncated or shifted. Prepared
   * ordered series export each displayed observation on a separate row, with original index
   * and coordinates in its label and empty cells for other series. No source read is started.
   * `options.delimiter` (default `,`; `'auto'` follows the effective locale), `options.decimal`
   * (`'.'`, `','` or `'auto'`; defaults to `'auto'` with the auto delimiter, else `'.'`) and
   * `options.lineEnding` (default CRLF) shape the CSV text; SVG and PNG ignore them. `'png'`
   * returns a PNG data URL of the rendered plot at its CSS size times `devicePixelRatio`, with a
   * transparent background; it is empty while an update is pending, before the plot has a layout
   * box, or when the browser cannot draw or encode it. Use `snapshotPng()` for a settled, sized or
   * backgrounded image.
   */
  exportData(format: LyraLiteChartExportFormat, options: LyraCsvTextOptions = {}): string {
    const { model } = this;
    if (format === 'png') {
      if (this.isUpdatePending || this.awaitingFitMeasurement() || !this.svgEl || this.loading || this.model.pending || this.model.failed) return '';
      try { return rasterizeSvgPng(this.svgEl, this.ownerDocument.defaultView?.devicePixelRatio || 1); }
      catch { return ''; }
    }
    if (format === 'svg') {
      const XMLSerializerCtor = this.ownerDocument?.defaultView?.XMLSerializer;
      if (!this.svgEl || typeof XMLSerializerCtor !== 'function') return '';
      return new XMLSerializerCtor().serializeToString(this.svgEl);
    }
    this.#refreshPreparedModel();
    const csv = resolveCsvTextOptions(options, this.effectiveLocale);
    const datasets = model.datasets;
    const labels = model.labels;
    const formatter = this.formatter;
    const header = csvRow(['label', ...datasets.map((series) => series.label)], csv);
    if (model.prepared?.kind === 'series') {
      const rows: string[] = [];
      const pointLabels = model.prepared.series.map((series, datasetIndex) =>
        series.samples.map((point, index) => point && point.y !== null ? model.datumLabel(datasetIndex, index) : ''));
      model.prepared.series.forEach((entry, datasetIndex) => entry.samples.forEach((point, index) => {
        if (!point || point.y === null) return;
        const label = pointLabels[datasetIndex]![index]!;
        const value = callerFormatterCell(formatter, { value: point.y, surface: 'export', datasetIndex, index,
          label, seriesLabel: entry.label, axis: 'y' }) ?? point.y;
        rows.push(csvRow([label, ...datasets.map((_series, position) => position === datasetIndex ? value : '')], csv));
      }));
      return csvLines([header, ...rows], csv);
    }
    const canonicalCategories = model.prepared?.kind === 'categories' ? model.prepared.series : undefined;
    const rows = Array.from({ length: model.recordCount() }, (_, index) => {
      const label = labels[index] ?? '';
      return csvRow([
        label,
        ...datasets.map((series, datasetIndex) => {
          const value = canonicalCategories ? canonicalCategories[datasetIndex]!.values[index] : series.data[index];
          return typeof value === 'number' && Number.isFinite(value)
            ? callerFormatterCell(formatter, {
                value,
                surface: 'export',
                datasetIndex,
                index,
                label,
                seriesLabel: series.label,
                axis: 'y',
              }) ?? value
            : '';
        }),
      ], csv);
    });
    return csvLines([header, ...rows], csv);
  }

  /**
   * Returns the rendered plot as a standalone SVG document that renders the same in isolation, for
   * a file download, an image viewer or a design tool. `exportData('svg')` returns the raw rendered
   * markup, which references the theme tokens and only paints inside this component's stylesheet;
   * here the live computed paint (fill, stroke, opacity, stroke width and dashes) and typography
   * (font family, size, weight, text fill and anchor) are written onto every element as concrete
   * presentation attributes, `style` attributes and their `var()` references are dropped, and the
   * root carries `xmlns`, its rendered `width`/`height` and a `viewBox`. The live plot is not
   * modified; web fonts are named, not embedded. Returns `''` before the plot renders or when the
   * browser cannot serialize it.
   */
  exportStandaloneSvg(): string {
    const XMLSerializerCtor = this.ownerDocument?.defaultView?.XMLSerializer;
    if (!this.svgEl || typeof XMLSerializerCtor !== 'function') return '';
    return serializeStandaloneSvg(this.svgEl);
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (oldValue !== value && (name === 'style' || name === 'class')) {
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitCategoryLabels();
      this.labelsFit.fitPlotLabels();
    }
  }

  /**
   * Synchronizes the visible active category with categorical vertical bar/line charts in the
   * same owner document. Trimmed, case-sensitive groups match exact nonempty category labels.
   * Duplicate labels choose the first eligible recipient category; unique labels are recommended.
   * Peer updates are visual only and never move focus, announce, activate or select data.
   */
  @property({ attribute: 'sync-group' }) syncGroup = '';

  /** Suppresses native mark titles and synchronized tooltips. Accessible names and crosshairs remain. */
  @property({ type: Boolean, attribute: 'without-tooltip' }) withoutTooltip = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // Same-task moves skip render. Rebind the crosshair to the new scroll roots.
    if (this.#detached.cancel()) {
      if (this.chartSync.enabled) this.chartSync.update(this.syncGroup, true);
      return;
    }
    // Rejoin the document's synchronization group even when a surviving SVG keeps the same size.
    this.requestUpdate();
    this.armResizeObserver();

  }

  private armResizeObserver(): void {
    const target = this.svgEl;
    const ownerDocument = this.ownerDocument;
    if (!this.isConnected || !target) return;
    if (
      this.resizeObserver &&
      this.#resizeObserverDocument === ownerDocument &&
      this.#resizeObserverTarget === target
    ) {
      return;
    }
    this.#resetResizeObserver();
    const ResizeObserverCtor = ownerDocument.defaultView?.ResizeObserver;
    if (!ResizeObserverCtor) return;
    const generation = this.#resizeObserverGeneration;
    const observer = new ResizeObserverCtor((entries) => {
      if (
        this.resizeObserver !== observer ||
        this.#resizeObserverGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument ||
        this.#resizeObserverTarget !== target
      ) {
        return;
      }
      let svgEntry: ResizeObserverEntry | undefined;
      for (let i = entries.length - 1; i >= 0; i--) {
        if (entries[i]!.target === target) { svgEntry = entries[i]; break; }
      }
      if (svgEntry) {
        const box = svgEntry.contentBoxSize?.[0];
        const { width, height } = box
          ? { width: box.inlineSize, height: box.blockSize }
          : target.getBoundingClientRect();
        if (!this.#keepHydratedFitGeometry || (width > 0 && height > 0)) {
          this.#keepHydratedFitGeometry = false;
          this.plotWidth = width;
          this.plotHeight = height;
        }
        // Wait for updated() to fit against the new geometry.
      }
      if (entries.some((entry) => this.#measuredLabelTargets.has(entry.target as SVGTextElement))) {
        this.#queueMeasuredLabelFit();
      }
    });
    this.resizeObserver = observer;
    this.#resizeObserverDocument = ownerDocument;
    this.#resizeObserverTarget = target;
    // Reconnect retains the SVG but creates a new observer. firstUpdated() will not run again.
    if (target) observer.observe(target);
    this.#syncMeasuredLabelTargets();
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
    this.#resetResizeObserver();
    // A queued update can consume the dirty flag before release. Rebuild from retained input for detached exports.
    this.requestUpdate('preparedView', null);
  }

  override adoptedCallback(): void {
    this.#detached.flush();
    this.preparedRequests.adopted();
    this.table.clearDeferred();
    this.chartSync.disconnect();
    super.adoptedCallback();
    this.requestUpdate();
    this.#resetResizeObserver();
    this.announcements.adopted();
    if (this.isConnected) this.#themeWatcher.hostConnected();
    else this.#themeWatcher.hostDisconnected();
    this.#refreshFitMeasurementAvailability();

  }

  #resetResizeObserver(): void {
    this.#measuredLabelFrame.cancel();
    this.#measuredLabelTargets.clear();
    this.#resizeObserverGeneration += 1;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.#resizeObserverDocument = undefined;
    this.#resizeObserverTarget = undefined;
  }

  // The SVG exists only after the first render. A reconnect can observe it immediately.
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.armResizeObserver();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const { model, zoom } = this;
    super.willUpdate(changed);
    if (changed.has('zoomable') || changed.has('withOverview') || changed.has('followLatest') || changed.has('timeAxis')) this.inputs.readmit();
    this.#refreshPreparedModel();
    // Sync subscriptions affect SVG titles. Update them before render and refresh geometry after marks move.
    const shouldSync = !this.loading && !this.#preparedInvalid && model.prepared?.kind !== 'series' && this.isConnected && typeof this.syncGroup === 'string' && this.syncGroup.trim() !== '';
    if (this.chartSync.enabled !== shouldSync) this.chartSync.update(this.syncGroup, shouldSync);
    // Keep hydrated marks until ResizeObserver reports a size, even if the browser seed runs first.
    if (!this.hasUpdated) this.#keepHydratedFitGeometry = this.renderSlotPresence(false);
    this.seedFirstRenderState(() => {
      this.#refreshFitMeasurementAvailability();
    });
    const marksChanged = this.model.changed || markKeys.some(name => changed.has(name));
    const recordCount = model.recordCount();
    if (marksChanged && !changed.has('xRange') && zoom.recordCount > 0 && recordCount !== zoom.recordCount) {
      zoom.followData(zoom.recordCount, recordCount, 0);
    }
    zoom.recordCount = recordCount;
    // A selection or drag in progress names categories of the previous data or window.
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
    if (changed.has('height')) {
      syncChartHeight(this, this.height);
    }
    const inputLimit = this.#inputLimitMessage();
    // Avoid repeating the resting zoom hint after each zoom.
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
    // An arrow key changes only the active mark, so skip the per-tick text measurements.
    let fitLabels = changed.size === 0;
    for (const name of changed.keys()) {
      if (!nonGeometryKeys.has(name)) { fitLabels = true; break; }
    }
    if (fitLabels) {
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitCategoryLabels();
      this.labelsFit.fitPlotLabels();
      this.labelsFit.rememberStyle(this.model.forcedColors());
    }
    if (this.svgEl) this.armResizeObserver();
    else this.#resetResizeObserver();
    this.#syncMeasuredLabelTargets();
    const dataChanged = syncKeys.some(name => changed.has(name));
    this.chartSync.update(this.syncGroup, !this.loading && !this.#preparedInvalid && this.model.prepared?.kind !== 'series', dataChanged);
  }

  #syncMeasuredLabelTargets(): void {
    if (!this.resizeObserver || !this.svgEl) return;
    const current = new Set(this.svgEl.querySelectorAll<SVGTextElement>('[part="axis-title"], text[data-label-center]'));
    for (const title of this.#measuredLabelTargets) {
      if (!current.has(title)) this.resizeObserver.unobserve(title);
    }
    for (const title of current) {
      if (!this.#measuredLabelTargets.has(title)) this.resizeObserver.observe(title);
    }
    this.#measuredLabelTargets = current;
  }

  #queueMeasuredLabelFit(): void {
    if (!this.#resizeObserverDocument || this.#measuredLabelFrame.pending) return;
    const generation = this.#resizeObserverGeneration;
    // Font changes need a new fit. Defer text changes to avoid ResizeObserver feedback.
    this.#measuredLabelFrame.schedule(() => {
      if (this.#resizeObserverGeneration !== generation) return;
      this.labelsFit.fitAxisTitles();
      this.labelsFit.fitPlotLabels();
    });
  }

  #inputLimitMessage(): string {
    if (this.model.preparedActive) return '';
    if (!this.inputs.datasetsTruncated && !this.inputs.labelsTruncated) return '';
    const newest = this.inputs.admission.endsWith(':newest');
    if (this.#overridesSharedInputLimit(newest ? 'liteChartInputLimitLast' : 'liteChartInputLimitFirst')) {
      return this.localize('chartInputLimit');
    }
    return newest ? this.localize('liteChartInputLimitLast') : this.localize('liteChartInputLimitFirst');
  }

  // Honor a shared chartInputLimit override unless the host also overrides the end-specific key.
  #overridesSharedInputLimit(key: string): boolean {
    const has = (catalog: object, name: string) => Object.prototype.hasOwnProperty.call(catalog, name);
    if (has(this.strings, key)) return false;
    if (has(this.strings, 'chartInputLimit')) return true;
    // The nearest catalog defining either key wins.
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
    // A chart that can zoom samples its resting window by design; zooming in reaches every point.
    if (this.#zoomSamplingHint()) return this.localize('liteChartZoomSampled');
    // Only maxRecords thins the table. Pixel sampling alone affects the plot.
    if (this.model.generatedDataIsSampled()) {
      return this.localize(this.#hasCustomDataTable() ? 'chartPlotSampled' : 'chartDataSampled');
    }
    return this.model.generatedDataIsSampled(this.model.recordSample()) ? this.localize('chartPlotSampled') : '';
  }

  #hasCustomDataTable(): boolean {
    // Keep the server fallback until slot assignments settle after hydration.
    return !this.renderSlotPresence(false) && hasSlottedChartDataTable(this);
  }

  // Keep the SVG mounted for the first fit measurement. Without ResizeObserver use fallback geometry.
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
    if (args[0] === 'missingCategories') this.model.preparedCache = undefined;
    if (args[0] !== undefined && liteLabelKeys.has(args[0])) this.model.marksMemo = this.model.listedMarksMemo = undefined;
    this.model.forcedColorsMemo = undefined;
    // Navigation reuses rows. Explicit updates must rerun formatters that capture external state.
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
    // Announce every keyboard move immediately so throttling cannot merge successive keys.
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

  /** Cap explicit pixel floors to keep stacked SVG geometry finite. */
  #effectiveMinBarHeight(): number | undefined {
    return this.minBarHeight == null
      ? undefined
      : finiteRange(this.minBarHeight, 0, 0, MAX_SCROLL_CONTENT_WIDTH);
  }

  #emitCategory({ index, label }: InteractiveMark): void {
    if (this.isConnected) this.emit('lr-category-activate', { index, label });
  }

  private emitPoint(datasetIndex: number, index: number): void {
    if (!this.isConnected) return;
    const generation = this.activationGeneration;
    const model = this.model.prepared;
    if (model && !emitPreparedSourceSelection((name, detail) => this.emit(name, detail), model, datasetIndex, index)) return;
    // A source-select listener can invalidate the mark.
    if (!this.isConnected || generation !== this.activationGeneration) return;
    const label = this.model.datumLabel(datasetIndex, index);
    const value = this.model.datasets[datasetIndex]?.data[index] ?? null;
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
    // Category order stays physical. Prepared series follow x and polar plots use logical arrows.
    const mirrored = this.effectiveDirection === 'rtl' && (this.model.polar || this.model.prepared?.kind === 'series');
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

  #resolvedValueAxisGutter(
    ticks: readonly FormattedValueAxisTick[],
    measuredWidth: number,
    tickSize: number,
    font: string,
  ): number {
    if (typeof this.valueAxisGutter === 'number') {
      return finiteRange(
        this.valueAxisGutter,
        PAD_LEFT,
        0,
        MAX_SCROLL_CONTENT_WIDTH,
      );
    }
    if (ticks.length === 0) return PAD_LEFT;
    const auto = this.valueAxisGutter === 'auto';
    if (!auto && this.valueAxisGutter !== undefined && this.valueAxisGutter !== null) return PAD_LEFT;

    let widest = 0;
    for (const tick of ticks) {
      widest = Math.max(widest, measureTickLabel(tick.label, font, tickSize, this.ownerDocument));
    }
    // Unset only grows when the 36px default would clip a label; `'auto'` adds breathing room.
    const requested = Math.ceil(widest) + VALUE_AXIS_TICK_OFFSET + (auto ? AUTO_VALUE_AXIS_SAFETY_INSET : 0);
    if (!auto && requested <= PAD_LEFT) return PAD_LEFT;
    const maximum = this.layout === 'scroll'
      ? MAX_AUTO_VALUE_AXIS_GUTTER
      : Math.max(
          PAD_LEFT,
          Math.min(
            MAX_AUTO_VALUE_AXIS_GUTTER,
            measuredWidth * MAX_AUTO_VALUE_AXIS_GUTTER_FRACTION,
          ),
        );
    return finiteRange(requested, PAD_LEFT, PAD_LEFT, maximum);
  }

  // Cap slot width to keep the category run finite.
  #fixedBarSlotWidth(n: number): number | undefined {
    const requested = typeof this.barSlotWidth === 'number'
      ? finiteNumber(this.barSlotWidth, 0)
      : 0;
    if (requested <= 0) return undefined;
    const maxSlot = n > 0 ? MAX_SCROLL_CONTENT_WIDTH / n : MAX_SCROLL_CONTENT_WIDTH;
    return finiteRange(requested, 0, 0, maxSlot);
  }

  private renderSliceLegend(marks: readonly InteractiveMark[]) {
    const series = this.model.datasets[0];
    if (!series) return nothing;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    return marks.map(({ index, label }, ordinal) => html`<button type="button" part="legend-item" @click=${() => this.focusMark(ordinal)}>
      <span part="legend-swatch" aria-hidden="true" data-encoding=${this.model.legendEncoding(index)}
        style=${styleMap({ backgroundColor: this.model.sliceColor(index, series) })}></span>
      ${normalizeLabel(label) ?? numberFormat.format(index + 1)}
    </button>`);
  }

  private renderChart(): TemplateResult {
    const { model, zoom } = this;
    const direction: ChartTextDirection = this.effectiveDirection === 'rtl' ? 'rtl' : 'ltr';
    const recordSample = model.recordSample();
    const awaitingFitMeasurement = this.awaitingFitMeasurement();
    const h = finiteRange(this.plotHeight || 200, 200, 0, MAX_SCROLL_CONTENT_WIDTH);
    const measuredWidth = finiteRange(
      this.plotWidth || 400,
      400,
      0,
      MAX_SCROLL_CONTENT_WIDTH,
    );
    const plot = model.polar
      ? { width: measuredWidth, content: awaitingFitMeasurement ? nothing : this.plot.renderPolarPlot(measuredWidth, h) }
      : renderCartesianPlot(this.plot, measuredWidth, h, awaitingFitMeasurement);
    // A blank series label never reaches the name.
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
    // The data alternative follows the window, so it says which window it lists.
    const zoomRange = model.zoomWindow();

    return html`
      <div
        part="base"
        data-legend-position=${this.withLegend
          ? chartChromeLegendPlacement(this.legendPosition)
          : nothing}
        ?data-table-toggle=${this.dataTableToggle}
        ?data-overview=${overview !== nothing}
        ?data-zoom-chrome=${(this.zoomable || this.withOverview) && model.zoomSupported}
        @keydown=${zoom.onKeyDown}
      >
        <svg
          @pointerdown=${zoomEnabled ? zoom.onPointerDown : nothing}
          @pointermove=${this.plot.comparisonBounds ? this.#comparisonPointer : zoomEnabled ? zoom.onPointerMove : nothing}
          @pointerup=${zoomEnabled ? zoom.onPointerUp : nothing}
          @pointercancel=${zoomEnabled ? zoom.onPointerCancel : nothing}
          @click=${zoomEnabled ? zoom.clickCapture : nothing}
          @dblclick=${zoomEnabled ? zoom.onDoubleClick : nothing}
          @pointerleave=${this.plot.comparisonBounds ? () => this.#showTimeReading() : nothing}
          @focusout=${this.plot.comparisonBounds ? () => this.#showTimeReading() : nothing}
          ?data-zoomable=${zoomEnabled}
          ?data-forced-colors=${model.forcedColors()}
          viewBox="0 0 ${plot.width} ${h}"
          style=${styleMap(!model.polar && this.layout === 'scroll' ? { 'inline-size': `${plot.width}px` } : {})}
          role="group"
          aria-label=${chartLabel}
          aria-describedby=${description ? this.plot.descriptionId : nothing}
          tabindex=${!awaitingFitMeasurement && marksForA11y.length ? '-1' : '0'}
        >
          ${this.plot.renderForcedColorPatterns()}
          ${plot.content}
        </svg>
        ${overview}
        ${resettable ? html`<button part="reset-zoom-button" type="button" @click=${() => this.resetZoom()}><span>${this.localize('resetZoom')}</span></button>` : nothing}
        ${this.plot.comparisonBounds && !this.withoutTooltip ? html`<output part="time-readout" aria-live="off" id=${this.plot.comparisonOutputId}></output>` : nothing}
        <lr-live-region part="live-region"></lr-live-region>
        ${description
          ? html`<p part="description" id=${this.plot.descriptionId} class="sr-only">${description}</p>`
          : nothing}
        ${this.model.pending ? html`<p part="description">${this.localize('loading')}</p>` : nothing}
        ${this.model.failed ? html`<p part="description error">${this.localize('chartPreparedUnavailable')}</p>` : nothing}
        ${inputLimit || dataTruncation ? html`<div class="notices">
          ${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}
          ${renderChartDataTruncation(dataTruncation, this.#zoomSamplingHint())}
        </div>` : nothing}
        ${renderChartDataTableToggle(this.dataTableToggle, this.dataTableVisible, this.#dataTableId,
          this.localize('chartData'), () => this.#toggleDataTable())}
        <div
          id=${this.#dataTableId}
          part="data-table"
          ?data-visually-hidden=${!this.dataTableVisible}
        >
          <slot name="data-table" @slotchange=${() => this.requestUpdate()}></slot>
          ${zoomRange && !hasCustomDataTable ? html`<p part="zoom-range" class=${this.dataTableVisible ? nothing : 'sr-only'}
            >${zoom.rangeText(zoomRange.start, zoomRange.end)}</p>` : nothing}
          ${hasCustomDataTable ? nothing : model.prepared?.kind !== 'series' &&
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
          ? html`<div part="legend" role="group" aria-label=${this.localize('chartLegend')}>
              ${model.polar ? this.renderSliceLegend(marksForA11y) : recordSample.legendIndexes.filter(i => !model.boundOnly(i)).map(
                (i) => {
                  const s = model.datasets[i]!;
                  const visible = !model.seriesVisibility().hidden.has(i);
                  return html`
                  <button type="button" part=${visible ? 'legend-item' : 'legend-item legend-item-hidden'}
                    aria-pressed=${String(visible)} @click=${() => this.toggleDataset(i)}>
                    <span
                      part="legend-swatch" aria-hidden="true"
                      data-encoding=${model.legendEncoding(i)}
                      style=${styleMap({ backgroundColor: model.colorFor(i, s) })}
                    ></span>
                    ${normalizeLabel(s.label) ?? this.localize('chartSeriesLabel')}${this.formatter || this.legendText
                      ? html`<span part="legend-text">${isolateHtml(callerFormatterText(this.formatter, {
                          // Total the full series so resizing cannot change the result.
                          value: s.data.reduce<number>(
                            (sum, value) => typeof value === 'number' && Number.isFinite(value)
                              ? finiteAdd(sum, value)
                              : sum,
                            0,
                          ),
                          surface: 'legend',
                          datasetIndex: i,
                          seriesLabel: s.label,
                          axis: 'y',
                        }) ?? callerFormatterText(this.legendText, s.label, i), direction)}</span>`
                      : nothing}
                  </button>
                `;
                },
              )}
            </div>`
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