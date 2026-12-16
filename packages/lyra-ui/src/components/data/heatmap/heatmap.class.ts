import { layoutScale } from '../../../internal/layout-scale.js';
import { parseIsoDate as parseIsoDateParts } from '../../../internal/calendar-date.js';
import { matrixRectangle } from './heatmap-matrix-source.js';
import type { HeatmapMatrixSourceController, HeatmapSourceHost, HeatmapSourceMessages } from './heatmap-source-view.js';
import type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile } from './heatmap-matrix-source.js';
export type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile, LyraHeatmapMatrixRangeSelectDetail } from './heatmap-matrix-source.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { getOwnDataDescriptor, readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, isServer, nothing, type PropertyDeclaration, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { nextId, srOnly } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { finiteCount, finiteInteger, finiteNumber, finiteRange, minMax } from '../../../internal/numbers.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { OwnedIntersectionObserver, OwnedResizeObserver, readIntersecting, watchDevicePixelRatio } from '../../../internal/owned-observer.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { getScratchCtx, resolveBoundedCanvasAllocation } from '../../../internal/canvas.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  linearAlpha,
  linearBucket,
  midpointAlpha,
  midpointBucket,
  sqrtStep,
} from './heatmap-scale.js';
import { styles } from './heatmap.styles.js';
import { resolveRgb, formatRgb } from './heatmap-colors.js';
export { hexToRgb, resolveRgb } from './heatmap-colors.js';
import { DEFAULT_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_HEATMAP_DECORATIONS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
export { MAX_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_HEATMAP_DECORATIONS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
import {
  buildCalendarGrid,
  callerLabel,
  parseIsoDate,
  quartileBucket,
  recentCalendarWeeks,
  type CalendarCell,
  type CalendarDay,
} from './calendar-grid.js';
import {
  accessibleMatrixCellRect,
  calendarCellAt as readCalendarCell,
  calendarCellRect,
  calendarDateAt as readCalendarDate,
  isoDateAtOffset,
  calendarValueAt as readCalendarValue,
  firstInteractiveCalendarCell as findFirstInteractiveCalendarCell,
  firstInteractiveMatrixCell as findFirstInteractiveMatrixCell,
  hitTestCalendar as hitTestCalendarGrid,
  hitTestMatrix as hitTestMatrixGrid,
  matrixCellRect,
  nextInteractiveCalendarCell as findNextInteractiveCalendarCell,
  nextInteractiveMatrixCell as findNextInteractiveMatrixCell,
  type CalendarNavigationGeometry,
  type MatrixNavigationGeometry,
} from './heatmap-grid-navigation.js';
import {
  getDateTimeFormat,
} from '../../../internal/intl-cache.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { HeatmapLabelCache } from './heatmap-label-cache.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions, type LyraResolvedCsvTextOptions } from '../../../internal/csv.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { PAD_LEFT, PAD_TOP, ROW_LABEL_INSET, MAX_ROW_LABEL_FRACTION, MAX_COL_LABEL_HEIGHT, COL_LABEL_INSET, labelExtentConverter, STICKY_LABELS, LEGEND_PLACEMENT, AXIS_SELECTION, FALLBACK_NO_DATA_FILL, FALLBACK_STICKY_LABEL_BG, RAMP_STEPS, FALLBACK_SCALE_LO, FALLBACK_SCALE_HI, FALLBACK_LABEL_FONT, CAL_PAD_LEFT, CAL_WEEKDAY_LABEL_INSET, CAL_LABEL_H, CAL_CELL, CAL_GAP, DEFAULT_MATRIX_CELL_SIZE, MAX_MATRIX_ROW_HEIGHT, DEFAULT_ACCESSIBLE_TARGET_SIZE_PX, FIT_MIN_CELL, RING_LINE_WIDTH, FALLBACK_FOCUS_RING_COLOR, FALLBACK_ANNOTATION_COLOR, FALLBACK_SELECTED_COLOR, SCOPED_COLOR, MAX_CANVAS_DIMENSION, MAX_CANVAS_PIXELS, ARROW_KEYS, ignoresGridKey, GRID_KEYS, MS_PER_DAY, CAL_MONTH_LABEL_GAP, optionalCellSizeConverter, DEFAULT_MATRIX_DATA, normalizeCellSizeClamp, bucketCountConverter, mixRgb, type CalendarSpacingProperty, CALENDAR_SPACING_PROPERTIES } from './heatmap-config.js';
import { legendStopsChanged } from './heatmap-model.js';
import type { LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, OwnedAnimationFrame, HeatmapMode, HeatmapScale, HeatmapCalendarData, HeatmapData, MatrixCellPos, CalendarCellPos, CellPos, HeatmapAnnotation, HeatmapLegendStop, HeatmapSelectedCell, HeatmapSelectionSource, LyraHeatmapCellClickDetail, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapCalendarGeometry, LyraHeatmapEventMap, LyraHeatmapExportFormat } from './heatmap-model.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_heatmapCalendarCellLabel, LYRA_DEFAULT_heatmapCalendarLabel, LYRA_DEFAULT_heatmapDecorationLimit, LYRA_DEFAULT_heatmapDefaultColLabel, LYRA_DEFAULT_heatmapDefaultRowLabel, LYRA_DEFAULT_heatmapInputLimit, LYRA_DEFAULT_heatmapMatrixCellLabel, LYRA_DEFAULT_heatmapMatrixLabel, LYRA_DEFAULT_heatmapNoDataValue, LYRA_DEFAULT_heatmapProjectionLimit, LYRA_DEFAULT_heatmapSelectedCellLabel, LYRA_DEFAULT_heatmapSelectedCount, LYRA_DEFAULT_heatmapSourceError, LYRA_DEFAULT_heatmapSourceExactWindow, LYRA_DEFAULT_heatmapSourceKeyboardHelp, LYRA_DEFAULT_heatmapSourceMax, LYRA_DEFAULT_heatmapSourceMean, LYRA_DEFAULT_heatmapSourceMin, LYRA_DEFAULT_heatmapSourceRangeLabel, LYRA_DEFAULT_heatmapSourceSummary, LYRA_DEFAULT_heatmapValueLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_sentencePair } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
export type { CalendarCellPos, HeatmapAnnotation, HeatmapCalendarData, HeatmapData, HeatmapLegendStop, HeatmapMatrixData, HeatmapMode, HeatmapScale, HeatmapSelectedCell, HeatmapSelectionChangeDetail, HeatmapSelectionSource, LyraHeatmapCalendarGeometry, LyraHeatmapCellClickDetail, LyraHeatmapEventMap, LyraHeatmapExportFormat, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, MatrixCellPos } from './heatmap-model.js';

/** Transient pointer/keyboard state that neither re-renders the accessible cell overlay nor
 *  rebuilds the host summary semantics. Axis-label focus only moves the axis buttons' tab stop. */
type AxisTargetTemplates = { readonly rows: TemplateResult | typeof nothing; readonly cols: TemplateResult | typeof nothing };
/** 2024-01-07, a Sunday: weekday `n` is named from this date plus `n` days. */
const WEEKDAY_NAME_ANCHOR = Date.UTC(2024, 0, 7);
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

  private get cellBudget(): number { return Math.max(1, Math.min(100_000, finiteCount(this.maxCells, MAX_HEATMAP_CELLS))); }

  private get effectiveMode(): HeatmapMode {
    return this.dataField('kind') === 'calendar' ? 'calendar' : 'matrix';
  }

  /** An own data field of the caller's `data` record. `data` is identity-owned rather than
   *  snapshotted, so a null record, a revoked proxy or a throwing accessor must read as absent
   *  instead of throwing out of an update or a paint. */
  private dataField(key: PropertyKey): unknown {
    const data: unknown = this.data;
    return data !== null && typeof data === 'object' ? readOwnDataValue(data, key) : undefined;
  }

  /** A calendar-mode callback from `data`, or `undefined` when absent or not a function. */
  private calendarCallback<T extends (...args: never[]) => unknown>(key: keyof HeatmapCalendarData): T | undefined {
    if (this.effectiveMode !== 'calendar') return undefined;
    const value = this.dataField(key);
    return typeof value === 'function' ? (value as T) : undefined;
  }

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

  /** `stickyLabels` restricted to the mode it applies to. One gate for render and paint alike, so
   *  switching `data` to a calendar can never leave a frozen band or a scrollport behind. */
  private get effectiveStickyLabels(): LyraHeatmapStickyLabels {
    return this.effectiveMode === 'matrix' ? this._stickyLabels : 'none';
  }

  private get freezesRowLabels(): boolean {
    const sticky = this.effectiveStickyLabels;
    return sticky === 'rows' || sticky === 'both';
  }

  private get freezesColLabels(): boolean {
    const sticky = this.effectiveStickyLabels;
    return sticky === 'cols' || sticky === 'both';
  }

  /** Column band resolved during the last draw, mirroring `resolvedRowLabelWidth`. */
  private resolvedColLabelHeight = PAD_TOP;

  /** Normalized rotation in degrees: finite, clamped to `[0, 90]`. */
  private get effectiveColLabelRotation(): number {
    if (typeof this.colLabelRotation !== 'number') return 0;
    const degrees = finiteNumber(this.colLabelRotation, 0);
    return Math.min(90, Math.max(0, degrees));
  }

  /** Gutter resolved during the last draw, so hit-testing between draws agrees with what was
   *  painted. Only ever differs from the default while `rowLabelWidth="auto"`. */
  private resolvedRowLabelWidth = PAD_LEFT;

  private axisTargetSize(axis: 'rows' | 'cols'): number {
    const selection = this.effectiveAxisSelection;
    return selection === axis || selection === 'both' ? this.accessibleTargetSizePx : 0;
  }

  private matrixLabelExtent(requested: number | 'auto' | undefined, measured: number, fallback: number, axis: 'rows' | 'cols'): number {
    const size = requested === 'auto' ? measured : finiteNumber(requested ?? fallback, fallback);
    return Math.max(size >= 0 ? size : fallback, this.axisTargetSize(axis));
  }

  private get matrixPadLeft(): number {
    return this.matrixLabelExtent(this.rowLabelWidth, this.resolvedRowLabelWidth, PAD_LEFT, 'rows');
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
    if (this.matrixSource || this.effectiveMode !== 'matrix') return undefined;
    return this.lastPaintedMatrixGeometry;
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
    if (this.effectiveMode !== 'calendar') return undefined;
    return this.lastPaintedCalendarGeometry;
  }
  /** Intentionally inert, for the same reason as the `matrixGeometry` setter: a stray assignment
   *  or template binding must not throw from inside framework internals. */
  set calendarGeometry(_value: Readonly<LyraHeatmapCalendarGeometry> | undefined) {
    // Deliberate no-op; see getter doc comment above.
  }

  /** The geometry the last `drawCalendar()` pass painted with; `undefined` until that draw. */
  private lastPaintedCalendarGeometry?: Readonly<LyraHeatmapCalendarGeometry>;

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
      const rowBand = this.frozenBandCanvas('row-labels');
      const colBand = this.frozenBandCanvas('col-labels');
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

  /** `exportData('csv')`'s worker: one header row plus one data row per real (non-no-data) cell,
   *  reading `data` directly rather than any bounded render cache. */
  private exportCsv(options: LyraResolvedCsvTextOptions): string {
    if (this.matrixSource) return this.matrixController && this.sourceView ? this.sourceView.sourceCsv(this as unknown as HeatmapSourceHost, options) : '';
    const data = this.data;
    // Unbounded by the render cap, but read through the same guarded own-data descriptors as the
    // render path, so a malformed record (a null day, a non-array row) is skipped instead of throwing.
    const own = (value: unknown, key: PropertyKey): unknown => {
      if (!value || typeof value !== 'object') return undefined;
      const descriptor = getOwnDataDescriptor(value, key);
      return typeof descriptor === 'object' ? descriptor.value : undefined;
    };
    // The populated indices below `length`, ascending. Enumerating own keys keeps the work
    // proportional to the entries that exist, so a sparse array or a hostile `length` cannot turn
    // the export into a loop over billions of holes.
    const indices = (value: unknown): number[] => {
      if (!value || typeof value !== 'object') return [];
      const count = own(value, 'length');
      const length = finiteCount(typeof count === 'number' ? count : 0, 0);
      let keys: string[];
      try { keys = Object.keys(value); } catch { return []; }
      const result: number[] = [];
      for (const key of keys) {
        const index = Number(key);
        if (Number.isInteger(index) && index >= 0 && index < length && String(index) === key) result.push(index);
      }
      return result.sort((a, b) => a - b);
    };
    const text = (value: unknown): string =>
      value != null && typeof value !== 'object' && typeof value !== 'function' ? String(value) : '';
    if (own(data, 'kind') === 'calendar') {
      const header = csvRow(['date', 'value'], options);
      const days = own(data, 'days');
      const rows: string[] = [];
      // First numeric record per date owns it, as in the painted calendar; a later duplicate is
      // not exported a second time.
      const seen = new Set<string>();
      for (const index of indices(days)) {
        const day = own(days, String(index));
        const date = own(day, 'date');
        const value = own(day, 'value');
        if (typeof date !== 'string' || typeof value !== 'number' || seen.has(date)) continue;
        if (!parseIsoDateParts(date)) continue;
        seen.add(date);
        if (!this.isNoData(value)) rows.push(csvRow([date, value], options));
      }
      return csvLines([header, ...rows], options);
    }
    const header = csvRow(['row', 'column', 'value'], options);
    const rows: string[] = [];
    const rowLabels = own(data, 'rowLabels');
    const colLabels = own(data, 'colLabels');
    const values = own(data, 'values');
    for (const rowIndex of indices(values)) {
      const rowValues = own(values, String(rowIndex));
      const rowLabel = text(own(rowLabels, String(rowIndex)));
      for (const colIndex of indices(rowValues)) {
        const value = own(rowValues, String(colIndex));
        if (typeof value !== 'number' || this.isNoData(value)) continue;
        rows.push(csvRow([rowLabel, text(own(colLabels, String(colIndex))), value], options));
      }
    }
    return csvLines([header, ...rows], options);
  }

  /** The geometry the last `drawMatrix()` pass painted with, frozen and shared with the
   *  `lr-matrix-geometry-change` detail. `undefined` until the first draw, which is what gates
   *  `matrixGeometry` returning a real value only once there is a draw to describe. Also backs the
   *  event's change detection, so a same-valued redraw (a color-only update, an unrelated data
   *  change) does not refire it. */
  private lastPaintedMatrixGeometry?: Readonly<LyraHeatmapMatrixGeometryChangeDetail>;

  private get matrixPadTop(): number {
    return this.matrixLabelExtent(this.colLabelHeight, this.resolvedColLabelHeight, PAD_TOP, 'cols');
  }

  /** Tallest rotated column label plus inset, floored at the built-in band and capped so labels can
   *  never crowd out the matrix. The column mirror of `measureRowLabelWidth()`. */
  private measureColLabelHeight(cs: CSSStyleDeclaration): number {
    const labels = this.matrixColLabels;
    if (labels.length === 0) return PAD_TOP;
    const ctx = getScratchCtx(this.ownerDocument);
    if (!ctx) return PAD_TOP;
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    const interval = finiteInteger(this.colLabelInterval, 1, 1);
    for (let index = 0; index < labels.length; index += interval) {
      widest = Math.max(widest, this.labelWidth(ctx, labels[index] ?? ''));
    }
    // Horizontal labels need only their line box, so the built-in band already covers them; a
    // rotated label's vertical extent is its width projected through the rotation.
    const radians = (this.effectiveColLabelRotation * Math.PI) / 180;
    const projected = widest * Math.sin(radians);
    // Floor last, so the built-in band always wins over the ceiling rather than a small grid
    // resolving to something shorter than the default.
    return Math.max(
      PAD_TOP,
      Math.min(Math.ceil(projected) + COL_LABEL_INSET, MAX_COL_LABEL_HEIGHT),
    );
  }

  /** Widest row label plus insets, floored at the built-in gutter and capped so labels can never
   *  crowd out the matrix itself. Measured against the same font the labels are drawn with. */
  private measureRowLabelWidth(cs: CSSStyleDeclaration): number {
    const labels = this.matrixRowLabels;
    if (labels.length === 0) return PAD_LEFT;
    const ctx = getScratchCtx(this.ownerDocument);
    if (!ctx) return PAD_LEFT;
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    for (const label of labels) widest = Math.max(widest, this.labelWidth(ctx, label ?? ''));
    const hostWidth = this.clientWidth;
    // The host-fraction ceiling never undercuts the built-in gutter on a narrow host.
    const cap = hostWidth > 0 ? Math.max(PAD_LEFT, hostWidth * MAX_ROW_LABEL_FRACTION) : Number.POSITIVE_INFINITY;
    return Math.min(Math.max(PAD_LEFT, Math.ceil(widest) + ROW_LABEL_INSET * 2), cap);
  }

  private labelCache?: HeatmapLabelCache;

  /** A paint never retains metrics across font loading, layout, theme or document changes. */
  private withLabelCache(paint: () => void): void {
    const previous = this.labelCache;
    this.labelCache = new HeatmapLabelCache();
    try { paint(); } finally { this.labelCache = previous; }
  }

  private labelWidth(ctx: CanvasRenderingContext2D, label: string): number {
    return this.labelCache?.width(ctx, label) ?? ctx.measureText(label).width;
  }

  private ellipsize(ctx: CanvasRenderingContext2D, label: string, maxWidth: number): string {
    return this.labelCache?.clip(ctx, label, maxWidth, () => this.ellipsizeLabel(ctx, label, maxWidth)) ??
      this.ellipsizeLabel(ctx, label, maxWidth);
  }

  /** Trims `label` to fit `maxWidth`, ending in an ellipsis. Returns `''` when not even one
   *  character plus the ellipsis fits, which is honest: a single clipped glyph reads as data. */
  private ellipsizeLabel(ctx: CanvasRenderingContext2D, label: string, maxWidth: number): string {
    if (maxWidth <= 0) return '';
    if (this.labelWidth(ctx, label) <= maxWidth) return label;
    const characters = [...label];
    const shortened = (kept: number): string => `${characters.slice(0, kept).join('')}…`;
    let fits = 0;
    let most = characters.length - 1;
    while (fits < most) {
      const kept = (fits + most + 1) >> 1;
      if (this.labelWidth(ctx, shortened(kept)) <= maxWidth) fits = kept;
      else most = kept - 1;
    }
    return fits > 0 || this.labelWidth(ctx, '…') <= maxWidth ? shortened(fits) : '';
  }

  /** Calendar weekday gutter resolved by the last draw. Keeping the measured `'auto'` value as
   * painted state means resize/hit-test paths share one result instead of independently measuring. */
  private resolvedCalendarWeekdayLabelWidth = CAL_PAD_LEFT;

  private get calendarPadLeft(): number {
    const requested = this.calendarWeekdayLabelWidth;
    if (requested === 'auto') return this.resolvedCalendarWeekdayLabelWidth;
    return requested ?? CAL_PAD_LEFT;
  }

  /** Widest rendered weekday label plus insets, with the same non-shrinking and host-fraction
   * safety bounds as the matrix row-label gutter. */
  private measureCalendarWeekdayLabelWidth(cs: CSSStyleDeclaration): number {
    const ctx = getScratchCtx(this.ownerDocument);
    if (!ctx) return CAL_PAD_LEFT;
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    let widest = 0;
    for (const label of this.weekdayLabels()) {
      if (label) widest = Math.max(widest, this.labelWidth(ctx, label));
    }
    const hostWidth = this.clientWidth || 0;
    const cap =
      hostWidth > 0
        ? Math.max(CAL_PAD_LEFT, hostWidth * MAX_ROW_LABEL_FRACTION)
        : Number.POSITIVE_INFINITY;
    return Math.min(
      Math.max(
        CAL_PAD_LEFT,
        Math.ceil(widest) + CAL_WEEKDAY_LABEL_INSET * 2
      ),
      cap
    );
  }

  private get matrixRowLabels(): readonly string[] {
    return this.cachedMatrixData.rowLabels;
  }

  private get matrixColLabels(): readonly string[] {
    return this.cachedMatrixData.colLabels;
  }

  private get matrixValues(): readonly (readonly number[])[] {
    return this.cachedMatrixData.values;
  }

  private get calendarDays(): readonly CalendarDay[] {
    // buildCalendarGrid() reads the days through guarded own-data descriptors itself.
    return this.effectiveMode === 'calendar' ? ((this.dataField('days') ?? []) as readonly CalendarDay[]) : [];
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
      (this.effectiveMode === 'calendar' ? CAL_CELL : DEFAULT_MATRIX_CELL_SIZE)
    );
  }

  set cellSize(value: number | undefined | null) {
    const oldValue = this._cellSize;
    // A non-finite, zero, or negative explicit size would divide-by-zero (or draw inverted
    // geometry) in every cell-position calculation derived from it -- calendar mode's
    // columnXFor()/navigation helpers/calendarCellSize() and matrix mode's matrixCellSize()
    // all divide by cellSize (directly or via + the calendar gap). Clamp to a sane positive floor, falling
    // back to the current mode-appropriate default (mirroring the getter's own fallback) for a
    // non-finite input.
    this._cellSize =
      value == null
        ? undefined
        : finiteRange(
            value,
            this.effectiveMode === 'calendar'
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
   * Whether the consumer has declared signed data, by pinning `domain` or anchoring `midpoint`.
   *
   * This gates the negative-value contract. By default a negative value is no-data, matching the
   * long-documented `-1` sentinel -- a matrix of counts has no meaningful negative and consumers
   * rely on that. A consumer who supplies a domain or midpoint has explicitly said the data is
   * signed, at which point silently dropping the whole negative half (32.7% of cells in the report
   * that prompted this) is the defect, not the feature. In signed mode only a non-finite value is
   * no-data; an absent matrix cell reads as `NaN`, so it stays no-data in both modes.
   * Live domain or midpoint changes refresh this sentinel without requiring replacement data.
   */
  private get signedDomain(): boolean {
    return this.resolvedDomain() !== null || this.effectiveMidpoint !== undefined;
  }

  /** The pinned `domain` as an ascending pair, or `null` when it is unset or unusable: not a
   *  two-entry array, a non-finite or unreadable bound, or a degenerate pair. Only a usable domain pins the
   *  ramp, and only a usable domain declares signed data. */
  private resolvedDomain(): [number, number] | null {
    const pinned: unknown = this.domain;
    if (!isRuntimeArray(pinned) || readOwnArrayLength(pinned) !== 2) return null;
    const lo = readOwnDataValue(pinned, '0'), hi = readOwnDataValue(pinned, '1');
    if (typeof lo !== 'number' || typeof hi !== 'number' || !Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) return null;
    return lo < hi ? [lo, hi] : [hi, lo];
  }

  /** `midpoint` when it is a finite number; anything else leaves plain normalization. */
  private get effectiveMidpoint(): number | undefined {
    const anchor = this.midpoint;
    return typeof anchor === 'number' && Number.isFinite(anchor) ? anchor : undefined;
  }

  /** Ramp position in `[0, 1]` for `value`, midpoint-anchored when `midpoint` is set. Every fill
   *  path goes through this pair so the diverging anchor can never apply to some cells and not
   *  others. */
  private rampAlpha(value: number, lo: number, hi: number): number {
    const anchor = this.effectiveMidpoint;
    return anchor === undefined
      ? linearAlpha(value, lo, hi)
      : midpointAlpha(value, lo, hi, anchor);
  }

  /** `rampAlpha`'s discrete twin, for a `colorSteps` ramp. */
  private rampBucket(value: number, lo: number, hi: number, steps: number): number {
    const anchor = this.effectiveMidpoint;
    return anchor === undefined
      ? linearBucket(value, lo, hi, steps)
      : midpointBucket(value, lo, hi, anchor, steps);
  }

  /** Whether `value` paints as no-data, honoring the signed-domain contract above. */
  private isNoData(value: number): boolean {
    if (!Number.isFinite(value)) return true;
    return value < 0 && !this.signedDomain;
  }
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
   * When both clamps are set and `maxCellSize < minCellSize`, the ceiling wins — the same
   * precedence `finiteRange()` itself applies.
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
  /**
   * Calendar mode only (no-op in matrix mode): anchors the calendar grid at
   * a different weekday instead of always Sunday — `0`-`6`, same numbering
   * as `CalendarCellPos.weekday` (`0` Sunday .. `6` Saturday, matching
   * `CalendarCell.weekday`'s existing convention). Threaded into
   * `buildCalendarGrid()`. Defaults to `0` (Sunday). Normalized into `[0, 6]` via modulo wrap (not
   * clamp) -- mirrors `buildCalendarGrid()`'s own `(x + 7) % 7` weekday-wrapping
   * convention (already used elsewhere in this file), so e.g. `7` wraps to `0`
   * (Sunday) and `-1` wraps to `6` (Saturday) rather than being clamped to the
   * nearest in-range end. A non-finite input falls back to `0`.
   */
  private get normalizedFirstDayOfWeek(): number {
    return (
      ((finiteInteger(this.effectiveMode === 'calendar' ? (this.dataField('firstDayOfWeek') as number | undefined) ?? 0 : 0, 0) % 7) + 7) % 7
    );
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
   * to the host's `aria-label`, and adds no selected suffix to the keyboard announcement,
   * 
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
    this.toggleSelectionAxis(row, true);
  }

  /** Proposes toggling all interactive cells in one column (calendar: zero-based week column).
   * An entirely selected column is cleared; otherwise it is added. No-op outside multiple mode. */
  toggleColumnSelection(col: number): void {
    this.toggleSelectionAxis(col, false);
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
  /** Overrides the weekday-axis label text in calendar mode -- receives the real JS weekday index
   *  (`0` Sunday .. `6` Saturday) for a row that would otherwise render a label (today, only rows
   *  1/3/5 relative to `firstDayOfWeek` ever do) and, when it returns a string, uses it instead of
   *  the built-in `Intl.DateTimeFormat`-derived short weekday name. Unset (the default) uses the locale-derived name. */
  private get calendarWeekdayLabelText():
    | ((jsWeekday: number) => string | undefined)
    | undefined {
    return this.calendarCallback('weekdayLabelText');
  }
  /** Calendar weekday-gutter override, normalized at the runtime data boundary. The discriminated
   * record is a property-only API, so malformed JS still needs the same fail-safe behavior the
   * matrix gutter's attribute converter provides. */
  private get calendarWeekdayLabelWidth(): number | 'auto' | undefined {
    const value = this.effectiveMode === 'calendar' ? this.dataField('weekdayLabelWidth') : undefined;
    if (value === 'auto') return value;
    if (typeof value !== 'number') return undefined;
    const resolved = finiteNumber(value, CAL_PAD_LEFT);
    return resolved >= 0 ? resolved : undefined;
  }
  /** Overrides the month-axis label text in calendar mode -- receives the real JS month index
   *  (`0` January .. `11` December) and full year for a month boundary that would otherwise
   *  render a label and, when it returns a string, uses it instead of the built-in
   *  `Intl.DateTimeFormat`-derived short month name. Mirrors `weekdayLabelText`'s exact
   *  override-with-fallback shape -- unset (the default) uses the `toLocaleString(effectiveLocale, ...)`-derived name. */
  private get calendarMonthLabelText():
    | ((jsMonth: number, year: number) => string | undefined)
    | undefined {
    return this.calendarCallback('monthLabelText');
  }
  /** A discrete array (≥2) of CSS colors used as exact ramp steps instead of linearly
   *  interpolating between the two `--lr-heatmap-scale-lo`/`-hi` endpoints — lets a consumer
   *  bring a validated, non-linear (or simply non-2-endpoint) sequential palette. Governs both
   *  `mode`s and both `scale` values, discretizing whichever scale would otherwise interpolate
   *  continuously into `colorSteps.length` buckets instead. Unset (the default, or fewer than 2
   *  entries) keeps the 2-endpoint interpolation. Invalid entries use the canvas
   *  fallback color and prevent the custom legend gradient from being assigned. */
  @property({ attribute: false }) colorSteps?: readonly string[];
  /**
   * Calendar mode only: overrides the x-origin (canvas-local CSS px) of week
   * column `index` (0-based, same indexing as `CalendarCellPos.week`).
   * Consulted consistently by every calendar-mode geometry call site —
   * drawing, hit-testing, the keyboard focus ring, and month-label
   * positioning — via the private `columnXFor()` helper, so painted
   * geometry and pointer hit-testing never disagree. Lets a consumer
   * pixel-align a calendar's week columns with a sibling chart's bars by
   * supplying that chart the same coordinate function. Unset (the default)
   * keeps the evenly-spaced `calendarPadLeft + week * (cellSize + gap)`
   * formula, where `gap` is the original 2px unless `cellGapX` was set explicitly, and whose
   * default `calendarPadLeft` remains the original 28px. Ignored in matrix mode.
   */
  private get calendarColumnX(): ((index: number) => number) | undefined {
    return this.calendarCallback('columnX');
  }
  /**
   * Calendar mode only: overrides the y-origin (canvas-local CSS px) of
   * weekday row `weekday` (0-based, same indexing as
   * `CalendarCellPos.weekday`). The vertical analogue of `columnX` — consulted
   * consistently by every calendar-mode geometry call site that computes a
   * cell's y-coordinate from its weekday — drawing, hit-testing, and the
   * keyboard focus ring — via the private `rowYFor()` helper (mirroring
   * `columnXFor()`'s exact dispatch-with-computed-fallback shape). Also
   * consulted at `weekday = 7` (one past the last row) to size the canvas's
   * height, mirroring how `columnX` is consulted at `week = weekCount` to
   * size its width — so a function that spaces rows out further than the
   * default formula still gets a canvas tall enough to paint every row.
   * Unset (the default) uses the evenly-spaced `CAL_LABEL_H + weekday *
   * (cellSize + gap)` formula, where `gap` is the original 2px unless `cellGapY` was set
   * explicitly. Ignored in matrix mode.
   */
  private get calendarRowY(): ((weekday: number) => number) | undefined {
    return this.calendarCallback('rowY');
  }

  // Selects the CELL canvas specifically, not merely the first canvas in the shadow root: a
  // frozen `stickyLabels` band is a canvas too, and a bare `canvas` selector would silently start
  // resolving to a band if the template order ever changed.
  @query('[part="canvas"]') private canvas?: HTMLCanvasElement;
  // Owner-realm observers: constructed from the host's current window on every connect and
  // guarded against deliveries from a retired connection or document.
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
    // Repaints when prefers-color-scheme flips or an ancestor mutation changes a theme token the
    // canvas reads. The controller registers itself with the host via addController().
    new ThemeWatcher(this, () => this.onThemeSignal());
    // Armed only after every field initializer has run, so the declared defaults of
    // cellGapX/cellGapY/cellRadius (which reach requestUpdate() through Lit's accessors) never
    // count as an explicit calendar-mode request. See `explicitCalendarSpacing()`.
    this.calendarSpacingTrackingArmed = true;
  }

  /** Deliberately declared without an initializer: under `useDefineForClassFields: false` it stays
   *  `undefined` until the constructor body arms it, after the property defaults were assigned. */
  private calendarSpacingTrackingArmed?: boolean;
  /** Spacing properties the consumer assigned (property or attribute) after construction. A
   *  pre-upgrade instance property is replayed by Lit through the same setter, so it counts too. */
  private explicitCalendarSpacingProperties?: Set<PropertyKey>;

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration
  ): void {
    // Writing its own generated host semantics happens inside this update; that is not a new
    // presentation change, and naming it would defeat the selection-only repaint below.
    if (name === LYRA_CONTEXT_UPDATE && this.syncingGeneratedSemantics) return;
    // `changed.has()` in willUpdate() also reports the first update's declared defaults, so it
    // cannot tell an explicit assignment apart from the default; the setter call can.
    if (this.calendarSpacingTrackingArmed && name !== undefined && CALENDAR_SPACING_PROPERTIES.has(name)) {
      const explicit = (this.explicitCalendarSpacingProperties ??= new Set());
      // Becoming explicit changes calendar geometry even when the value equals the declared
      // default (an explicit 1px gap replaces the calendar's own 2px), so it always updates.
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

  /** The consumer's explicit spacing value for calendar mode, or `undefined` when the property
   *  was never assigned (or was cleared back to `null`/`undefined`, e.g. by removing the
   *  attribute) — in which case calendar mode keeps its own original spacing. */
  private explicitCalendarSpacing(name: CalendarSpacingProperty): number | undefined {
    if (!this.explicitCalendarSpacingProperties?.has(name)) return undefined;
    const value = this[name] as number | null | undefined;
    return value == null ? undefined : value;
  }
  /** The current value range, refreshed once per update cycle by `willUpdate()`. See `computeValueRange()`. */
  private cachedValueRange: [number, number] | null = null;
  private cachedMatrixData: {
    rowLabels: readonly string[];
    colLabels: readonly string[];
    values: readonly (readonly number[])[];
    truncated: boolean;
  } = { rowLabels: [], colLabels: [], values: [], truncated: false };
  /**
   * The calendar-mode grid layout, cached across paints and rebuilt when the data,
   * cell budget or effective locale changes. `buildCalendarGrid()` parses and filters dates,
   * then sorts cells for the month labels, so recomputing it from
   * `drawCalendar()`, `hitTestCalendar()`, `calendarCellAt()`, and
   * `onCalendarKeyDown()` independently would redo that work 2-4x for a
   * single hover/click/keydown.
   */
  private fullCalendarGrid = buildCalendarGrid(this.calendarDays);
  private cachedCalendarGrid = this.fullCalendarGrid;
  private calendarWindowChanged = false;
  private lastUpdatedLocale?: string;
  private cachedCalendarSortedValues: number[] = [];
  private cachedCalendarCellsByPos = new Map<string, CalendarCell>();
  private cachedCalendarCellsByDate = new Map<string, CalendarCell>();
  private cachedAnnotations: readonly HeatmapAnnotation[] = [];
  /**
   * Dev-mode-only: warns when `legendStops` describes colors the cells are not actually painted
   * from.
   *
   * `colorSteps` supplies the cell ramp and `legendStops` supplies the key, deliberately without
   * feeding back into each other -- that independence is what lets a `cellColor` consumer describe
   * a ramp the grid no longer uses. The cost is that a consumer building a diverging ramp supplies
   * both by hand and nothing checks they agree, so a legend can confidently label colors that never
   * appear. A wrong legend is worse than no legend, because the reader trusts it, and the mismatch
   * is invisible both in review and at runtime.
   *
   * Warning rather than deriving one from the other: deriving would silently change what an
   * existing `colorSteps`-only consumer sees, and would also break the deliberate `cellColor`
   * escape hatch. This keeps every current behavior and only makes the disagreement audible.
   * Compares only the stops that carry a color -- a caption-only stop describes no color at all --
   * and, among those, only the ones that did not opt out via `partOfRamp: false`.
   */
  private warnOnLegendRampMismatch(): void {
    const rampColors = this.cachedColorSteps.map((color) => sanitizeCssColor(color) ?? color);
    if (rampColors.length === 0) return;
    const legendColors = this.cachedLegendStops
      .filter((stop) => Boolean(stop.color) && stop.partOfRamp !== false)
      .map((stop) => sanitizeCssColor(stop.color ?? '') ?? stop.color ?? '');
    if (legendColors.length === 0) return;
    const sameLength = legendColors.length === rampColors.length;
    const sameOrder = sameLength && legendColors.every((color, index) => color === rampColors[index]);
    if (sameOrder) return;
    devWarnOnce(
      'lyra-heatmap-legend-ramp-mismatch',
      `<${this.localName}>: legendStops describes ${legendColors.length} colour(s) that do not ` +
        `match the ${rampColors.length} colorSteps the cells are painted from, so the legend may ` +
        'misdescribe the ramp. Supply legendStops built from the same array as colorSteps, or ' +
        'omit it to keep the built-in gradient key.'
    );
  }

  private cachedLegendStops: readonly HeatmapLegendStop[] = [];
  private cachedColorSteps: readonly string[] = [];
  private cachedCalendarAnnotationDates = new Set<string>();
  private cachedMatrixAnnotationPositions = new Set<string>();
  private decorationProjectionTruncated = false;
  /**
   * Every grid position's ISO date, indexed by `week * 7 + weekday`, rebuilt alongside
   * `cachedCalendarCellsByPos` whenever the grid itself is. Populating `CalendarCellPos.date` from
   * a flat array keeps that field an O(1) string read at every call site — crucially inside
   * `drawCalendar()`'s inner loop, where computing it per cell would be a `new Date()` plus a
   * `toISOString()` for all ~365 positions of a year grid on *every* repaint (hover, resize, theme
   * change). Built once per grid change instead, which is the same order of work
   * `buildCalendarGrid()` already does on that same path. Covers gap positions too, so a day
   * missing from `days` still resolves to its real date.
   */
  private cachedCalendarDateByPos: string[] = [];
  private cachedColumnGeometry?: {
    callback: HeatmapCalendarData['columnX'];
    padLeft: number;
    cellSize: number;
    gap: number;
    weekCount: number;
    positions: readonly number[];
  };
  private cachedRowGeometry?: {
    callback: HeatmapCalendarData['rowY'];
    cellSize: number;
    gap: number;
    positions: readonly number[];
  };
  private accessibleIndex?: { positions: readonly CellPos[]; byKey: ReadonlyMap<string, number> };
  private cachedRamp: {
    key: string;
    colors: string[];
    loRgb: [number, number, number, number];
    hiRgb: [number, number, number, number];
  } | null = null;
  /** Set after a complete canvas pass. Focus movement can then repaint only the old/new cell
   * rectangles instead of clearing and repainting an entire dense heatmap. */
  private canvasHasContent = false;
  private canvasVisible = true;
  private drawDirty = false;

  /** Bumped on every update except a hover-only one; keys the accessible-cell overlay. */
  private overlayRevision = 0;
  /** The cell currently under the pointer (`null` when not hovering one) — drives `[part="tooltip"]`. */
  @state() private hoverCell: CellPos | null = null;
  /** The roving keyboard-focus cell cursor, moved by arrow keys — drives the
   *  canvas-drawn focus ring, aria-hidden mirror, and light-DOM announcement. */
  @state() private focusedCell: CellPos | null = null;
  /** Text mirrored in `[part="live-region"]`, refreshed on every focus move. */
  @state() private liveText = '';
  private accessibleTargetSizePx = DEFAULT_ACCESSIBLE_TARGET_SIZE_PX;
  private pendingAccessibleFocus: CellPos | 'base' | 'canvas' | undefined;
  private pendingAccessibleFocusOrigin: Element | undefined;
  /** The signed-data contract the last plain render used. */
  private renderedSignedDomain = false;
  private restoringAccessibleFocus = false;
  private accessibleFocusGeneration = 0;
  /** The accessible-focus restore waiting for its after-update turn (see `updated()`). */
  private queuedAccessibleFocus?: { pending: CellPos | 'base' | 'canvas'; origin: Element | undefined; generation: number };
  /** The name copied onto the internal grid/application role owner: an authored host label, or the
   *  generated summary when none was authored or the authored one is only whitespace. An explicit
   *  empty `aria-label=""` stays the author's deliberate opt-out. */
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
  /** Projects a host `aria-describedby` (IDREFs or `ariaDescribedByElements`) onto whichever
   *  internal element owns the role -- the canvas, the `accessibleCells` grid, or in source mode
   *  the overview canvas or exact window -- alongside this component's own descriptions, and
   *  follows later host mutations and role-owner replacement. */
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

  /** The rendered internal descriptions, in reading order: source keyboard help, the authored or
   *  generated description, then the bounded-projection notice. */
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
    // Server-rendered host semantics arrive as attributes during upgrade. A value
    // recorded by the server still belongs to the component unless the author replaced it.
    if (!this.hasUpdated) {
      if (this.authorRole === this.getAttribute('data-generated-role')) this.authorRole = null;
      if (this.authorAriaLabel === this.getAttribute('data-generated-aria-label')) this.authorAriaLabel = null;
    }
    // Disconnecting resets the source controller; a reconnected source must configure (and show
    // its busy state) again even when no property changes.
    if (this.matrixSource) this.matrixController ? this.requestUpdate() : this.requestUpdate('matrixSource');
    this.sourceNeedsConfigure = true;
    this.refreshAccessibleTargetSize();
    this.resizeObserver.observe(this);
    this.canvasVisible = true;
    this.intersectionObserver.observe(this);
    this.cachedRamp = null;
    this.resolvedStepsMemo = undefined;
    this.paintedTheme = undefined;
    this.canvasColorCache.clear();
    this.watchDpr();
    if (this.drawDirty && !this.resizeObserver.active) this.scheduleDraw();
    // Theme watching is owned by the ThemeWatcher controller (connect/disconnect lifecycle too).
  }

  override disconnectedCallback(): void {
    this.sourceBindingGeneration++;
    this.sourceModuleFailed = false;
    this.dismissTooltip();
    super.disconnectedCallback();
    this.cancelSelectionGesture();
    this.canceledSelectionPointer = undefined;
    this.releaseSelectionClick?.();
    this.releaseSelectionClick = undefined;
    this.selectionAnchor = null;
    this.selectionRangeBase = undefined;
    this.accessibleFocusGeneration++;
    this.pendingAccessibleFocus = undefined;
    this.pendingAccessibleFocusOrigin = undefined;
    this.queuedAccessibleFocus = undefined;
    this.restoringAccessibleFocus = false;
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

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.selectionContext = this.captureSelectionContext();
    // An axis label button can be removed (data shrink, axisSelection/multiple/mode change) or
    // disabled by this update; remember it so updated() can keep focus inside the heatmap.
    const focused = shadowFocusTarget(this);
    if (isElementNode(focused) && focused.classList.contains('axis-target')) this.axisFocusOrigin = focused as HTMLElement;
    if (changed.has('matrixSource') && this.hasUpdated) {
      // Plain and source grids share no cell geometry, so neither's pointer state survives the swap.
      this.dismissTooltip();
      this.clearSelectionInteraction();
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
      this.rebuildCanonicalMatrixData();
    if (
      changed.has('annotations') ||
      changed.has('legendStops') ||
      changed.has('colorSteps') ||
      !this.hasUpdated
    ) {
      this.rebuildBoundedDecorations();
    }
    // Inherited locale changes schedule an update without changing the locale property.
    const locale = this.effectiveLocale;
    const wasWindowed = this.cachedCalendarGrid !== this.fullCalendarGrid;
    const calendarDataChanged = changed.has('data') || changed.has('maxCells') || changed.has('locale') ||
      changed.has('fitCalendarWindow') || changed.has('fitToWidth') ||
      this.lastUpdatedLocale !== locale || !this.hasUpdated;
    if (calendarDataChanged) {
      this.fullCalendarGrid = buildCalendarGrid(
        this.calendarDays,
        this.normalizedFirstDayOfWeek,
        this.calendarMonthLabelText,
        locale,
        this.cellBudget,
        this.calendarWindowEnabled,
      );
    }
    // `domain`/`midpoint` switch the signed-data contract, which decides whether a negative day is
    // data or no-data, so the quartile population is rebuilt for them too.
    if (calendarDataChanged || changed.has('domain') || changed.has('midpoint')) {
      this.cachedCalendarSortedValues = this.fullCalendarGrid.cells
        .map((cell) => cell.value)
        .filter((value) => !this.isNoData(value))
        .sort((a, b) => a - b);
    }
    const visibleWeeks = this.visibleCalendarWeeks();
    this.calendarWindowChanged = visibleWeeks !== this.cachedCalendarGrid.weekCount &&
      (this.calendarWindowEnabled || wasWindowed);
    const focusedDate = this.calendarWindowChanged && !calendarDataChanged &&
      this.focusedCell && 'week' in this.focusedCell ? this.focusedCell.date : undefined;
    const accessibleModeChanged =
      changed.has('accessibleCells') && this.hasUpdated;
    // Declaring (or withdrawing) signed data changes the value `cellInteractive` receives for
    // absent and negative cells, so it can change which cells exist exactly as new data does.
    const signed = this.signedDomain;
    const signedChanged = this.hasUpdated && this.cellInteractive !== undefined && signed !== this.renderedSignedDomain;
    this.renderedSignedDomain = signed;
    const collectionChanged =
      changed.has('data') || changed.has('maxCells') || changed.has('cellInteractive') || signedChanged || this.calendarWindowChanged;
    const activeRenderedControl =
      collectionChanged || accessibleModeChanged
        ? (shadowFocusTarget(this) as HTMLElement | null)
        : null;
    const activeAccessibleCell = activeRenderedControl?.matches('[part="cell"]')
      ? activeRenderedControl
      : null;
    // A restore still waiting for its after-update turn names the cell focus belongs to: the
    // focused button may already have been re-rendered for a different cell (the overlay reuses
    // its buttons by position), so its own dataset is stale until that restore runs.
    const queuedTarget = this.queuedAccessibleFocus?.pending;
    const queuedCell = typeof queuedTarget === 'object' ? queuedTarget : undefined;
    // Positions are resolved against the full grid index the overlay was rendered from, never the
    // button's index inside the bounded rendered window.
    const fullIndex = (key: string | undefined): number =>
      (key === undefined ? undefined : this.accessibleIndex?.byKey.get(key)) ?? 0;
    const accessibleFocusSnapshot = collectionChanged || accessibleModeChanged
      ? queuedCell && (activeAccessibleCell || !activeRenderedControl)
        ? { identity: this.accessibleCellIdentity(queuedCell), index: fullIndex(this.accessibleCellKey(queuedCell)) }
        : activeAccessibleCell
          ? { identity: activeAccessibleCell.dataset['cellIdentity'], index: fullIndex(activeAccessibleCell.dataset['cellKey']) }
          : undefined
      : undefined;
    if (collectionChanged) {
      // The previous focus/hover cursor may no longer address a real cell
      // once the grid's shape (or mode) changes out from under it —
      // stroking a focus ring at a stale (row, col)/(week, weekday), or
      // leaving the live region announcing a stale value, would be actively
      // misleading, so drop both instead. Reactive-property writes belong in
      // willUpdate() (not updated()), which folds them into this same
      // render rather than scheduling a whole extra update pass. A
      // `firstDayOfWeek` change reshuffles every cell's week/weekday the same
      // way a `days` change does, so it resets the cursor too. A `values`
      // refresh doesn't move any cell, but `cellInteractive` is called with
      // the new value at that position (see `isCellInteractive()`), so the
      // still-focused cell can silently flip from interactive to excluded —
      // dropping the cursor here (rather than leaving Enter/Space to emit
      // for a cell the pointer path would now refuse to hit-test) keeps both
      // input paths agreeing on what's interactive.
      this.focusedCell = null;
      this.hoverCell = null;
      this.liveText = '';
    }
    if (calendarDataChanged || this.calendarWindowChanged) {
      this.cachedCalendarGrid = recentCalendarWeeks(
        this.fullCalendarGrid,
        visibleWeeks,
        this.calendarMonthLabelText,
        locale,
      );
      this.cachedCalendarCellsByPos = new Map(
        this.cachedCalendarGrid.cells.map((cell) => [
          `${cell.week}:${cell.weekday}`,
          cell,
        ])
      );
      this.cachedCalendarCellsByDate = new Map(
        this.cachedCalendarGrid.cells.map((cell) => [cell.date, cell])
      );
      const { firstWeekStart, weekCount } = this.cachedCalendarGrid;
      this.cachedCalendarDateByPos = Array.from(
        { length: weekCount * 7 },
        (_, index) => isoDateAtOffset(firstWeekStart, index)
      );
    }
    if (focusedDate && !activeAccessibleCell) {
      const index = this.cachedCalendarDateByPos.indexOf(focusedDate);
      if (index >= 0) {
        this.focusedCell = this.calendarPos(Math.floor(index / 7), index % 7);
        this.liveText = this.resolveCellText(this.focusedCell);
      }
    }
    // The gradient is read by `[part="legend"]`'s bar and by nothing else, so a hidden legend
    // skips the write entirely (and clears a previous one when it is turned off at runtime).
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
      this.cachedValueRange = this.computeValueRange();
    }
    // `domain`/`midpoint` flip the no-data sentinel, which changes the value cellInteractive sees.
    if (collectionChanged || changed.has('domain') || changed.has('midpoint') || !this.hasUpdated)
      this.accessibleIndex = undefined;
    if (collectionChanged || accessibleModeChanged || changed.has('multiple')) this.clearSelectionInteraction();
    if (collectionChanged || changed.has('selectedCells') || changed.has('multiple') || !this.hasUpdated) {
      const previous = this.selectedPositions;
      this.rebuildSelectedPositions();
      this.pendingSelectionRepaint = undefined;
      if (!collectionChanged && changed.has('selectedCells')) {
        const cells = [...previous].filter(([key]) => !this.selectedPositions.has(key)).map(([, pos]) => pos);
        for (const [key, pos] of this.selectedPositions) if (!previous.has(key)) cells.push(pos);
        if (cells.length <= 16) this.pendingSelectionRepaint = cells;
      }
      if (changed.has('selectedCells') && this.selectionGesture) this.cancelSelectionGesture();
      if (changed.has('selectedCells') && this.selectionRangeBase &&
        (this.proposedSelectionKeys?.size !== this.selectedPositions.size ||
          [...this.selectedPositions.keys()].some((key) => !this.proposedSelectionKeys?.has(key)))) {
        this.selectionAnchor = this.focusedCell;
        this.selectionRangeBase = undefined;
      }
    }
    if (accessibleFocusSnapshot) {
      const positions = this.accessibleCellPositions();
      const retained =
        accessibleFocusSnapshot.identity == null
          ? undefined
          : positions.find(
              (pos) =>
                this.accessibleCellIdentity(pos) ===
                accessibleFocusSnapshot.identity
            );
      const target =
        retained ??
        positions[
          Math.min(
            Math.max(accessibleFocusSnapshot.index, 0),
            positions.length - 1
          )
        ] ??
        null;
      this.focusedCell = target;
      this.liveText = target ? this.resolveCellText(target) : '';
      this.pendingAccessibleFocus = target ?? 'base';
      this.pendingAccessibleFocusOrigin = activeAccessibleCell ?? this.queuedAccessibleFocus?.origin;
      this.restoringAccessibleFocus = true;
      this.accessibleFocusGeneration++;
    }
    if (accessibleModeChanged) {
      const previouslyAccessible = changed.get('accessibleCells') === true;
      if (
        previouslyAccessible &&
        !this.accessibleCells &&
        activeAccessibleCell
      ) {
        const key = activeAccessibleCell.dataset['cellKey'];
        const target = key ? this.accessibleCellAtKey(key) : null;
        if (target) {
          this.focusedCell = target;
          this.liveText = this.resolveCellText(target);
        }
        this.pendingAccessibleFocus = 'canvas';
        this.pendingAccessibleFocusOrigin = activeAccessibleCell;
        this.restoringAccessibleFocus = true;
        this.accessibleFocusGeneration++;
      } else if (
        !previouslyAccessible &&
        this.accessibleCells &&
        activeRenderedControl?.matches('[part="canvas"]')
      ) {
        const positions = this.accessibleCellPositions();
        const target = this.focusedCell
          ? positions.find((pos) => this.samePos(pos, this.focusedCell)) ??
            positions[0] ??
            null
          : positions[0] ?? null;
        this.focusedCell = target;
        this.liveText = target ? this.resolveCellText(target) : '';
        this.pendingAccessibleFocus = target ?? 'base';
        this.pendingAccessibleFocusOrigin = activeRenderedControl;
        this.restoringAccessibleFocus = true;
        this.accessibleFocusGeneration++;
      }
    }
    if (!this.hasUpdated || changed.size === 0 || [...changed.keys()].some(key => !OVERLAY_STATE_KEYS.has(String(key)))) {
    const bounds = this.cachedValueRange;
    const range = bounds
      ? `${this.formatNumericValue(bounds[0])}–${this.formatNumericValue(
          bounds[1]
        )}`
      : this.localize('heatmapNoDataValue');
    const valueLabel = this.localizedValueLabel();
    // Only default the host summary role/name when the author hasn't already supplied one. The
    // focusable canvas receives its own application role/name in render(), because host semantics
    // cannot name a control across the shadow boundary; author-supplied host semantics still win
    // and must not be overwritten on later data updates.
    let label: string;
    if (this.effectiveMode === 'calendar') {
      label = this.localize('heatmapCalendarLabel', undefined, {
        days: this.formatLocaleNumber(this.cachedCalendarGrid.cells.length),
        label: valueLabel,
        range,
      });
    } else {
      const rows = this.matrixRowLabels.length;
      const cols = this.matrixColLabels.length;
      label = this.localize('heatmapMatrixLabel', undefined, {
        rows: this.formatLocaleNumber(rows),
        cols: this.formatLocaleNumber(cols),
        label: valueLabel,
        range,
      });
    }
    // A persistent selection description, appended to the host's own accessible name -- *not*
    // an `aria-describedby` idref pointing into this element's shadow root, since an idref like
    // that can't resolve across the shadow boundary. Reusing the plain aria-label string here
    // keeps it discoverable any time a screen reader user queries this element's accessible
    // name, regardless of which cell (if any) currently has keyboard focus.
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

  /** Writes (or removes) the legend bar's `--lr-heatmap-color-steps-gradient` from the bounded
   *  `colorSteps` snapshot. Shared by plain and matrix-source updates, whose legends are the same. */
  private syncColorStepsGradient(): void {
    const colorSteps = this.withoutLegend
      ? []
      : this.cachedColorSteps.map(sanitizeCssColor);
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

  /** Drops the host role/label this component generated for plain data, so source mode never
   *  keeps a stale one (an author's own values are never touched). */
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

  private rebuildBoundedDecorations(): void {
    // Decorations are typed arrays, but a JS caller can assign anything: a non-array reads as empty.
    const list = <T>(value: unknown): readonly T[] => (Array.isArray(value) ? (value as T[]) : []);
    const annotations = list<HeatmapAnnotation>(this.annotations);
    const legendStops = list<HeatmapLegendStop>(this.legendStops);
    const colorSteps = list<unknown>(this.colorSteps);
    this.cachedAnnotations = annotations
      .slice(0, MAX_HEATMAP_DECORATIONS).map(entry => (entry && typeof entry === 'object' ? entry : {}));
    // A stop with neither a finite value nor its own label has nothing to print; drop it rather
    // than render "NaN".
    this.cachedLegendStops = legendStops
      .slice(0, MAX_HEATMAP_DECORATIONS)
      .filter((entry): entry is HeatmapLegendStop => entry != null &&
        (typeof entry.label === 'string' || (typeof entry.value === 'number' && Number.isFinite(entry.value))));
    // A non-string step is no colour at all; it keeps its slot and paints the fallback colour.
    this.cachedColorSteps = colorSteps.slice(0, MAX_HEATMAP_DECORATIONS)
      .map((step) => (typeof step === 'string' ? step : ''));
    this.warnOnLegendRampMismatch();
    this.cachedCalendarAnnotationDates = new Set(
      this.cachedAnnotations.flatMap((annotation) =>
        annotation.date == null ? [] : [annotation.date]
      )
    );
    this.cachedMatrixAnnotationPositions = new Set(
      this.cachedAnnotations.flatMap((annotation) =>
        annotation.row == null || annotation.col == null
          ? []
          : [`${annotation.row}:${annotation.col}`]
      )
    );
    this.decorationProjectionTruncated =
      annotations.length > MAX_HEATMAP_DECORATIONS ||
      legendStops.length > MAX_HEATMAP_DECORATIONS ||
      colorSteps.length > MAX_HEATMAP_DECORATIONS;
  }

  private get ownedInputTruncated(): boolean {
    return ['annotations', 'legendStops', 'colorSteps', 'selectedCells'].some(name => publicCollectionTruncation(this, name) !== undefined);
  }

  private get projectionTruncated(): boolean {
    return (
      this.decorationProjectionTruncated || this.ownedInputTruncated ||
      (this.effectiveMode === 'calendar'
        ? this.cachedCalendarGrid.truncated
        : this.cachedMatrixData.truncated)
    );
  }

  private get cellProjectionTruncated(): boolean {
    return this.effectiveMode === 'calendar'
      ? this.cachedCalendarGrid.truncated
      : this.cachedMatrixData.truncated;
  }

  private projectedCellCount(): number {
    return this.effectiveMode === 'calendar'
      ? this.cachedCalendarGrid.weekCount * 7
      : this.matrixRowLabels.length * this.matrixColLabels.length;
  }

  private projectionDescription(): string {
    const messages: string[] = [];
    if (this.cellProjectionTruncated) {
      messages.push(
        this.localize('heatmapProjectionLimit', undefined, {
          count: this.formatLocaleNumber(this.projectedCellCount()),
        })
      );
    }
    if (this.decorationProjectionTruncated) {
      messages.push(
        this.localize('heatmapDecorationLimit', undefined, {
          count: this.formatLocaleNumber(MAX_HEATMAP_DECORATIONS),
        })
      );
    }
    if (this.ownedInputTruncated) messages.push(this.localize('heatmapInputLimit'));
    return messages.join(' ');
  }

  /** Snapshots one bounded rectangular matrix projection. Invisible ragged outliers never reach
   * scale/rank/count semantics, and later caller mutation cannot split paint from accessibility. */
  private rebuildCanonicalMatrixData(): void {
    if (this.dataField('kind') !== 'matrix') {
      this.cachedMatrixData = {
        rowLabels: [],
        colLabels: [],
        values: [],
        truncated: false,
      };
      return;
    }
    const own = (value: unknown, key: PropertyKey): unknown => {
      if (!value || typeof value !== 'object') return undefined;
      const descriptor = getOwnDataDescriptor(value, key);
      return typeof descriptor === 'object' ? descriptor.value : undefined;
    };
    const rows = own(this.data, 'rowLabels');
    const cols = own(this.data, 'colLabels');
    const source = own(this.data, 'values');
    const count = (value: unknown): number => { const length = own(value, 'length'); return finiteCount(typeof length === 'number' ? length : 0, 0); };
    const colCount = Math.min(count(cols), this.cellBudget);
    const rowLimit = colCount === 0 ? this.cellBudget : Math.floor(this.cellBudget / colCount);
    const rowCount = Math.min(count(rows), rowLimit);
    // A missing label (a hole, an accessor, or a nullish value) stays a hole so readers fall back
    // to the localized default row/column name; it is never stringified to 'null'/'undefined'.
    // Object labels read as blank text.
    const labels = (source: unknown, length: number): string[] => {
      const result = new Array<string>(length);
      if (!source || typeof source !== 'object') return result;
      for (let index = 0; index < length; index++) {
        const descriptor = getOwnDataDescriptor(source, String(index));
        if (typeof descriptor !== 'object') continue;
        const value = descriptor.value;
        if (value == null) continue;
        result[index] = typeof value !== 'object' && typeof value !== 'function' ? String(value) : '';
      }
      return result;
    };
    const rowLabels = labels(rows, rowCount);
    const colLabels = labels(cols, colCount);
    let truncated = rowCount !== count(rows) || colCount !== count(cols) || count(source) > rowCount;
    const values = Array.from({ length: rowCount }, (_, row) => {
      const input = own(source, String(row));
      if (count(input) > colCount) truncated = true;
      return Array.from({ length: colCount }, (_, col) => {
        const value = own(input, String(col));
        return typeof value === 'number' ? value : this.signedDomain ? Number.NaN : -1;
      });
    });
    this.cachedMatrixData = { rowLabels, colLabels, values, truncated };
  }

  /** `selectedCell` as a real matrix cell: integer coordinates inside the current grid, else null. */
  private selectedMatrixPosition(): MatrixCellPos | null {
    const selected = this.selectedCell;
    if (!selected || typeof selected !== 'object') return null;
    const { row, col } = selected;
    return Number.isInteger(row) && Number.isInteger(col) &&
      row! >= 0 && row! < this.matrixRowLabels.length && col! >= 0 && col! < this.matrixColLabels.length
      ? { row: row!, col: col! }
      : null;
  }

  /** The localized "Selected: <cell>." description appended to the host `aria-label`, or `''` when
   *  `selectedCell` is unset or doesn't resolve to a real cell in the current grid. */
  private selectedCellDescription(): string {
    if (this.multiple) {
      const count = this.currentSelectedPositions.size;
      return count ? this.localize('heatmapSelectedCount', undefined, { count: this.formatLocaleNumber(count) }) : '';
    }
    if (!this.selectedCell) return '';
    if (this.effectiveMode === 'calendar') {
      if (this.selectedCell.date == null) return '';
      const match = this.cachedCalendarCellsByDate.get(this.selectedCell.date);
      if (!match) return '';
      return this.localize('heatmapSelectedCellLabel', undefined, {
        cell: this.calendarCellText({
          week: match.week,
          weekday: match.weekday,
          date: match.date,
        }),
      });
    }
    const position = this.selectedMatrixPosition();
    if (!position) return '';
    return this.localize('heatmapSelectedCellLabel', undefined, {
      cell: this.matrixCellText(position),
    });
  }

  /**
   * The real (non-no-data) value range across `values` (or `days` in
   * calendar mode), or `null` if there is none. Only called from
   * `willUpdate()`, which caches the result in `cachedValueRange` for
   * `render()` and `drawMatrix()` to reuse — `willUpdate()`, `render()`, and
   * `updated()` (which triggers `draw()`) all run within the same Lit update
   * cycle against the same `values`/`days`, so a single scan per cycle
   * suffices instead of one per consumer.
   */
  private computeValueRange(): [number, number] | null {
    // An explicit domain wins outright -- that is the point of pinning it, and it is what lets two
    // comparable heatmaps share a scale instead of each normalizing to its own extremes.
    const pinned = this.resolvedDomain();
    if (pinned) return pinned;
    const source =
      this.effectiveMode === 'calendar'
        ? this.fullCalendarGrid.cells.map((cell) => cell.value)
        : this.matrixValues.flat();
    return minMax(source.filter((v) => !this.isNoData(v)));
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
    this.syncAccessibleTabStop();
    const notice = this.projectionDescription();
    if (!this.initialLimitUpdate && notice && notice !== this.lastLimitNotice) this.announcements.announcePolite(notice);
    this.initialLimitUpdate = false;
    this.lastLimitNotice = notice;
    // Measured in both renders: the scrollport clips a frozen grid's tooltip, and an ancestor's
    // overflow or the page edge clips the unfrozen one. See measureTooltip().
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
        // Toggling this replaces the canvas element (the frozen modes wrap it in a scrollport), so
        // the new, blank canvas needs a full repaint -- and the bands need their first one.
        'stickyLabels',
        // Same for a matrix-mode fill or fitBlock, which wrap the canvas in the scrollport too.
        'fill',
        'fitBlock',
      ].some((name) => changed.has(name)) || localeChanged || this.calendarWindowChanged
    ) {
      const focusOnly =
        !localeChanged && !this.calendarWindowChanged && changed.has('focusedCell') &&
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
      const smallSelection = this.pendingSelectionRepaint;
      const onlySelectionAndFocus = [...changed.keys()].every(key => ['selectedCells', 'focusedCell', 'liveText'].includes(String(key)));
      const repainted = !localeChanged && !this.calendarWindowChanged && smallSelection !== undefined && onlySelectionAndFocus &&
        (!changed.has('focusedCell') || this.repaintFocusRing(changed.get('focusedCell') as CellPos | null | undefined)) &&
        smallSelection.every(pos => this.repaintCell(pos));
      this.pendingSelectionRepaint = undefined;
      if (!repainted) this.requestDraw();
    }
    const pending = this.pendingAccessibleFocus;
    if (pending === undefined) return;
    this.pendingAccessibleFocus = undefined;
    const origin = this.pendingAccessibleFocusOrigin;
    this.pendingAccessibleFocusOrigin = undefined;
    // The newest restore replaces a queued one: the keyed after-update slot below runs once per
    // drain, so it reads the latest target rather than one captured by an older update.
    this.queuedAccessibleFocus = { pending, origin, generation: this.accessibleFocusGeneration };
    this.scheduleAfterUpdate(() => {
      const queued = this.queuedAccessibleFocus;
      this.queuedAccessibleFocus = undefined;
      if (!queued) return;
      const { pending, origin, generation } = queued;
      try {
        if (generation !== this.accessibleFocusGeneration || !this.isConnected)
          return;
        if (origin && !mayRestoreHostFocus(this, origin)) return;
        if (pending === 'base') {
          this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')?.focus();
          return;
        }
        if (pending === 'canvas') {
          this.shadowRoot
            ?.querySelector<HTMLCanvasElement>('[part="canvas"]')
            ?.focus();
          return;
        }
        const identity = this.accessibleCellIdentity(pending);
        const target = [
          ...(this.shadowRoot?.querySelectorAll<HTMLButtonElement>(
            '[part="cell"]'
          ) ?? []),
        ].find((candidate) => candidate.dataset['cellIdentity'] === identity);
        target?.focus();
      } finally {
        this.restoringAccessibleFocus = false;
      }
    }, 'heatmap-accessible-focus');
  }

  /** Redraws canvas content after an upstream token or theme change. */
  refreshTheme(): void {
    this.resolvedStepsMemo = undefined;
    // `colorSteps` may contain var()/color-mix() expressions that resolve through the live host
    // theme. Its cache key intentionally uses the authored expressions, so a theme invalidation
    // must discard the previously computed canvas colors even though the property text is stable.
    this.cachedRamp = null;
    this.refreshAccessibleTargetSize();
    this.requestDraw();
  }

  /** The resolved theme tokens a draw reads, joined; unchanged means a theme signal repaints nothing. */
  private paintedTheme?: string;

  private themeSignature(): string {
    const cs = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!cs) return '';
    return [
      ...this.scaleEndpoints(cs),
      this.readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL),
      this.labelColor(cs),
      this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT),
      this.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR),
      this.readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR),
      this.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR),
      this.stickyLabelBg(cs),
      ...this.resolvedColorSteps(),
      // currentColor and light-dark() tokens resolve against these, without their text changing.
      cs.color,
      cs.getPropertyValue('color-scheme'),
    ].join('\u0000');
  }

  /** ThemeWatcher callback: repaints only when a token the draw reads changed. */
  private onThemeSignal(): void {
    this.resolvedStepsMemo = undefined;
    const signature = this.themeSignature();
    const resized = this.refreshAccessibleTargetSize();
    // A cellColor callback may return var() colours this signature cannot see.
    if (!resized && signature === this.paintedTheme && !this.cellColor) return;
    this.paintedTheme = signature;
    this.cachedRamp = null;
    this.scheduleDraw();
  }

  private refreshAccessibleTargetSize(styles = this.ownerDocument.defaultView?.getComputedStyle(this)): boolean {
    const raw = styles?.getPropertyValue('--lr-icon-button-size').trim() ?? '';
    // Let CSS resolve other valid units, such as pt or ch, in the same font as the buttons.
    const resolved = resolveCssTokenLength(raw, { host: this }) ??
      resolveCssTokenLength(`calc(${raw})`, { host: this });
    const next =
      resolved !== undefined && Number.isFinite(resolved) && resolved > 0
        ? resolved
        : DEFAULT_ACCESSIBLE_TARGET_SIZE_PX;
    if (next === this.accessibleTargetSizePx) return false;
    this.accessibleTargetSizePx = next;
    return true;
  }

  private readToken(cs: CSSStyleDeclaration, name: string, fallback: string): string {
    return cs.getPropertyValue(`--lr-heatmap-${name}`).trim() ||
      cs.getPropertyValue(`--_lr-heatmap-${name}`).trim() || fallback;
  }

  private scaleEndpoints(cs: CSSStyleDeclaration): [string, string] {
    return [this.readToken(cs, 'scale-lo', FALLBACK_SCALE_LO), this.readToken(cs, 'scale-hi', FALLBACK_SCALE_HI)];
  }

  private labelColor(cs: CSSStyleDeclaration): string {
    return cs.getPropertyValue('--lr-color-text-quiet').trim() || '#6b7280';
  }

  private stickyLabelBg(cs: CSSStyleDeclaration): string {
    const token = this.readToken(cs, 'sticky-label-bg', FALLBACK_STICKY_LABEL_BG);
    const color = SCOPED_COLOR.test(token) ? this.resolveScopedColor(token, FALLBACK_STICKY_LABEL_BG) : token;
    return formatRgb(resolveRgb(color, FALLBACK_STICKY_LABEL_BG, this.ownerDocument));
  }

  /** Paints persistent annotation, selection and transient focus through independent concentric
   * channels. Selection/focus use distinct dash patterns as a forced-color/small-cell fallback. */
  private strokeCellState(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    state: 'annotation' | 'selected' | 'focus',
    color: string,
    paintedShape?: ReturnType<LyraHeatmap['matrixCellShape']> | null
  ): void {
    // Matrix callers and full calendar passes hand over the shape they painted (null: square);
    // single-cell calendar repaints derive it here.
    const shape = paintedShape === undefined ? this.calendarCellShape(size) : paintedShape;
    const width = shape?.custom ? shape.w : size;
    const height = shape?.custom ? shape.h : size;
    if (shape?.custom) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y, shape.w, shape.h, shape.radius);
      ctx.clip();
    }
    const requestedInset =
      state === 'annotation' ? 0.5 : state === 'selected' ? 3.5 : 6.5;
    const inset = Math.min(
      requestedInset,
      Math.max(0.5, (Math.min(width, height) - RING_LINE_WIDTH - 1) / 2)
    );
    const w = Math.max(1, width - inset * 2);
    const h = Math.max(1, height - inset * 2);
    ctx.lineWidth = RING_LINE_WIDTH;
    ctx.strokeStyle = color;
    ctx.setLineDash?.(
      state === 'annotation' ? [] : state === 'selected' ? [4, 2] : [1, 2]
    );
    if (shape?.custom && shape.radius > 0) {
      ctx.beginPath();
      ctx.roundRect(x + inset, y + inset, w, h, Math.max(0, shape.radius - inset));
      ctx.stroke();
    } else ctx.strokeRect(x + inset, y + inset, w, h);
    ctx.setLineDash?.([]);
    if (shape?.custom) ctx.restore();
  }

  /** Whether `selectedCell` refers to the given grid position, in whichever mode is active --
   *  `row`/`col` equality in matrix mode, resolved-date equality in calendar mode (looking the
   *  position's actual date up via `calendarCellAt()`, the same way the annotation ring resolves
   *  `ann.date` against `cells`). Shared by the live-region announcement, which needs to know
   *  whether the just-announced cell *is* the selection. */
  private isSelectedPos(pos: CellPos): boolean {
    if (this.multiple) return this.currentSelectedPositions.has(this.accessibleCellKey(pos));
    if (!this.selectedCell) return false;
    if ('week' in pos) {
      if (this.selectedCell.date == null) return false;
      return this.calendarCellAt(pos).date === this.selectedCell.date;
    }
    return (
      this.selectedCell.row === pos.row && this.selectedCell.col === pos.col
    );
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
    this.paintedTheme ??= this.themeSignature();
    if (this.effectiveMode === 'calendar') this.drawCalendar();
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
      const width = this.effectiveMode === 'calendar'
        ? this.columnXFor(Math.max(1, this.cachedCalendarGrid.weekCount))
        : this.matrixPadLeft + this.matrixColLabels.length * this.matrixCellSize(this.matrixColLabels.length);
      // Reuse the drawing geometry, including custom column placement, minimum cell size and
      // accessible hit targets. Those intentional extents must not be scaled or clipped away.
      contained = width <= this.clientWidth;
    }
    base.toggleAttribute('data-fit-frame-contained', contained);
  }

  /** Whether the canvas has lost focus; the roving cursor survives but its ring is not drawn. */
  private canvasBlurred = false;

  private ringedCell(): CellPos | null {
    return this.canvasBlurred ? null : this.focusedCell;
  }

  private onCanvasFocusChange = (event: FocusEvent): void => {
    const blurred = event.type === 'blur';
    if (this.canvasBlurred === blurred) return;
    this.canvasBlurred = blurred;
    if (!this.focusedCell) return;
    if (!this.repaintFocusRing(blurred ? this.focusedCell : null)) this.requestDraw();
  };

  /** Repaints the old and new focus-ring cells after keyboard/click navigation. The underlying
   * cell fill plus annotation/selection rings are restored before the new focus ring is stroked,
   * so clearing a dirty rectangle never erases persistent data. Returns false when a complete draw
   * is still required (for example before the first canvas pass or after a mode change). */
  private repaintFocusRing(previous: CellPos | null | undefined): boolean {
    if (!this.canvasHasContent || !this.canvas || this.drawDirty) return false;
    const current = this.ringedCell();
    if (this.effectiveMode === 'calendar') {
      if (
        (previous && !('week' in previous)) ||
        (current && !('week' in current))
      )
        return false;
      this.repaintCalendarFocusCell(
        previous && 'week' in previous ? previous : null
      );
      if (current && (!previous || !this.samePos(previous, current)))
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
      if (current && (!previous || !this.samePos(previous, current)))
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

  /** Resolves a safe caller-supplied ramp color in this element's live token scope; canvas cannot read `var()`. */
  private resolveColorStep(color: string, fallback: string): string {
    const safe = sanitizeCssColor(color);
    if (!safe) return fallback;
    return this.resolveScopedColor(safe, fallback);
  }

  /** A CSS colour as a canvas fill. Plain literals normalize on the shared scratch context; a
   *  value the canvas rejects (a CSS-wide keyword, a system colour some engines refuse) or one that
   *  depends on this element's scope (`var()`, `currentColor`, `light-dark()`) resolves through a
   *  probe in this element's theme scope instead. The sentinel check is what keeps a rejected value
   *  from silently returning whatever colour the shared scratch context held before. */
  private resolveScopedColor(color: string, fallback: string): string {
    const ctx = SCOPED_COLOR.test(color) ? null : getScratchCtx(this.ownerDocument);
    if (ctx) {
      ctx.fillStyle = 'rgb(1, 2, 3)';
      const rejected = ctx.fillStyle;
      ctx.fillStyle = color;
      if (ctx.fillStyle !== rejected) return ctx.fillStyle;
    }
    return resolveCanvasColor(this, color, fallback);
  }

  private resolvedStepsMemo?: { source: readonly string[]; document: Document; colors: readonly string[] };
  private resolvedColorSteps(): readonly string[] {
    const source = this.cachedColorSteps;
    if (this.resolvedStepsMemo?.source !== source || this.resolvedStepsMemo.document !== this.ownerDocument) {
      this.resolvedStepsMemo = { source, document: this.ownerDocument, colors: source.map(step => this.resolveColorStep(step, '')) };
    }
    return this.resolvedStepsMemo.colors;
  }

  private colorRamp(
    bucketCount: number,
    cs: CSSStyleDeclaration
  ): {
    colors: string[];
    loRgb: [number, number, number, number];
    hiRgb: [number, number, number, number];
  } {
    const steps = this.cachedColorSteps;
    if (steps && steps.length >= 2) {
      const key = `steps\u0000${steps.join('\u0000')}`;
      if (this.cachedRamp?.key === key) return this.cachedRamp;
      const resolved = this.resolvedColorSteps().map((color, index) => color ||
        (index === steps.length - 1 ? FALLBACK_SCALE_HI : FALLBACK_SCALE_LO));
      const colors = resolved.map((color) =>
        formatRgb(resolveRgb(color, FALLBACK_SCALE_LO, this.ownerDocument))
      );
      const loRgb = resolveRgb(
        resolved[0]!,
        FALLBACK_SCALE_LO,
        this.ownerDocument
      );
      const hiRgb = resolveRgb(
        resolved[resolved.length - 1]!,
        FALLBACK_SCALE_HI,
        this.ownerDocument
      );
      this.cachedRamp = { key, colors, loRgb, hiRgb };
      return this.cachedRamp;
    }
    // Scope-dependent tokens resolve in this element's own theme scope; the shared scratch canvas
    // used below has no `color` or `color-scheme` of its own.
    const scoped = (token: string, fallback: string): string =>
      SCOPED_COLOR.test(token) ? this.resolveScopedColor(token, fallback) : token;
    const [loToken, hiToken] = this.scaleEndpoints(cs);
    const scaleLo = scoped(loToken, FALLBACK_SCALE_LO), scaleHi = scoped(hiToken, FALLBACK_SCALE_HI);
    const normalizedBucketCount = normalizeBucketCount(bucketCount);
    const key = `${scaleLo}\u0000${scaleHi}\u0000${normalizedBucketCount}`;
    if (this.cachedRamp?.key === key) return this.cachedRamp;
    const loRgb = resolveRgb(scaleLo, FALLBACK_SCALE_LO, this.ownerDocument);
    const hiRgb = resolveRgb(scaleHi, FALLBACK_SCALE_HI, this.ownerDocument);
    const colors = Array.from({ length: normalizedBucketCount }, (_, i) =>
      mixRgb(loRgb, hiRgb, i / (normalizedBucketCount - 1))
    );
    this.cachedRamp = { key, colors, loRgb, hiRgb };
    return this.cachedRamp;
  }

  /**
   * Effective per-cell size in calendar mode — mirrors `matrixCellSize()`
   * exactly: `fitToWidth` derives it from the host's measured width,
   * otherwise it's the (possibly explicitly-set) `cellSize` property, which
   * itself falls back to its 11px calendar default when left
   * unset (see `cellSize`'s accessor doc comment). Shared by `columnXFor()`,
   * `rowYFor()`, `drawCalendar()`, and the navigation/cell-rectangle helpers so they agree on the same
   * geometry as what's actually painted.
   */
  private calendarCellSize(): number {
    return this.calendarSpacing().cellSize;
  }

  private get calendarWindowEnabled(): boolean {
    return this.effectiveMode === 'calendar' && this.fitCalendarWindow && this.fitToWidth && !this.calendarColumnX;
  }

  private calendarGap(raw: number | undefined, size: number): number {
    return raw === undefined ? CAL_GAP : finiteRange(raw, CAL_GAP, 0, Math.max(0, size - 1));
  }

  private visibleCalendarWeeks(): number {
    const { weekCount } = this.fullCalendarGrid;
    // The first browser render adopts the same grid as SSR before the canvas measures its host.
    if (!this.hasUpdated || !this.calendarWindowEnabled || !weekCount || !this.clientWidth) return weekCount;
    const minSize = Math.max(this.clampFitCellSize(FIT_MIN_CELL), this.accessibleCells ? this.accessibleTargetSizePx : 0);
    const pitch = minSize + this.calendarGap(this.explicitCalendarSpacing('cellGapX'), minSize);
    return Math.max(1, Math.min(weekCount, Math.floor((this.clientWidth - this.calendarPadLeft) / pitch)));
  }

  /**
   * Resolved calendar cell size plus spacing. Unless the consumer explicitly set `cellGapX`,
   * `cellGapY` or `cellRadius`, the gaps are calendar mode's original `CAL_GAP` and the radius
   * is `0`, so an untouched calendar keeps exactly its original geometry. Explicit values use the
   * matrix path's bounds: gaps are clamped between zero and the cell size minus one, the radius
   * between zero and half the cell size, and a non-finite value falls back to the calendar's own
   * unset value. Every calendar geometry path reads this one resolution.
   */
  private calendarSpacing(): {
    cellSize: number;
    gapX: number;
    gapY: number;
    radius: number;
  } {
    const { weekCount } = this.cachedCalendarGrid;
    const rawGapX = this.explicitCalendarSpacing('cellGapX');
    const rawGapY = this.explicitCalendarSpacing('cellGapY');
    const rawRadius = this.explicitCalendarSpacing('cellRadius');
    let size: number;
    if (this.fitToWidth && weekCount > 0) {
      // Unlike matrix mode's contiguous cells, calendar columns are spaced
      // `cellSize + gap` apart (see `columnXFor()`), so the gap has to be
      // subtracted back out here — otherwise the painted width would overshoot
      // `hostWidth` by `weekCount * gap` (every column's gap, once each).
      const fitGap = this.calendarGap(rawGapX, this.cellSize);
      const hostWidth =
        this.clientWidth ||
        this.calendarPadLeft + weekCount * (this.cellSize + fitGap);
      const pitch = (hostWidth - this.calendarPadLeft) / weekCount;
      // An explicit gap is clamped against the size it sits beside, so it can grow with the fitted
      // size; invert that same clamp (gap = min(raw, size - 1)) so the columns still fit the host.
      const fittedSize = rawGapX !== undefined
        ? Math.max(pitch - finiteRange(rawGapX, CAL_GAP, 0), (pitch + 1) / 2)
        : pitch - fitGap;
      size = this.clampFitCellSize(fittedSize);
    } else {
      size = this.cellSize;
    }
    if (this.accessibleCells) size = Math.max(size, this.accessibleTargetSizePx);
    return {
      cellSize: size,
      gapX: this.calendarGap(rawGapX, size),
      gapY: this.calendarGap(rawGapY, size),
      radius: rawRadius === undefined ? 0 : finiteRange(rawRadius, 0, 0, size / 2),
    };
  }

  /**
   * Applies the optional `minCellSize`/`maxCellSize` clamps to a width-derived cell size. Only
   * ever reached from the `fitToWidth` branch of `calendarCellSize()`/`matrixCellSize()` — an
   * explicitly-set `cellSize` is an exact request and is never clamped. With both clamps unset
   * this is exactly the `Math.max(FIT_MIN_CELL, …)` floor.
   *
   * The floor and ceiling are applied as two sequential clamps — raise to `minCellSize` first,
   * then cap to `maxCellSize` — rather than a single `finiteRange(size, fallback, min, max)` call.
   * `finiteRange()` sorts its `min`/`max` arguments before clamping, so passing an inverted pair
   * straight through would let whichever bound is numerically larger win, regardless of which
   * property a caller actually set. Applying the ceiling last instead means `maxCellSize` always
   * has final say once both clamps are set, even when it's set below `minCellSize`.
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

  /**
   * Calendar-mode week-column x-origin (canvas-local CSS px) — `columnX(week)`
   * when set, otherwise the original evenly-spaced formula (now derived from
   * `calendarCellSize()` rather than the fixed `CAL_CELL` constant). Shared
   * by every calendar-mode drawing and hit-testing call site (`drawCalendar()`,
   * calendar hit-testing and `cellRect()`) so painted geometry and
   * interactive hit-testing never disagree — mirrors the existing
   * `matrixCellSize()` invariant for matrix mode's
   * `drawMatrix()`/`hitTestMatrix()`/`cellRect()`.
   */
  private calendarPaintColumns?: readonly number[];
  private calendarPaintRows?: readonly number[];

  private columnXFor(week: number): number {
    return (this.calendarPaintColumns ?? this.calendarColumnPositions())[week] ?? this.calendarPadLeft;
  }

  /**
   * Calendar-mode weekday-row y-origin (canvas-local CSS px) — `rowY(weekday)`
   * when set, otherwise the original evenly-spaced formula (now derived from
   * `calendarCellSize()` rather than the fixed `CAL_CELL` constant). The
   * vertical analogue of `columnXFor()`, mirroring its exact
   * dispatch-with-computed-fallback shape and shared by the same
   * drawing/hit-testing/focus-ring call sites.
   */
  private rowYFor(weekday: number): number {
    return (this.calendarPaintRows ?? this.calendarRowPositions())[weekday] ?? CAL_LABEL_H;
  }

  private calendarColumnPositions(spacing = this.calendarSpacing()): readonly number[] {
    const { cellSize, gapX: gap } = spacing;
    const weekCount = this.cachedCalendarGrid.weekCount;
    const callback = this.calendarColumnX;
    const padLeft = this.calendarPadLeft;
    const cached = this.cachedColumnGeometry;
    if (
      cached !== undefined &&
      cached.callback === callback &&
      cached.padLeft === padLeft &&
      cached.cellSize === cellSize &&
      cached.gap === gap &&
      cached.weekCount === weekCount
    ) {
      return cached.positions;
    }
    const positions: number[] = [];
    for (let index = 0; index <= weekCount; index++) {
      const fallback =
        index === 0 ? padLeft : positions[index - 1]! + cellSize + gap;
      let candidate = fallback;
      if (callback) {
        try {
          const supplied = callback(index);
          if (
            Number.isFinite(supplied) &&
            supplied >= 0 &&
            (index === 0 || supplied >= positions[index - 1]! + cellSize)
          ) {
            candidate = supplied;
          }
        } catch {
          candidate = fallback;
        }
      }
      positions.push(candidate);
    }
    this.cachedColumnGeometry = { callback, padLeft, cellSize, gap, weekCount, positions };
    return positions;
  }

  private calendarRowPositions(spacing = this.calendarSpacing()): readonly number[] {
    const { cellSize, gapY: gap } = spacing;
    const callback = this.calendarRowY;
    const cached = this.cachedRowGeometry;
    if (
      cached !== undefined &&
      cached.callback === callback &&
      cached.cellSize === cellSize &&
      cached.gap === gap
    ) {
      return cached.positions;
    }
    const positions: number[] = [];
    for (let index = 0; index <= 7; index++) {
      const fallback =
        index === 0 ? CAL_LABEL_H : positions[index - 1]! + cellSize + gap;
      let candidate = fallback;
      if (callback) {
        try {
          const supplied = callback(index);
          if (
            Number.isFinite(supplied) &&
            supplied >= 0 &&
            (index === 0 || supplied >= positions[index - 1]! + cellSize)
          ) {
            candidate = supplied;
          }
        } catch {
          candidate = fallback;
        }
      }
      positions.push(candidate);
    }
    this.cachedRowGeometry = { callback, cellSize, gap, positions };
    return positions;
  }

  /**
   * Locale-derived weekday-axis labels for the 7 rows drawn down the left of
   * the calendar grid. The labeled weekdays are always Monday, Wednesday, and
   * Friday — a sparse every-other-day label density — the
   * rest stay blank. Which *row* each one lands on depends on
   * `firstDayOfWeek`, since `buildCalendarGrid()` anchors `firstWeekStart`
   * (and therefore row 0) at that weekday. For each target weekday (using
   * the standard JS convention, Sunday=0..Saturday=6, so Monday=1,
   * Wednesday=3, Friday=5), the row is `(weekday - firstDayOfWeek + 7) % 7`;
   * with the default `firstDayOfWeek` of 0 this reduces to rows 1/3/5,
   * unchanged. The label *text* for each computed row is derived via
   * `Intl.DateTimeFormat` on a fixed UTC date that falls on that weekday,
   * so it follows the runtime locale instead of a hardcoded English array
   * and stays correct for an empty grid, which has no real first week.
   */
  private weekdayLabels(): string[] {
    const formatter = getDateTimeFormat(this.effectiveLocale || undefined, {
      weekday: 'short',
      timeZone: 'UTC',
    });
    const labels = ['', '', '', '', '', '', ''];
    const labelText = this.calendarWeekdayLabelText;
    for (const weekday of [1, 3, 5]) {
      const row = (weekday - this.normalizedFirstDayOfWeek + 7) % 7;
      // Named from a fixed Sunday-anchored week, never from the grid's own dates: an empty grid has
      // no real first week to count from.
      labels[row] =
        callerLabel(() => labelText?.(weekday)) ??
        formatter.format(new Date(WEEKDAY_NAME_ANCHOR + weekday * MS_PER_DAY));
    }
    return labels;
  }

  /** Paints the calendar axes (`months` above the grid, `weekdays` beside it). Shared by the full draw
   * and focus-cell repaint so the latter cannot resurrect an untruncated weekday label after clearing
   * a ring near the axis; the repaint passes only the axes its dirty rectangle touches. */
  private paintCalendarAxisLabels(
    ctx: CanvasRenderingContext2D,
    cellSize: number,
    cs: CSSStyleDeclaration,
    monthLabels: readonly { week: number; label: string }[],
    months = true,
    weekdays = true
  ): void {
    ctx.fillStyle = this.labelColor(cs);
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    if (months) {
      const canvasRight = this.columnXFor(Math.max(1, this.cachedCalendarGrid.weekCount));
      const placed: { label: string; x: number; end: number; span: number }[] = [];
      monthLabels.forEach((month, index) => {
        const label = this.ellipsize(ctx, month.label, canvasRight);
        if (!label) return;
        const width = this.labelWidth(ctx, label);
        // The canvas ends exactly at the last week column, so a label anchored there is shifted back
        // inside (never past the start edge). When two labels would touch, the month covering fewer
        // week columns (a partial month at either edge) yields; on a tie the earlier label stays.
        const x = Math.max(0, Math.min(this.columnXFor(month.week), canvasRight - width));
        const nextWeek = monthLabels[index + 1]?.week ?? Math.max(month.week + 1, this.cachedCalendarGrid.weekCount);
        const entry = { label, x, end: x + width + CAL_MONTH_LABEL_GAP, span: nextWeek - month.week };
        let previous = placed[placed.length - 1];
        while (previous && entry.x < previous.end && entry.span > previous.span) {
          placed.pop();
          previous = placed[placed.length - 1];
        }
        if (previous && entry.x < previous.end) return;
        placed.push(entry);
      });
      for (const { label, x } of placed) ctx.fillText(label, x, CAL_LABEL_H - 4);
    }
    if (weekdays) {
      const available = this.calendarPadLeft - CAL_WEEKDAY_LABEL_INSET * 2;
      this.weekdayLabels().forEach((label, weekday) => {
        const shown = label ? this.ellipsize(ctx, label, available) : '';
        if (shown) {
          ctx.fillText(
            shown,
            CAL_WEEKDAY_LABEL_INSET,
            this.rowYFor(weekday) + cellSize - 1
          );
        }
      });
    }
  }

  private drawCalendar(): void {
    try { this.withLabelCache(() => this.paintCalendar()); }
    finally { this.calendarPaintColumns = undefined; this.calendarPaintRows = undefined; }
  }

  private paintCalendar(): void {
    if (!this.canvas) return;
    const { weekCount, monthLabels } = this.cachedCalendarGrid;
    // Resolve the same label font before geometry: an auto gutter changes the first cell's x-origin,
    // which feeds cell size, canvas size, hit testing and every focus/overlay coordinate below.
    const cs = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!cs) return;
    if (this.calendarWeekdayLabelWidth === 'auto') {
      this.resolvedCalendarWeekdayLabelWidth =
        this.measureCalendarWeekdayLabelWidth(cs);
    }
    if (this.calendarWindowEnabled && weekCount !== this.visibleCalendarWeeks()) {
      this.scheduleAfterUpdate(() => this.requestUpdate(), 'heatmap-calendar-window-measure');
      return;
    }
    const spacing = this.calendarSpacing();
    const cellSize = spacing.cellSize;
    this.calendarPaintColumns = this.calendarColumnPositions(spacing);
    this.calendarPaintRows = this.calendarRowPositions(spacing);
    const w = this.columnXFor(Math.max(1, weekCount));
    // Derived from `rowYFor(7)` (one past the last of the 7 weekday rows), the
    // vertical mirror of `w`'s `columnXFor(weekCount)` — so a custom `rowY`
    // that spaces rows out further than the default formula still gets a
    // canvas tall enough to paint every row, instead of clipping them.
    const h = this.rowYFor(7);
    const ctx = this.sizeCanvas(this.canvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const fill = this.fillContext(normalizeBucketCount(this.bucketCount), cs, 'calendar');
    this.canvasColorCache.clear();
    for (let week = 0; week < weekCount; week++) {
      for (let weekday = 0; weekday < 7; weekday++) {
        this.paintCalendarCell(ctx, week, weekday, cellSize, spacing.radius, fill);
      }
    }

    // One ring clip shape for the whole pass (null: the square default), resolved from the spacing
    // already measured above rather than re-measured for every ringed cell.
    const ringShape = spacing.radius > 0
      ? { w: cellSize, h: cellSize, radius: Math.min(spacing.radius, cellSize / 2), custom: true }
      : null;

    // Annotation ring overlay, stroked after the fill pass so it reads
    // clearly over the data-driven cell color — see drawMatrix()'s twin of
    // this block for the matrix-mode equivalent.
    if (this.cachedAnnotations.length) {
      const annotationColor = this.readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR);
      for (const ann of this.cachedAnnotations) {
        if (ann.date == null) continue;
        const match = this.cachedCalendarCellsByDate.get(ann.date);
        if (!match) continue;
        const x = this.columnXFor(match.week);
        const y = this.rowYFor(match.weekday);
        this.strokeCellState(ctx, x, y, cellSize, 'annotation', annotationColor, ringShape);
      }
    }

    // Persistent "selected" ring, drawn after the annotation ring and before the keyboard focus
    // ring so focus visually layers on top of a selection when both target the same cell.
    // Independent of focusedCell -- unlike the transient focus cursor, this persists across focus
    // moves and hover, driven entirely by the controlled `selectedCell` property.
    let selectedColor: string | undefined;
    for (const match of this.selectedPaintPositions()) {
      if ('week' in match) {
        const x = this.columnXFor(match.week);
        const y = this.rowYFor(match.weekday);
        selectedColor ??= this.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR);
        this.strokeCellState(ctx, x, y, cellSize, 'selected', selectedColor, ringShape);
      }
    }

    // Keyboard focus ring, redrawn on top of the fill pass (and any
    // annotation rings) on every draw.
    const ringed = this.ringedCell();
    if (ringed && 'week' in ringed) {
      const { week, weekday } = ringed;
      if (week < weekCount && weekday < 7) {
        const x = this.columnXFor(week);
        const y = this.rowYFor(weekday);
        this.strokeCellState(
          ctx,
          x,
          y,
          cellSize,
          'focus',
          this.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR),
          ringShape
        );
      }
    }

    this.paintCalendarAxisLabels(ctx, cellSize, cs, monthLabels);
    this.canvasHasContent = true;
    if (this.recordCalendarGeometry(spacing, weekCount) && this.accessibleCells) {
      this.scheduleAfterUpdate(
        () => this.requestUpdate(),
        'heatmap-calendar-accessible-geometry'
      );
    }
  }

  /**
   * Effective per-cell size in matrix mode — `fitToWidth` derives it from
   * the host's measured width, otherwise it's the fixed `cellSize`
   * property. Shared by `drawMatrix()` and the pointer/keyboard hit-testing
   * below (`hitTestMatrix()`, `cellRect()`) so they always agree on exactly
   * the same geometry as what's actually painted.
   */
  private matrixCellSize(cols: number): number {
    let size: number;
    if (this.fitToWidth && cols > 0) {
      const padLeft = this.matrixPadLeft;
      const hostWidth = this.clientWidth || padLeft + cols * this.cellSize;
      size = this.clampFitCellSize((hostWidth - padLeft) / cols);
    } else {
      size = this.cellSize;
    }
    size = Math.max(size, this.axisTargetSize('cols'));
    if (!this.accessibleCells) return size;
    const target = this.accessibleTargetSizePx;
    const custom = finiteNumber(this.cellGapX, 1) !== 1 || finiteNumber(this.cellGapY, 1) !== 1 ||
      finiteRange(this.cellRadius, 0, 0) > 0;
    const gap = this.rowHeight !== undefined
      ? finiteRange(this.cellGapX, 1, 0, target)
      : custom ? Math.max(
          finiteRange(this.cellGapX, 1, 0, target),
          finiteRange(this.cellGapY, 1, 0, target)
        ) : 0;
    return Math.max(size, target + gap);
  }

  /** Vertical pitch shares the square default, but independently preserves accessible targets
   * when an explicit rowHeight is supplied. Keep the existing square accessibility path intact. */
  private matrixRowHeight(cellSize: number): number {
    const requested = this.rowHeight;
    const height = Math.max(finiteRange(requested ?? cellSize, cellSize, 1), this.axisTargetSize('rows'));
    if (!this.accessibleCells || requested === undefined) return height;
    const target = this.accessibleTargetSizePx;
    return Math.max(height, target + finiteRange(this.cellGapY, 1, 0, target));
  }

  private matrixCellShape(size: number, height = this.matrixRowHeight(size)): { w: number; h: number; radius: number; custom: boolean } {
    if (height === size && finiteNumber(this.cellGapX, 1) === 1 && finiteNumber(this.cellGapY, 1) === 1 &&
      finiteRange(this.cellRadius, 0, 0) === 0) {
      return { w: size - 1, h: size - 1, radius: 0, custom: false };
    }
    const target = this.accessibleCells ? this.accessibleTargetSizePx : 1;
    const w = size - finiteRange(this.cellGapX, 1, 0, Math.max(0, size - Math.min(size, target)));
    const h = height - finiteRange(this.cellGapY, 1, 0, Math.max(0, height - Math.min(height, target)));
    const radius = finiteRange(this.cellRadius, 0, 0, Math.min(w, h) / 2);
    return { w, h, radius, custom: height !== size || w !== size - 1 || h !== size - 1 || radius !== 0 };
  }

  /** Calendar ring clip shape: `undefined` (square, the original path) unless an explicit
   *  `cellRadius` resolved above zero. */
  private calendarCellShape(size: number): { w: number; h: number; radius: number; custom: boolean } | undefined {
    const radius = this.calendarSpacing().radius;
    return radius > 0 ? { w: size, h: size, radius: Math.min(radius, size / 2), custom: true } : undefined;
  }

  private fillMatrixCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    shape: ReturnType<LyraHeatmap['matrixCellShape']>
  ): void {
    if (shape.radius === 0) ctx.fillRect(x, y, shape.w, shape.h);
    else {
      ctx.beginPath();
      ctx.roundRect(x, y, shape.w, shape.h, shape.radius);
      ctx.fill();
    }
  }

  private fillContext(bucketCount: number, cs: CSSStyleDeclaration, mode: 'matrix' | 'calendar') {
    const [lo, hi] = this.cachedValueRange ?? [0, 1];
    return {
      ramp: this.colorRamp(bucketCount, cs),
      noData: this.readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL),
      lo,
      hi,
      mode,
      styles: cs,
    };
  }

  private cellFill(
    value: number,
    override: string | undefined,
    fill: ReturnType<LyraHeatmap['fillContext']>,
  ): string {
    const { ramp, noData, lo, hi, mode, styles } = fill;
    if (override != null) return this.resolveCellColor(override, styles);
    if (this.isNoData(value)) return noData;
    if (this.scale === 'sqrt') {
      const step = sqrtStep(value, hi, ramp.colors.length);
      return step < 0 ? noData : ramp.colors[step]!;
    }
    if (this.cachedColorSteps.length >= 2) {
      return ramp.colors[this.rampBucket(value, lo, hi, ramp.colors.length)]!;
    }
    if (mode === 'calendar') {
      return ramp.colors[quartileBucket(value, this.cachedCalendarSortedValues, ramp.colors.length)]!;
    }
    return mixRgb(ramp.loRgb, ramp.hiRgb, this.rampAlpha(value, lo, hi));
  }

  private paintMatrixCell(
    ctx: CanvasRenderingContext2D,
    row: number,
    col: number,
    x: number,
    y: number,
    shape: ReturnType<LyraHeatmap['matrixCellShape']>,
    fill: ReturnType<LyraHeatmap['fillContext']>,
  ): void {
    const value = this.matrixValues[row]?.[col] ?? Number.NaN;
    ctx.fillStyle = this.cellFill(value, this.cellColor?.({ row, col }, value), fill);
    this.fillMatrixCell(ctx, x, y, shape);
  }

  private paintMatrixFocusOverlays(
    ctx: CanvasRenderingContext2D,
    row: number,
    col: number,
    cellSize: number,
    rowHeight: number,
    shape: ReturnType<LyraHeatmap['matrixCellShape']>,
    cs: CSSStyleDeclaration,
    state: 'annotation' | 'selected' | 'focus'
  ): void {
    const x = this.matrixPadLeft + col * cellSize;
    const y = this.matrixPadTop + row * rowHeight;
    if (state === 'annotation' && this.cachedMatrixAnnotationPositions.has(`${row}:${col}`)) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'annotation',
        this.readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR),
        shape
      );
    }
    if (state === 'selected' && this.isSelectedPos({ row, col })) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'selected',
        this.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR),
        shape
      );
    }
    const focused = this.ringedCell();
    if (
      state === 'focus' &&
      focused &&
      'row' in focused &&
      focused.row === row &&
      focused.col === col
    ) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'focus',
        this.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR),
        shape
      );
    }
  }

  private focusRepaintBounds(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cellSize: number,
    cellHeight = cellSize
  ): { left: number; top: number; width: number; height: number; radius: number; rowRadius: number } {
    const padding = RING_LINE_WIDTH + 1;
    const dpr = ctx.getTransform().a;
    // Fractional clipping and clearing blend edge pixels twice. Clear whole device pixels
    // so repainting antialiased fills and rings produces the same result as a full draw.
    const left = Math.floor((x - padding) * dpr) / dpr;
    const top = Math.floor((y - padding) * dpr) / dpr;
    const right = Math.ceil((x + cellSize + padding) * dpr) / dpr;
    const bottom = Math.ceil((y + cellHeight + padding) * dpr) / dpr;
    return {
      left,
      top,
      width: right - left,
      height: bottom - top,
      radius: Math.ceil((2 * padding + 1 / dpr) / cellSize),
      rowRadius: Math.ceil((2 * padding + 1 / dpr) / cellHeight),
    };
  }

  private repaintMatrixFocusCell(pos: MatrixCellPos | null): void {
    this.withLabelCache(() => this.paintMatrixFocusCell(pos));
  }

  private paintMatrixFocusCell(pos: MatrixCellPos | null): void {
    if (!pos || !this.canvas) return;
    const rows = this.matrixRowLabels.length;
    const cols = this.matrixColLabels.length;
    if (pos.row < 0 || pos.row >= rows || pos.col < 0 || pos.col >= cols)
      return;
    const cellSize = this.matrixCellSize(cols);
    const rowHeight = this.matrixRowHeight(cellSize);
    const shape = this.matrixCellShape(cellSize, rowHeight);
    const padLeft = this.matrixPadLeft;
    const padTop = this.matrixPadTop;
    const x = padLeft + pos.col * cellSize;
    const y = padTop + pos.row * rowHeight;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const cs = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!cs) return;
    const { left, top, width, height, radius, rowRadius } =
      this.focusRepaintBounds(ctx, x, y, cellSize, rowHeight);
    // Include neighboring fills and rings intersected by the clear, even at the minimum cell
    // size. Clip restoration to the dirty rectangle so those neighbors cannot disturb pixels
    // outside it. The neighborhood stays bounded independently of the matrix dimensions.
    const firstRow = Math.max(0, pos.row - rowRadius);
    const lastRow = Math.min(rows - 1, pos.row + rowRadius);
    const firstCol = Math.max(0, pos.col - radius);
    const lastCol = Math.min(cols - 1, pos.col + radius);
    const fill = this.fillContext(RAMP_STEPS, cs, 'matrix');
    // A second clipping path intersects each rounded cell's antialiased clip mask. In very
    // narrow/short cells this changes edge pixels even when the dirty box uses device-pixel
    // boundaries. Rasterize complete neighboring cells into a bounded scratch bitmap instead,
    // then copy the dirty region without multiplying the cell masks.
    const scratch = rowHeight === cellSize ? undefined : this.ownerDocument.createElement('canvas');
    const dpr = ctx.getTransform().a;
    const scratchLeft = Math.floor((this.matrixPadLeft + firstCol * cellSize - RING_LINE_WIDTH - 1) * dpr) / dpr;
    const scratchTop = Math.floor((this.matrixPadTop + firstRow * rowHeight - RING_LINE_WIDTH - 1) * dpr) / dpr;
    if (scratch) {
      const right = Math.ceil((this.matrixPadLeft + (lastCol + 1) * cellSize + RING_LINE_WIDTH + 1) * dpr);
      const bottom = Math.ceil((this.matrixPadTop + (lastRow + 1) * rowHeight + RING_LINE_WIDTH + 1) * dpr);
      scratch.width = right - Math.round(scratchLeft * dpr);
      scratch.height = bottom - Math.round(scratchTop * dpr);
    }
    const paintCtx = scratch?.getContext('2d') ?? ctx;
    if (scratch && paintCtx === ctx) {
      this.drawMatrix();
      return;
    }
    paintCtx.save();
    try {
      if (scratch) paintCtx.setTransform(dpr, 0, 0, dpr, -scratchLeft * dpr, -scratchTop * dpr);
      else {
        paintCtx.beginPath();
        paintCtx.rect(left, top, width, height);
        paintCtx.clip();
        paintCtx.clearRect(left, top, width, height);
      }
      for (let row = firstRow; row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          this.paintMatrixCell(paintCtx, row, col, padLeft + col * cellSize, padTop + row * rowHeight, shape, fill);
        }
      }
      for (const state of ['annotation', 'selected', 'focus'] as const) {
        for (let row = firstRow; row <= lastRow; row++) {
          for (let col = firstCol; col <= lastCol; col++) {
            this.paintMatrixFocusOverlays(paintCtx, row, col, cellSize, rowHeight, shape, cs, state);
          }
        }
      }
      if (left < this.matrixPadLeft)
        this.paintMatrixRowLabels(paintCtx, this.matrixPadLeft, this.matrixPadTop, rowHeight, cs, { top, bottom: top + height });
      if (top < this.matrixPadTop)
        this.paintMatrixColLabels(paintCtx, this.matrixPadLeft, this.matrixPadTop, cellSize, cs, { first: firstCol, last: lastCol });
    } finally {
      paintCtx.restore();
    }
    if (scratch) {
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(left * dpr, top * dpr, width * dpr, height * dpr);
        ctx.drawImage(scratch,
          Math.round((left - scratchLeft) * dpr), Math.round((top - scratchTop) * dpr),
          Math.round(width * dpr), Math.round(height * dpr),
          Math.round(left * dpr), Math.round(top * dpr), Math.round(width * dpr), Math.round(height * dpr));
      } finally {
        ctx.restore();
      }
    }
  }

  private paintCalendarCell(
    ctx: CanvasRenderingContext2D,
    week: number,
    weekday: number,
    cellSize: number,
    radius: number,
    fill: ReturnType<LyraHeatmap['fillContext']>,
  ): void {
    const value = this.calendarValueAt(week, weekday);
    ctx.fillStyle = this.cellFill(value, this.cellColor?.(this.calendarPos(week, weekday), value), fill);
    this.fillCalendarCell(ctx, this.columnXFor(week), this.rowYFor(weekday), cellSize, radius);
  }

  /** Fills one calendar cell, rounded only when an explicit `cellRadius` resolved above zero. */
  private fillCalendarCell(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    radius: number
  ): void {
    if (radius === 0) ctx.fillRect(x, y, size, size);
    else {
      ctx.beginPath();
      ctx.roundRect(x, y, size, size, radius);
      ctx.fill();
    }
  }

  /** Stores the frozen snapshot `calendarGeometry` returns, reusing the previous object while the
   *  painted geometry is unchanged, and fires `lr-calendar-geometry-change` (mirroring
   *  `drawMatrix()`'s `lr-matrix-geometry-change`) when it isn't. Returns whether it changed. */
  private recordCalendarGeometry(
    spacing: ReturnType<LyraHeatmap['calendarSpacing']>,
    weekCount: number
  ): boolean {
    const next: LyraHeatmapCalendarGeometry = {
      padLeft: this.calendarPadLeft,
      padTop: CAL_LABEL_H,
      cellSize: spacing.cellSize,
      cellWidth: spacing.cellSize,
      cellHeight: spacing.cellSize,
      cellGapX: spacing.gapX,
      cellGapY: spacing.gapY,
      cellRadius: spacing.radius,
      weekCount,
      firstDayOfWeek: this.normalizedFirstDayOfWeek,
      ...(this.calendarWindowEnabled && weekCount > 0 ? {
        visibleStart: this.cachedCalendarDateByPos[0]!,
        visibleEnd: this.cachedCalendarDateByPos[weekCount * 7 - 1]!,
      } : {}),
    };
    const previous = this.lastPaintedCalendarGeometry;
    if (
      previous &&
      previous.visibleStart === next.visibleStart &&
      (Object.keys(next) as (keyof LyraHeatmapCalendarGeometry)[]).every(
        (key) => previous[key] === next[key]
      )
    )
      return false;
    const frozen = Object.freeze(next);
    this.lastPaintedCalendarGeometry = frozen;
    this.emit('lr-calendar-geometry-change', frozen);
    return true;
  }

  private paintCalendarFocusOverlays(
    ctx: CanvasRenderingContext2D,
    week: number,
    weekday: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    state: 'annotation' | 'selected' | 'focus'
  ): void {
    const date = this.calendarDateAt(week, weekday);
    const x = this.columnXFor(week);
    const y = this.rowYFor(weekday);
    if (state === 'annotation' && this.cachedCalendarCellsByDate.has(date) && this.cachedCalendarAnnotationDates.has(date)) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'annotation',
        this.readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR)
      );
    }
    if (state === 'selected' && (this.multiple || this.cachedCalendarCellsByDate.has(date)) &&
      this.isSelectedPos({ week, weekday, date })) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'selected',
        this.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR)
      );
    }
    const focused = this.ringedCell();
    if (
      state === 'focus' &&
      focused &&
      'week' in focused &&
      focused.week === week &&
      focused.weekday === weekday
    ) {
      this.strokeCellState(
        ctx,
        x,
        y,
        cellSize,
        'focus',
        this.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR)
      );
    }
  }

  private repaintCalendarFocusCell(pos: CalendarCellPos | null): void {
    this.withLabelCache(() => this.paintCalendarFocusCell(pos));
  }

  private paintCalendarFocusCell(pos: CalendarCellPos | null): void {
    if (!pos || !this.canvas) return;
    const { weekCount } = this.cachedCalendarGrid;
    if (
      pos.week < 0 ||
      pos.week >= weekCount ||
      pos.weekday < 0 ||
      pos.weekday >= 7
    )
      return;
    const cellSize = this.calendarCellSize();
    const x = this.columnXFor(pos.week);
    const y = this.rowYFor(pos.weekday);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const cs = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!cs) return;
    const { left, top, width, height, radius } = this.focusRepaintBounds(ctx, x, y, cellSize);
    // Calendar positions are monotonic and separated by at least one cell size, including
    // custom spacing, so this bounded neighborhood contains every intersecting fill or ring.
    const firstWeek = Math.max(0, pos.week - radius);
    const lastWeek = Math.min(weekCount - 1, pos.week + radius);
    const firstDay = Math.max(0, pos.weekday - radius);
    const lastDay = Math.min(6, pos.weekday + radius);
    const fill = this.fillContext(normalizeBucketCount(this.bucketCount), cs, 'calendar');
    const cellRadius = this.calendarSpacing().radius;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.clip();
      ctx.clearRect(left, top, width, height);
      for (let week = firstWeek; week <= lastWeek; week++) {
        for (let day = firstDay; day <= lastDay; day++) {
          this.paintCalendarCell(ctx, week, day, cellSize, cellRadius, fill);
        }
      }
      for (const state of ['annotation', 'selected', 'focus'] as const) {
        for (let week = firstWeek; week <= lastWeek; week++) {
          for (let day = firstDay; day <= lastDay; day++) {
            this.paintCalendarFocusOverlays(ctx, week, day, cellSize, cs, state);
          }
        }
      }
      // Restore the axis pixels the dirty rectangle intersects: months above the first row, weekdays beside the first week.
      this.paintCalendarAxisLabels(ctx, cellSize, cs, this.cachedCalendarGrid.monthLabels,
        top < CAL_LABEL_H, left < this.calendarPadLeft);
    } finally {
      ctx.restore();
    }
  }

  private drawMatrix(): void {
    this.withLabelCache(() => this.paintMatrix());
  }

  private paintMatrix(): void {
    if (!this.canvas) return;
    const rows = this.matrixRowLabels.length;
    const cols = this.matrixColLabels.length;
    // One computed-style resolution per draw pass, threaded through every
    // token reader below -- see the token-reader block's rationale comment.
    const cs = this.ownerDocument.defaultView?.getComputedStyle(this);
    if (!cs) return;
    // A matrix can connect in a hidden panel before its inherited target size resolves.
    if (this.effectiveAxisSelection !== 'none') this.refreshAccessibleTargetSize(cs);
    // Resolve the gutter before anything reads it: cell size, canvas size, cell geometry and
    // hit-testing all derive from it, so it has to settle first and then stay put for the frame.
    if (this.rowLabelWidth === 'auto') {
      this.resolvedRowLabelWidth = this.measureRowLabelWidth(cs);
    }
    if (this.colLabelHeight === 'auto') {
      this.resolvedColLabelHeight = this.measureColLabelHeight(cs);
    }
    const padLeft = this.matrixPadLeft;
    const padTop = this.matrixPadTop;
    const cellSize = this.matrixCellSize(cols);
    const rowHeight = this.matrixRowHeight(cellSize);
    const shape = this.matrixCellShape(cellSize, rowHeight);
    const dimensions = shape.custom
      ? { cellWidth: shape.w, cellHeight: shape.h, cellRadius: shape.radius }
      : {};
    const previous = this.lastPaintedMatrixGeometry;
    const geometry =
      previous &&
      previous.padLeft === padLeft &&
      previous.padTop === padTop &&
      previous.cellSize === cellSize &&
      previous.rowHeight === (rowHeight === cellSize ? undefined : rowHeight) &&
      previous.cellWidth === dimensions.cellWidth &&
      previous.cellHeight === dimensions.cellHeight &&
      previous.cellRadius === dimensions.cellRadius
        ? previous
        : Object.freeze({ padLeft, padTop, cellSize,
            ...(rowHeight === cellSize ? {} : { rowHeight }), ...dimensions });
    // Reuse the frozen value when a redundant draw paints identical geometry. Besides avoiding
    // per-frame object churn, this preserves the public guarantee that the last geometry-change
    // event detail is the same object `matrixGeometry` returns until geometry actually changes.
    this.lastPaintedMatrixGeometry = geometry;
    const geometryChanged = geometry !== previous;
    if (geometryChanged) {
      this.emit('lr-matrix-geometry-change', geometry);
    }
    const w = padLeft + cols * cellSize;
    const h = padTop + rows * rowHeight;
    const ctx = this.sizeCanvas(this.canvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    const fill = this.fillContext(RAMP_STEPS, cs, 'matrix');
    this.canvasColorCache.clear();
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        this.paintMatrixCell(ctx, row, col, padLeft + col * cellSize, padTop + row * rowHeight, shape, fill);
      }
    }

    // Annotation ring overlay, stroked after the fill pass so it reads
    // clearly over the data-driven cell color. Uses a dedicated
    // --lr-heatmap-annotation-color token (defaults to --lr-color-danger)
    // rather than any of the sequential ramp colors, since it needs to stay
    // visible regardless of which point on that ramp it's drawn over.
    if (this.cachedAnnotations.length) {
      const annotationColor = this.readToken(cs, 'annotation-color', FALLBACK_ANNOTATION_COLOR);
      for (const ann of this.cachedAnnotations) {
        if (ann.row == null || ann.col == null) continue;
        if (ann.row < 0 || ann.row >= rows || ann.col < 0 || ann.col >= cols)
          continue;
        const x = padLeft + ann.col * cellSize;
        const y = padTop + ann.row * rowHeight;
        this.strokeCellState(ctx, x, y, cellSize, 'annotation', annotationColor, shape);
      }
    }

    // Persistent "selected" ring, drawn after the annotation ring and before the keyboard focus
    // ring so focus visually layers on top of a selection when both target the same cell.
    // Independent of focusedCell -- see drawCalendar()'s twin of this block.
    let selectedColor: string | undefined;
    for (const selected of this.selectedPaintPositions()) {
      if (!('row' in selected)) continue;
      const { row, col } = selected;
      if (row >= 0 && row < rows && col >= 0 && col < cols) {
        const x = padLeft + col * cellSize;
        const y = padTop + row * rowHeight;
        selectedColor ??= this.readToken(cs, 'selected-color', FALLBACK_SELECTED_COLOR);
        this.strokeCellState(ctx, x, y, cellSize, 'selected', selectedColor, shape);
      }
    }

    // Keyboard focus ring, redrawn on top of the fill pass (and any
    // annotation rings) on every draw — canvas has no persistent DOM focus
    // affordance of its own for an individual cell, only a `:focus-visible`
    // outline around the whole element (see heatmap.styles.ts).
    const ringedMatrix = this.ringedCell();
    if (ringedMatrix && 'row' in ringedMatrix) {
      const { row, col } = ringedMatrix;
      if (row < rows && col < cols) {
        const x = padLeft + col * cellSize;
        const y = padTop + row * rowHeight;
        this.strokeCellState(
          ctx,
          x,
          y,
          cellSize,
          'focus',
          this.readToken(cs, 'focus-ring-color', FALLBACK_FOCUS_RING_COLOR),
          shape
        );
      }
    }

    this.paintMatrixRowLabels(ctx, padLeft, padTop, rowHeight, cs);
    this.paintMatrixColLabels(ctx, padLeft, padTop, cellSize, cs);
    this.paintFrozenLabelBands(padLeft, padTop, cellSize, rowHeight, w, h, ctx.getTransform().a, cs);
    this.canvasHasContent = true;
    // renderAccessibleCells() deliberately used the previous frozen geometry while this draw was
    // pending, so the DOM overlay never jumped ahead of the old bitmap. Move it to this new
    // snapshot in a coalesced post-update microtask, still before the browser paints the frame.
    if (geometryChanged && (this.accessibleCells || this.effectiveAxisSelection !== 'none')) {
      this.scheduleAfterUpdate(
        () => this.requestUpdate(),
        'heatmap-matrix-accessible-geometry'
      );
    }
  }

  /** Paints the row-label gutter at `x = 0 .. padLeft`. Extracted so the cell canvas and a frozen
   *  `[part="row-labels"]` band paint from one routine and one set of geometry arguments — the
   *  band's own canvas shares the cell canvas's origin, so "aligned" is what the same coordinates
   *  mean, rather than something a second implementation has to keep agreeing about. */
  private paintMatrixRowLabels(
    ctx: CanvasRenderingContext2D,
    padLeft: number,
    padTop: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    dirty?: { top: number; bottom: number }
  ): void {
    ctx.fillStyle = this.labelColor(cs);
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    const rowLabelSpace = padLeft - ROW_LABEL_INSET * 2;
    let first = 0;
    let last = this.matrixRowLabels.length - 1;
    if (dirty) {
      // Only the labels whose glyphs (the font's ascent above, descent below the baseline) meet the dirty rectangle.
      const { fontBoundingBoxAscent, fontBoundingBoxDescent } = ctx.measureText('M');
      const baseline = padTop + cellSize / 2 + 3;
      first = Math.max(first, Math.floor((dirty.top - fontBoundingBoxDescent - baseline) / cellSize));
      last = Math.min(last, Math.ceil((dirty.bottom + fontBoundingBoxAscent - baseline) / cellSize));
    }
    for (let r = first; r <= last; r++) {
      // Truncate rather than clip: a label cut mid-glyph by whatever is painted beside it looks
      // like a rendering fault, while an ellipsis reads as "there is more here".
      // A missing label paints nothing, like a missing column label (holes are skipped there).
      const shown = this.ellipsize(ctx, this.matrixRowLabels[r] ?? '', rowLabelSpace);
      if (shown) ctx.fillText(shown, ROW_LABEL_INSET, padTop + r * cellSize + cellSize / 2 + 3);
    }
  }

  /** The column-label band at `y = 0 .. padTop`, rotation included. The mirror of
   *  `paintMatrixRowLabels()`, shared with a frozen `[part="col-labels"]` band the same way. */
  private paintMatrixColLabels(
    ctx: CanvasRenderingContext2D,
    padLeft: number,
    padTop: number,
    cellSize: number,
    cs: CSSStyleDeclaration,
    columns?: { first: number; last: number }
  ): void {
    ctx.fillStyle = this.labelColor(cs);
    ctx.font = this.readToken(cs, 'label-font', FALLBACK_LABEL_FONT);
    const colRotation = this.effectiveColLabelRotation;
    const interval = finiteInteger(this.colLabelInterval, 1, 1);
    if (colRotation === 0) {
      const cols = this.matrixColLabels.length;
      this.matrixColLabels.forEach((label, c) => {
        // A label owns its `interval` columns, so a repaint redraws only the labels of columns it touches.
        if (c % interval !== 0 || (columns && (c < columns.first - interval + 1 || c > columns.last))) return;
        const shown = this.ellipsize(ctx, label, Math.min(interval, cols - c) * cellSize - 2);
        if (shown) ctx.fillText(shown, padLeft + c * cellSize + 2, padTop - COL_LABEL_INSET);
      });
      return;
    }
    // Anchor the label's END at its own column's centre and lean it back over the columns to its
    // left, so the rightmost label cannot run off the canvas. save()/restore() per label keeps the
    // rotation from leaking into anything painted afterwards.
    const radians = (colRotation * Math.PI) / 180;
    const previousAlign = ctx.textAlign;
    ctx.textAlign = 'right';
    this.matrixColLabels.forEach((label, c) => {
      if (c % interval !== 0) return;
      ctx.save();
      ctx.translate(padLeft + c * cellSize + cellSize / 2, padTop - COL_LABEL_INSET);
      ctx.rotate(radians);
      ctx.fillText(label, 0, 0);
      ctx.restore();
    });
    ctx.textAlign = previousAlign;
  }

  /**
   * Repaints whichever label bands `stickyLabels` freezes, from the geometry this very draw pass
   * painted the cells with. Each band is a canvas sharing the cell canvas's origin (both sit in the
   * same single-area grid), sized to the band it owns and offset on one axis only by
   * `position: sticky`, so it slides along the axis it is not frozen on and stays put on the one it
   * is. Nothing here recomputes geometry, which is what keeps a band aligned across a resize, a DPR
   * change, and a `row-label-width`/`col-label-height` `"auto"` re-resolution alike.
   *
   * The cell canvas keeps painting its own labels underneath: leaving that pass untouched is what
   * makes the default `'none'` byte-identical, and the band's opaque backdrop covers the duplicate
   * once it scrolls out from under the frozen copy.
   */
  private paintFrozenLabelBands(
    padLeft: number,
    padTop: number,
    cellSize: number,
    rowHeight: number,
    width: number,
    height: number,
    scale: number,
    cs: CSSStyleDeclaration
  ): void {
    const sticky = this.effectiveStickyLabels;
    if (sticky === 'none') return;
    const backdrop = this.stickyLabelBg(cs);
    const rowBand = this.frozenBandCanvas('row-labels');
    if (rowBand) {
      this.paintFrozenBand(rowBand, padLeft, height, scale, backdrop, (bandCtx) =>
        this.paintMatrixRowLabels(bandCtx, padLeft, padTop, rowHeight, cs)
      );
    }
    const colBand = this.frozenBandCanvas('col-labels');
    if (colBand) {
      this.paintFrozenBand(colBand, width, padTop, scale, backdrop, (bandCtx) =>
        this.paintMatrixColLabels(bandCtx, padLeft, padTop, cellSize, cs)
      );
    }
  }

  private frozenBandCanvas(part: 'row-labels' | 'col-labels'): HTMLCanvasElement | null {
    return (
      this.shadowRoot?.querySelector<HTMLCanvasElement>(`[part="${part}"]`) ?? null
    );
  }

  /** Sizes `canvas` in CSS px at a uniform scale (the DPR, lowered to fit engine limits) and returns its scaled context. */
  private sizeCanvas(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    desiredScale = this.ownerDocument.defaultView?.devicePixelRatio
  ): CanvasRenderingContext2D | null {
    const { pixelWidth, pixelHeight, scale } = resolveBoundedCanvasAllocation({
      cssWidth: width,
      cssHeight: height,
      desiredScale,
      maxDimension: MAX_CANVAS_DIMENSION,
      maxPixels: MAX_CANVAS_PIXELS,
    });
    const ctx = canvas.getContext('2d');
    if (canvas.width === pixelWidth && canvas.height === pixelHeight && typeof ctx?.reset === 'function') {
      // Same blank bitmap and default state as a resize, without reallocating the backing store.
      ctx.reset();
    } else {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx?.scale(scale, scale);
    return ctx;
  }

  /** Sizes one band's backing store at the cell canvas's own `scale`, fills the opaque backdrop, then
   *  hands the caller a context already in CSS-pixel coordinates identical to the cell canvas's — so
   *  a label lands on the same physical pixel in both. */
  private paintFrozenBand(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    scale: number,
    backdrop: string,
    paint: (ctx: CanvasRenderingContext2D) => void
  ): void {
    const ctx = this.sizeCanvas(canvas, width, height, scale);
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);
    paint(ctx);
  }

  /**
   * Maps a pointer position, in canvas-local CSS px (e.g.
   * `PointerEvent.offsetX/offsetY`), to the cell underneath it — or `null`
   * if the pointer is outside the grid. Dispatches on `mode` so callers
   * don't have to.
   */
  private hitTest(x: number, y: number): CellPos | null {
    return this.effectiveMode === 'calendar'
      ? this.hitTestCalendar(x, y)
      : this.hitTestMatrix(x, y);
  }

  private matrixNavigationGeometry(rows: number, cols: number): MatrixNavigationGeometry {
    const painted = this.lastPaintedMatrixGeometry;
    if (painted) {
      return {
        rows,
        cols,
        padLeft: painted.padLeft,
        padTop: painted.padTop,
        cellSize: painted.cellSize,
        rowHeight: painted.rowHeight ?? painted.cellSize,
        cellWidth: painted.cellWidth ?? painted.cellSize - 1,
        cellHeight: painted.cellHeight ?? painted.cellSize - 1,
        customShape: painted.cellWidth !== undefined,
      };
    }
    const cellSize = this.matrixCellSize(cols);
    const rowHeight = this.matrixRowHeight(cellSize);
    const shape = this.matrixCellShape(cellSize, rowHeight);
    return {
      rows,
      cols,
      padLeft: this.matrixPadLeft,
      padTop: this.matrixPadTop,
      cellSize,
      rowHeight,
      cellWidth: shape.w,
      cellHeight: shape.h,
      customShape: shape.custom,
    };
  }

  private calendarNavigationGeometry(): CalendarNavigationGeometry {
    // Keep the pre-extraction getter order: cell size is resolved before the cached positions.
    const spacing = this.calendarSpacing();
    const cellSize = spacing.cellSize;
    const columnPositions = this.calendarColumnPositions(spacing);
    const rowPositions = this.calendarRowPositions(spacing);
    return {
      weekCount: this.cachedCalendarGrid.weekCount,
      cellSize,
      columnPositions,
      rowPositions,
      padLeft: this.calendarPadLeft,
      padTop: CAL_LABEL_H,
    };
  }

  private hitTestMatrix(x: number, y: number): MatrixCellPos | null {
    const rows = this.matrixRowLabels.length;
    const cols = this.matrixColLabels.length;
    if (rows === 0 || cols === 0) return null;
    return hitTestMatrixGrid(
      x,
      y,
      this.matrixNavigationGeometry(rows, cols),
      (pos) => this.isCellInteractive(pos),
    );
  }

  /** The first interactive matrix cell in row-major order, or `null` if every cell is excluded —
   *  used by `onMatrixKeyDown()`'s first-arrow-press case. */
  private firstInteractiveMatrixCell(
    rows: number,
    cols: number
  ): MatrixCellPos | null {
    return findFirstInteractiveMatrixCell(
      rows,
      cols,
      (pos) => this.isCellInteractive(pos),
    );
  }

  /** Steps from `(row, col)` by `(dRow, dCol)` repeatedly, skipping non-interactive cells, until
   *  an interactive cell is found or the grid edge is reached (in which case the original
   *  position is returned unchanged, clamping at the edge). Bounded: each
   *  iteration strictly approaches the edge, so this always terminates. */
  private nextInteractiveMatrixCell(
    row: number,
    col: number,
    dRow: number,
    dCol: number,
    rows: number,
    cols: number
  ): MatrixCellPos {
    return findNextInteractiveMatrixCell(
      row,
      col,
      dRow,
      dCol,
      rows,
      cols,
      (pos) => this.isCellInteractive(pos),
    );
  }

  /** Calendar-mode analogue of `firstInteractiveMatrixCell()`. */
  private firstInteractiveCalendarCell(
    weekCount: number
  ): CalendarCellPos | null {
    return findFirstInteractiveCalendarCell(
      weekCount,
      (week, weekday) => this.calendarPos(week, weekday),
      (pos) => this.isCellInteractive(pos),
    );
  }

  /** Calendar-mode analogue of `nextInteractiveMatrixCell()`. */
  private nextInteractiveCalendarCell(
    week: number,
    weekday: number,
    dWeek: number,
    dWeekday: number,
    weekCount: number
  ): CalendarCellPos {
    return findNextInteractiveCalendarCell(
      week,
      weekday,
      dWeek,
      dWeekday,
      weekCount,
      (nextWeek, nextWeekday) => this.calendarPos(nextWeek, nextWeekday),
      (pos) => this.isCellInteractive(pos),
    );
  }

  private hitTestCalendar(x: number, y: number): CalendarCellPos | null {
    const weekCount = this.cachedCalendarGrid.weekCount;
    if (weekCount === 0) return null;
    const spacing = this.calendarSpacing();
    const columnPositions = this.calendarColumnPositions(spacing);
    return hitTestCalendarGrid(
      x,
      y,
      weekCount,
      columnPositions,
      () => spacing.cellSize,
      () => this.calendarRowPositions(spacing),
      (week, weekday) => this.calendarPos(week, weekday),
      (pos) => this.isCellInteractive(pos),
    );
  }

  /**
   * Resolves a (week, weekday) grid position to its real calendar date and
   * value. Computed from grid geometry (`firstWeekStart` + offset), not
   * just looked up in `cells` — so a position with no matching entry in
   * `days` (a gap in a sparse calendar) still resolves to a real ISO date,
   * with a no-data sentinel value instead of being unresolvable. Signed mode
   * uses `NaN` so a real `-1` day remains distinguishable from an absent day;
   * default mode retains the legacy `-1` value.
   */
  private calendarCellAt(pos: { week: number; weekday: number }): {
    date: string;
    value: number;
  } {
    return readCalendarCell(
      pos.week,
      pos.weekday,
      this.cachedCalendarCellsByPos,
      this.cachedCalendarDateByPos,
      this.cachedCalendarGrid.firstWeekStart,
      this.signedDomain,
    );
  }

  /** Resolves one calendar grid position's value while keeping a real signed `-1` distinct from
   * an absent day. Every calendar paint, text, predicate and event path uses this boundary. */
  private calendarValueAt(week: number, weekday: number): number {
    return readCalendarValue(
      week,
      weekday,
      this.cachedCalendarCellsByPos,
      this.signedDomain,
    );
  }

  /**
   * The ISO `yyyy-mm-dd` date of a (week, weekday) grid position — an O(1) read out of
   * `cachedCalendarDateByPos`, falling back to the grid-geometry arithmetic for a position outside
   * the cached grid (a cursor left over from a shrinking `days`, say). Grid geometry guarantees
   * this agrees with the `date` of a matching `days` entry: `week * 7 + weekday` *is* the day
   * offset from `firstWeekStart` (see `buildCalendarGrid()`).
   */
  private calendarDateAt(week: number, weekday: number): string {
    return readCalendarDate(
      week,
      weekday,
      this.cachedCalendarDateByPos,
      this.cachedCalendarGrid.firstWeekStart,
    );
  }

  /** Builds the full calendar-mode cursor for a grid position, `date` included. Every calendar-mode
   *  `CalendarCellPos` in this component goes through here, so no call site can forget the date. */
  private calendarPos(week: number, weekday: number): CalendarCellPos {
    return { week, weekday, date: this.calendarDateAt(week, weekday) };
  }

  /**
   * Pixel rect (canvas-local CSS px) of a cell — shared by `tooltipAnchor()`
   * so the tooltip's position always agrees with the same geometry
   * `drawMatrix()`/`drawCalendar()`/`hitTest*()` use.
   */
  private cellRect(pos: CellPos): {
    x: number;
    y: number;
    w: number;
    h: number;
  } {
    if ('week' in pos) {
      return calendarCellRect(pos.week, pos.weekday, this.calendarNavigationGeometry());
    }
    return matrixCellRect(
      pos,
      this.matrixNavigationGeometry(this.matrixRowLabels.length, this.matrixColLabels.length),
    );
  }

  /** Geometry for the semantic cell overlay. Matrix buttons describe the bitmap that exists now,
   * not geometry a future draw might use: while redraws are paused offscreen, live getters can
   * move ahead of the last-painted canvas indefinitely. */
  private accessibleCellRect(pos: CellPos): {
    x: number;
    y: number;
    w: number;
    h: number;
  } {
    if ('week' in pos || !this.lastPaintedMatrixGeometry) {
      return this.cellRect(pos);
    }
    return accessibleMatrixCellRect(pos, this.lastPaintedMatrixGeometry);
  }

  /**
   * Human-readable "<label>: <value>" text for a cell — shared by the hover
   * tooltip and the keyboard-focus live-region announcement, so both always
   * describe a cell the same way. This is the built-in localized fallback used
   * when `cellText` isn't set — see `resolveCellText()`.
   */
  private defaultCellText(pos: CellPos): string {
    return 'week' in pos
      ? this.calendarCellText(pos)
      : this.matrixCellText(pos);
  }

  private matrixCellText(pos: MatrixCellPos): string {
    const rowLabel =
      this.matrixRowLabels[pos.row] ??
      this.localize('heatmapDefaultRowLabel', undefined, {
        n: this.formatLocaleNumber(pos.row + 1),
      });
    const colLabel =
      this.matrixColLabels[pos.col] ??
      this.localize('heatmapDefaultColLabel', undefined, {
        n: this.formatLocaleNumber(pos.col + 1),
      });
    const v = this.matrixValues[pos.row]?.[pos.col];
    // Tracks the painted contract, so a signed-domain negative announces its value rather than
    // "no data" -- see isNoData().
    const valueText =
      v == null || this.isNoData(v)
        ? this.localize('heatmapNoDataValue')
        : this.formatNumericValue(v);
    return this.localize('heatmapMatrixCellLabel', undefined, {
      row: rowLabel,
      col: colLabel,
      value: valueText,
    });
  }

  private calendarCellText(pos: CalendarCellPos): string {
    const { date, value } = this.calendarCellAt(pos);
    const label = getDateTimeFormat(this.effectiveLocale || undefined, {
      month: 'short',
      day: 'numeric',
      calendar: 'gregory',
      timeZone: 'UTC',
    }).format(parseIsoDate(date));
    // Must track the painted contract exactly: a signed-domain cell that renders on the ramp has
    // to be announced with its value, not as "no data".
    const valueText = this.isNoData(value)
      ? this.localize('heatmapNoDataValue')
      : this.formatNumericValue(value);
    return this.localize('heatmapCalendarCellLabel', undefined, {
      date: label,
      value: valueText,
    });
  }

  /** The raw numeric value at a cell position, in either mode — shared by `resolveCellText()`
   *  so a custom `cellText` formatter receives the same value the built-in template would use. */
  private valueAt(pos: CellPos): number {
    if ('week' in pos) return this.calendarCellAt(pos).value;
    return this.matrixValues[pos.row]?.[pos.col] ?? -1;
  }

  /** Dispatches to the host-provided `cellText` formatter when set, otherwise the built-in template. */
  private resolveCellText(pos: CellPos): string {
    return this.cellText
      ? this.cellText(pos, this.valueAt(pos))
      : this.defaultCellText(pos);
  }

  /** Dispatches to the host-provided `cellInteractive` predicate when set, otherwise `true`
   *  (every cell interactive by default). */
  private isCellInteractive(pos: CellPos): boolean {
    return this.cellInteractive?.(pos, this.valueAt(pos)) ?? true;
  }

  /** Refreshes the aria-hidden shadow mirror and shared light-DOM sink for a newly-focused cell.
   *  The selected state goes through the same `heatmapSelectedCellLabel`
   *  template as the host aria-label, so a locale can place the "selected"
   *  wording anywhere around the cell text instead of it being appended. */
  /** `isSelectedOverride`, when given, wins over `isSelectedPos(pos)` -- a controlled `multiple`
   *  selection only actually becomes selected once the consumer round-trips its proposed
   *  `lr-selection-change` back through `selectedCells`, so a caller that already knows the
   *  proposed outcome (a keyboard range extension) can announce it immediately rather than reading
   *  the not-yet-updated committed state. */
  private announce(pos: CellPos, isSelectedOverride?: boolean): void {
    const text = this.resolveCellText(pos);
    const isSelected = isSelectedOverride ?? this.isSelectedPos(pos);
    const announcement = isSelected
      ? this.localize('heatmapSelectedCellLabel', undefined, { cell: text })
      : text;
    this.liveText = announcement;
    this.announcements.announcePolite(announcement);
  }

  private emitCellClick(pos: CellPos, source: HeatmapSelectionSource = 'pointer', select = true, current?: () => boolean): void {
    // Pointer clicks are filtered through `isCellInteractive()` at hit-test time (see
    // `hitTestMatrix()`/`hitTestCalendar()`), but the Enter/Space handlers in `onMatrixKeyDown()`/
    // `onCalendarKeyDown()` call here with the stored `focusedCell` directly, with no hit-test in
    // between -- re-checking here keeps keyboard activation from firing for a cell that's since
    // become non-interactive (e.g. a `values` refresh flips what `cellInteractive` returns for the
    // still-focused position) even if some future caller forgets to reset the cursor first.
    if (!this.isCellInteractive(pos) || current && !current()) return;
    if (this.multiple && select) {
      const generation = this.sourceBindingGeneration;
      this.selectionAnchor = pos;
      this.selectionRangeBase = undefined;
      this.toggleSelectionPositions([pos], source);
      if (!this.isConnected || this.matrixSource || this.sourceBindingGeneration !== generation) return;
    }
    let detail: LyraHeatmapCellClickDetail;
    if ('week' in pos) {
      const { date, value } = this.calendarCellAt(pos);
      detail = { date, value };
    } else {
      const value = this.matrixValues[pos.row]?.[pos.col] ?? -1;
      detail = { row: pos.row, col: pos.col, value };
    }
    this.emit('lr-cell-activate', { ...detail });
  }

  private selectedPositions = new Map<string, CellPos>();
  private hiddenCalendarSelection: readonly CalendarCellPos[] = [];
  @state() private selectionPreview?: ReadonlyMap<string, CellPos>;
  private selectionAnchor: CellPos | null = null;
  private selectionRangeBase?: ReadonlyMap<string, CellPos>;
  private proposedSelectionKeys?: ReadonlySet<string>;
  private selectionContext?: (allowSelectionChange?: boolean) => boolean;
  private selectionGesture?: {
    current: (allowSelectionChange?: boolean) => boolean;
    pointerId: number;
    target: HTMLElement;
    start: CellPos;
    previous: CellPos;
    moved: boolean;
    selecting: boolean;
    cells: Map<string, CellPos>;
  };
  private canceledSelectionPointer?: number;
  private selectionClickKey?: string;
  private releaseSelectionClick?: () => void;

  private get currentSelectedPositions(): ReadonlyMap<string, CellPos> {
    return this.selectionPreview ?? this.selectedPositions;
  }

  private pendingSelectionRepaint?: CellPos[];

  private selectedPaintPositions(): readonly CellPos[] {
    if (this.multiple) return [...this.currentSelectedPositions.values()];
    const selected = this.selectedCell;
    if (!selected) return [];
    if (this.effectiveMode === 'calendar') {
      const match = selected.date ? this.cachedCalendarCellsByDate.get(selected.date) : undefined;
      return match ? [match] : [];
    }
    const position = this.selectedMatrixPosition();
    return position ? [position] : [];
  }

  private rebuildSelectedPositions(): void {
    const positions = new Map<string, CellPos>();
    const input = Array.isArray(this.selectedCells) ? this.selectedCells : [];
    const dates = input.length && this.effectiveMode === 'calendar'
      ? new Map(this.accessibleCellPositions().map((pos) => [this.accessibleCellIdentity(pos), pos]))
      : undefined;
    const hidden = new Map<string, CalendarCellPos>();
    const hiddenStart = this.fullCalendarGrid.firstWeekStart.getTime();
    const visibleStart = this.cachedCalendarGrid.firstWeekStart.getTime();
    for (let index = 0; index < Math.min(input.length, MAX_HEATMAP_CELLS); index++) {
      const cell = input[index];
      if (!cell || typeof cell !== 'object') continue;
      const pos = dates
        ? (typeof cell.date === 'string' ? dates.get(cell.date) : undefined)
        : (Number.isInteger(cell.row) && Number.isInteger(cell.col)
          ? this.accessibleCellAtKey(`matrix-${cell.row}-${cell.col}`) : undefined);
      if (pos) positions.set(this.accessibleCellKey(pos), pos);
      else if (dates && hiddenStart < visibleStart && typeof cell.date === 'string') {
        const time = parseIsoDate(cell.date).getTime();
        if (time >= hiddenStart && time < visibleStart) {
          const day = (time - hiddenStart) / MS_PER_DAY;
          const week = Math.floor(day / 7) - (this.fullCalendarGrid.weekCount - this.cachedCalendarGrid.weekCount);
          hidden.set(cell.date, { date: cell.date, week, weekday: day % 7 });
        }
      }
    }
    this.selectedPositions = positions;
    this.hiddenCalendarSelection = [...hidden.values()];
  }

  private selectionCoordinates(pos: CellPos): { row: number; col: number } {
    return 'week' in pos ? { row: pos.weekday, col: pos.week } : pos;
  }

  private proposeSelection(positions: ReadonlyMap<string, CellPos>, source: HeatmapSelectionSource): void {
    if (positions.size === this.selectedPositions.size &&
      [...positions.keys()].every((key) => this.selectedPositions.has(key))) return;
    this.proposedSelectionKeys = new Set(positions.keys());
    const selectedCells = [...this.hiddenCalendarSelection, ...positions.values()]
      .sort((a, b) => {
        const first = this.selectionCoordinates(a);
        const second = this.selectionCoordinates(b);
        return first.row - second.row || first.col - second.col;
      })
      .map((pos) => 'week' in pos ? { date: pos.date } : { row: pos.row, col: pos.col });
    this.emit('lr-selection-change', { selectedCells, source });
  }

  private toggleSelectionPositions(positions: readonly CellPos[], source: HeatmapSelectionSource): void {
    if (!this.multiple || positions.length === 0) return;
    const next = new Map(this.selectedPositions);
    const remove = positions.every((pos) => next.has(this.accessibleCellKey(pos)));
    for (const pos of positions) {
      const key = this.accessibleCellKey(pos);
      if (remove) next.delete(key);
      else next.set(key, pos);
    }
    this.proposeSelection(next, source);
  }

  private toggleSelectionAxis(index: number, row: boolean): void {
    if (!this.multiple || !Number.isInteger(index) || index < 0) return;
    this.cancelSelectionGesture();
    this.selectionRangeBase = undefined;
    this.toggleSelectionPositions(this.accessibleCellPositions().filter((pos) => {
      const coordinates = this.selectionCoordinates(pos);
      return (row ? coordinates.row : coordinates.col) === index;
    }), row ? 'row' : 'column');
  }

  private selectionKeyDown(event: KeyboardEvent, pos: CellPos | null): boolean {
    if (!this.multiple || isHandledOrComposingKey(event) || event.altKey) return false;
    if (event.key === 'Escape' && this.selectionGesture && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelSelectionGesture();
      return true;
    }
    if (event.key !== ' ' || !pos || !(event.shiftKey || event.ctrlKey || event.metaKey)) return false;
    event.preventDefault();
    const coordinates = this.selectionCoordinates(pos);
    if (event.ctrlKey || event.metaKey) this.toggleColumnSelection(coordinates.col);
    else this.toggleRowSelection(coordinates.row);
    return true;
  }

  /** Returns the just-proposed selection's key set for a `multiple` + `range` extension, or
   *  `undefined` otherwise (non-`multiple`, or a plain non-shift move that leaves selection
   *  untouched) -- so a caller that needs to announce the outcome doesn't have to wait for
   *  `proposeSelection()`'s `lr-selection-change` proposal to round-trip back through the
   *  controlled `selectedCells` property before `isSelectedPos()` would reflect it. */
  private extendSelection(
    previous: CellPos | null,
    next: CellPos,
    range: boolean
  ): ReadonlySet<string> | undefined {
    if (!this.multiple) return undefined;
    if (!range) {
      this.selectionAnchor = next;
      this.selectionRangeBase = undefined;
      return undefined;
    }
    this.selectionAnchor ??= previous ?? next;
    this.selectionRangeBase ??= new Map(this.selectedPositions);
    const from = this.selectionCoordinates(this.selectionAnchor);
    const to = this.selectionCoordinates(next);
    const selected = new Map(this.selectionRangeBase);
    for (let row = Math.min(from.row, to.row); row <= Math.max(from.row, to.row); row++) {
      for (let col = Math.min(from.col, to.col); col <= Math.max(from.col, to.col); col++) {
        const key = this.effectiveMode === 'calendar' ? `calendar-${col}-${row}` : `matrix-${row}-${col}`;
        const pos = this.accessibleCellAtKey(key);
        if (pos) selected.set(key, pos);
      }
    }
    this.proposeSelection(selected, 'keyboard');
    return new Set(selected.keys());
  }

  private selectionPointerPosition(event: PointerEvent): CellPos | null {
    if (!this.canvas || !this.pointerOnVisibleCells(event)) return null;
    // hitTest works in the canvas's CSS (layout) pixels; divide out any ancestor scale or zoom.
    const rect = this.canvas.getBoundingClientRect();
    const scale = layoutScale(this.canvas);
    return this.hitTest((event.clientX - rect.left) / scale.x, (event.clientY - rect.top) / scale.y);
  }

  /** A rendered grid owns its gestures until its inputs or controlled selection are replaced. */
  private captureSelectionContext(): (allowSelectionChange?: boolean) => boolean {
    const data = this.data, maxCells = this.maxCells, interactive = this.cellInteractive;
    const selected = this.selectedCells, accessible = this.accessibleCells;
    const source = this.matrixSource, owner = this.ownerDocument;
    return (allowSelectionChange = false) => this.isConnected && this.ownerDocument === owner &&
      this.multiple && this.data === data && Object.is(this.maxCells, maxCells) &&
      this.cellInteractive === interactive && this.accessibleCells === accessible &&
      this.matrixSource === source && (allowSelectionChange || this.selectedCells === selected);
  }

  private onSelectionPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary || this.selectionGesture) return;
    this.canceledSelectionPointer = undefined;
    this.releaseSelectionClick?.();
    this.releaseSelectionClick = undefined;
    if (!this.multiple) return;
    // A frozen header can sit over a scrolled data cell. Its native click owns the selection.
    if (isElementNode(event.target) && event.target.classList.contains('axis-target')) return;
    const current = this.selectionContext;
    if (!current?.()) return;
    const pos = this.selectionPointerPosition(event);
    if (!pos || !current()) return;
    event.preventDefault();
    this.selectionRangeBase = undefined;
    this.selectionAnchor = pos;
    this.focusedCell = pos;
    if (this.accessibleCells) this.focusAccessibleCell(pos);
    else this.canvas?.focus();
    if (!current()) {
      this.canceledSelectionPointer = event.pointerId;
      this.suppressNextSelectionClick();
      return;
    }
    const target = event.currentTarget as HTMLElement;
    this.selectionGesture = {
      current,
      pointerId: event.pointerId, target, start: pos, previous: pos, moved: false,
      selecting: !this.selectedPositions.has(this.accessibleCellKey(pos)),
      cells: new Map(this.selectedPositions),
    };
    capturePointer(target, event.pointerId);
    this.paintSelectionTo(pos);
  };

  private paintSelectionTo(pos: CellPos): void {
    const gesture = this.selectionGesture;
    if (!gesture) return;
    if (!this.samePos(pos, gesture.previous)) gesture.moved = true;
    const from = this.selectionCoordinates(gesture.previous);
    const to = this.selectionCoordinates(pos);
    // Fill skipped cells when a fast pointer crosses several columns between delivered events.
    const steps = Math.max(Math.abs(to.row - from.row), Math.abs(to.col - from.col), 1);
    const changed: CellPos[] = [];
    for (let step = 0; step <= steps; step++) {
      const row = Math.round(from.row + (to.row - from.row) * step / steps);
      const col = Math.round(from.col + (to.col - from.col) * step / steps);
      const key = this.effectiveMode === 'calendar' ? `calendar-${col}-${row}` : `matrix-${row}-${col}`;
      const candidate = this.accessibleCellAtKey(key);
      if (!candidate) continue;
      if (gesture.cells.has(key) !== gesture.selecting) changed.push(candidate);
      if (gesture.selecting) gesture.cells.set(key, candidate);
      else gesture.cells.delete(key);
    }
    gesture.previous = pos;
    // After the first preview the map is edited in place and only changed cells are repainted.
    if (this.selectionPreview !== gesture.cells) {
      this.selectionPreview = gesture.cells;
      return;
    }
    this.requestUpdate();
    if (changed.length > 16 || !changed.every((cell) => this.repaintCell(cell))) this.requestDraw();
  }

  /** Repaints one cell's bounded neighbourhood; false when a complete draw is still required. */
  private repaintCell(pos: CellPos): boolean {
    if (!this.canvasHasContent || !this.canvas || this.drawDirty) return false;
    if ('week' in pos) this.repaintCalendarFocusCell(pos);
    else this.repaintMatrixFocusCell(pos);
    return true;
  }

  private onSelectionPointerMove = (event: PointerEvent): void => {
    const gesture = this.selectionGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.current()) { this.cancelSelectionGesture(); return; }
    const pos = this.selectionPointerPosition(event);
    if (!gesture.current()) { this.cancelSelectionGesture(); return; }
    if (pos && !this.samePos(pos, gesture.previous)) this.paintSelectionTo(pos);
  };

  private onSelectionPointerUp = (event: PointerEvent): void => {
    if (this.canceledSelectionPointer === event.pointerId) {
      this.canceledSelectionPointer = undefined;
      this.suppressNextSelectionClick();
      return;
    }
    const gesture = this.selectionGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (!gesture.current()) { this.cancelSelectionGesture(true); return; }
    const pos = this.selectionPointerPosition(event);
    if (!gesture.current()) { this.cancelSelectionGesture(true); return; }
    if (pos) this.paintSelectionTo(pos);
    this.cancelSelectionGesture(true);
    if (!gesture.current()) return;
    this.proposeSelection(gesture.cells, 'pointer');
    if (!gesture.moved && gesture.current(true)) this.emitCellClick(gesture.start, 'pointer', false, () => gesture.current(true));
  };

  private onSelectionPointerCancel = (event: PointerEvent): void => {
    if (this.selectionGesture?.pointerId === event.pointerId) this.cancelSelectionGesture();
  };

  /** Ends a drag and forgets the keyboard range, when the cells either refers to are replaced. */
  private clearSelectionInteraction(): void {
    this.cancelSelectionGesture();
    this.selectionAnchor = null;
    this.selectionRangeBase = undefined;
    this.proposedSelectionKeys = undefined;
  }

  private cancelSelectionGesture(pointerEnded = false): void {
    const gesture = this.selectionGesture;
    this.selectionGesture = undefined;
    this.selectionPreview = undefined;
    if (!gesture) return;
    // A canceled drag can still produce a click when the held pointer is released.
    if (!pointerEnded) this.canceledSelectionPointer = gesture.pointerId;
    this.suppressNextSelectionClick();
    releasePointer(gesture.target, gesture.pointerId);
  }

  private suppressNextSelectionClick(): void {
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    this.releaseSelectionClick?.();
    this.selectionClickKey ??= nextId('heatmap-selection');
    this.releaseSelectionClick = armClickSuppression(view, this.selectionClickKey);
  }

  private consumeSelectionClick(event: MouseEvent): boolean {
    return event.detail !== 0 && this.selectionClickKey !== undefined &&
      consumeSuppressedClick(event, this.selectionClickKey);
  }

  /** The scrollport contains interactive label floors, anchors sticky bands and bounds fill layouts. */
  private get gridScrollportRendered(): boolean {
    return this.effectiveStickyLabels !== 'none' || this.effectiveAxisSelection !== 'none' ||
      ((this.fill || this.fitBlock) && this.effectiveMode === 'matrix');
  }

  /** Current matrix scrollport, when rendered. */
  private get gridScrollport(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>('[part="grid"]') ?? null;
  }

  /** The tooltip's own rendered box in CSS px, recorded by `measureTooltip()`: `inline` is its
   *  border box, `block` that box plus the token-sized gap it keeps from the cell. Zero until the
   *  first measurement, which degrades to the unclamped placement rather than to a wrong one. */
  private tooltipSize = { inline: 0, block: 0 };

  /**
   * Records the tooltip's rendered size, so the next paint can keep it inside the `stickyLabels`
   * scrollport or, unfrozen, inside `[part="base"]`. Measured rather than derived: the box is sized by caller text, and the gap it
   * keeps from the cell is a design token whose value belongs in the stylesheet.
   *
   * Repositioning can never resize it (`white-space: nowrap`, no inline-size constraint), so the
   * re-render scheduled here always settles in one step. It runs from `scheduleAfterUpdate()`
   * rather than straight out of `updated()` on purpose: that keeps the `requestUpdate()` outside
   * Lit's own update cycle, and its microtask still flushes before paint, so the corrected
   * position is the first one the user ever sees.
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

  /**
   * Inline `style` for `[part="tooltip"]` — centered on the given cell — plus whether it had to be
   * flipped below that cell.
   *
   * Coordinates are the canvas-local ones `cellRect()` returns. With no `stickyLabels` scrollport
   * the tooltip is a `[part="base"]` child sharing the canvas origin, and is kept inside the base's
   * box the same way as below, so an ancestor's `overflow: hidden` or the page edge never cuts off
   * an edge cell's tooltip. With a scrollport, the tooltip renders *inside* it, which is what keeps it pinned to the cell it describes through a
   * scroll — and there `overflow: auto` clips whatever leaves the scrollport, while an opaque
   * frozen band hides whatever is drawn under it. So the placement is additionally kept inside the
   * band-free part of the visible window: still centered on the cell but clamped to that window,
   * and flipped to below the cell when there is no room above it and there is room below. Flipping
   * is conditional on both, deliberately: an unconditional flip at the block end would push the
   * tooltip past the content box and grow the scrollable area under the pointer.
   */
  private tooltipAnchor(pos: CellPos): {
    style: Record<string, string>;
    below: boolean;
  } {
    const rect = this.cellRect(pos);
    const center = rect.x + rect.w / 2;
    const port = this.gridScrollport;
    const frame = port ?? this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!frame)
      return {
        style: { left: `${center}px`, top: `${rect.y}px` },
        below: false,
      };
    const { inline, block } = this.tooltipSize;
    const scrollLeft = port?.scrollLeft ?? 0;
    const scrollTop = port?.scrollTop ?? 0;
    const windowStart =
      scrollLeft + (port && this.freezesRowLabels ? this.matrixPadLeft : 0);
    const windowEnd = scrollLeft + frame.clientWidth;
    const windowTop =
      scrollTop + (port && this.freezesColLabels ? this.matrixPadTop : 0);
    const windowBottom = scrollTop + frame.clientHeight;
    const below =
      rect.y - block < windowTop && rect.y + rect.h + block <= windowBottom;
    // Math.max last, so a tooltip wider than the band-free window keeps its start edge visible
    // instead of its end edge -- text is read from the start.
    const clamped = Math.max(
      windowStart + inline / 2,
      Math.min(center, windowEnd - inline / 2)
    );
    return {
      style: {
        left: `${clamped}px`,
        top: `${below ? rect.y + rect.h : rect.y}px`,
      },
      below,
    };
  }

  /**
   * Keeps the keyboard-focused cell inside the `stickyLabels` scrollport, clear of the frozen
   * bands' own boxes.
   *
   * Without this the feature is an accessibility regression: the default (unset `accessibleCells`)
   * roving stop is the canvas itself, its focus ring is painted into the canvas bitmap rather than
   * carried by a focusable element the browser would scroll to, and `onMatrixKeyDown()` calls
   * `preventDefault()` on every arrow — so the browser's own scrolling never happens either, and
   * arrowing far enough leaves the focus indicator off-screen with no keyboard way to reveal it.
   * A minimal scroll (never re-centering a cell that is already fully visible) keeps the scroll
   * position stable while arrowing around inside the visible window.
   */
  private scrollCellIntoView(pos: CellPos): void {
    const port = this.gridScrollport;
    if (!port) return;
    const rect = this.cellRect(pos);
    const bandInline = this.freezesRowLabels ? this.matrixPadLeft : 0;
    const bandBlock = this.freezesColLabels ? this.matrixPadTop : 0;
    // Pull towards the end first, then towards the start: a cell taller or wider than the
    // band-free window then lands with its start corner visible rather than under a frozen band.
    const left = Math.min(
      Math.max(port.scrollLeft, rect.x + rect.w - port.clientWidth),
      rect.x - bandInline
    );
    const top = Math.min(
      Math.max(port.scrollTop, rect.y + rect.h - port.clientHeight),
      rect.y - bandBlock
    );
    if (left !== port.scrollLeft) port.scrollLeft = left;
    if (top !== port.scrollTop) port.scrollTop = top;
  }

  /**
   * Value-equality check for a `CellPos`, since `hoverCell` is assigned a
   * fresh object literal on every `pointermove` — Lit's `@state()`
   * change-detection only no-ops an identical *reference*, so without this,
   * `{row,col} !== {row,col}` by reference triggers a full canvas clear +
   * redraw on every pixel of pointer movement, even within the same cell.
   */
  private samePos(a: CellPos | null, b: CellPos | null): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    if ('week' in a && 'week' in b)
      return a.week === b.week && a.weekday === b.weekday;
    if ('row' in a && 'row' in b) return a.row === b.row && a.col === b.col;
    return false;
  }

  /**
   * Whether a pointer lands on cells the grid actually shows. Inside the `[part="grid"]`
   * scrollport that excludes its scrollbars and, once scrolled, the frozen label bands: the bands
   * do not take the pointer (hit-testing reads the cell canvas), so without this a press on a
   * frozen header or a scrollbar would act on a data cell hidden underneath it.
   */
  private pointerOnVisibleCells(event: MouseEvent): boolean {
    const port = this.gridScrollportRendered ? this.gridScrollport : null;
    if (!port) return true;
    const rect = port.getBoundingClientRect();
    const scale = layoutScale(port);
    const x = (event.clientX - rect.left) / scale.x - port.clientLeft;
    const y = (event.clientY - rect.top) / scale.y - port.clientTop;
    if (!(x >= 0 && y >= 0 && x < port.clientWidth && y < port.clientHeight)) return false;
    const geometry = this.lastPaintedMatrixGeometry;
    if (!geometry) return true;
    return !(this.freezesRowLabels && x < geometry.padLeft) && !(this.freezesColLabels && y < geometry.padTop);
  }

  private onPointerMove = (e: PointerEvent): void => {
    const next = this.pointerOnVisibleCells(e) ? this.hitTest(e.offsetX, e.offsetY) : null;
    if (!this.samePos(this.hoverCell, next)) this.hoverCell = next;
  };

  private onPointerLeave = (): void => {
    this.hoverCell = null;
  };

  private onCanvasClick = (e: MouseEvent): void => {
    if (this.consumeSelectionClick(e)) return;
    // Only the click's own hit-tested position counts — a click that lands
    // outside the grid (e.g. on the canvas's own padding) is a genuine
    // out-of-grid click and should do nothing, not fall back to whatever
    // cell happens to still be keyboard-focused from an earlier interaction.
    const pos = this.pointerOnVisibleCells(e) ? this.hitTest(e.offsetX, e.offsetY) : null;
    if (!pos) return;
    this.focusedCell = pos;
    this.announce(pos);
    this.emitCellClick(pos);
  };

  /** Home/End target: first/last interactive cell of the focused row, or of the grid with Ctrl/Meta. */
  private edgeCell(e: KeyboardEvent): CellPos | null {
    if (e.key !== 'Home' && e.key !== 'End') return null;
    const row = this.focusedCell && !(e.ctrlKey || e.metaKey) ? this.selectionCoordinates(this.focusedCell).row : undefined;
    const cells = this.accessibleCellPositions().filter((pos) => row === undefined || this.selectionCoordinates(pos).row === row);
    return cells[e.key === 'Home' ? 0 : cells.length - 1] ?? null;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.selectionKeyDown(e, this.focusedCell)) return;
    if (ignoresGridKey(e)) return;
    this.navigateGridKey(e);
  };

  /** Moves the focused cell for a grid key the caller already admitted (and may have claimed). */
  private navigateGridKey(e: KeyboardEvent): void {
    const previous = this.focusedCell;
    const edge = this.edgeCell(e);
    if (edge) {
      e.preventDefault();
      this.focusedCell = edge;
      this.scrollCellIntoView(edge);
    } else if (this.effectiveMode === 'calendar') this.onCalendarKeyDown(e);
    else this.onMatrixKeyDown(e);
    // The sole announcement for a navigation key: onMatrixKeyDown()/onCalendarKeyDown() move focus
    // but never announce it themselves (see their own comments), specifically so this fires *after*
    // extendSelection() -- announcing from inside them would read isSelectedPos() against the
    // not-yet-extended selection, always confirming the cell just added to a keyboard range
    // selection as unselected. extendSelection() returns the just-proposed key set directly (for a
    // multiple + shift range extension) so the announcement doesn't have to wait for that proposal
    // to round-trip back through the controlled `selectedCells` property.
    if ((edge || ARROW_KEYS.has(e.key)) && this.focusedCell) {
      const proposedKeys = this.extendSelection(previous, this.focusedCell, e.shiftKey);
      this.announce(
        this.focusedCell,
        proposedKeys?.has(this.accessibleCellKey(this.focusedCell))
      );
    }
  }

  private onMatrixKeyDown(e: KeyboardEvent): void {
    const rows = this.matrixRowLabels.length;
    const cols = this.matrixColLabels.length;
    if (rows === 0 || cols === 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.focusedCell && !isRepeatedActivationKey(e)) this.emitCellClick(this.focusedCell, 'keyboard');
      return;
    }
    if (!ARROW_KEYS.has(e.key)) return;
    e.preventDefault();
    if (!this.focusedCell || !('row' in this.focusedCell)) {
      const next = this.firstInteractiveMatrixCell(rows, cols);
      if (!next) return;
      this.focusedCell = next;
      // Announced by the caller, onKeyDown(), after extendSelection() -- see its comment.
      this.scrollCellIntoView(next);
      return;
    }
    const { row, col } = this.focusedCell;
    // The canvas grid is deliberately non-mirrored (drawMatrix()/cellRect() always place column 0
    // at the physical left, and [part='cells'] is pinned `direction: ltr` to match) -- so arrow keys
    // stay physical too, rather than swapping under RTL for a layout that never actually flips.
    let dRow = 0;
    let dCol = 0;
    if (e.key === 'ArrowUp') dRow = -1;
    else if (e.key === 'ArrowDown') dRow = 1;
    else if (e.key === 'ArrowLeft') dCol = -1;
    else if (e.key === 'ArrowRight') dCol = 1;
    const next = this.nextInteractiveMatrixCell(
      row,
      col,
      dRow,
      dCol,
      rows,
      cols
    );
    this.focusedCell = next;
    // Announced by the caller, onKeyDown(), after extendSelection() -- see its comment.
    this.scrollCellIntoView(next);
  }

  private onCalendarKeyDown(e: KeyboardEvent): void {
    const { weekCount } = this.cachedCalendarGrid;
    if (weekCount === 0) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.focusedCell && !isRepeatedActivationKey(e)) this.emitCellClick(this.focusedCell, 'keyboard');
      return;
    }
    if (!ARROW_KEYS.has(e.key)) return;
    e.preventDefault();
    if (!this.focusedCell || !('week' in this.focusedCell)) {
      const next = this.firstInteractiveCalendarCell(weekCount);
      if (!next) return;
      this.focusedCell = next;
      // Announced by the caller, onKeyDown(), after extendSelection() -- see its comment.
      return;
    }
    const { week, weekday } = this.focusedCell;
    // Same reasoning as onMatrixKeyDown: columnXFor() always places week 0 at the physical left, so
    // arrow keys stay physical rather than swapping under RTL for a calendar grid that never mirrors.
    let dWeek = 0;
    let dWeekday = 0;
    if (e.key === 'ArrowUp') dWeekday = -1;
    else if (e.key === 'ArrowDown') dWeekday = 1;
    else if (e.key === 'ArrowLeft') dWeek = -1;
    else if (e.key === 'ArrowRight') dWeek = 1;
    const next = this.nextInteractiveCalendarCell(
      week,
      weekday,
      dWeek,
      dWeekday,
      weekCount
    );
    this.focusedCell = next;
    // Announced by the caller, onKeyDown(), after extendSelection() -- see its comment.
  }

  /** Cache of resolved colors for the current draw pass, cleared at the top
   *  of drawCalendar()/drawMatrix() so a theme change is always picked up on
   *  the very next full redraw, while repeated identical cellColor() outputs
   *  within the same pass resolve only once. */
  private canvasColorCache = new Map<string, string>();

  /** A cellColor() result as a canvas colour (no-data fill if invalid); plain literals skip the DOM probe. */
  private resolveCellColor(value: string, cs: CSSStyleDeclaration): string {
    let color = this.canvasColorCache.get(value);
    if (color === undefined) {
      color = this.resolveScopedColor(value, this.readToken(cs, 'no-data-fill', FALLBACK_NO_DATA_FILL));
      this.canvasColorCache.set(value, color);
    }
    return color;
  }

  /** Positions represented by the optional DOM accessibility overlay. The
   * canvas paints empty calendar grid positions too, so those positions get a
   * real date and a no-data announcement just like pointer/keyboard hit tests. */
  private accessibleCellIndex(): NonNullable<LyraHeatmap['accessibleIndex']> {
    if (this.accessibleIndex) return this.accessibleIndex;
    const positions: CellPos[] = [];
    if (this.effectiveMode === 'calendar') {
      const { weekCount } = this.cachedCalendarGrid;
      for (let week = 0; week < weekCount; week++) {
        for (let weekday = 0; weekday < 7; weekday++) {
          const pos = this.calendarPos(week, weekday);
          if (this.isCellInteractive(pos)) positions.push(pos);
        }
      }
    } else {
      for (let row = 0; row < this.matrixRowLabels.length; row++) {
        for (let col = 0; col < this.matrixColLabels.length; col++) {
          const pos = { row, col };
          if (this.isCellInteractive(pos)) positions.push(pos);
        }
      }
    }
    const byKey = new Map<string, number>();
    positions.forEach((position, index) => byKey.set(this.accessibleCellKey(position), index));
    return this.accessibleIndex = { positions, byKey };
  }

  private accessibleCellPositions(): readonly CellPos[] {
    return this.accessibleCellIndex().positions;
  }

  private accessibleCellKey(pos: CellPos): string {
    return 'week' in pos
      ? `calendar-${pos.week}-${pos.weekday}`
      : `matrix-${pos.row}-${pos.col}`;
  }

  private accessibleCellIdentity(pos: CellPos): string {
    return 'week' in pos ? pos.date : this.accessibleCellKey(pos);
  }

  private accessibleCellAtKey(key: string): CellPos | null {
    const { positions, byKey } = this.accessibleCellIndex();
    const index = byKey.get(key);
    return index === undefined ? null : positions[index]!;
  }

  /** Moves focus to `pos`'s cell button once the window that contains it has rendered -- unless
   *  the host disconnected, a later key press moved the cursor on, or focus left for another
   *  destination in the meantime. */
  private focusAccessibleCell(pos: CellPos | null): void {
    if (!pos) return;
    const generation = this.accessibleFocusGeneration;
    const retainsFocus = captureFocusContinuity(this);
    void this.updateComplete.then(() => {
      if (
        generation !== this.accessibleFocusGeneration ||
        !this.isConnected ||
        !this.samePos(this.focusedCell, pos) ||
        !retainsFocus()
      )
        return;
      this.shadowRoot
        ?.querySelector<HTMLButtonElement>(`[part="cell"][data-cell-key="${this.accessibleCellKey(pos)}"]`)
        ?.focus();
    });
  }

  private onAccessibleCellFocus = (e: FocusEvent): void => {
    if (this.restoringAccessibleFocus) return;
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.accessibleCellAtKey(key) : null;
    if (!pos) return;
    if (!this.samePos(pos, this.focusedCell)) {
      this.selectionAnchor = pos;
      this.selectionRangeBase = undefined;
    }
    this.focusedCell = pos;
    this.announce(pos);
  };

  private onAccessibleCellClick = (e: MouseEvent): void => {
    if (this.consumeSelectionClick(e)) return;
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.accessibleCellAtKey(key) : null;
    if (!pos) return;
    this.focusedCell = pos;
    this.announce(pos);
    this.emitCellClick(pos, e.detail === 0 ? 'keyboard' : 'pointer');
  };

  private onAccessibleCellKeyDown = (e: KeyboardEvent): void => {
    const key = (e.currentTarget as HTMLElement).dataset['cellKey'];
    const pos = key ? this.accessibleCellAtKey(key) : null;
    if (!pos) return;
    if (this.selectionKeyDown(e, pos)) return;
    if (!GRID_KEYS.has(e.key) || ignoresGridKey(e)) return;
    e.preventDefault();
    this.focusedCell = pos;
    this.navigateGridKey(e);
    this.focusAccessibleCell(this.focusedCell);
  };

  private accessibleWindowStart(): number {
    if (!this.accessibleCells) return 0;
    const { positions, byKey } = this.accessibleCellIndex();
    const focusIndex = this.focusedCell ? byKey.get(this.accessibleCellKey(this.focusedCell)) ?? 0 : 0;
    return Math.max(0, Math.min(Math.max(0, positions.length - MAX_ACCESSIBLE_HEATMAP_CELLS), focusIndex - Math.floor(MAX_ACCESSIBLE_HEATMAP_CELLS / 2)));
  }

  private syncAccessibleTabStop(): void {
    if (!this.accessibleCells) return;
    const target = this.focusedCell ?? this.accessibleCellPositions()[0];
    const key = target ? this.accessibleCellKey(target) : undefined;
    const previous = this.renderRoot.querySelector<HTMLElement>('[part="cell"][tabindex="0"]');
    if (previous?.dataset['cellKey'] === key) return;
    previous?.setAttribute('tabindex', '-1');
    if (key) this.renderRoot.querySelector<HTMLElement>(`[data-cell-key="${key}"]`)?.setAttribute('tabindex', '0');
  }

  private renderAccessibleCells(start: number): TemplateResult {
    if (!this.accessibleCells) return html``;
    const positions = this.accessibleCellPositions();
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
      this.effectiveMode === 'calendar' ? 7 : this.matrixRowLabels.length;
    const colCount =
      this.effectiveMode === 'calendar'
        ? this.cachedCalendarGrid.weekCount
        : this.matrixColLabels.length;
    const calendar = this.effectiveMode === 'calendar' ? this.calendarNavigationGeometry() : undefined;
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
                  : this.accessibleCellRect(pos);
                const key = this.accessibleCellKey(pos);
                const colIndex = 'week' in pos ? pos.week + 1 : pos.col + 1;
                return html`
                  <button
                    part="cell"
                    class="cell"
                    type="button"
                    role="gridcell"
                    aria-colindex=${colIndex}
                    data-cell-key=${key}
                    data-cell-identity=${this.accessibleCellIdentity(pos)}
                    aria-label=${this.resolveCellText(pos)}
                    aria-selected=${this.isSelectedPos(pos) ? 'true' : 'false'}
                    tabindex=${this.samePos(tabStop, pos) ? '0' : '-1'}
                    style=${styleMap({
                      insetInlineStart: `${rect.x}px`,
                      insetBlockStart: `${rect.y}px`,
                      inlineSize: `${rect.w}px`,
                      blockSize: `${rect.h}px`,
                    })}
                    @focus=${this.onAccessibleCellFocus}
                    @click=${this.onAccessibleCellClick}
                    @keydown=${this.onAccessibleCellKeyDown}
                  ></button>
                `;
              })}
            </div>
          `
        )}
      </div>
    `;
  }

  /**
   * The legend's color description: the discrete `legendStops` key when one is supplied, the
   * original `--lr-heatmap-scale-lo`/`-hi` gradient bar and its endpoint labels otherwise. An
   * unset (or empty) `legendStops` therefore reproduces the pre-`legendStops` markup exactly.
   */
  private renderLegendScale(range: [number, number] | null): TemplateResult {
    const stops = this.cachedLegendStops;
    if (stops.length > 0) {
      return html`${stops.map((stop) => {
        const color = sanitizeCssColor(stop.color);
        const swatchOnly = color !== undefined && stop.label === '';
        return html`
          <span part="legend-stop">
            ${
              // A template guard, deliberately not just `styleMap({ background: stop.color })` with
              // an optional `color`: styleMap skips a nullish value silently, which is a legal
              // no-op that would still leave the swatch's own 0.6rem box sitting in the row. A
              // caption-only stop has to omit the element itself.
              color
                ? html`<span
                    part="legend-swatch"
                    role=${swatchOnly ? 'img' : nothing}
                    aria-label=${swatchOnly ? this.formatNumericValue(stop.value) : nothing}
                    style=${styleMap({ background: color })}
                  ></span>`
                : nothing
            }
            ${swatchOnly ? nothing : html`<span part="legend-stop-label">${stop.label ?? this.formatNumericValue(stop.value)}</span>`}
          </span>
        `;
      })}`;
    }
    // The indentation here, and the `<div part="legend">`-hugging interpolation in render(),
    // are deliberate: together they reproduce this branch's markup — whitespace included —
    // exactly as it was emitted inline before `legendStops` introduced the branch.
    return html`<span part="legend-lo"
        >${range ? this.formatNumericValue(range[0]) : ''}</span
      >
          <span class="bar"></span>
          <span part="legend-hi"
        >${range ? this.formatNumericValue(range[1]) : ''}</span
      >`;
  }

  /**
   * The cell canvas, the opt-in per-cell overlay, and — while `stickyLabels` freezes an axis — the
   * frozen label bands, wrapped in the scrollport those bands stick to.
   *
   * Both branches emit the same canvas and overlay from one template, so the unfrozen default keeps
   * rendering exactly the elements it always did (no wrapper, no scrollport, no second canvas) with
   * no second copy of the canvas's attribute/listener surface to drift. The bands are decorative
   * duplicates of pixels the cell canvas already painted, so they carry `aria-hidden` and no role:
   * the accessible representation stays the canvas's own `role="application"` name, or the
   * `[part="cells"]` grid under `accessibleCells` — which moves inside the scrollport so the cells
   * scroll with the canvas they overlay.
   */
  private renderGridSurface(): TemplateResult {
    const accessibleStart = this.accessibleWindowStart();
    // Each axis's buttons paint just above its own frozen band, and the row buttons below the
    // column band, mirroring how the bands themselves layer: the opaque bands never cover the
    // buttons' hover, press or focus feedback, and a scrolled row button slides under the frozen
    // column header like the row label it overlays. The selection scan behind the buttons reruns
    // only when the overlay, the painted geometry or a roving tab stop changed, never for a
    // hover-only update.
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
        @keydown=${this.onKeyDown}
        @focus=${this.onCanvasFocusChange}
        @blur=${this.onCanvasFocusChange}
      ></canvas>
      ${guard([this.overlayRevision, accessibleStart], () => this.renderAccessibleCells(accessibleStart))}
      ${this.freezesRowLabels
        ? html`<canvas part="row-labels" aria-hidden="true"></canvas>`
        : nothing}
      ${axisTargets.rows}
      ${this.freezesColLabels
        ? html`<canvas part="col-labels" aria-hidden="true"></canvas>`
        : nothing}
      ${axisTargets.cols}
    `;
    // A top legend precedes the surface inside the base, so the overlay, axis buttons and tooltip,
    // which are placed in canvas-local coordinates, need a frame that starts at the canvas origin.
    if (!this.gridScrollportRendered) {
      return this.legendPlacement === 'top' && !this.withoutLegend
        ? html`<div class="surface-frame">${surface}${this.renderTooltip()}</div>`
        : surface;
    }
    // The tooltip joins the stack rather than staying a `[part="base"]` sibling: it is positioned
    // in the canvas-local coordinates `cellRect()` returns, and `[part="base"]` does not scroll, so
    // outside the scrollport it drifted from its own cell by exactly the scroll offset. Inside the
    // single-area stack it shares the cell canvas's origin by construction -- the same reason
    // `[part="cells"]` sits here -- and `tooltipAnchor()` handles the scrollport's own clipping.
    return html`<div part="grid">
      <div class="grid-stack">${surface}${this.renderTooltip()}</div>
    </div>`;
  }

  /**
   * The hover tooltip, rendered once: inside the `stickyLabels` scrollport's stack when an axis is
   * frozen (see `renderGridSurface()`), and as the `[part="base"]` sibling it has always been
   * otherwise, where the canvas's origin already *is* the base's.
   *
   * `dir` is carried explicitly because the scrollport pins `direction: ltr` for the physically
   * non-mirrored grid geometry, and the tooltip is the one thing in there that is prose rather
   * than geometry -- it keeps the host's own inherited direction.
   * That direction sets the box's inline start; the text's own base direction comes from its first
   * strong character (`unicode-bidi: plaintext` in the stylesheet), so a number-first formatted
   * value is never reordered by an RTL host.
   */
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

  /** `axisSelection` restricted to where it applies: matrix mode with `multiple` selection. */
  private get effectiveAxisSelection(): LyraHeatmapAxisSelection {
    return this.multiple && this.effectiveMode === 'matrix' && !this.matrixSource ? this._axisSelection : 'none';
  }

  /** Selected and interactive cell counts per row and column, for the label buttons' pressed state. */
  private axisSelectionCounts(): { rowTotal: number[]; rowSelected: number[]; colTotal: number[]; colSelected: number[] } {
    const counts = { rowTotal: [] as number[], rowSelected: [] as number[], colTotal: [] as number[], colSelected: [] as number[] };
    const selected = this.currentSelectedPositions;
    for (const pos of this.accessibleCellPositions()) {
      const { row, col } = this.selectionCoordinates(pos);
      const on = selected.has(this.accessibleCellKey(pos)) ? 1 : 0;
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
    const deps = [this.overlayRevision, this.lastPaintedMatrixGeometry, this.axisFocus, this.effectiveAxisSelection,
      this.freezesRowLabels, this.freezesColLabels, this.effectiveLocale, this.strings];
    const memo = this.axisTargetsMemo;
    if (memo && memo.deps.every((dep, index) => dep === deps[index])) return memo.value;
    const value = this.renderAxisTargets();
    this.axisTargetsMemo = { deps, value };
    return value;
  }

  /** The `axisSelection` label buttons, placed over the labels the last draw painted. */
  private renderAxisTargets(): AxisTargetTemplates {
    const mode = this.effectiveAxisSelection;
    const geometry = this.lastPaintedMatrixGeometry;
    if (mode === 'none' || !geometry) return { rows: nothing, cols: nothing };
    const { padLeft, padTop, cellSize } = geometry;
    const rowHeight = geometry.rowHeight ?? cellSize;
    const rowCount = Math.min(this.matrixRowLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS);
    const colCount = Math.min(this.matrixColLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS);
    const counts = this.axisSelectionCounts();
    // The roving tab stop: the last focused label while it is still enabled, else the first enabled
    // label, so a disabled leading label or a data shrink never leaves an axis with no tab stop.
    const tabStop = (axis: 'row' | 'col', count: number): number => {
      const totals = axis === 'row' ? counts.rowTotal : counts.colTotal;
      const focused = this.axisFocus[axis];
      if (focused < count && (totals[focused] ?? 0) > 0) return focused;
      return Array.from({ length: count }, (_v, index) => index).find((index) => (totals[index] ?? 0) > 0) ?? -1;
    };
    const stops = { row: tabStop('row', rowCount), col: tabStop('col', colCount) };
    const button = (axis: 'row' | 'col', index: number, style: Record<string, string>) => {
      const total = (axis === 'row' ? counts.rowTotal : counts.colTotal)[index] ?? 0;
      const pressed = total > 0 && (axis === 'row' ? counts.rowSelected : counts.colSelected)[index] === total;
      const label = (axis === 'row' ? this.matrixRowLabels : this.matrixColLabels)[index] ||
        this.localize(axis === 'row' ? 'heatmapDefaultRowLabel' : 'heatmapDefaultColLabel', undefined, { n: this.formatLocaleNumber(index + 1) });
      return html`<button
        part=${axis === 'row'
          ? (pressed ? 'row-label row-label-pressed' : 'row-label')
          : (pressed ? 'col-label col-label-pressed' : 'col-label')}
        class="axis-target"
        type="button"
        data-axis=${axis}
        data-axis-index=${index}
        aria-label=${label}
        aria-pressed=${pressed ? 'true' : 'false'}
        ?disabled=${total === 0}
        tabindex=${stops[axis] === index ? '0' : '-1'}
        style=${styleMap(style)}
        @click=${this.onAxisTargetClick}
        @keydown=${this.onAxisTargetKeyDown}
      ></button>`;
    };
    const rows = mode === 'rows' || mode === 'both';
    const cols = mode === 'cols' || mode === 'both';
    return {
      rows: rows
      ? html`<div class="axis-targets" ?data-frozen-rows=${this.freezesRowLabels}
          style=${styleMap({ inlineSize: `${padLeft}px`, blockSize: `${padTop + rowCount * rowHeight}px` })}
          >${Array.from({ length: rowCount }, (_v, i) => button('row', i, {
            insetInlineStart: '0px', insetBlockStart: `${padTop + i * rowHeight}px`, inlineSize: `${padLeft}px`, blockSize: `${rowHeight}px`,
          }))}</div>`
      : nothing,
      cols: cols
      ? html`<div class="axis-targets" ?data-frozen-cols=${this.freezesColLabels}
          style=${styleMap({ inlineSize: `${padLeft + colCount * cellSize}px`, blockSize: `${padTop}px` })}
          >${Array.from({ length: colCount }, (_v, i) => button('col', i, {
            insetInlineStart: `${padLeft + i * cellSize}px`, insetBlockStart: '0px', inlineSize: `${cellSize}px`, blockSize: `${padTop}px`,
          }))}</div>`
      : nothing,
    };
  }

  /** The axis label button that held focus when the current update began. */
  private axisFocusOrigin?: HTMLElement;

  /** Moves focus off an axis button this update removed or disabled: to the same axis's tab stop,
   *  then the other axis's, then the grid's own focus target, then `[part="base"]`. Focus that
   *  already moved somewhere else on purpose is left alone. */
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
    // This handler is bound only to axis-target buttons, each rendered inside an `.axis-targets`
    // container with its own `data-axis-index`.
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

  /**
   * The legend row. Called only while the legend is shown, so the scale markup, the annotation
   * scan and the caption's `localize()` call are work a `withoutLegend` heatmap never does -- and
   * the row contributes no layout box, unlike a visually-hidden one.
   */
  private renderLegend(range: [number, number] | null): TemplateResult {
    const labeledAnnotations = this.cachedAnnotations.filter((a) => a.label);
    // The indentation below is load-bearing, not formatting: `[part="legend"]`'s emitted innerHTML
    // is asserted verbatim by a markup-identity test, so the row keeps the exact leading whitespace
    // it had while this template was still written inline in `render()`.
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
    const range = this.cachedValueRange;
    const projectionDescription = this.projectionDescription();
    const legend = this.withoutLegend ? nothing : guard([this.cachedAnnotations, this.cachedLegendStops, range, this.withoutLegendCaption, this.valueLabel, this.valueFormatter, this.effectiveLocale, this.renderMessageLocale, this.strings, lyraLocaleCatalogVersion(this.renderMessageLocale)], () => this.renderLegend(range));
    const legendFirst = this.legendPlacement === 'top';
    return html`
      <div
        part="base"
        tabindex="-1"
        @pointerdown=${this.onSelectionPointerDown}
        @pointermove=${this.onSelectionPointerMove}
        @pointerup=${this.onSelectionPointerUp}
        @pointercancel=${this.onSelectionPointerCancel}
        @lostpointercapture=${this.onSelectionPointerCancel}
        data-projection-truncated=${this.projectionTruncated ? 'true' : 'false'}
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
        ${this.gridScrollportRendered || (legendFirst && !this.withoutLegend) ? nothing : this.renderTooltip()}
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
