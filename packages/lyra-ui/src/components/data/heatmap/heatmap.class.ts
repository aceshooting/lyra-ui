import { matrixRectangle } from './heatmap-matrix-source.js';
import type { HeatmapMatrixSourceController, HeatmapSourceHost, HeatmapSourceMessages } from './heatmap-source-view.js';
import type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile } from './heatmap-matrix-source.js';
export type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile, LyraHeatmapMatrixRangeSelectDetail } from './heatmap-matrix-source.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, isServer, nothing, type PropertyDeclaration, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { finiteCount, finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { OwnedIntersectionObserver, OwnedResizeObserver, readIntersecting, watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { styles } from './heatmap.styles.js';
export { hexToRgb, resolveRgb } from './heatmap-colors.js';
import { DEFAULT_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_HEATMAP_DECORATIONS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
export { MAX_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_HEATMAP_DECORATIONS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
import { parseIsoDate } from './calendar-grid.js';
import { heatmapCsv } from './heatmap-export.js';
import { renderHeatmapAxisTargets, type AxisSelectionCounts, type AxisTargetTemplates } from './heatmap-axis-targets.js';
import { renderHeatmapLegendScale } from './heatmap-legend.js';
import { heatmapTooltipAnchor } from './heatmap-scrollport.js';
import { calendarCellRect } from './heatmap-grid-navigation.js';
import {
  getDateTimeFormat,
} from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { resolveCsvTextOptions, type LyraCsvTextOptions, type LyraResolvedCsvTextOptions } from '../../../internal/csv.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  labelExtentConverter,
  STICKY_LABELS,
  LEGEND_PLACEMENT,
  AXIS_SELECTION,
  CAL_CELL,
  DEFAULT_MATRIX_CELL_SIZE,
  MAX_MATRIX_ROW_HEIGHT,
  FIT_MIN_CELL,
  optionalCellSizeConverter,
  DEFAULT_MATRIX_DATA,
  normalizeCellSizeClamp,
  bucketCountConverter,
  type CalendarSpacingProperty,
  CALENDAR_SPACING_PROPERTIES,
} from './heatmap-config.js';
import { legendStopsChanged } from './heatmap-model.js';
import type { LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, OwnedAnimationFrame, HeatmapScale, HeatmapData, MatrixCellPos, CalendarCellPos, CellPos, HeatmapAnnotation, HeatmapLegendStop, HeatmapSelectedCell, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapCalendarGeometry, LyraHeatmapEventMap, LyraHeatmapExportFormat } from './heatmap-model.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { cellKey, cellIdentity, samePos, HeatmapCells } from './heatmap-cells.js';
import { HeatmapLayout } from './heatmap-layout.js';
import { HeatmapPainter } from './heatmap-painter.js';
import { HeatmapSelection } from './heatmap-selection.js';
import { HeatmapFocus } from './heatmap-focus.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_heatmapCalendarCellLabel, LYRA_DEFAULT_heatmapCalendarLabel, LYRA_DEFAULT_heatmapDecorationLimit, LYRA_DEFAULT_heatmapDefaultColLabel, LYRA_DEFAULT_heatmapDefaultRowLabel, LYRA_DEFAULT_heatmapInputLimit, LYRA_DEFAULT_heatmapMatrixCellLabel, LYRA_DEFAULT_heatmapMatrixLabel, LYRA_DEFAULT_heatmapNoDataValue, LYRA_DEFAULT_heatmapProjectionLimit, LYRA_DEFAULT_heatmapSelectedCellLabel, LYRA_DEFAULT_heatmapSelectedCount, LYRA_DEFAULT_heatmapSourceError, LYRA_DEFAULT_heatmapSourceExactWindow, LYRA_DEFAULT_heatmapSourceKeyboardHelp, LYRA_DEFAULT_heatmapSourceMax, LYRA_DEFAULT_heatmapSourceMean, LYRA_DEFAULT_heatmapSourceMin, LYRA_DEFAULT_heatmapSourceRangeLabel, LYRA_DEFAULT_heatmapSourceSummary, LYRA_DEFAULT_heatmapValueLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_sentencePair } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
export type { CalendarCellPos, HeatmapAnnotation, HeatmapCalendarData, HeatmapData, HeatmapLegendStop, HeatmapMatrixData, HeatmapMode, HeatmapScale, HeatmapSelectedCell, HeatmapSelectionChangeDetail, HeatmapSelectionSource, LyraHeatmapCalendarGeometry, LyraHeatmapCellClickDetail, LyraHeatmapEventMap, LyraHeatmapExportFormat, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, MatrixCellPos } from './heatmap-model.js';

/** Transient pointer/keyboard state that neither re-renders the accessible cell overlay nor
 *  rebuilds the host summary semantics. Axis-label focus only moves the axis buttons' tab stop. */
const OVERLAY_STATE_KEYS: ReadonlySet<string> = new Set(['hoverCell', 'focusedCell', 'liveText', 'axisFocus', 'tooltipSize']);

/**
 * `<lr-heatmap>` — a Canvas heatmap with a DPR-aware, resize-aware redraw
 * loop. Its discriminated `data` property selects one of two projections:
 *
 * - `{ kind: "matrix", rowLabels, colLabels, values }` (default): a labeled matrix. `-1`
 *   (or any non-finite value) is treated as "no data". `scale="sqrt"`
 *   compresses the ramp via `sqrtStep()` so one heavy cell doesn't wash out
 *   the rest; the default `"linear"` scale maps linearly instead.
 * - `{ kind: "calendar", days, firstDayOfWeek?, columnX?, rowY?, ... }`: a GitHub-style
 *   weekday x week grid. `scale` governs its
 *   bucketing too: the default `"linear"` buckets by `quartileBucket()`
 *   ; `"sqrt"` instead compresses via
 *   the same `sqrtStep()` magnitude compression matrix mode uses, so one
 *   heavy day doesn't wash out the rest. As in matrix mode, a cell whose
 *   `value` is negative or non-finite is treated as "no data" rather than
 *   being bucketed — as is a grid position with no matching entry in `days`
 *   at all (a gap in a sparse calendar).
 *
 * `fitToWidth` divides the host's measured width across the grid in either
 * mode; `maxCellSize`/`minCellSize` bound the result, so a sparse grid in a
 * wide pane cannot inflate into a few giant blocks and a year calendar in a
 * narrow one cannot collapse into hairlines. Both are ignored while
 * `fitToWidth` is unset (an explicit `cellSize` is an exact request), and the
 * canvas is sized from the *clamped* size — a capped grid leaves the host's
 * remaining width unfilled rather than stretching to it. Matrix-only `rowHeight` independently
 * sets vertical row pitch, including the trailing separator, while columns retain the fit-derived
 * size. Unset preserves square geometry; calendar mode ignores it.
 *
 * The sequential color ramp's endpoints are read from the
 * `--lr-heatmap-scale-lo`/`-hi` custom properties (declared in
 * `heatmap.styles.ts`) so hosts can retheme it — canvas can't consume
 * `var()` directly, so they're resolved once per draw via
 * `getComputedStyle`, then normalized to RGB by `resolveRgb()` (any valid
 * CSS color syntax, not just hex — see its doc comment). Invalid authored colors keep the
 * default ramp endpoint and issue a deduplicated diagnostic only in development.
 *
 * Every cell is independently addressable: a `pointermove` hit test over the
 * canvas shows `[part="tooltip"]` with that cell's label + value (hidden on
 * `pointerleave`); the canvas is a named `role="application"`, `tabindex="0"` control with
 * arrow-key roving focus (Home/End jump to the first/last interactive cell of the focused row,
 * Ctrl/Meta+Home/End to the first/last of the grid; a stroked ring redrawn over the focused cell
 * on every draw, plus a shared light-DOM polite status announcement — avoids a
 * DOM-node-per-cell overlay, which would be hundreds of nodes for a year
 * calendar); and a click, or Enter/Space on the focused cell, fires
 * `lr-cell-activate`. `annotations` additionally strokes a ring around
 * specific cells (e.g. to call out an anomaly), each one optionally
 * surfaced in the legend too via `[part="legend-annotation"]`. Focus-only updates restore
 * intersected neighboring fills and overlays without redrawing the entire canvas.
 *
 * Both grid modes deliberately retain physical LTR geometry under `dir="rtl"`:
 * matrix column 0 and calendar week 0 remain at the physical left. ArrowLeft
 * and ArrowRight therefore retain their physical previous/next movement rather
 * than swapping under RTL, matching the grid the user sees.
 *
 * In calendar mode every cell position handed to `cellText`, `cellColor` and
 * `cellInteractive` is a `CalendarCellPos` carrying the resolved ISO
 * `yyyy-mm-dd` `date` alongside `week`/`weekday` — including for a grid
 * position with no entry in `days` at all — so a callback can key off the
 * date without re-deriving the grid's own anchor arithmetic.
 *
 * `legendStops` swaps the legend's two-endpoint gradient bar for a discrete
 * key of swatches, so a consumer whose `cellColor` callback paints an
 * entirely different domain than the `--lr-heatmap-scale-lo`/`-hi` ramp can
 * keep the built-in legend (labels, number formatting, annotation entries)
 * instead of hiding `[part="legend"]` and hand-rolling swatches. It is
 * presentation only — it never feeds back into the cell colors.
 *
 * Set `accessibleCells` when cells need persistent DOM semantics for
 * assistive technology. The opt-in semantic grid virtualizes native buttons to a bounded
 * window while retaining full row/column counts, complete arrow navigation,
 * localized `aria-label`, and explicit `aria-selected` state
 * derived from the controlled `selectedCell` property; the canvas remains the
 * visual rendering surface underneath. When grid data refreshes while one of those buttons owns
 * focus, its semantic matrix coordinate or calendar date remains the sole roving stop; removal
 * clamps to the nearest survivor, or to the stable heatmap base when no interactive cells remain.
 *
 * `stickyLabels` freezes a matrix label band against the grid's own scrolling — `'rows'` pins the
 * row-label gutter through horizontal scrolling, `'cols'` pins the column-label band through
 * vertical scrolling, `'both'` pins both. The frozen band is repainted into its own layer from the
 * same `matrixGeometry` the cells were painted with in the same pass, so it tracks a
 * `row-label-width`/`col-label-height` `"auto"` re-resolution instead of hardcoding it. The default
 * `'none'` keeps the labels in the cell canvas.
 *
 * Everything positioned in canvas coordinates moves into that scrollport with the cells. The hover
 * tooltip renders inside it, so it stays on the cell it describes through a scroll instead of
 * drifting by the scroll offset; since `overflow: auto` there clips whatever leaves the
 * scrollport, it is also kept inside the visible window — clamped along the inline axis, and
 * flipped to below its cell when a frozen band leaves no room above. Arrow-key navigation scrolls
 * the focused cell into that window, clear of the frozen bands: the canvas is the roving tab stop,
 * its focus ring is painted into the bitmap, and it calls `preventDefault()` on the arrows, so
 * without that scroll a keyboard user has no way at all to bring the focused cell back into view.
 *
 * Calendar `data.columnX` overrides the x-origin computed for each
 * week column — drawing, hit-testing, the focus ring, and month-label
 * positioning all consult it consistently, so a consumer can pixel-align a
 * calendar's week columns with a sibling chart's coordinate system. Unset
 * (the default) keeps the original evenly-spaced formula. `data.rowY` is its
 * calendar-mode vertical analogue — overrides the y-origin computed for each
 * weekday row, consulted consistently by drawing, hit-testing, and the focus
 * ring via the private `rowYFor()` helper (mirroring `columnXFor()` exactly).
 *
 * `data.firstDayOfWeek` (calendar only, default `0`/Sunday)
 * anchors the calendar grid at a different weekday — `0`-`6`, same
 * numbering as `CalendarCellPos.weekday` (`0` Sunday .. `6` Saturday) —
 * threaded into `buildCalendarGrid()`.
 * `data.weekdayLabelWidth` controls that mode's weekday-axis gutter independently of the matrix
 * `rowLabelWidth`: a CSS-pixel number pins it, while `'auto'` measures localized or overridden
 * weekday labels. Labels that still exceed the resolved gutter are ellipsized rather than clipped.
 *
 * `cellGapX`, `cellGapY` and `cellRadius` shape calendar cells too, but only once explicitly set
 * (property or attribute): a GitHub-style contribution graph with rounded, visibly spaced cells
 * stays in calendar mode, keeping week columns, weekday and month labels, date selection,
 * `lr-cell-activate` and `cellText`. With none of them set, calendar geometry is unchanged. The
 * read-only `calendarGeometry` snapshot reports the painted calendar layout, mirroring
 * `matrixGeometry`.
 *
 * `cellSize`/`fitToWidth` (previously matrix-mode only) also drive calendar
 * mode's per-cell size: unset, calendar mode keeps its 11px cell size; explicitly set, the same fixed size (or, with
 * `fitToWidth`, the same host-width-derived size matrix mode already
 * supports) governs calendar mode's grid too.
 *
 * Full canvas redraws are suspended while the host is outside the viewport. Data, locale, theme,
 * resize, and DPR invalidations remain pending and coalesce into one redraw when the heatmap
 * intersects again; environments without `IntersectionObserver` retain eager drawing. A grid
 * whose backing store would exceed the engine's canvas limits (16,384 px per side, 16,777,216
 * pixels) is painted at a lower resolution instead of blank, and `exportData('png')` follows it.
 * Matrix work defaults to 10,000 cells and `max-cells` can raise it to 100,000; calendar input/span and decoration collections
 * keep their existing default envelopes. A localized `[part="projection-limit"]` disclosure is
 * attached whenever canonicalization truncates caller input.
 * Matrix and calendar collections are descriptor-safe projected into bounded render snapshots.
 * Decorations retain at most 10,000 input entries and 50,000 cloned values, then display at most
 * 256 entries; shared admission loss has its own input-limit notice.
 * Create and reassign a new record or array after changing `data`, `annotations`, `legendStops`,
 * or `colorSteps`.
 *
 * @customElement lr-heatmap
 * @event lr-cell-activate - Fired on click, or Enter/Space on the
 * focused/hovered cell. `detail: { row, col, value }` in matrix mode,
 * `detail: { date, value }` in calendar mode. `cellText` overrides the
 * localized matrix row/column/value or calendar date/value template used for both the hover
 * tooltip and the keyboard live-region announcement. Use the callback for application-specific
 * wording that is not represented by the locale catalog.
 * `cellColor` overrides a cell's ramp-computed color entirely for an exact value.
 * @event lr-matrix-geometry-change - Fired after a matrix-mode draw pass whose resolved
 * `matrixGeometry` (`padLeft`/`padTop`/`cellSize`/optional `rowHeight`) differs from the previous draw -- e.g. after
 * `row-label-width="auto"`/`col-label-height="auto"` resolves against new label content or a
 * resize. `detail` is the same object `matrixGeometry` returns. Never fired in calendar mode.
 * @event lr-calendar-geometry-change - Fired after a calendar-mode draw pass whose resolved
 * `calendarGeometry` (`padLeft`/`padTop`/`cellSize`/`cellGapX`/`cellGapY`/`cellRadius`/`weekCount`)
 * differs from the previous draw -- e.g. after `cellGapX`/`cellGapY`/`cellRadius` changes or a
 * `fitToWidth` resize. `detail` is the same object `calendarGeometry` returns, mirroring
 * `lr-matrix-geometry-change`. Never fired in matrix mode.
 * @event lr-selection-change - Non-cancelable controlled multiple-selection proposal with frozen
 * `HeatmapSelectionChangeDetail { selectedCells, source }`. Click/Enter/Space toggles, Shift+arrows
 * (or Shift+Home/End) extends a rectangle, Shift+Space toggles a row and Ctrl/Meta+Space toggles a column. Pointer drag
 * paints or erases with a transient preview and emits once on release; cancellation discards it.
 * Assign the proposed array to `selectedCells` to accept. Programmatic assignments are silent.
 * @slot legend - Custom legend content rendered inside the built-in legend row. Nothing is
 *   rendered, and the slot itself is absent, while `withoutLegend` is set.
 * @csspart base - The heatmap wrapper.
 * @csspart canvas - The heatmap canvas.
 * @csspart grid - Scrollport for a matrix with interactive or frozen axis labels, fill, or fitBlock.
 * @csspart row-labels - The frozen row-label gutter, rendered while `stickyLabels` is `rows` or `both`.
 * @csspart col-labels - The frozen column-label band, rendered while `stickyLabels` is `cols` or `both`.
 * @csspart cells - The opt-in per-cell accessibility overlay.
 * @csspart row-label - A row-label toggle button laid over the painted label while `axisSelection`
 *   is `rows` or `both` in `multiple` matrix mode; also `row-label-pressed` while the whole row is selected.
 * @csspart row-label-pressed - Carried alongside `row-label` while every interactive cell in that row is selected.
 * @csspart col-label - A column-label toggle button laid over the painted label while
 *   `axisSelection` is `cols` or `both`; also `col-label-pressed` while the whole column is selected.
 * @csspart col-label-pressed - Carried alongside `col-label` while every interactive cell in that column is selected.
 * @cssprop [--lr-heatmap-axis-hover-bg=color-mix(in srgb, var(--lr-color-brand) 12%, transparent)] - Hover fill of an `axisSelection` label button.
 * @cssprop [--lr-heatmap-axis-pressed-color=var(--lr-color-brand)] - Edge marking a fully selected row or column label.
 * @csspart cell - An opt-in native button for one matrix or calendar cell.
 * @csspart tooltip - The hover tooltip, positioned over the hovered cell. It renders inside
 *   `[part="grid"]` while `stickyLabels` freezes an axis (so it scrolls with the cells) and as a
 *   `[part="base"]` child otherwise.
 * @csspart live-region - An aria-hidden shadow mirror of the keyboard announcement; the actual
 *   announcement uses the shared light-DOM polite sink.
 * @csspart projection-limit - Localized assistive disclosure for bounded projections.
 * @csspart description - The screen-reader-only chart description: `description`, or the generated
 *   summary while `label` names the chart. Absent when neither applies.
 * @csspart legend - The color legend. The whole row, its slot included, is absent from the DOM
 *   while `withoutLegend` is set.
 * @csspart legend-lo - The low legend endpoint (omitted when `legendStops` is supplied).
 * @csspart legend-hi - The high legend endpoint (omitted when `legendStops` is supplied).
 * @csspart legend-stop - One discrete `legendStops` entry — swatch plus label.
 * @csspart legend-swatch - The color swatch of one `legendStops` entry. Not rendered at all for a caption-only stop (one with no `color`).
 * @csspart legend-stop-label - The text of one `legendStops` entry.
 * @csspart legend-value-label - The trailing `valueLabel` caption that closes the legend row, in both the gradient and the `legendStops` branch.
 * @csspart legend-annotation - An annotation label.
 * @cssprop [--lr-heatmap-scale-lo=var(--lr-color-brand-quiet)] - Low endpoint of the sequential color ramp.
 * @cssprop [--lr-heatmap-scale-hi=var(--lr-color-brand)] - High endpoint of the sequential color ramp.
 * @cssprop [--lr-heatmap-no-data-fill=var(--lr-color-no-data)] - Fill for cells with no value.
 * @cssprop [--lr-heatmap-label-font] - Font for axis/legend labels drawn on the canvas.
 * @cssprop [--lr-heatmap-tooltip-bg=var(--lr-color-surface)] - Hover tooltip background.
 * @cssprop [--lr-heatmap-tooltip-color=var(--lr-color-text)] - Hover tooltip text color.
 * @cssprop [--lr-heatmap-focus-ring-color=var(--lr-focus-ring-color)] - Focus ring around a focused cell.
 * @cssprop [--lr-heatmap-hover-ring-color=var(--lr-heatmap-focus-ring-color)] - Pointer hover outline on the canvas and accessible cells; independent of keyboard focus and pressed outlines.
 * @cssprop [--lr-heatmap-annotation-color=var(--lr-color-danger)] - Border color for an annotated cell.
 * @cssprop [--lr-heatmap-selected-color=var(--lr-color-success)] - Border color for the selected cell.
 * @cssprop [--lr-heatmap-sticky-label-bg=var(--lr-color-surface)] - Backdrop painted under a frozen `stickyLabels` band. Must be opaque: it covers the same labels the scrolling canvas painted underneath it.
 * @cssprop [--lr-heatmap-grid-max-block-size=none] - Block-size ceiling of the `stickyLabels` scrollport. A frozen column band only stays behind once the grid actually scrolls vertically. A percentage only resolves against a definite block size; set `fill` to let the grid take what its parent leaves.
 * @cssprop [--lr-heatmap-legend-font-size=var(--lr-font-size-xs)] - Legend text size.
 * @cssprop [--lr-heatmap-legend-color=var(--lr-color-text-quiet)] - Legend text color.
 * @cssprop [--lr-heatmap-legend-font-family=inherit] - Legend font family.
 * @cssprop [--lr-heatmap-legend-divider=none] - Border shorthand of a divider on the legend edge
 *   facing the grid: its block start under the default bottom placement, its block end under
 *   `legendPlacement = 'top'`. Pair it with `--lr-heatmap-legend-padding` for room beside the line.
 * @cssprop [--lr-heatmap-legend-gap=var(--lr-space-xs)] - Gap between legend entries.
 * @cssprop [--lr-heatmap-legend-padding=0] - Padding of the legend row.
 * @cssprop [--lr-heatmap-legend-bg=transparent] - Background of the legend row.
 * @cssprop [--lr-heatmap-legend-radius=0] - Corner radius of the legend row.
 * @cssprop [--lr-heatmap-legend-swatch-size=var(--lr-size-0-6rem)] - Size of a `legendStops` swatch and an annotation ring.
 * @cssprop [--lr-heatmap-legend-swatch-radius=var(--lr-radius-xs)] - Corner radius of a `legendStops` swatch.
 * @cssprop [--lr-heatmap-grid-justify=start] - Inline alignment of the whole surface (cell grid,
 *   its axis labels and overlays) inside the host: `start`, `center` or `end`, logical so it
 *   follows the writing direction. It only shows once the surface is narrower than the host, for
 *   example when `fitToWidth` is capped by `maxCellSize`. The legend stays within the surface's
 *   width and keeps its own `--lr-heatmap-legend-justify`. Unset, the surface sits at the start.
 * @cssprop [--lr-heatmap-legend-justify=normal] - `justify-content` of the legend row, for example
 *   `center` or `flex-end`.
 * @cssprop [--lr-heatmap-legend-offset=var(--lr-space-xs)] - Distance between the grid and the
 *   legend, on whichever edge `legend-placement` puts it.
 * @cssprop [--lr-heatmap-legend-ramp-inline-size=var(--lr-size-6rem)] - Length of the continuous legend ramp.
 * @cssprop [--lr-heatmap-legend-ramp-block-size=var(--lr-size-0-5rem)] - Thickness of the continuous legend ramp.
 * @cssprop [--lr-heatmap-legend-ramp-radius=var(--lr-size-2px)] - Corner radius of the continuous legend ramp.
 * @cssprop [--lr-heatmap-color-steps-gradient=linear-gradient(to right, var(--lr-heatmap-scale-lo), var(--lr-heatmap-scale-hi))] - Gradient painted on the continuous legend bar. Set on the host by the component itself while `colorSteps` is supplied AND the legend is rendered, and removed again when either stops being true -- `withoutLegend` takes the whole legend row out of the DOM, and the legend bar is this property's only reader; the fallback is the two-endpoint scale ramp.
 * Matrix sources own aggregation and storage. Tiles partition a half-open viewport; source
 * geometry is proportional and matrixGeometry is undefined. Exact keyboard activation uses
 * absolute coordinates and maps missing null values to NaN. Aggregate pointer activation and
 * Shift+Enter emit lr-matrix-range-select without expanding selectedCells. Source CSV exports
 * only the complete current tile snapshot, with half-open coordinates and the chosen reducer.
 * Accessible source mode exposes a bounded 20 by 20 exact window below the overview. Revealing
 * an outside cell silently pans an explicit viewport; null continues to show the whole matrix.
 * Invalid new rectangles fail visibly; an unchanged accepted rectangle clamps on source shrink.
 * Source query and exact requests are bounded independently; ignored cancellation cannot create
 * additional physical requests. Providers must supply an index rather than scan raw data per query.
 * @event lr-matrix-range-select - A source aggregate range was activated; detail contains its revision, bounds and statistics.
 * @csspart source-status - Loading status for a source request.
 * @csspart source-error - Localized source failure.
 * @csspart source-summary - Complete source and displayed viewport summary.
 * @csspart source-exact-window - Bounded exact source grid below the overview.
 * @status stable
 * @since 4.0.0
 */
export class LyraHeatmap extends LyraElement<LyraHeatmapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    heatmapCalendarCellLabel: LYRA_DEFAULT_heatmapCalendarCellLabel,
    heatmapCalendarLabel: LYRA_DEFAULT_heatmapCalendarLabel,
    heatmapDecorationLimit: LYRA_DEFAULT_heatmapDecorationLimit,
    heatmapDefaultColLabel: LYRA_DEFAULT_heatmapDefaultColLabel,
    heatmapDefaultRowLabel: LYRA_DEFAULT_heatmapDefaultRowLabel,
    heatmapInputLimit: LYRA_DEFAULT_heatmapInputLimit,
    heatmapMatrixCellLabel: LYRA_DEFAULT_heatmapMatrixCellLabel,
    heatmapMatrixLabel: LYRA_DEFAULT_heatmapMatrixLabel,
    heatmapNoDataValue: LYRA_DEFAULT_heatmapNoDataValue,
    heatmapProjectionLimit: LYRA_DEFAULT_heatmapProjectionLimit,
    heatmapSelectedCellLabel: LYRA_DEFAULT_heatmapSelectedCellLabel,
    heatmapSelectedCount: LYRA_DEFAULT_heatmapSelectedCount,
    heatmapSourceError: LYRA_DEFAULT_heatmapSourceError,
    heatmapSourceExactWindow: LYRA_DEFAULT_heatmapSourceExactWindow,
    heatmapSourceKeyboardHelp: LYRA_DEFAULT_heatmapSourceKeyboardHelp,
    heatmapSourceMax: LYRA_DEFAULT_heatmapSourceMax,
    heatmapSourceMean: LYRA_DEFAULT_heatmapSourceMean,
    heatmapSourceMin: LYRA_DEFAULT_heatmapSourceMin,
    heatmapSourceRangeLabel: LYRA_DEFAULT_heatmapSourceRangeLabel,
    heatmapSourceSummary: LYRA_DEFAULT_heatmapSourceSummary,
    heatmapValueLabel: LYRA_DEFAULT_heatmapValueLabel,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    sentencePair: LYRA_DEFAULT_sentencePair,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Provider-owned immutable full matrix; takes precedence over legacy matrix arrays. */
  @property({ attribute: false, noAccessor: true })
  get matrixSource(): LyraHeatmapMatrixSource | null { return this.sourceInput; }
  set matrixSource(value: LyraHeatmapMatrixSource | null) {
    const old = this.sourceInput; this.sourceInput = value;
    this.sourceBindingGeneration++;
    this.sourceModuleFailed = false;
    if (value === null) this.matrixController?.detach(); else this.matrixController?.invalidate();
    this.sourceNeedsConfigure = true;
    this.requestUpdate('matrixSource', old, { hasChanged: () => true });
  }
  private sourceBindingGeneration = 0;
  private sourceInput: LyraHeatmapMatrixSource | null = null;
  /** Half-open source rectangle. Null displays the complete matrix. */
  @property({ attribute: false, noAccessor: true })
  get matrixViewport(): LyraHeatmapMatrixViewport | null { return this.sourceViewportInput; }
  set matrixViewport(value: LyraHeatmapMatrixViewport | null) {
    const old = this.sourceViewportInput;
    this.sourceViewportInvalid = false;
    try { this.sourceViewportInput = value === null ? null : matrixRectangle(value); }
    catch { this.sourceViewportInvalid = true; this.sourceViewportInput = null; }
    this.sourceViewportExplicit = true; this.sourceNeedsConfigure = true;
    const next = this.sourceViewportInput;
    const unchanged = !this.sourceViewportInvalid && (old === next || old !== null && next !== null && old.rowStart === next.rowStart && old.rowEnd === next.rowEnd && old.columnStart === next.columnStart && old.columnEnd === next.columnEnd);
    if (!unchanged) this.matrixController?.invalidate();
    this.requestUpdate('matrixViewport', old, { hasChanged: () => true });
  }
  private sourceViewportInput: LyraHeatmapMatrixViewport | null = null;
  private sourceViewportInvalid = false;
  /** Reducer used only for aggregate tile colors; exact events never contain tile means. */
  @property({ attribute: 'matrix-reducer' }) matrixReducer: LyraHeatmapMatrixReducer = 'mean';
  private sourceNeedsConfigure = true;
  /** @internal Shared with the matrix-source view. */
  sourceViewportExplicit = false;
  /** @internal */ sourceRevealIntent = 0;
  /** @internal Shared with the matrix-source view. */
  sourceNavigationIntent = 0;
  /** @internal Shared with the matrix-source view. */
  @state() sourceResult = 0;
  /** @internal Shared with the matrix-source view. */
  @state() sourceTooltip: { tile: LyraHeatmapTile; x: number; y: number } | null = null;
  /** @internal Shared with the matrix-source functions. */
  matrixController?: HeatmapMatrixSourceController;
  /** @internal */ sourceFocusVersion = 0;
  /** @internal */ sourceRestoringFocus = false;
  /** @internal */ sourceHasSucceeded = false;
  /** @internal */ sourceFailureAnnounced = false;
  /** @internal */ sourceSelectedKeys = new Set<string>();
  /** @internal */ sourceSelectionKey = '';
  /** @internal */ sourceSelectedCellsInput: unknown;
  /** @internal */ sourceSelectedCellsEpoch = -1;
  /** @internal */ sourceWidth = 0;

  private sourceView?: typeof import('./heatmap-source-view.js');
  private sourceModuleFailed = false;

  protected override scheduleUpdate(): void | Promise<unknown> {
    if (this.matrixSource && !this.matrixController && this.isConnected) {
      return this.loadMatrixSourceAndScheduleUpdate();
    }
    return super.scheduleUpdate();
  }

  // @renderController HeatmapMatrixSourceController
  private loadSourceView(): Promise<typeof import('./heatmap-source-view.js')> {
    return import('./heatmap-source-view.js');
  }

  private createMatrixController(
    Controller: typeof HeatmapMatrixSourceController,
  ): HeatmapMatrixSourceController {
    return new Controller(
      this,
      () => { this.sourceResult++; },
      () => this.effectiveLocale,
    );
  }

  private loadMatrixSourceAndScheduleUpdate(): Promise<unknown> {
    this.sourceModuleFailed = false;
    return this.loadSourceView().then(
      ({ HeatmapMatrixSourceController, ...rest }) => {
        this.sourceView = { HeatmapMatrixSourceController, ...rest };
        if (this.isConnected && this.matrixSource && !this.matrixController) {
          this.matrixController = this.createMatrixController(HeatmapMatrixSourceController);
        }
        return super.scheduleUpdate();
      },
      () => {
        if (this.isConnected && this.matrixSource) {
          this.sourceModuleFailed = true;
        }
        return super.scheduleUpdate();
      },
    );
  }

  /** Focus an exact source coordinate without selecting it. Pans an explicit viewport when needed. */
  async revealSourceCell(row: number, col: number): Promise<boolean> {
    if (!this.matrixSource || !this.isConnected) return false;
    if (!this.sourceView) {
      const source = this.matrixSource;
      const generation = this.sourceBindingGeneration;
      const owner = this.ownerDocument;
      const intent = ++this.sourceRevealIntent;
      await this.updateComplete;
      if (
        !this.sourceView ||
        !this.isConnected ||
        this.ownerDocument !== owner ||
        this.matrixSource !== source ||
        this.sourceBindingGeneration !== generation ||
        this.sourceRevealIntent !== intent
      ) {
        return false;
      }
    }
    return this.sourceView.revealSource(this as unknown as HeatmapSourceHost, row, col);
  }

  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze(['lr-selection-change']);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'data',
    'annotations',
    'legendStops',
    'colorSteps',
    'selectedCells',
  ]);
  /** `data` is a single opaque record (row/col labels plus a `values` matrix), not an item
   *  sequence -- and a legitimately large matrix (tens of thousands of cells) can exceed the
   *  generic snapshot machinery's node budget, which would otherwise silently replace the whole
   *  object with an empty one. `rebuildCanonicalMatrixData()` already does this component's own
   *  bounding (`MAX_HEATMAP_CELLS`) against the live object, so opting out of the generic
   *  snapshot/freeze here loses no safety. */
  protected static override readonly identityCollectionObjectProperties =
    Object.freeze(['data']);

  static override styles = [LyraElement.styles, styles, srOnly];

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role'])];
  }

  /** All mode-specific input. Reassign this property after changing caller-owned collections. */
  @property({ attribute: false }) data: HeatmapData = DEFAULT_MATRIX_DATA;

  /** Maximum admitted cells, default 10,000 and bounded to 1–100,000. Calendar input and its
   *  530-week default span scale with this budget. Accessible DOM cells remain windowed at 400. */
  @property({ converter: blankNumberConverter(10000), attribute: 'max-cells' }) maxCells = 10000;


  private readonly cells = new HeatmapCells(this);
  private readonly layout: HeatmapLayout;
  private readonly selection: HeatmapSelection;
  private readonly navigation: HeatmapFocus;
  private readonly painter: HeatmapPainter;

  private get cellBudget(): number { return Math.max(1, Math.min(100_000, finiteCount(this.maxCells, MAX_HEATMAP_CELLS))); }

  /**
   * Width, in CSS px, of the matrix row-label gutter, or `'auto'` to measure the widest label and
   * size the gutter to fit (never below the built-in 60px, never above 40% of the host's width, so
   * one long label cannot squeeze out the cells it exists to describe).
   *
   * Unset keeps the built-in 60px. That default is deliberate: auto-sizing every existing heatmap
   * would silently reflow charts whose labels already fit, which is a bigger change than the
   * clipping it fixes. Opt in per chart, or pin an exact figure.
   *
   * Independently of this, a row label too wide for the resolved gutter is now truncated with an
   * ellipsis instead of being clipped mid-glyph by whatever is painted beside it -- clipping read
   * as a rendering fault, truncation reads as "there is more here". `cellText` still carries the
   * full label to the tooltip and the keyboard announcement either way.
   *
   * Calendar mode is unaffected; use `data.weekdayLabelWidth` for its weekday gutter.
   */
  @property({ converter: labelExtentConverter, attribute: 'row-label-width', reflect: true })
  rowLabelWidth?: number | 'auto';

  /**
   * Height, in CSS px, of the matrix column-label band, or `"auto"` to measure the labels and size
   * the band to fit them (never below the built-in 20px, and bounded above by a sanity ceiling so a
   * pathological label cannot produce an absurd canvas). Under a non-zero
   * `colLabelRotation` the measurement projects each label's width through the rotation, which is
   * what makes a rotated axis usable without hand-tuning a magic number.
   *
   * Unset keeps the built-in 20px, for the same reason `rowLabelWidth` does: auto-sizing every
   * existing heatmap would silently reflow charts whose labels already fit.
   */
  // Deliberately NOT reflected, unlike `rowLabelWidth`. Reflection is observable (it writes the
  // attribute back to the DOM and can match a consumer's `[col-label-height]` selector), and this
  // property did not reflect before, so adding it would be a breaking change for a feature that
  // does not need it.
  @property({ converter: labelExtentConverter, attribute: 'col-label-height' })
  colLabelHeight?: number | 'auto';

  /**
   * Rotation, in degrees, applied to matrix column labels. Unset (or `0`) paints them horizontally. A horizontal label is truncated with an ellipsis to its own column (to its
   * `colLabelInterval` columns, at most to the canvas edge), so in a dense matrix labels shorten or
   * drop rather than overprint their neighbours; `45` or `90` is the standard remedy.
   *
   * Each label is rotated about an anchor at its own column's centre, with the label's *end* at the
   * anchor, so it leans up and back over the columns to its left and the last column's label cannot
   * overflow the canvas. Values outside `[0, 90]` clamp into it and non-finite values normalize to
   * `0`; a rotation is not a coordinate a caller can usefully be surprised by.
   *
   * Pair with `colLabelHeight="auto"` to have the band size itself to the rotated extent.
   *
   * Not mirrored under `dir="rtl"`: both grid modes deliberately retain physical LTR geometry (see
   * the class doc), and leaning one axis' labels the other way while the grid itself stays physical
   * would be incoherent.
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'col-label-rotation' }) colLabelRotation?: number;

  private _stickyLabels: LyraHeatmapStickyLabels = 'none';

  /**
   * Freezes a matrix label band against the grid's own scrolling, instead of leaving it baked into
   * the scrolling bitmap. `'rows'` pins the row-label gutter so it survives horizontal scrolling,
   * `'cols'` pins the column-label band so it survives vertical scrolling, `'both'` pins both, and
   * the default `'none'` keeps both label bands in the scrolling bitmap.
   *
   * Labels and cells share one bitmap, so a band cannot be `position: sticky` on its own; a tall
   * matrix therefore scrolled its column header away and left the columns unidentifiable. Setting
   * this repaints the requested band into its own layer, in the same draw pass and from the same
   * resolved `matrixGeometry` the cells were painted with, so the two cannot drift under scroll, a
   * resize, a DPR change, or a `rowLabelWidth`/`colLabelHeight` `"auto"` re-resolution. That last
   * one is the point: a hand-rolled light-DOM mirror had to hardcode the gutter width, which made
   * it mutually exclusive with `row-label-width="auto"`.
   *
   * Freezing needs something to scroll, so the frozen modes wrap the grid in a `[part="grid"]`
   * scrollport. It is bounded inline by the host's own allocation (a matrix wider than a 320px host
   * scrolls inside the component rather than overflowing it) and unbounded in block by default; set
   * `--lr-heatmap-grid-max-block-size` to bound it, since a column band can only stay behind while
   * the grid actually scrolls vertically.
   *
   * Matrix mode only, like `matrixGeometry` and `lr-matrix-geometry-change`: calendar mode's axes
   * are a different geometry (a weekday gutter, a month band, and the optional `columnX`/
   * `rowY` overrides), so this property is read but has no effect there.
   *
   * Under `dir="rtl"` the grid keeps this component's documented physical LTR geometry, so the
   * scrollport is direction-pinned like the canvas already is and the bands then freeze against the
   * logical inline-start/block-start edges of that pinned box — which is to say the physical left
   * and top, where the labels they duplicate are actually painted.
   *
   * See `LyraHeatmapStickyLabels` for why this is one closed set rather than a boolean or a pair.
   */
  @property({ converter: STICKY_LABELS, attribute: 'sticky-labels', reflect: true })
  get stickyLabels(): LyraHeatmapStickyLabels {
    return this._stickyLabels;
  }
  set stickyLabels(next: LyraHeatmapStickyLabels) {
    const normalized = STICKY_LABELS.normalizeReflected(this, 'sticky-labels', next);
    const old = this._stickyLabels;
    if (old === normalized) return;
    this._stickyLabels = normalized;
    this.requestUpdate('stickyLabels', old);
  }

  /** Normalized rotation in degrees: finite, clamped to `[0, 90]`. */
  private get effectiveColLabelRotation(): number {
    if (typeof this.colLabelRotation !== 'number') return 0;
    const degrees = finiteNumber(this.colLabelRotation, 0);
    return Math.min(90, Math.max(0, degrees));
  }

  /**
   * The gutter/cell geometry the last matrix-mode draw actually painted with --
   * `{ padLeft, padTop, cellSize }`, all in CSS pixels. Custom gaps/radius additionally report
   * `cellWidth`, `cellHeight`, and `cellRadius`; rectangular rows also report `rowHeight`.
   * The vertical pitch is `rowHeight ?? cellSize`; square default cells omit these fields. This lets a light-DOM consumer
   * (e.g. a sticky header mirror) line up with the canvas without hardcoding the same numbers `row-label-width`
   * or `col-label-height`'s `"auto"` resolution would otherwise keep private. `undefined` in
   * calendar mode, and before the first matrix draw.
   *
   * This returns the frozen object `drawMatrix()` stored (and `lr-matrix-geometry-change` carried)
   * on the last draw -- not a fresh computation. That distinction is the whole contract. Computing
   * it on read from the same internal getters `drawMatrix()` uses looks equivalent and is not:
   * those getters read CURRENT layout, so any interval where layout has moved but no draw has
   * happened yet makes the getter describe a canvas that does not exist. Full redraws pause while
   * the host is outside the viewport (documented behaviour of this component), so that interval
   * can be long-lived and lands hardest on the tall, partly-scrolled matrix this getter exists to
   * serve.
   * Returning the stored object also makes the getter and the event the same value by
   * construction rather than by coincidence.
   */
  get matrixGeometry(): Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined {
    if (this.matrixSource || this.cells.mode !== 'matrix') return undefined;
    return this.layout.paintedMatrix;
  }
  /** Intentionally inert -- `matrixGeometry` always mirrors the last matrix draw's own painted
   *  geometry. A getter with no setter throws (in strict-mode module code, which every consumer
   *  runs) the moment anything assigns to it, including a stray `.matrixGeometry=${x}` template
   *  binding; this no-op keeps that assignment harmless instead of throwing from inside framework
   *  internals. */
  set matrixGeometry(_value: Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined) {
    // Deliberate no-op; see getter doc comment above.
  }

  /**
   * The geometry the last calendar-mode draw actually painted with -- a frozen
   * `LyraHeatmapCalendarGeometry` (`padLeft`, `padTop`, `cellSize`, `cellWidth`, `cellHeight`,
   * `cellGapX`, `cellGapY`, `cellRadius`, `weekCount`, `firstDayOfWeek`), all lengths in CSS
   * pixels. Lets a sibling chart align with the calendar's week columns without re-deriving the
   * gutter, cell size, or spacing. `undefined` outside calendar mode and before the first calendar
   * draw. Like `matrixGeometry`, this is the stored snapshot of the last paint rather than a fresh
   * computation, and the same object is returned until the painted geometry changes -- at which
   * point `lr-calendar-geometry-change` fires with that same frozen object as its `detail`,
   * mirroring `matrixGeometry`/`lr-matrix-geometry-change`.
   */
  get calendarGeometry(): Readonly<LyraHeatmapCalendarGeometry> | undefined {
    if (this.cells.mode !== 'calendar') return undefined;
    return this.layout.paintedCalendar;
  }
  /** Intentionally inert, for the same reason as the `matrixGeometry` setter: a stray assignment
   *  or template binding must not throw from inside framework internals. */
  set calendarGeometry(_value: Readonly<LyraHeatmapCalendarGeometry> | undefined) {
    // Deliberate no-op; see getter doc comment above.
  }

  /**
   * Returns a spreadsheet-safe CSV snapshot (`format: 'csv'`) of the underlying matrix/calendar
   * values, or a PNG data URL (`format: 'png'`) for the most recently completed canvas paint. The
   * PNG snapshot includes the painted axes, cells, and canvas overlays, plus frozen label bands
   * when `stickyLabels` is in use; DOM-only legend, tooltip, and accessible-cell overlays are
   * intentionally omitted. An empty PNG string means the component has not completed a paint yet,
   * its canvas has no dimensions, it is waiting for deferred visibility, or the browser could not
   * encode the snapshot. The CSV snapshot reads `data` directly (unbounded by the render cap) and
   * preserves finite numeric values without display rounding or locale formatting. Text cells
   * remain guarded against spreadsheet formulas. It omits no-data cells (the `-1`/non-finite
   * sentinel `isNoData()` already honors for painting),
   * the same way the canvas draw path skips them. `options.delimiter` (default `,`; `'auto'`
   * follows the effective locale), `options.decimal` (`'.'`, `','` or `'auto'`; defaults to
   * `'auto'` with the auto delimiter, else `'.'`) and `options.lineEnding` (default CRLF) shape the
   * CSV text; PNG ignores them.
   */
  exportData(format: LyraHeatmapExportFormat, options: LyraCsvTextOptions = {}): string {
    if (format === 'csv') return this.exportCsv(resolveCsvTextOptions(options, this.effectiveLocale));
    if (this.matrixSource && (!this.matrixController || this.matrixController!.loading || this.matrixController!.error || this.sourceNeedsConfigure)) return '';
    if (format !== 'png' || !this.canvasHasContent || this.drawDirty || !this.canvas) return '';
    if (this.canvas.width <= 0 || this.canvas.height <= 0) return '';
    try {
      const rowBand = this.painter.frozenBandCanvas('row-labels');
      const colBand = this.painter.frozenBandCanvas('col-labels');
      if (!rowBand && !colBand) return this.canvas.toDataURL('image/png');

      const composite = this.ownerDocument.createElement('canvas');
      composite.width = this.canvas.width;
      composite.height = this.canvas.height;
      const context = composite.getContext('2d');
      if (!context) return '';
      context.drawImage(this.canvas, 0, 0);
      if (rowBand && rowBand.width > 0 && rowBand.height > 0)
        context.drawImage(rowBand, 0, 0);
      if (colBand && colBand.width > 0 && colBand.height > 0)
        context.drawImage(colBand, 0, 0);
      return composite.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  /** Export every real cell from the data, including cells outside the bounded render cache. */
  private exportCsv(options: LyraResolvedCsvTextOptions): string {
    if (this.matrixSource) return this.matrixController && this.sourceView ? this.sourceView.sourceCsv(this as unknown as HeatmapSourceHost, options) : '';
    return heatmapCsv(this.data, value => this.cells.isNoData(value), options);
  }
  private _cellSize?: number;

  /**
   * Effective per-cell size (CSS px). Originally matrix-mode only; now also
   * governs calendar mode's cell size (replacing the previously hardcoded
   * 11px constant there) once explicitly set. Left unset, each mode keeps
   * its own original default — `DEFAULT_MATRIX_CELL_SIZE` (22) in matrix
   * mode, `CAL_CELL` (11) in calendar mode — so an existing consumer who
   * never touches `cellSize` sees no change in either mode. Set explicitly
   * (attribute or property), the same value governs both modes alike.
   * @default 22
   */
  @property({
    type: Number,
    attribute: 'cell-size',
    converter: optionalCellSizeConverter,
  })
  get cellSize(): number {
    return (
      this._cellSize ??
      (this.cells.mode === 'calendar' ? CAL_CELL : DEFAULT_MATRIX_CELL_SIZE)
    );
  }

  set cellSize(value: number | undefined | null) {
    const oldValue = this._cellSize;
    // Both grids divide by the cell stride. Clamp explicit sizes to a positive floor
    // and use the mode default for non-finite inputs.
    this._cellSize =
      value == null
        ? undefined
        : finiteRange(
            value,
            this.cells.mode === 'calendar'
              ? CAL_CELL
              : DEFAULT_MATRIX_CELL_SIZE,
            1
          );
    this.requestUpdate('cellSize', oldValue);
  }
  private _rowHeight?: number;

  /** Matrix-only vertical row pitch in CSS pixels, including the trailing cellGapY separator.
   * Unset, removed, null, undefined, or non-finite values restore square rows from the effective
   * cellSize. Finite values clamp between one and 4096 to bound numeric outliers. fitToWidth and its min/maxCellSize clamps keep
   * governing column pitch independently. Calendar mode ignores this setting.
   * With accessibleCells, each axis independently honors the minimum accessible target, which
   * can make dense columns overflow their allocation. */
  @property({ type: Number, attribute: 'row-height', converter: optionalCellSizeConverter })
  get rowHeight(): number | undefined {
    return this._rowHeight;
  }

  set rowHeight(value: number | undefined | null) {
    const oldValue = this._rowHeight;
    this._rowHeight = value == null || !Number.isFinite(value)
      ? undefined
      : finiteRange(value, 1, 1, MAX_MATRIX_ROW_HEIGHT);
    this.requestUpdate('rowHeight', oldValue);
  }

  /** Legend caption. Unset uses the localized default; every supplied string is literal. */
  @property({ attribute: 'value-label' }) valueLabel?: string;
  /**
   * Hides the legend. Same name and same polarity as `<lr-chart>`'s `withoutLegend`, so the two
   * chart-adjacent surfaces a dashboard puts side by side are turned off the same way rather than
   * through a third spelling.
   *
   * The row is removed from the DOM outright -- swatches, endpoint labels, the `valueLabel`
   * caption, the annotation entries and the `legend` slot all go with it -- rather than being
   * visually hidden, so it contributes no layout box and assigns no slotted content. The legend's
   * own preparation stops too: the `--lr-heatmap-color-steps-gradient` custom property this
   * component writes onto the host for the legend bar (and for nothing else) is not written while
   * the legend is hidden, and is removed again if it had been.
   *
   * Cells, tooltips, keyboard interaction and the generated accessible summary are unaffected: the
   * summary already names the value label independently of the legend.
   */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Omits the visible legend caption while retaining the value label in the accessible summary. */
  @property({ type: Boolean, attribute: 'without-legend-caption', reflect: true }) withoutLegendCaption = false;

  private _legendPlacement: LyraHeatmapLegendPlacement = 'bottom';
  /**
   * Where the legend row renders: `'bottom'` (the default, after the grid) or `'top'` (before it,
   * so a tall or scrolling matrix keeps its key in view). The row moves in DOM order, not only
   * visually, so reading and tab order match the layout in both directions. Unsupported values
   * normalize to `'bottom'`.
   */
  @property({ converter: LEGEND_PLACEMENT, attribute: 'legend-placement', reflect: true })
  get legendPlacement(): LyraHeatmapLegendPlacement {
    return this._legendPlacement;
  }
  set legendPlacement(next: LyraHeatmapLegendPlacement) {
    const normalized = LEGEND_PLACEMENT.normalizeReflected(this, 'legend-placement', next);
    const old = this._legendPlacement;
    if (old === normalized) return;
    this._legendPlacement = normalized;
    this.requestUpdate('legendPlacement', old);
  }

  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, an expand
   * view): the host and `[part="base"]` take `block-size: 100%`, and in matrix mode the grid
   * renders inside the `[part="grid"]` scrollport -- even without `stickyLabels` -- which takes the
   * block size the legend leaves and becomes the single scroller. Without it the grid grows to its
   * full content height and an outer container scrolls instead. Needs a definite parent height:
   * like any percentage, `block-size: 100%` resolves to `auto` against an auto-height parent.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /**
   * Fits the heatmap within the host's own `max-block-size` without a definite parent height:
   * the heatmap takes its content height up to that ceiling, and in matrix mode the grid renders
   * inside the `[part="grid"]` scrollport (as under `fill`), which takes the block size the legend
   * leaves and becomes the single scroller. A short matrix stays as tall as its content. Set the
   * ceiling on the element itself (`lr-heatmap { max-block-size: 24rem }`); a percentage ceiling
   * only resolves against a definite parent, like any percentage. Without a ceiling it changes
   * nothing visible. Default `false`. Reflects as the `fit-block` attribute.
   */
  @property({ type: Boolean, attribute: 'fit-block', reflect: true }) fitBlock = false;

  private _axisSelection: LyraHeatmapAxisSelection = 'none';
  /**
   * Turns the painted matrix axis labels into toggle buttons: `'rows'`, `'cols'` or `'both'`
   * render one native `<button>` per label (`[part="row-label"]`/`[part="col-label"]`) over the
   * painted text. Activating one proposes toggling the whole row or column through the existing
   * `lr-selection-change` event (source `'row'`/`'column'`), exactly like `toggleRowSelection()`/
   * `toggleColumnSelection()`; `aria-pressed` renders `"true"` while every interactive cell of that
   * axis is selected and `"false"` otherwise. Each axis is one tab stop: ArrowUp/ArrowDown (rows) or
   * ArrowLeft/ArrowRight (columns, physical like the grid) and Home/End move between labels. The
   * buttons are named by the label text, falling back to the localized default row/column name.
   * Each enabled axis reserves its CSS pointer target size in both its painted label band and the
   * pitch between labels. A fitted matrix scrolls horizontally when the targets exceed its width.
   * Applies only in matrix mode with `multiple` set; `'none'` (the default) keeps the canvas labels
   * as they were. Frozen `stickyLabels` bands keep their buttons with them. Unsupported values
   * normalize to `'none'`.
   */
  @property({ converter: AXIS_SELECTION, attribute: 'axis-selection', reflect: true })
  get axisSelection(): LyraHeatmapAxisSelection {
    return this._axisSelection;
  }
  set axisSelection(next: LyraHeatmapAxisSelection) {
    const normalized = AXIS_SELECTION.normalizeReflected(this, 'axis-selection', next);
    const old = this._axisSelection;
    if (old === normalized) return;
    this._axisSelection = normalized;
    this.requestUpdate('axisSelection', old);
  }

  /** Roving tab stop of each axis-label group. */
  @state() private axisFocus = { row: 0, col: 0 };
  /**
   * `"linear"` (default) maps values linearly to the color ramp in matrix
   * mode, and buckets calendar-mode values via `quartileBucket()`.
   * `"sqrt"` compresses via `sqrtStep()`'s square-root magnitude compression
   * instead, in *both* modes, so one heavy cell/day doesn't wash out the
   * rest of a skewed dataset.
   */
  @property() scale: HeatmapScale = 'linear';
  /** Trailing horizontal separator in CSS pixels. In matrix mode it is subtracted from the
   * horizontal cell pitch, clamped between zero and the horizontal pitch minus one; non-finite values use the default.
   * In calendar mode it is opt-in: only an explicitly set value (property or attribute) replaces
   * the calendar's original 2px spacing between week columns, adding to the column pitch with the
   * same bounds; a non-finite value, or removing the attribute, restores the original spacing. */
  // A blank or removed attribute is `null`: unset, so calendar mode keeps its own spacing.
  @property({ converter: blankNumberConverter(null), attribute: 'cell-gap-x' }) cellGapX = 1;
  /** Trailing vertical separator in CSS pixels, bounded by the vertical row pitch minus one. In calendar mode
   * an explicitly set value replaces the original 2px spacing between weekday rows. */
  @property({ converter: blankNumberConverter(null), attribute: 'cell-gap-y' }) cellGapY = 1;
  /** Painted corner radius in CSS pixels, clamped to half the smaller painted side. Does not change
   * cellSize, the matrix pitch, or data labels. In calendar mode an explicitly set value rounds the
   * calendar cells and their state rings; calendar cells stay square-cornered while it is unset. */
  @property({ converter: blankNumberConverter(null), attribute: 'cell-radius' }) cellRadius = 0;
  /** Paint every Nth matrix column label, starting at column zero. Truncated to an integer of at
   * least one; non-finite values use one. Tooltips, keyboard labels, and data retain every label. */
  @property({ converter: blankNumberConverter(1), attribute: 'col-label-interval' }) colLabelInterval = 1;

  /**
   * Pins the color ramp's input domain to `[min, max]` instead of deriving it from the data's own
   * extremes. Unset (the default): the ramp spans the data's own
   * min-max, so two heatmaps of comparable data each normalize to their own extremes and cannot be
   * read against each other. Setting it also opts the component into **signed data** (see
   * `signedDomain`), because declaring a domain is what disambiguates a negative value from the
   * no-data sentinel. A reversed or degenerate pair falls back to the derived range.
   */
  @property({ attribute: false }) domain?: [number, number];
  /**
   * Anchors a diverging ramp's neutral color on this value rather than at the middle of the
   * domain, scaling the two halves independently (`lo`->0, `midpoint`->0.5, `hi`->1). Unset (the
   * default) leaves the plain min-max normalization untouched. Like `domain`, setting it opts into
   * signed data. A midpoint outside the resolved domain degrades to plain normalization rather
   * than distorting the ramp.
   */
  // numeric-guard-exempt: midpointRatio() (heatmap-scale.ts) validates this with Number.isFinite
  // before any arithmetic and falls back to plain finiteRatio() normalization when it fails, so a
  // non-finite midpoint degrades to today's behavior rather than producing NaN ramp positions.
  @property({ converter: blankNumberConverter(undefined) }) midpoint?: number;
  /**
   * When set, `cellSize` is derived from the host's measured `clientWidth`
   * on every draw (including ResizeObserver-triggered redraws) instead of
   * the fixed `cell-size` attribute, so the grid actually fills the
   * available width. Without this, canvas dimensions are computed purely
   * from `matrixPadLeft + cols * cellSize` (matrix mode) or
   * `calendarPadLeft + weekCount * cellSize` (calendar mode), so a
   * resize-triggered redraw is a geometric no-op. Originally matrix-mode
   * only; now applies to calendar mode too.
   */
  @property({ type: Boolean, attribute: 'fit-to-width' }) fitToWidth = false;
  /**
   * With `fitToWidth`, keeps the newest whole calendar weeks that fit at the effective
   * minimum cell size. At least one week remains visible when there are dates.
   * Ignored in matrix mode or with a custom calendar `data.columnX`.
   */
  @property({ type: Boolean, attribute: 'fit-calendar-window' }) fitCalendarWindow = false;
  private _maxCellSize?: number;

  /**
   * Ceiling (CSS px) on the cell size `fitToWidth` derives from the host width, in **both** modes.
   * Ignored entirely while `fitToWidth` is unset — an explicit `cellSize` is never clamped, since
   * it is already an exact request.
   *
   * Exists because `fitToWidth` divides the whole host width across the grid: a 5-week calendar or
   * a 3-column matrix in a wide pane produces enormous cells. Capping them keeps the cell a cell.
   * The canvas is sized *from the clamped cell size*, so a capped grid deliberately leaves the
   * remaining host width unfilled (the canvas simply ends early) rather than stretching to fill it
   * — position it with normal CSS on the host if you want it centered or end-aligned.
   *
   * Unset (the default) fits to the width. Clamped to at least the
   * built-in `4`px floor; a non-finite value (or an empty attribute) means unset rather than `0`.
   * When both clamps are set and `maxCellSize < minCellSize`, the ceiling wins.
   */
  @property({
    type: Number,
    attribute: 'max-cell-size',
    converter: optionalCellSizeConverter,
  })
  get maxCellSize(): number | undefined {
    return this._maxCellSize;
  }

  set maxCellSize(value: number | undefined) {
    const oldValue = this._maxCellSize;
    this._maxCellSize = normalizeCellSizeClamp(value);
    this.requestUpdate('maxCellSize', oldValue);
  }
  private _minCellSize?: number;

  /**
   * Floor (CSS px) under the cell size `fitToWidth` derives from the host width, in **both** modes
   * — the mirror of `maxCellSize`, and likewise ignored while `fitToWidth` is unset. Raises the
   * built-in `FIT_MIN_CELL` (4px) floor so a year-long calendar in a narrow pane keeps legible,
   * hit-testable cells and overflows its host instead of collapsing to hairlines.
   *
   * Can only raise that floor, never lower it: a value below `4` normalizes to `4`. Unset (the
   * default) fits to the width, and a non-finite value (or an empty
   * attribute) means unset.
   */
  @property({
    type: Number,
    attribute: 'min-cell-size',
    converter: optionalCellSizeConverter,
  })
  get minCellSize(): number | undefined {
    return this._minCellSize;
  }

  set minCellSize(value: number | undefined) {
    const oldValue = this._minCellSize;
    this._minCellSize = normalizeCellSizeClamp(value);
    this.requestUpdate('minCellSize', oldValue);
  }
  private _bucketCount = DEFAULT_BUCKET_COUNT;

  /**
   * Number of colour-ramp buckets, floored and clamped to 2-256 (default 5). Calendar mode only; matrix mode ignores it.
   * @default 5
   */
  @property({ attribute: 'bucket-count', converter: bucketCountConverter })
  get bucketCount(): number {
    return this._bucketCount;
  }

  set bucketCount(value: number) {
    const oldValue = this._bucketCount;
    this._bucketCount = normalizeBucketCount(value);
    this.requestUpdate('bucketCount', oldValue);
  }
  /** Cells to ring-highlight — `row`/`col` in matrix mode, `date` in calendar mode. See `HeatmapAnnotation`. */
  @property({ attribute: false }) annotations: readonly HeatmapAnnotation[] =
    [];
  /**
   * A discrete legend key rendered *instead of* the `--lr-heatmap-scale-lo`/`-hi` gradient bar
   * and its `[part="legend-lo"]`/`[part="legend-hi"]` endpoint labels — one
   * `[part="legend-stop"]` per entry, in array order, each a `[part="legend-swatch"]` in that
   * entry's `color` plus a `[part="legend-stop-label"]`. Labels default to this component's own
   * locale-aware numeric formatting of `value`, so a stop only needs an explicit `label` when
   * the number isn't the right caption ("none", "≥ 90%"). Set `label: ''` for a swatch with
   * no visible caption or caption gap. Its accessible name is the formatted domain value.
   *
   * A stop's `color` is optional: omit it (or pass `''`) for a **caption-only** entry, which
   * renders its label with no `[part="legend-swatch"]` element in the DOM at all — the shape a
   * "less ▢▢▢▢ more" style key needs for its two end captions, without an empty swatch box
   * sitting at either end of the row.
   *
   * Exists for the consumer who supplies `cellColor`: because that callback overrides a cell's
   * color entirely, the built-in two-endpoint bar can describe a ramp the grid no longer uses.
   * Supplying the same colors here keeps the legend honest without hiding `[part="legend"]` and
   * re-implementing swatches, labels and the annotation entries by hand.
   *
   * Strictly presentation: the stops are never consulted by the color ramp, the bucket math, the
   * tooltip, or the accessible name — supplying them changes nothing a cell renders. Any
   * `annotations` with a `label` still render their `[part="legend-annotation"]` entries after
   * the stops. Reassigning stops whose supported fields are unchanged does not schedule a redraw;
   * every assignment is still clone-owned, so mutating and reassigning the caller's array is
   * detected without exposing that mutation in place. Unset (the default) or an empty array
   * shows the gradient legend.
   */
  @property({ attribute: false, hasChanged: legendStopsChanged })
  legendStops?: readonly HeatmapLegendStop[];
  /**
   * The single cell to mark as persistently selected -- `row`/`col` in matrix mode, `date` in
   * calendar mode. Purely a controlled, consumer-owned visual/accessibility marker, mirroring
   * `<lr-lite-chart>`'s `selectedIndices` -- this component never mutates it itself; a consumer
   * wires it up from `lr-cell-activate` (or any other source) to build a toggle-select
   * interaction. Unset (the default, `null`) draws no selection ring, adds no selected-cell text
   * to the host's `aria-label`, and adds no selected suffix to the keyboard announcement.
   */
  @property({ attribute: false }) selectedCell: HeatmapSelectedCell | null =
    null;
  /** Accessible chart label. A host `aria-label` still has highest precedence; a blank label
   *  falls back to the generated summary. While set, the generated summary moves to the
   *  accessible description so the data overview is not lost. */
  @property() label: string | null = null;
  /**
   * Accessible chart description, which REPLACES the generated summary rather than adding to it,
   * as on `lr-chart`. Wired to the focusable canvas (or the `accessibleCells` grid, or the
   * `matrixSource` canvas or exact window) through `aria-describedby`, alongside any host
   * `aria-describedby`, which is projected onto the same element. Without a `label` the generated summary still names the chart, so this
   * text is announced after it; with a `label` it replaces the summary entirely. Blank text is
   * ignored. Prefer visible text beside the chart for a caveat every reader should see.
   */
  @property() description: string | null = null;
  /** Enables controlled multiple selection through selectedCells instead of selectedCell.
   * Click or Enter/Space toggles a cell. Drag paints/erases; Shift+arrows extends a rectangular
   * range. The default false preserves the existing single-cell event and selection contract. */
  @property({ type: Boolean, reflect: true }) multiple = false;
  /** Controlled selection in multiple mode. Up to 10,000 entries and 50,000 cloned values are retained;
   * truncation is disclosed in the projection-limit notice. Entries are clone-owned;
   * duplicates, invalid/out-of-grid coordinates and non-interactive cells are ignored. Matrix
   * entries use integer row/col; calendar entries use ISO dates (interactive gaps included).
   * User actions propose a new array through lr-selection-change, never mutate this property. */
  @property({ attribute: false }) selectedCells: readonly HeatmapSelectedCell[] = [];

  /** Proposes toggling all interactive cells in one row (calendar: weekday row 0..6).
   * An entirely selected row is cleared; otherwise it is added. No-op outside multiple mode. */
  toggleRowSelection(row: number): void {
    this.selection.toggleAxis(row, true);
  }

  /** Proposes toggling all interactive cells in one column (calendar: zero-based week column).
   * An entirely selected column is cleared; otherwise it is added. No-op outside multiple mode. */
  toggleColumnSelection(col: number): void {
    this.selection.toggleAxis(col, false);
  }
  /**
   * Renders an opt-in DOM overlay of native buttons over the canvas. Each
   * button has a localized accessible name, explicit `aria-selected="true"` or
   * `"false"` from `selectedCell`, and participates in a roving tabindex so a
   * dense calendar does not create hundreds of tab stops. The selection is
   * controlled: clicking a cell still emits `lr-cell-activate`, and the
   * consumer updates `selectedCell` when it wants `aria-selected` to change.
   * Controlled grid refreshes preserve owned focus by matrix coordinate or calendar date, then
   * clamp to the nearest surviving interactive cell (or the heatmap base when none remain).
   */
  @property({ type: Boolean, attribute: 'accessible-cells' }) accessibleCells =
    false;
  /** Formats the per-cell tooltip and keyboard announcement text — receives the cell position
   *  (`MatrixCellPos` in matrix mode, `CalendarCellPos` — which carries the resolved ISO
   *  `yyyy-mm-dd` `date`, gap positions included — in calendar mode) and its value. Falls back to
   *  localized matrix row/column/value or calendar date/value templates when unset; the default
   *  English catalog renders "Row X, Col Y: value" / "Mon DD: value". Use this callback for
   *  application-specific wording rather than ordinary translation. */
  @property({ attribute: false }) cellText?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => string;
  /** Formats every value this component prints itself: the gradient legend's endpoints, a
   *  `legendStops` entry without its own `label`, the value range in the accessible summary, and
   *  the default cell tooltip/announcement text (`cellText` still replaces that whole string).
   *  A throwing formatter or a nullish result falls back to the locale-aware default; any other
   *  result is converted to text. Unset (the default) keeps the locale-aware number format. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;
  /** Opts individual cells out of the interaction model — receives the cell position and its
   *  value, return `false` to make that cell present-but-non-interactive (no hover tooltip,
   *  click, or keyboard roving-focus stop), without losing the layout/color-ramp machinery. Lets
   *  a consumer omit a future/out-of-range date from interaction, or mark a zero-value cell as
   *  non-interactive, without ~300+ meaningless keyboard tab stops on a dense grid. In calendar
   *  mode the position carries its resolved ISO `date`, so "everything after today" is a direct
   *  string comparison. Unset (the default) keeps every cell interactive. */
  @property({ attribute: false }) cellInteractive?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => boolean;
  /** Overrides a cell's computed ramp/no-data color entirely for an exact value -- receives the
   *  cell position (`MatrixCellPos` in matrix mode, `CalendarCellPos` — carrying the resolved ISO
   *  `date` — in calendar mode) and its
   *  value, return a CSS color string to force that cell to it, or `undefined` to fall back to the
   *  normal `colorSteps`/ramp math unchanged. Lets a consumer designate a value as categorically
   *  outside the ramp (e.g. a real zero-count day rendered as a neutral hairline, distinct from
   *  both "no data" and the ramp's own lightest step) without a prepended synthetic ramp color,
   *  which can't safely reserve an exact value on a skewed dataset (the bucket selectors round by
   *  continuous ratio, with no equality-based reservation). Unset (the default) uses the ramp/no-data behavior for every cell. A returned value containing a CSS custom property
   *  (e.g. `var(--x)`) or other browser-resolvable color syntax (e.g. `color-mix(...)`,
   *  `currentColor`) is automatically resolved in this element's own theme scope before being used
   *  as a canvas fill color; one that does not resolve paints the no-data fill. */
  @property({ attribute: false }) cellColor?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => string | undefined;
  /** A discrete array (≥2) of CSS colors used as exact ramp steps instead of linearly
   *  interpolating between the two `--lr-heatmap-scale-lo`/`-hi` endpoints — lets a consumer
   *  bring a validated, non-linear (or simply non-2-endpoint) sequential palette. Governs both
   *  `mode`s and both `scale` values, discretizing whichever scale would otherwise interpolate
   *  continuously into `colorSteps.length` buckets instead. Unset (the default, or fewer than 2
   *  entries) keeps the 2-endpoint interpolation. Invalid entries use the canvas
   *  fallback color and prevent the custom legend gradient from being assigned. */
  @property({ attribute: false }) colorSteps?: readonly string[];

  // Match only the cell canvas. Sticky label bands also render canvases.
  @query('[part="canvas"]') private canvas?: HTMLCanvasElement;
  // Recreate observers in the current window on connect and ignore late deliveries from older
  // connections or documents.
  private readonly resizeObserver = new OwnedResizeObserver(this, () => this.scheduleDraw());
  private readonly intersectionObserver = new OwnedIntersectionObserver(this, (entries) => {
    const visible = readIntersecting(entries, this);
    if (visible === undefined || visible === this.canvasVisible) return;
    this.canvasVisible = visible;
    if (this.canvasVisible && this.drawDirty) this.scheduleDraw();
  });
  private drawFrameRequest?: OwnedAnimationFrame;
  private stopWatchingDpr?: () => void;

  constructor() {
    super();
    const host = this;
    this.layout = new HeatmapLayout(this, this.cells, {
      fit: size => this.clampFitCellSize(size),
      spacing: name => this.explicitCalendarSpacing(name),
      customShape: () => finiteNumber(this.cellGapX, 1) !== 1 || finiteNumber(this.cellGapY, 1) !== 1 ||
        finiteRange(this.cellRadius, 0, 0) > 0,
    });
    this.selection = new HeatmapSelection(this, this.cells, this.layout, {
      get canvas() { return host.canvas; },
      generation: () => this.sourceBindingGeneration,
      get focused() { return host.focusedCell; },
      focus: pos => {
        this.focusedCell = pos;
        if (this.accessibleCells) this.navigation.focusCell(pos);
        else this.canvas?.focus();
      },
      preview: () => this.selectionPreview,
      setPreview: cells => { this.selectionPreview = cells; },
      repaint: pos => this.repaintCell(pos),
      draw: () => this.requestDraw(),
      activate: detail => this.emit('lr-cell-activate', detail),
      propose: detail => this.emit('lr-selection-change', detail),
    });
    this.navigation = new HeatmapFocus(this, this.cells, this.layout, this.selection, {
      get focused() { return host.focusedCell; },
      set focused(pos) { host.focusedCell = pos; },
      setLiveText: text => { this.liveText = text; },
      text: pos => this.resolveCellText(pos),
      announce: (pos, selected) => this.announce(pos, selected),
      afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
    });
    this.painter = new HeatmapPainter(this, this.cells, this.layout, this.selection, {
      get canvas() { return host.canvas; },
      painted: () => { this.canvasHasContent = true; },
      redraw: () => this.drawMatrix(),
      focus: this.ringedCell,
      locale: () => this.effectiveLocale,
      columnRotation: () => this.effectiveColLabelRotation,
      columnInterval: () => finiteInteger(this.colLabelInterval, 1, 1),
      afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
      calendarGeometry: next => this.emit('lr-calendar-geometry-change', next),
      matrixGeometry: next => this.emit('lr-matrix-geometry-change', next),
    });
    // Repaint when a color-scheme change or ancestor mutation affects canvas tokens.
    new ThemeWatcher(this, () => {
      if (this.painter.themeChanged()) this.scheduleDraw();
    });
    // Arm after field initialization so Lit's default spacing assignments leave calendar spacing
    // untouched.
    this.calendarSpacingTrackingArmed = true;
  }

  /** With useDefineForClassFields off, this stays undefined until the constructor arms it. */
  private calendarSpacingTrackingArmed?: boolean;
  /** Lit replays pre-upgrade properties through the same setters as later assignments. */
  private explicitCalendarSpacingProperties?: Set<PropertyKey>;

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration
  ): void {
    // Recording our own semantics as presentation changes would prevent selection-only repaint.
    if (name === LYRA_CONTEXT_UPDATE && this.syncingGeneratedSemantics) return;
    // Only the setter distinguishes explicit assignments from first-update defaults.
    if (this.calendarSpacingTrackingArmed && name !== undefined && CALENDAR_SPACING_PROPERTIES.has(name)) {
      const explicit = (this.explicitCalendarSpacingProperties ??= new Set());
      // An explicit 1px gap replaces the calendar's 2px gap even though 1px is the property
      // default.
      if (!explicit.has(name)) {
        explicit.add(name);
        options = { ...options, hasChanged: () => true };
      }
    }
    if (name === undefined) {
      this.sourceBindingGeneration = (this.sourceBindingGeneration ?? 0) + 1;
      this.matrixController?.invalidate();
      this.sourceNeedsConfigure = true;
    }
    super.requestUpdate(name, oldValue, options);
  }

  /** Unset or cleared properties, including removed attributes, restore calendar spacing. */
  private explicitCalendarSpacing(name: CalendarSpacingProperty): number | undefined {
    if (!this.explicitCalendarSpacingProperties?.has(name)) return undefined;
    const value = this[name] as number | null | undefined;
    return value == null ? undefined : value;
  }
  /** Dirty-cell repaint requires a completed canvas pass. */
  private canvasHasContent = false;
  private canvasVisible = true;
  private drawDirty = false;

  /** Bumped on every update except a hover-only one; keys the accessible-cell overlay. */
  private overlayRevision = 0;
  /** The cell currently under the pointer (`null` when not hovering one) — drives `[part="tooltip"]`. */
  @state() private hoverCell: CellPos | null = null;
  /** Shared cursor for the focus ring, hidden mirror and live announcement. */
  @state() private focusedCell: CellPos | null = null;
  /** Text mirrored in `[part="live-region"]`, refreshed on every focus move. */
  @state() private liveText = '';
  /** The signed-data contract the last plain render used. */
  private renderedSignedDomain = false;
  /**
   * Name the role owner from the host. Whitespace falls back to the summary, but an empty
   * aria-label opts out.
   */
  private get internalAriaLabel(): string {
    const authored = this.authorAriaLabel;
    if (authored === '') return '';
    return normalizeLabel(authored) ?? this.generatedAriaLabel;
  }
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private authorRole: string | null = null;
  private authorAriaLabel: string | null = null;
  private generatedAriaLabel = '';
  private accessibleDescription = '';
  private syncingGeneratedSemantics = false;
  /**
   * Keep host descriptions (IDREFs or ariaDescribedByElements) alongside internal ones as the
   * role moves between the canvas, accessible grid, source overview and exact window.
   */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.describedRoleOwner(),
    () => this.internalDescriptions(),
  );

  private describedRoleOwner(): HTMLElement | null {
    const root = this.shadowRoot;
    if (!root) return null;
    if (this.matrixSource) {
      return root.querySelector<HTMLElement>(this.accessibleCells ? '[part="source-exact-window"]' : '[part="canvas"][role="application"]');
    }
    return root.querySelector<HTMLElement>(this.accessibleCells ? '[part="cells"]' : '[part="canvas"]');
  }

  /** Reading order is keyboard help, description, then bounded-projection notice. */
  private internalDescriptions(): Element[] {
    const root = this.shadowRoot;
    if (!root) return [];
    return ['source-help', 'description', 'projection-limit']
      .map((id) => root.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (oldValue === value || this.syncingGeneratedSemantics) return;
    if (name === 'role') this.authorRole = value;
    if (name === 'aria-label') this.authorAriaLabel = value;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Server-generated attributes remain component-owned on upgrade unless the author replaced
    // them.
    if (!this.hasUpdated) {
      if (this.authorRole === this.getAttribute('data-generated-role')) this.authorRole = null;
      if (this.authorAriaLabel === this.getAttribute('data-generated-aria-label')) this.authorAriaLabel = null;
    }
    // Reconfigure the source and restore its busy state on reconnect even without property
    // changes.
    if (this.matrixSource) this.matrixController ? this.requestUpdate() : this.requestUpdate('matrixSource');
    this.sourceNeedsConfigure = true;
    this.layout.refreshAccessibleTargetSize();
    this.resizeObserver.observe(this);
    this.canvasVisible = true;
    this.intersectionObserver.observe(this);
    this.painter.resetTheme();
    this.watchDpr();
    if (this.drawDirty && !this.resizeObserver.active) this.scheduleDraw();
  }

  override disconnectedCallback(): void {
    this.sourceBindingGeneration++;
    this.sourceModuleFailed = false;
    this.dismissTooltip();
    super.disconnectedCallback();
    this.selection.disconnect();
    this.navigation.disconnect();
    this.hoverCell = null;
    this.focusedCell = null;
    this.canvasBlurred = false;
    this.liveText = '';
    this.canvasHasContent = false;
    this.drawDirty = true;
    this.resizeObserver.clear();
    this.intersectionObserver.clear();
    this.canvasVisible = true;
    this.stopWatchingDpr?.();
    this.stopWatchingDpr = undefined;
    this.cancelDrawFrame();
  }

  override adoptedCallback(): void {
    this.sourceBindingGeneration++;
    super.adoptedCallback();
    this.matrixController?.requests.adopted(); this.sourceNeedsConfigure = true;
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  private watchDpr(): void {
    this.stopWatchingDpr = watchDevicePixelRatio(this.ownerDocument.defaultView, () => this.requestDraw());
  }

  private lastUpdatedLocale?: string;
  private windowChanged = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.selection.captureContext();
    // Remember the focused axis button in case the update removes or disables it.
    const focused = shadowFocusTarget(this);
    if (isElementNode(focused) && focused.classList.contains('axis-target')) this.axisFocusOrigin = focused as HTMLElement;
    if (changed.has('matrixSource') && this.hasUpdated) {
      // Plain and source grids share no cell geometry, so neither's pointer state survives the swap.
      this.dismissTooltip();
      this.selection.clearInteraction();
    }
    if (changed.has('matrixSource') && !this.matrixSource) changed.set('data', undefined);
    if (this.matrixSource) {
      this.clearGeneratedSemantics();
      if (this.matrixController && this.sourceView) {
        this.sourceView.sourceWillUpdate(this as unknown as HeatmapSourceHost, changed, !this.hasUpdated);
        if (changed.has('colorSteps') || changed.has('withoutLegend') || changed.has('matrixSource') || !this.hasUpdated)
          this.syncColorStepsGradient();
      }
      return;
    }
    if (changed.size === 0 || [...changed.keys()].some(key => !OVERLAY_STATE_KEYS.has(String(key)))) this.overlayRevision++;
    if (changed.has('data') || changed.has('maxCells') || changed.has('domain') || changed.has('midpoint') || !this.hasUpdated)
      this.cells.rebuildCanonicalMatrixData(this.cellBudget);
    if (
      changed.has('annotations') ||
      changed.has('legendStops') ||
      changed.has('colorSteps') ||
      !this.hasUpdated
    ) {
      this.cells.rebuildBoundedDecorations();
    }
    // Inherited locale changes schedule an update without changing the locale property.
    const locale = this.effectiveLocale;
    const wasWindowed = this.cells.calendar !== this.cells.fullCalendar;
    const calendarDataChanged = changed.has('data') || changed.has('maxCells') || changed.has('locale') ||
      changed.has('fitCalendarWindow') || changed.has('fitToWidth') ||
      this.lastUpdatedLocale !== locale || !this.hasUpdated;
    if (calendarDataChanged) this.cells.rebuildCalendar(locale, this.cellBudget, this.layout.calendarWindowEnabled);
    if (calendarDataChanged || changed.has('domain') || changed.has('midpoint')) this.cells.updateQuartiles();
    const visibleWeeks = this.layout.visibleCalendarWeeks();
    this.windowChanged = visibleWeeks !== this.cells.calendar.weekCount &&
      (this.layout.calendarWindowEnabled || wasWindowed);
    const focusedDate = this.windowChanged && !calendarDataChanged &&
      this.focusedCell && 'week' in this.focusedCell ? this.focusedCell.date : undefined;
    const accessibleModeChanged =
      changed.has('accessibleCells') && this.hasUpdated;
    // Changing signedness can change cellInteractive results for absent or negative cells.
    const signed = this.cells.signedDomain;
    const signedChanged = this.hasUpdated && this.cellInteractive !== undefined && signed !== this.renderedSignedDomain;
    this.renderedSignedDomain = signed;
    const collectionChanged =
      changed.has('data') || changed.has('maxCells') || changed.has('cellInteractive') || signedChanged || this.windowChanged;
    const activeRenderedControl =
      collectionChanged || accessibleModeChanged
        ? (shadowFocusTarget(this) as HTMLElement | null)
        : null;
    const activeAccessibleCell = activeRenderedControl?.matches('[part="cell"]')
      ? activeRenderedControl
      : null;
    const accessibleFocusSnapshot = this.navigation.snapshot(
      collectionChanged || accessibleModeChanged, activeRenderedControl, activeAccessibleCell,
    );
    if (collectionChanged) {
      // Clear stale cursors and announcements in this render. A new firstDayOfWeek moves dates,
      // and even a values-only refresh can make cellInteractive exclude a cell that Enter or
      // Space would otherwise still activate.
      this.focusedCell = null;
      this.hoverCell = null;
      this.liveText = '';
    }
    if (calendarDataChanged || this.windowChanged) {
      this.cells.setCalendarWindow(visibleWeeks, locale);
    }
    if (focusedDate && !activeAccessibleCell) {
      const index = this.cells.dates.indexOf(focusedDate);
      if (index >= 0) {
        this.focusedCell = this.cells.calendarPos(Math.floor(index / 7), index % 7);
        this.liveText = this.resolveCellText(this.focusedCell);
      }
    }
    // Only the legend reads this gradient. Clear it when the legend disappears.
    if (changed.has('colorSteps') || changed.has('withoutLegend') || !this.hasUpdated) this.syncColorStepsGradient();
    // A hover/keyboard-focus @state() change (hoverCell/focusedCell/liveText)
    // triggers this same willUpdate() but never touches values/days/mode, so
    // gating the O(rows*cols) rescan the same way the focus/hover reset above
    // is gated avoids redoing it on every pointer move.
    if (
      changed.has('data') ||
      changed.has('maxCells') ||
      changed.has('domain') ||
      changed.has('midpoint') ||
      !this.hasUpdated
    ) {
      this.cells.range = this.cells.computeValueRange();
    }
    // `domain`/`midpoint` flip the no-data sentinel, which changes the value cellInteractive sees.
    if (collectionChanged || changed.has('domain') || changed.has('midpoint') || !this.hasUpdated)
      this.cells.accessibleIndex = undefined;
    this.selection.reconcile(changed, collectionChanged, accessibleModeChanged);
    this.navigation.reconcile(
      accessibleFocusSnapshot, accessibleModeChanged, changed, activeRenderedControl, activeAccessibleCell,
    );
    if (!this.hasUpdated || changed.size === 0 || [...changed.keys()].some(key => !OVERLAY_STATE_KEYS.has(String(key)))) {
    const bounds = this.cells.range;
    const range = bounds
      ? `${this.formatNumericValue(bounds[0])}–${this.formatNumericValue(
          bounds[1]
        )}`
      : this.localize('heatmapNoDataValue');
    const valueLabel = this.localizedValueLabel();
    // Preserve authored host semantics. The canvas needs its own name across the shadow
    // boundary.
    let label: string;
    if (this.cells.mode === 'calendar') {
      label = this.localize('heatmapCalendarLabel', undefined, {
        days: this.formatLocaleNumber(this.cells.calendar.cells.length),
        label: valueLabel,
        range,
      });
    } else {
      const rows = this.cells.matrix.rowLabels.length;
      const cols = this.cells.matrix.colLabels.length;
      label = this.localize('heatmapMatrixLabel', undefined, {
        rows: this.formatLocaleNumber(rows),
        cols: this.formatLocaleNumber(cols),
        label: valueLabel,
        range,
      });
    }
    // Include persistent selection in the host name. A host IDREF cannot reach the shadow
    // description, and focus may move away from the selected cell.
    const selectedText = this.selectedCellDescription();
    const authoredLabel = normalizeLabel(this.label);
    this.accessibleDescription = normalizeLabel(this.description) ?? (authoredLabel ? label : '');
    const generatedAriaLabel = [
      authoredLabel ?? label,
      selectedText,
      this.projectionDescription(),
    ]
      .filter(Boolean)
      .join(' ');
    this.generatedAriaLabel = generatedAriaLabel;
    this.syncingGeneratedSemantics = true;
    try {
      if (this.authorRole === null && this.getAttribute('role') !== 'group') {
        this.setAttribute('role', 'group');
        if (isServer) this.setAttribute('data-generated-role', 'group');
      }
      if (this.authorAriaLabel === null && this.getAttribute('aria-label') !== generatedAriaLabel) {
        this.setAttribute('aria-label', generatedAriaLabel);
        if (isServer) this.setAttribute('data-generated-aria-label', generatedAriaLabel);
      }
      if (!isServer) {
        this.removeAttribute('data-generated-role');
        this.removeAttribute('data-generated-aria-label');
      }
    } finally {
      this.syncingGeneratedSemantics = false;
    }
    }
  }

  /** Both data paths use the bounded colorSteps snapshot for the legend gradient. */
  private syncColorStepsGradient(): void {
    const colorSteps = this.withoutLegend
      ? []
      : this.cells.colorSteps.map(sanitizeCssColor);
    if (
      colorSteps.length >= 2 &&
      colorSteps.every((color): color is string => color !== undefined)
    ) {
      this.style.setProperty(
        '--lr-heatmap-color-steps-gradient',
        `linear-gradient(to right, ${colorSteps.join(', ')})`
      );
    } else {
      this.style.removeProperty('--lr-heatmap-color-steps-gradient');
    }
  }

  /** Remove only generated plain-data semantics on entry to source mode. */
  private clearGeneratedSemantics(): void {
    if (this.generatedAriaLabel === '') return;
    this.syncingGeneratedSemantics = true;
    try {
      if (this.authorRole === null && this.getAttribute('role') === 'group') this.removeAttribute('role');
      if (this.authorAriaLabel === null && this.getAttribute('aria-label') === this.generatedAriaLabel)
        this.removeAttribute('aria-label');
      this.generatedAriaLabel = '';
    } finally {
      this.syncingGeneratedSemantics = false;
    }
  }

  private projectionDescription(): string {
    const messages: string[] = [];
    if (this.cells.cellProjectionTruncated) {
      messages.push(
        this.localize('heatmapProjectionLimit', undefined, {
          count: this.formatLocaleNumber(this.cells.projectedCellCount()),
        })
      );
    }
    if (this.cells.decorationProjectionTruncated) {
      messages.push(
        this.localize('heatmapDecorationLimit', undefined, {
          count: this.formatLocaleNumber(MAX_HEATMAP_DECORATIONS),
        })
      );
    }
    if (this.cells.ownedInputTruncated) messages.push(this.localize('heatmapInputLimit'));
    return messages.join(' ');
  }

  /** Omit the selection description if the cell no longer exists. */
  private selectedCellDescription(): string {
    if (this.multiple) {
      const count = this.selection.current.size;
      return count ? this.localize('heatmapSelectedCount', undefined, { count: this.formatLocaleNumber(count) }) : '';
    }
    if (!this.selectedCell) return '';
    if (this.cells.mode === 'calendar') {
      if (this.selectedCell.date == null) return '';
      const match = this.cells.byDate.get(this.selectedCell.date);
      if (!match) return '';
      return this.localize('heatmapSelectedCellLabel', undefined, {
        cell: this.calendarCellText({
          week: match.week,
          weekday: match.weekday,
          date: match.date,
        }),
      });
    }
    const position = this.cells.selectedMatrixPosition();
    if (!position) return '';
    return this.localize('heatmapSelectedCellLabel', undefined, {
      cell: this.matrixCellText(position),
    });
  }

  private localizedValueLabel(): string {
    // A removed `value-label` attribute arrives as null; only a supplied string is literal.
    return this.valueLabel == null
      ? this.localize('heatmapValueLabel')
      : this.valueLabel;
  }

  private formatNumericValue(value: number): string {
    return formatCallerChartValue(this.valueFormatter, value, this.effectiveLocale);
  }

  private readonly sourceMessages: HeatmapSourceMessages = {
    reducerLabel: () =>
      this.localize(
        this.matrixReducer === 'min'
          ? 'heatmapSourceMin'
          : this.matrixReducer === 'max'
            ? 'heatmapSourceMax'
            : 'heatmapSourceMean',
      ),
    rangeLabel: values => this.localize('heatmapSourceRangeLabel', undefined, values),
    summary: values => this.localize('heatmapSourceSummary', undefined, values),
    exactWindow: values => this.localize('heatmapSourceExactWindow', undefined, values),
    keyboardHelp: () => this.localize('heatmapSourceKeyboardHelp'),
  };

  private initialLimitUpdate = true;
  private lastLimitNotice = '';

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncTooltipOverlay();
    this.rescueAxisFocus();
    const locale = this.effectiveLocale;
    const localeChanged = this.lastUpdatedLocale !== locale;
    this.lastUpdatedLocale = locale;
    if (this.matrixSource) {
      if (this.matrixController && this.sourceView) this.sourceView.sourceUpdated(this as unknown as HeatmapSourceHost, changed);
      return;
    }
    this.navigation.syncTabStop();
    const notice = this.projectionDescription();
    if (!this.initialLimitUpdate && notice && notice !== this.lastLimitNotice) this.announcements.announcePolite(notice);
    this.initialLimitUpdate = false;
    this.lastLimitNotice = notice;
    // Measure in both modes. Scrollports, ancestor overflow and page edges can clip tooltips.
    if (this.hoverCell)
      this.scheduleAfterUpdate(
        () => this.measureTooltip(),
        'heatmap-tooltip-metrics'
      );
    if (
      [
        'data',
        'maxCells',
        'cellSize',
        'rowHeight',
        'cellGapX',
        'cellGapY',
        'cellRadius',
        'colLabelInterval',
        'maxCellSize',
        'minCellSize',
        'valueLabel',
        'scale',
        'domain',
        'midpoint',
        'fitToWidth',
        'fitCalendarWindow',
        'rowLabelWidth',
        'colLabelHeight',
        'colLabelRotation',
        'bucketCount',
        'annotations',
        'focusedCell',
        'colorSteps',
        'cellColor',
        'selectedCell',
        'selectedCells',
        'multiple',
        'axisSelection',
        'selectionPreview',
        'legendStops',
        'accessibleCells',
        'locale',
        // A frozen grid wraps a new canvas in a scrollport. Repaint it and its label bands.
        'stickyLabels',
        // Same for a matrix-mode fill or fitBlock, which wrap the canvas in the scrollport too.
        'fill',
        'fitBlock',
      ].some((name) => changed.has(name)) || localeChanged || this.windowChanged
    ) {
      const focusOnly =
        !localeChanged && !this.windowChanged && changed.has('focusedCell') &&
        [...changed.keys()].every(
          (key) => key === 'focusedCell' || key === 'liveText'
        );
      if (
        focusOnly &&
        this.repaintFocusRing(
          changed.get('focusedCell') as CellPos | null | undefined
        )
      )
        return;
      const smallSelection = this.selection.pendingRepaint;
      const onlySelectionAndFocus = [...changed.keys()].every(key => ['selectedCells', 'focusedCell', 'liveText'].includes(String(key)));
      const repainted = !localeChanged && !this.windowChanged && smallSelection !== undefined && onlySelectionAndFocus &&
        (!changed.has('focusedCell') || this.repaintFocusRing(changed.get('focusedCell') as CellPos | null | undefined)) &&
        smallSelection.every(pos => this.repaintCell(pos));
      this.selection.pendingRepaint = undefined;
      if (!repainted) this.requestDraw();
    }
    this.navigation.restorePendingFocus();
  }

  /** Redraws canvas content after an upstream token or theme change. */
  refreshTheme(): void {
    this.painter.invalidateRamp();
    this.layout.refreshAccessibleTargetSize();
    this.requestDraw();
  }

  private draw(): void {
    if (this.matrixSource) { if (this.matrixController && this.sourceView) this.sourceView.paintSource(this as unknown as HeatmapSourceHost); return; }
    if (!this.canvasVisible) {
      this.drawDirty = true;
      return;
    }
    this.syncDeferredFitFrame(false);
    this.drawDirty = false;
    this.canvasHasContent = false;
    this.painter.paintedTheme ??= this.painter.themeSignature();
    if (this.cells.mode === 'calendar') this.drawCalendar();
    else this.drawMatrix();
  }

  private requestDraw(): void {
    this.drawDirty = true;
    if (!this.isConnected || !this.hasUpdated) return;
    if (this.canvasVisible) this.draw();
    else this.syncDeferredFitFrame(true);
  }

  /** Contain only a stale fitted frame, never a grid whose current cell floors require scrolling. */
  private syncDeferredFitFrame(deferred: boolean): void {
    const base = this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    let contained = false;
    if (deferred && this.fitToWidth && this.clientWidth > 0) {
      const width = this.cells.mode === 'calendar'
        ? this.layout.columnXFor(Math.max(1, this.cells.calendar.weekCount))
        : this.layout.matrixPadLeft + this.cells.matrix.colLabels.length * this.layout.matrixCellSize(this.cells.matrix.colLabels.length);
      // Preserve custom placement, cell floors and accessible hit targets when computing drawing
      // extents.
      contained = width <= this.clientWidth;
    }
    base.toggleAttribute('data-fit-frame-contained', contained);
  }

  /** Whether the canvas has lost focus; the roving cursor survives but its ring is not drawn. */
  private canvasBlurred = false;

  private readonly ringedCell = (): CellPos | null => this.canvasBlurred ? null : this.focusedCell;

  private onCanvasFocusChange = (event: FocusEvent): void => {
    const blurred = event.type === 'blur';
    if (this.canvasBlurred === blurred) return;
    this.canvasBlurred = blurred;
    if (!this.focusedCell) return;
    if (!this.repaintFocusRing(blurred ? this.focusedCell : null)) this.requestDraw();
  };

  /**
   * Restore fills and persistent rings beneath both focus rectangles. Return false when the
   * canvas needs a full repaint.
   */
  private repaintFocusRing(previous: CellPos | null | undefined): boolean {
    if (!this.canvasHasContent || !this.canvas || this.drawDirty) return false;
    const current = this.ringedCell();
    if (this.cells.mode === 'calendar') {
      if (
        (previous && !('week' in previous)) ||
        (current && !('week' in current))
      )
        return false;
      this.repaintCalendarFocusCell(
        previous && 'week' in previous ? previous : null
      );
      if (current && (!previous || !samePos(previous, current)))
        this.repaintCalendarFocusCell(current);
    } else {
      if (
        (previous && !('row' in previous)) ||
        (current && !('row' in current))
      )
        return false;
      this.repaintMatrixFocusCell(
        previous && 'row' in previous ? previous : null
      );
      if (current && (!previous || !samePos(previous, current)))
        this.repaintMatrixFocusCell(current);
    }
    return true;
  }

  private scheduleDraw = (): void => {
    if (this.drawFrameRequest) return;
    const owner = this.ownerDocument.defaultView;
    if (!owner || !this.isConnected) return;
    const request: OwnedAnimationFrame = { owner, handle: 0 };
    request.handle = owner.requestAnimationFrame(() => {
      if (this.drawFrameRequest !== request) return;
      this.drawFrameRequest = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === owner)
        this.requestDraw();
    });
    this.drawFrameRequest = request;
  };

  private cancelDrawFrame(): void {
    const request = this.drawFrameRequest;
    if (request) request.owner.cancelAnimationFrame(request.handle);
    this.drawFrameRequest = undefined;
  }

  /**
   * Clamp width-derived sizes only. Apply maxCellSize last so it wins even below minCellSize. A
   * single finiteRange would sort inverted bounds. Explicit cellSize bypasses both clamps.
   */
  private clampFitCellSize(size: number): number {
    const floored = finiteRange(
      size,
      FIT_MIN_CELL,
      Math.max(FIT_MIN_CELL, this.minCellSize ?? FIT_MIN_CELL)
    );
    return this.maxCellSize == null
      ? floored
      : Math.min(floored, this.maxCellSize);
  }

  private drawCalendar(): void {
    try { this.painter.withLabelCache(() => this.painter.paintCalendar()); }
    finally { this.layout.paintColumns = undefined; this.layout.paintRows = undefined; }
  }

  private repaintMatrixFocusCell(pos: MatrixCellPos | null): void {
    this.painter.withLabelCache(() => this.painter.paintMatrixFocusCell(pos));
  }

  private repaintCalendarFocusCell(pos: CalendarCellPos | null): void {
    this.painter.withLabelCache(() => this.painter.paintCalendarFocusCell(pos));
  }

  private drawMatrix(): void {
    this.painter.withLabelCache(() => this.painter.paintMatrix());
  }

  /** Shared localized fallback for tooltip and focus text when cellText is absent. */
  private defaultCellText(pos: CellPos): string {
    return 'week' in pos
      ? this.calendarCellText(pos)
      : this.matrixCellText(pos);
  }

  private matrixCellText(pos: MatrixCellPos): string {
    const rowLabel =
      this.cells.matrix.rowLabels[pos.row] ??
      this.localize('heatmapDefaultRowLabel', undefined, {
        n: this.formatLocaleNumber(pos.row + 1),
      });
    const colLabel =
      this.cells.matrix.colLabels[pos.col] ??
      this.localize('heatmapDefaultColLabel', undefined, {
        n: this.formatLocaleNumber(pos.col + 1),
      });
    const v = this.cells.matrix.values[pos.row]?.[pos.col];
    // Signed-domain negatives must announce their painted value.
    const valueText =
      v == null || this.cells.isNoData(v)
        ? this.localize('heatmapNoDataValue')
        : this.formatNumericValue(v);
    return this.localize('heatmapMatrixCellLabel', undefined, {
      row: rowLabel,
      col: colLabel,
      value: valueText,
    });
  }

  private calendarCellText(pos: CalendarCellPos): string {
    const { date, value } = this.cells.calendarCellAt(pos);
    const label = getDateTimeFormat(this.effectiveLocale || undefined, {
      month: 'short',
      day: 'numeric',
      calendar: 'gregory',
      timeZone: 'UTC',
    }).format(parseIsoDate(date));
    const valueText = this.cells.isNoData(value)
      ? this.localize('heatmapNoDataValue')
      : this.formatNumericValue(value);
    return this.localize('heatmapCalendarCellLabel', undefined, {
      date: label,
      value: valueText,
    });
  }

  /** - */
  private resolveCellText(pos: CellPos): string {
    return this.cellText
      ? this.cellText(pos, this.cells.valueAt(pos))
      : this.defaultCellText(pos);
  }

  /**
   * Use the host label's localized selection template for both announcement sinks. A keyboard
   * range extension can announce its proposed selection before the host commits selectedCells.
   */
  private announce(pos: CellPos, isSelectedOverride?: boolean): void {
    const text = this.resolveCellText(pos);
    const isSelected = isSelectedOverride ?? this.selection.contains(pos);
    const announcement = isSelected
      ? this.localize('heatmapSelectedCellLabel', undefined, { cell: text })
      : text;
    this.liveText = announcement;
    this.announcements.announcePolite(announcement);
  }
  @state() private selectionPreview?: ReadonlyMap<string, CellPos>;

  /** Repaints one cell's bounded neighbourhood; false when a complete draw is still required. */
  private repaintCell(pos: CellPos): boolean {
    if (!this.canvasHasContent || !this.canvas || this.drawDirty) return false;
    if ('week' in pos) this.repaintCalendarFocusCell(pos);
    else this.repaintMatrixFocusCell(pos);
    return true;
  }

  /**
   * The measured tooltip border box in CSS pixels includes the gap on the block axis. Zero means
   * placement is still unclamped.
   */
  private tooltipSize = { inline: 0, block: 0 };

  /**
   * Measure caller text and the CSS gap before clamping to the scrollport or base.
   * scheduleAfterUpdate runs outside Lit's update but before paint. The unconstrained nowrap box
   * cannot resize on reposition, so one correction suffices.
   */
  private measureTooltip(): void {
    const tooltip =
      this.shadowRoot?.querySelector<HTMLElement>('[part="tooltip"]');
    if (!tooltip || tooltip.hidden) return;
    const view = this.ownerDocument.defaultView;
    const gap = view
      ? Math.abs(
          finiteNumber(
            Number.parseFloat(view.getComputedStyle(tooltip).marginBlockStart),
            0
          )
        )
      : 0;
    const inline = tooltip.offsetWidth;
    const block = tooltip.offsetHeight + gap;
    if (
      inline === this.tooltipSize.inline &&
      block === this.tooltipSize.block
    )
      return;
    this.tooltipSize = { inline, block };
    this.requestUpdate('tooltipSize');
  }

  private tooltipAnchor(pos: CellPos): { style: Record<string, string>; below: boolean } {
    return heatmapTooltipAnchor(this.layout.cellRect(pos), this.layout.scrollport,
      this.shadowRoot?.querySelector<HTMLElement>('[part="base"]'), this.tooltipSize, this.layout.frozenBands());
  }

  private onPointerMove = (e: PointerEvent): void => {
    const next = this.layout.pointerOnVisibleCells(e) ? this.layout.hitTest(e.offsetX, e.offsetY) : null;
    if (!samePos(this.hoverCell, next)) this.hoverCell = next;
  };

  private onPointerLeave = (): void => {
    this.hoverCell = null;
  };

  private onCanvasClick = (e: MouseEvent): void => {
    if (this.selection.consumeClick(e)) return;
    // A padding click must never activate the keyboard cursor.
    const pos = this.layout.pointerOnVisibleCells(e) ? this.layout.hitTest(e.offsetX, e.offsetY) : null;
    if (!pos) return;
    this.focusedCell = pos;
    this.announce(pos);
    this.selection.emitCellClick(pos);
  };

  private renderAccessibleCells(start: number): TemplateResult {
    if (!this.accessibleCells) return html``;
    const positions = this.cells.positions();
    const tabStop = this.focusedCell ?? positions[0] ?? null;
    const renderedPositions = positions.slice(
      start,
      start + MAX_ACCESSIBLE_HEATMAP_CELLS
    );
    const renderedRows = new Map<number, CellPos[]>();
    for (const pos of renderedPositions) {
      const rowIndex = 'week' in pos ? pos.weekday + 1 : pos.row + 1;
      const row = renderedRows.get(rowIndex);
      if (row) row.push(pos);
      else renderedRows.set(rowIndex, [pos]);
    }
    const rowCount =
      this.cells.mode === 'calendar' ? 7 : this.cells.matrix.rowLabels.length;
    const colCount =
      this.cells.mode === 'calendar'
        ? this.cells.calendar.weekCount
        : this.cells.matrix.colLabels.length;
    const calendar = this.cells.mode === 'calendar' ? this.layout.calendarGeometry() : undefined;
    return html`
      <div
        part="cells"
        role="grid"
        aria-label=${this.internalAriaLabel}
        aria-rowcount=${rowCount}
        aria-colcount=${colCount}
        aria-multiselectable=${this.multiple ? 'true' : nothing}
      >
        ${[...renderedRows].map(
          ([rowIndex, rowPositions]) => html`
            <div class="cell-row" role="row" aria-rowindex=${rowIndex}>
              ${rowPositions.map((pos) => {
                const rect = calendar && 'week' in pos
                  ? calendarCellRect(pos.week, pos.weekday, calendar)
                  : this.layout.accessibleCellRect(pos);
                const key = cellKey(pos);
                const colIndex = 'week' in pos ? pos.week + 1 : pos.col + 1;
                return html`
                  <button
                    part="cell"
                    class="cell"
                    type="button"
                    role="gridcell"
                    aria-colindex=${colIndex}
                    data-cell-key=${key}
                    data-cell-identity=${cellIdentity(pos)}
                    aria-label=${this.resolveCellText(pos)}
                    aria-selected=${this.selection.contains(pos) ? 'true' : 'false'}
                    tabindex=${samePos(tabStop, pos) ? '0' : '-1'}
                    style=${styleMap({
                      insetInlineStart: `${rect.x}px`,
                      insetBlockStart: `${rect.y}px`,
                      inlineSize: `${rect.w}px`,
                      blockSize: `${rect.h}px`,
                    })}
                    @focus=${this.navigation.onCellFocus}
                    @click=${this.navigation.onCellClick}
                    @keydown=${this.navigation.onCellKeyDown}
                  ></button>
                `;
              })}
            </div>
          `
        )}
      </div>
    `;
  }

  private renderLegendScale(range: [number, number] | null): TemplateResult {
    return renderHeatmapLegendScale(this.cells.legendStops, range, value => this.formatNumericValue(value));
  }

  /**
   * Only frozen grids need a scrollport. The accessible grid scrolls with the shared cell
   * canvas. Label bands duplicate painted pixels and stay hidden from assistive technology.
   */
  private renderGridSurface(): TemplateResult {
    const accessibleStart = this.navigation.windowStart();
    // Keep buttons above their own label bands and rows beneath the frozen column header. Rescan
    // selection only when the overlay, geometry or tab stops change.
    const axisTargets = this.memoizedAxisTargets();
    const surface = html`
      <canvas
        part="canvas"
        tabindex=${this.accessibleCells ? '-1' : '0'}
        aria-hidden=${this.accessibleCells ? 'true' : nothing}
        role=${this.accessibleCells ? nothing : 'application'}
        aria-label=${this.accessibleCells
          ? nothing
          : this.internalAriaLabel}
        @pointermove=${this.onPointerMove}
        @pointerleave=${this.onPointerLeave}
        @click=${this.onCanvasClick}
        @keydown=${this.navigation.onKeyDown}
        @focus=${this.onCanvasFocusChange}
        @blur=${this.onCanvasFocusChange}
      ></canvas>
      ${guard([this.overlayRevision, accessibleStart], () => this.renderAccessibleCells(accessibleStart))}
      ${this.layout.freezesRowLabels
        ? html`<canvas part="row-labels" aria-hidden="true"></canvas>`
        : nothing}
      ${axisTargets.rows}
      ${this.layout.freezesColLabels
        ? html`<canvas part="col-labels" aria-hidden="true"></canvas>`
        : nothing}
      ${axisTargets.cols}
    `;
    // A top legend shifts the canvas origin. Use that origin for the overlay, axis buttons and
    // tooltip.
    if (!this.layout.hasScrollport) {
      return this.legendPlacement === 'top' && !this.withoutLegend
        ? html`<div class="surface-frame">${surface}${this.renderTooltip()}</div>`
        : surface;
    }
    // Stack the tooltip with the canvas so cellRect coordinates scroll with the cell.
    // tooltipAnchor handles clipping.
    return html`<div part="grid">
      <div class="grid-stack">${surface}${this.renderTooltip()}</div>
    </div>`;
  }

  private tooltipOverlay?: OverlayHandle;

  private visibleTooltip(): HTMLElement | null {
    return this.renderRoot.querySelector('[part="tooltip"]:not([hidden])');
  }

  private dismissTooltip(): void {
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
    this.hoverCell = null;
    this.sourceTooltip = null;
  }

  private syncTooltipOverlay(): void {
    if (this.visibleTooltip()) {
      this.tooltipOverlay ??= activateNonmodalOverlay({
        host: this,
        panel: () => this.visibleTooltip(),
        onEscape: () => this.dismissTooltip(),
      });
    } else if (this.tooltipOverlay) {
      this.tooltipOverlay.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
    }
  }

  /** Selected and interactive cell counts per row and column, for the label buttons' pressed state. */
  private axisSelectionCounts(): AxisSelectionCounts {
    const counts = { rowTotal: [] as number[], rowSelected: [] as number[], colTotal: [] as number[], colSelected: [] as number[] };
    const selected = this.selection.current;
    for (const pos of this.cells.positions()) {
      const { row, col } = this.selection.coordinates(pos);
      const on = selected.has(cellKey(pos)) ? 1 : 0;
      counts.rowTotal[row] = (counts.rowTotal[row] ?? 0) + 1;
      counts.colTotal[col] = (counts.colTotal[col] ?? 0) + 1;
      counts.rowSelected[row] = (counts.rowSelected[row] ?? 0) + on;
      counts.colSelected[col] = (counts.colSelected[col] ?? 0) + on;
    }
    return counts;
  }

  private axisTargetsMemo?: { deps: readonly unknown[]; value: AxisTargetTemplates };

  /** `renderAxisTargets()`, reused while nothing it reads has changed. */
  private memoizedAxisTargets(): AxisTargetTemplates {
    const deps = [this.overlayRevision, this.layout.paintedMatrix, this.axisFocus, this.layout.axes,
      this.layout.freezesRowLabels, this.layout.freezesColLabels, this.effectiveLocale, this.strings];
    const memo = this.axisTargetsMemo;
    if (memo && memo.deps.every((dep, index) => dep === deps[index])) return memo.value;
    const value = this.renderAxisTargets();
    this.axisTargetsMemo = { deps, value };
    return value;
  }

  private renderAxisTargets(): AxisTargetTemplates {
    const mode = this.layout.axes;
    const geometry = this.layout.paintedMatrix;
    if (mode === 'none' || !geometry) return { rows: nothing, cols: nothing };
    return renderHeatmapAxisTargets({
      mode, geometry,
      rowCount: Math.min(this.cells.matrix.rowLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS),
      colCount: Math.min(this.cells.matrix.colLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS),
      counts: this.axisSelectionCounts(),
      focus: this.axisFocus,
      frozenRows: this.layout.freezesRowLabels,
      frozenCols: this.layout.freezesColLabels,
      label: (axis, index) => (axis === 'row' ? this.cells.matrix.rowLabels : this.cells.matrix.colLabels)[index] ||
        this.localize(axis === 'row' ? 'heatmapDefaultRowLabel' : 'heatmapDefaultColLabel', undefined, { n: this.formatLocaleNumber(index + 1) }),
      onClick: this.onAxisTargetClick,
      onKeyDown: this.onAxisTargetKeyDown,
    });
  }

  /** The axis label button that held focus when the current update began. */
  private axisFocusOrigin?: HTMLElement;

  /**
   * If focus was lost, try the same axis, then the other axis, grid and base. Respect deliberate
   * focus moves.
   */
  private rescueAxisFocus(): void {
    const origin = this.axisFocusOrigin;
    this.axisFocusOrigin = undefined;
    if (!origin || (origin.isConnected && !origin.hasAttribute('disabled'))) return;
    this.scheduleAfterUpdate(() => {
      if (!this.isConnected || !mayRestoreHostFocus(this, origin)) return;
      const root = this.shadowRoot;
      if (!root) return;
      const axis = origin.dataset['axis'];
      const target = root.querySelector<HTMLElement>(`.axis-target[data-axis="${axis}"][tabindex="0"]:enabled`) ??
        root.querySelector<HTMLElement>('.axis-target[tabindex="0"]:enabled') ??
        (this.matrixSource
          ? root.querySelector<HTMLElement>('[data-source-entry]')
          : this.accessibleCells
            ? root.querySelector<HTMLElement>('[part="cell"][tabindex="0"]')
            : root.querySelector<HTMLElement>('[part="canvas"]')) ??
        root.querySelector<HTMLElement>('[part="base"]');
      target?.focus();
    }, 'heatmap-axis-focus');
  }

  private onAxisTargetClick = (event: MouseEvent): void => {
    const target = event.currentTarget as HTMLElement;
    const index = Number(target.dataset['axisIndex']);
    const axis = target.dataset['axis'] === 'row' ? 'row' : 'col';
    this.axisFocus = { ...this.axisFocus, [axis]: index };
    if (axis === 'row') this.toggleRowSelection(index);
    else this.toggleColumnSelection(index);
  };

  private onAxisTargetKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const target = event.currentTarget as HTMLElement;
    const axis = target.dataset['axis'] === 'row' ? 'row' : 'col';
    const buttons = Array.from(target.parentElement!.querySelectorAll<HTMLButtonElement>('.axis-target:not([disabled])'));
    const position = buttons.indexOf(target as HTMLButtonElement);
    const back = axis === 'row' ? 'ArrowUp' : 'ArrowLeft';
    const forward = axis === 'row' ? 'ArrowDown' : 'ArrowRight';
    const nextPosition = event.key === back ? position - 1 : event.key === forward ? position + 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : undefined;
    if (nextPosition === undefined) return;
    event.preventDefault();
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, nextPosition))];
    if (!next || next === target) return;
    target.setAttribute('tabindex', '-1');
    next.setAttribute('tabindex', '0');
    next.focus();
    this.axisFocus = { ...this.axisFocus, [axis]: Number(next.dataset['axisIndex']) };
  };

  /**
   * The frozen scrollport pins geometry to LTR. Restore host direction for tooltip placement and
   * use unicode-bidi: plaintext for the text so RTL hosts preserve number-first values.
   */
  private renderTooltip(): TemplateResult {
    const pos = this.hoverCell;
    const anchor = pos ? this.tooltipAnchor(pos) : null;
    return html`<div
      part="tooltip"
      class=${anchor?.below ? 'tooltip-below' : nothing}
      dir=${pos ? this.effectiveDirection : nothing}
      ?hidden=${!pos}
      style=${styleMap(anchor?.style ?? {})}
      >${pos ? this.resolveCellText(pos) : ''}</div
    >`;
  }

  /** Skip legend layout, the annotation scan and caption localization when hidden. */
  private renderLegend(range: [number, number] | null): TemplateResult {
    const labeledAnnotations = this.cells.annotations.filter((a) => a.label);
    // Keep leading whitespace intact. The legend markup test compares innerHTML verbatim.
    return html`<div part="legend">
          ${this.renderLegendScale(range)}
          ${this.withoutLegendCaption ? nothing : html`<span part="legend-value-label">${this.localizedValueLabel()}</span>`}
          ${labeledAnnotations.map(
            (a) =>
              html`<span part="legend-annotation"
                ><span class="ring-swatch"></span>${a.label}</span
              >`
          )}
          <slot name="legend"></slot>
        </div>`;
  }

  override render(): TemplateResult {
    if (this.matrixSource) {
      if (this.sourceModuleFailed) {
        return html`<div part="base"><p part="source-error">${this.localize('heatmapSourceError')}</p></div>`;
      }
      return this.matrixController && this.sourceView
        ? this.sourceView.renderSource(this as unknown as HeatmapSourceHost, this.sourceMessages)
        : html`<div part="source-status">${this.localize('loading')}</div>`;
    }
    const range = this.cells.range;
    const projectionDescription = this.projectionDescription();
    const legend = this.withoutLegend ? nothing : guard([this.cells.annotations, this.cells.legendStops, range, this.withoutLegendCaption, this.valueLabel, this.valueFormatter, this.effectiveLocale, this.renderMessageLocale, this.strings, lyraLocaleCatalogVersion(this.renderMessageLocale)], () => this.renderLegend(range));
    const legendFirst = this.legendPlacement === 'top';
    return html`
      <div
        part="base"
        tabindex="-1"
        @pointerdown=${this.selection.onPointerDown}
        @pointermove=${this.selection.onPointerMove}
        @pointerup=${this.selection.onPointerUp}
        @pointercancel=${this.selection.onPointerCancel}
        @lostpointercapture=${this.selection.onPointerCancel}
        data-projection-truncated=${this.cells.projectionTruncated ? 'true' : 'false'}
      >
        ${legendFirst ? legend : nothing}
        ${this.renderGridSurface()}
        ${this.accessibleDescription
          ? html`<p id="description" part="description" class="sr-only">${this.accessibleDescription}</p>`
          : nothing}
        ${projectionDescription
          ? html`<span
              id="projection-limit"
              part="projection-limit"
              class="sr-only"
              >${projectionDescription}</span
            >`
          : nothing}
        ${this.layout.hasScrollport || (legendFirst && !this.withoutLegend) ? nothing : this.renderTooltip()}
        <div
          id="live-region"
          part="live-region"
          class="sr-only"
          aria-hidden="true"
          >${this.liveText}</div
        >
        ${legendFirst ? nothing : legend}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-heatmap': LyraHeatmap;
  }
}
