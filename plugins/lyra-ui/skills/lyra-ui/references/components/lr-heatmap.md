<!-- GENERATED from llms/data/lr-heatmap.md -->

# `lr-heatmap`

- **Import** `import '@aceshooting/lyra-ui/components/lr-heatmap.js';` (stable alias, registers tag)
- **Class** `LyraHeatmap`, unregistered from `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 28 parts, 33 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-heatmap`

A Canvas-rendered heatmap with a DPR-aware, resize-aware redraw loop. One discriminated `data`
property selects `{ kind: "matrix", rowLabels, colLabels, values }` (the default) or
`{ kind: "calendar", days, ...calendarOptions }` (a GitHub-style weekday × week grid). Every cell
is independently addressable despite being
canvas-drawn (no per-cell DOM node by default): a `pointermove` hit-test over the canvas shows `[part="tooltip"]`
with that cell's label + value; the canvas is a named `role="application"`, `tabindex="0"` control
with arrow-key roving focus (Home/End jump to the first/last interactive cell of the focused row,
Ctrl/Meta+Home/End to the first/last of the grid; a stroked ring is redrawn over the focused cell on
every draw, and the cell text is appended to the document's shared light-DOM polite sink); and a click, or Enter/Space
on the focused cell, fires `lr-cell-activate`. The first render is silent, repeated identical focus
movements remain separate announcements, and `[part="live-region"]` is only an `aria-hidden` mirror.
Calendar day inputs use canonical Gregorian `YYYY-MM-DD` dates, such as `2026-01-08`.
Both modes deliberately retain physical LTR grid geometry under `dir="rtl"`: matrix column 0 and
calendar week 0 remain at the physical left, so ArrowLeft and ArrowRight retain their physical
previous/next movement instead of swapping for RTL.
Full canvas redraws pause while the host is outside the viewport. A deferred `fitToWidth` frame
stays within a smaller allocation when the current grid fits it; explicit cell floors, accessible
hit targets and custom column extents still retain intentional overflow. The next visible draw
restores the bitmap and cell geometry together. Data, locale, theme, resize, and
DPR invalidations remain pending and coalesce into one redraw when the heatmap intersects again;
environments without `IntersectionObserver` retain eager drawing. A theme signal (any ancestor
`style`/`class` write) repaints only when a theme token the canvas reads changed, or while `cellColor`
is set. A grid whose backing store would exceed the engine's canvas limits (16,384 px per side,
16,777,216 pixels) is painted at a lower resolution instead of blank, and `exportData('png')`
follows it.

Focus-only updates repaint a bounded neighborhood around the old and new cells, restoring all
intersected neighboring fills and overlays while preserving the focus-ring geometry. Calendar axis
pixels intersected by the repaint are restored too.

Changing `domain` or `midpoint` without replacing matrix data preserves absent and nullish cells as
no data in paint, accessible text, callbacks, and cell events. Missing values still use `-1` in
default unsigned mode and `NaN` in signed mode; supplied negative signed values remain data.

Invalid authored ramp colors retain the default endpoint fallback. The public `resolveRgb()` helper
likewise preserves its supplied fallback bytes. These authoring diagnostics are once-per-color
development warnings and remain silent in production; the separate missing-canvas runtime warning is
unchanged.

Set `accessibleCells: true` (`accessible-cells`) to opt into a semantic grid backed by a bounded
window of native buttons. It retains the complete `aria-rowcount`/`aria-colcount` and arrow-key
navigation model without mounting one node per cell. Buttons use localized `aria-label`s, explicit
`aria-selected="true"|"false"` from the controlled `selectedCell`, and roving tabindex; the grid
continues to emit `lr-cell-activate` and leaves selection state consumer-controlled.
When matrix/calendar data refreshes while one of those buttons owns focus, the semantic matrix
coordinate or calendar date remains the sole roving stop. If it disappears, focus clamps to the
nearest surviving interactive cell, or to the stable heatmap base when none remain; an unfocused
refresh never steals external focus.

Changing `accessibleCells` also preserves owned focus across the rendering-mode replacement:
turning the overlay off moves a focused cell button to the canvas application control; turning it on
moves a focused canvas to the matching remembered cell, the first interactive cell, or the stable
base when no cell exists. A newer external focus destination is never reclaimed.

Calendar mode can summarize a complete large event population through host-side daily aggregation.
Combine repeated events into one `{ date, value }` record per day before assigning
`data = { kind: 'calendar', days }`: duplicate day records use first-valid identity rather than
summation. A 365-day contribution view can therefore cover one million events while retaining
365 daily totals. Keep the full event count and aggregation provenance beside the visualization;
the heatmap's day count describes day records. A million distinct dates exceed the limits on day
count and date span below. Query another bounded date window when needed.

**Complete matrix source:** `matrixSource: LyraHeatmapMatrixSource | null = null`
(attribute: false) opts into provider-owned indexed storage and aggregation. It takes precedence
over legacy matrix arrays and requires `data.kind === 'matrix'`; a source with calendar data shows
a localized error. Set `matrixSource = null` to restore the current legacy input. The provider is
retained by identity. Reassign even the same object, or call a keyless `requestUpdate()`, after
revision/state changes. Named presentation changes reuse accepted tiles; locale/lifecycle changes
revoke obsolete effects. Providers should honor abort signals; ignored aborts occupy their physical
request permits until settlement.

```ts
import type {
  LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer,
  LyraHeatmapTile, LyraHeatmapMatrixRangeSelectDetail,
} from "@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js";
import type { LyraSourceRequest, LyraSourceValue, LyraNumericDomain } from
  "@aceshooting/lyra-ui/utilities/data-preparation.js";
```

The source supplies immutable `revision` (a nonempty string or finite number), safe nonnegative integer `rowCount`/`columnCount`
(with a safe integer product), and `domain: LyraNumericDomain | null`. This domain describes all
finite source values; `null` means none. A valid explicit `domain` property still overrides the
paint scale while the summary reports the provider's complete domain. Signed finite values are
valid; only `null` represents a missing exact value. Methods may return a value or PromiseLike:

- `query(request)` receives `{ signal, rowStart, rowEnd, columnStart, columnEnd, maxCells }` and
  returns readonly `LyraHeatmapTile[]`. The host must supply an aggregation index, pyramid or server;
  the component does not scan raw source cells to create tiles.
- `getCell(row, column, { signal })` returns `{ value: number | null, rowLabel: string,
  columnLabel: string }` for that exact absolute coordinate. Labels are each at most 1,024 UTF-16
  units; malformed or oversized replies fail visibly without truncation.

`matrixViewport: LyraHeatmapMatrixViewport | null = null` (attribute: false) is the zero-based,
half-open rectangle `{ rowStart, rowEnd, columnStart, columnEnd }`; `null` covers the full matrix.
Explicit axes must be nonempty, ordered safe integers contained in the source. Invalid new
rectangles fail visibly without clamping or fallback. On source shrink, an unchanged previously
accepted viewport keeps its span up to the new dimensions and clamps its origin; a newly assigned
rectangle is validated afresh. Empty dimensions render an empty state without provider reads.
`matrixReducer: LyraHeatmapMatrixReducer = 'mean'` (`matrix-reducer`) chooses `'mean' | 'min' | 'max'`
for tile color; unsupported values fail visibly. Reducer changes repaint accepted tiles.

Each tile supplies the viewport fields plus `{ count, validCount, min, max, sum }`. Tiles must
partition the requested rectangle exactly once, without gaps or overlaps. `count` equals rectangle
area, `validCount` is a safe integer from zero to `count`, and all statistics are finite and
consistent with the complete domain. An empty-valid tile has `min: null`, `max: null`, `sum: 0`;
otherwise extrema are ordered and `sum / validCount` lies within them, allowing a normalized
`32 * Number.EPSILON` floating tolerance. Admission checks a bounded partition and arithmetic
consistency; the provider owns the truth of aggregation over unseen records.

The square overview allocates from available inline size, with tile budget
`T = min(normalized maxCells, max(1, floor(plotWidth) ** 2))`; zero-width layouts defer requests.
The existing `maxCells` default 10,000 and hard ceiling 100,000 apply to tiles here. The component
retains bounded current/replacement tiles and O(T) partition-validation storage, without geometry
or occupancy arrays proportional to logical cell count. One physical tile query and only the
latest queued replacement are allowed. Exact reads share two physical permits, with current and
pending windows of at most 400 records each plus at most one separately selected record (801 total,
at most 1,640,448 retained exact-label units). A pending window replaces the old pane atomically;
obsolete pending buffers are released. Canvas limits remain 16,384 per side and 16,777,216 pixels.

`revealSourceCell(row: number, col: number): Promise<boolean>` resolves and focuses an exact source
coordinate without changing controlled selection or emitting activation. Invalid/out-of-range
coordinates make no provider call; absent, failed, noninteractive or revoked targets resolve
`false`. Revealing outside an explicit viewport silently pans a same-size clamped rectangle by
updating `matrixViewport`; a null/full viewport stays full. Focus restoration respects intervening
user movement. Arrow keys move exact coordinates using physical left/right even under RTL;
Home/End reach the nearest interactive cell from the row's endpoints, Ctrl+Home/Ctrl+End (or
Meta+Home/Meta+End) from the source's endpoints, and PageUp/PageDown move up to 20 rows. Each
action examines at most 32 excluded candidates. With `accessibleCells: true`,
`source-exact-window` is a separate at-most-20×20 exact grid below the overview, with full logical
ARIA counts and absolute one-based row/column indices; the overview canvas is hidden from assistive
technology. Without it, the named canvas owns the exact cursor.

**Events:** Exact Enter/Space and singleton-tile pointer activation resolve `getCell` and emit the existing
`lr-cell-activate` `{ row, col, value }` with absolute coordinates; missing `null` maps to `NaN`.
`cellText`, `cellInteractive` and `cellColor` receive exact values and absolute coordinates, never
aggregate means. Multi-cell tile pointer activation or Shift+Enter emits noncancelable
`lr-matrix-range-select` with frozen `LyraHeatmapMatrixRangeSelectDetail`:
`{ revision, rowStart, rowEnd, columnStart, columnEnd, count, validCount, min, max, sum }`.
It proposes an aggregate without expanding `selectedCells` or synthesizing exact activation.
`selectedCell`/bounded `selectedCells` stay controlled and programmatic assignments are silent;
with `multiple`, the overview rings every in-viewport `selectedCells` entry and the exact window
reports `aria-multiselectable="true"`. A failed or unchanged request keeps its state across
resizes and reveals, and a reconnected source reloads (busy until it settles);
row/column, drag and Shift-range expansion remain legacy-only. Source geometry is proportional:
`matrixGeometry` is `undefined` and source paints emit no `lr-matrix-geometry-change`.

Source `exportData('csv')` exports the complete current accepted viewport's aggregate tile snapshot,
with header `rowStart,rowEnd,columnStart,columnEnd,count,validCount,min,max,sum,reducer,value`.
Coordinates are half-open and zero-based; numbers are unlocalized and missing extrema/reducer
values are blank. It performs no provider reads and is not a raw-cell export. Loading, error or
obsolete snapshots export `''`. PNG follows the current bounded overview and existing canvas
readiness gates. A failed source, or missing
code for it, shows `source-error` with a `source-retry` button that reads the same source again.
`renderSourceError(): TemplateResult` returns the localized failure notice and retry button. Additional
parts are `source-status`, `source-error`, `source-retry`, `source-summary`, and
`source-exact-window`; existing `base`, `canvas`, `cell`, `tooltip` and legend parts apply where
rendered. The following dense matrix/calendar limits and geometry descriptions apply with
`matrixSource` unset.

**Additional styling tokens:** `--lr-heatmap-scroll-margin-block-start` (default `0`) sets `scroll-margin-block-start` on the host and focusable canvas, cell, and axis-label controls for sticky page headers; `--lr-heatmap-legend-font-variant-numeric` (default `tabular-nums`) controls numeric alignment on `[part="legend-lo"]`, `[part="legend-hi"]`, and `[part="legend-stop-label"]`.

**Exported matrix-source declarations:**

Inherited viewport/tile fields are repeated to show the complete effective contracts. `HeatmapSourceCell { readonly value: number | null; readonly rowLabel: string; readonly columnLabel: string }` is the exact-cell reply described above.

`LyraHeatmapMatrixViewport {
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapTile extends LyraHeatmapMatrixViewport {
  readonly count: number;
  readonly validCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly sum: number;
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapMatrixRangeSelectDetail extends LyraHeatmapTile {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly validCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly sum: number;
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapMatrixSource {
  readonly revision: LyraSourceRevision;
  readonly rowCount: number;
  readonly columnCount: number;
  readonly domain: LyraNumericDomain | null;
  query(request: LyraSourceRequest & LyraHeatmapMatrixViewport & { readonly maxCells: number }): LyraSourceValue<readonly LyraHeatmapTile[]>;
  getCell(row: number, column: number, request: LyraSourceRequest): LyraSourceValue<HeatmapSourceCell>;
}`

**Properties:**

- `data: HeatmapData = { kind: 'matrix', rowLabels: [], colLabels: [], values: [] }` (attribute:
  false), where `HeatmapData` is the readonly discriminated union:
  - `HeatmapMatrixData { kind: 'matrix'; rowLabels: readonly string[]; colLabels: readonly
string[]; values: readonly (readonly number[])[] }`
  - `HeatmapCalendarData { kind: 'calendar'; days: readonly CalendarDay[]; firstDayOfWeek?:
number; columnX?: (index:number)=>number; rowY?: (weekday:number)=>number;
weekdayLabelWidth?: number|'auto'; weekdayLabelText?: (jsWeekday:number)=>string|undefined; monthLabelText?:
(jsMonth:number,year:number)=>string|undefined }`
    Matrix `-1` or non-finite values are no-data. Calendar identity is ISO date; invalid dates are
    omitted and duplicates use one deterministic **first-valid-wins** entry before count, scale,
    paint, selection, focus and event paths.
    Collections are snapshotted into a bounded canonical projection; reassign `data` after changing
    caller-owned input.
    `weekdayLabelWidth` controls the calendar weekday-label gutter: a nonnegative CSS-pixel number
    pins its width, while `'auto'` measures the widest rendered weekday label without shrinking
    below the built-in `28px` gutter or growing beyond 40% of the host. Unset preserves the original
    `28px` geometry; malformed values are ignored.
- `maxCells: number = 10000` (attribute `max-cells`) — projection budget, normalized to 1–100,000.
  Matrix projection keeps a rectangular prefix within that budget. Calendar input retains at most
  that many days and scales its sparse span proportionally from the default 530 weeks, up to 5,300
  weeks, with a minimum one-week span. The accessible cell overlay remains windowed to 400 buttons,
  and canvas backing-store limits still apply.
- `cellSize: number = 22` (attribute `cell-size` — default `22` in matrix mode, `11` in calendar
  mode when left unset; explicitly setting it now governs both modes' per-cell size alike, and it's
  ignored in either mode when `fitToWidth` is set). Write `null` or `undefined` to restore the
  mode's default. The getter always returns a number.
- `rowHeight?: number` (attribute `row-height`) — independent matrix vertical row pitch in CSS
  pixels, including its trailing `cellGapY` separator. Unset, removed, `null`, `undefined`, and
  non-finite values restore square rows from the effective `cellSize`; finite values
  clamp to the `1`–`4096` range. This bounds numeric outliers; a grid beyond the canvas limits
  paints at a lower resolution. `fitToWidth`, `minCellSize`, and `maxCellSize` continue to govern column pitch.
  Calendar mode ignores it and preserves its existing square geometry. With `accessibleCells`,
  width and height independently preserve the accessible target floor; dense columns can therefore
  overflow even when fitting is requested.
- `cellGapX: number = 1` / `cellGapY: number = 1` (attributes `cell-gap-x` / `cell-gap-y`) —
  trailing horizontal/vertical gaps in CSS pixels. In matrix mode they are subtracted from the
  horizontal `cellSize` / vertical `rowHeight ?? cellSize` pitch. Negative values clamp to zero, non-finite values use `1`, and oversized
  gaps leave at least one painted pixel. Custom geometry with `accessibleCells` grows the minimum
  pitch and caps gaps to preserve the `--lr-icon-button-size` target floor. In calendar mode they
  are opt-in: only an explicitly set property or attribute replaces the calendar's original `2px`
  spacing between week columns / weekday rows, adding to the pitch (painted cells stay `cellSize`
  square), clamped from zero to `cellSize - 1`; a non-finite value, or removing the attribute,
  restores the original spacing. With none set, calendar geometry is unchanged. Explicit gaps feed
  painting, hit-testing, `fitToWidth`, month/weekday label placement, state rings, and semantic
  cells; caller-supplied `data.columnX`/`data.rowY` origins still win.
- `cellRadius: number = 0` (attribute `cell-radius`) — painted corner radius in CSS pixels,
  clamped from zero to half the smaller painted side; non-finite values use zero. Custom cell
  fills, focus/selection/annotation rings, semantic overlays, and PNG canvas output share the same
  bounds, in both modes (calendar cells round only once it is explicitly set). Custom gaps are
  excluded from canvas pointer hits; rounded cells retain rectangular interaction bounds. The
  default one-pixel matrix separator retains its existing hit area.
- `colLabelInterval: number = 1` (attribute `col-label-interval`) — paint every Nth matrix column
  label starting at column zero, including frozen labels and rotated label measurement. Truncated
  to an integer of at least one; non-finite values use `1`. Every original `data.colLabels` value
  remains available to tooltips, keyboard announcements, semantic cells, and `cellText`.
- `fitToWidth: boolean = false` (attribute `fit-to-width` — derives `cellSize` from the host's
  measured `clientWidth` on every draw/resize instead of the fixed `cell-size`, so the grid actually
  fills the available width; now applies to calendar mode as well as matrix mode — see gotchas for
  the default, non-`fit-to-width` behavior)
- `rowLabelWidth?: number | 'auto'` (attribute `row-label-width`, reflected) — width, in CSS px, of
  the **matrix** row-label gutter, or `'auto'` to measure the widest label and size the gutter to
  fit (never below the built-in `60`, never above 40% of the host width, so one long label cannot
  squeeze out the cells it describes). When labels are given but all are blank, `'auto'` removes
  the gutter (`0`, or the target size while row selection makes it interactive); read the painted
  offsets from `matrixGeometry`. Unset keeps the built-in `60`, so no existing chart reflows.
  Independently of this, a label too wide for the resolved gutter is truncated with an ellipsis
  rather than clipped mid-glyph — clipping read as a rendering fault, truncation reads as "there is
  more here". `cellText` still carries the full label to the tooltip and the keyboard announcement.
  A malformed value is ignored rather than collapsing the gutter. Calendar mode is unaffected; it
  sizes its weekday gutter through `data.weekdayLabelWidth`
- `colLabelHeight?: number | 'auto'` (attribute `col-label-height`, not reflected, `'auto'` new in
  11.0.0) — height, in CSS px, of the matrix column-label band, or `'auto'` to measure the labels
  and size the band to fit them. Under a non-zero `colLabelRotation` the measurement projects each
  label's width through the rotation, which is what makes a rotated axis usable without hand-tuning
  a magic number. Never below the built-in `20` while a label is painted, `0` when every label
  that `colLabelInterval` leaves is blank (or the target size while column selection makes the band
  interactive), and bounded above by a sanity ceiling so a
  pathological label cannot produce an absurd canvas. Note this deliberately does **not** use
  `rowLabelWidth`'s "40% of the host" rule: the row gutter steals width from the cells and so must
  be bounded relative to them, whereas the canvas simply grows taller for this band and the cells
  keep their size. Unset keeps the built-in `20`, so no existing chart reflows. A malformed value is
  ignored
- `colLabelRotation?: number` (attribute `col-label-rotation`, new in 11.0.0) — rotation, in
  degrees, applied to matrix column labels. Unset or `0` paints them horizontally. A horizontal label
  is truncated with an ellipsis to its own column (to its `colLabelInterval` columns, at most to the
  canvas edge), so in a dense matrix labels shorten or drop rather than overprint their neighbours;
  `45` or `90` is the standard remedy. Each label rotates about an
  anchor at its own column's centre with the label's *end* at that anchor, so it leans back over the
  columns to its left and the last column's label cannot overflow the canvas. Values outside
  `[0, 90]` clamp into that range and non-finite values normalize to `0`. Pair with
  `colLabelHeight="auto"` to have the band size itself to the rotated extent. **Not mirrored under
  `dir="rtl"`** — both grid modes deliberately retain physical LTR geometry, so leaning one axis'
  labels the other way would be incoherent
- `stickyLabels: 'none' | 'rows' | 'cols' | 'both' = 'none'` (attribute `sticky-labels`, reflected)
  — freezes a **matrix** label band against the grid's own scrolling. `'rows'` pins the row-label
  gutter so it survives horizontal scrolling, `'cols'` pins the column-label band so it survives
  vertical scrolling, `'both'` pins both. Labels and cells otherwise share one bitmap, so neither
  band can be `position: sticky` on its own and a tall matrix scrolls its column header out of
  view; the only workaround was a light-DOM mirror row that had to hardcode the gutter width and
  cell size, which made it mutually exclusive with `row-label-width="auto"`. A frozen band is
  repainted into its own layer in the same draw pass, from the same resolved `matrixGeometry` the
  cells were painted with, so it tracks a `row-label-width`/`col-label-height` `"auto"`
  re-resolution, a resize, and a DPR change without drifting a pixel. Freezing needs something to
  scroll, so the frozen modes wrap the grid in a `[part="grid"]` scrollport: it is bounded inline by
  the host's own allocation — a matrix wider than a 320px host scrolls inside the component instead
  of overflowing it — and unbounded in block until you set `--lr-heatmap-grid-max-block-size`, which
  a frozen column band needs in order to have vertical scrolling to stay behind. The bands are
  `aria-hidden` duplicates of pixels the canvas already painted, so the accessible representation is
  unchanged, and the `accessibleCells` overlay moves inside the scrollport so the cell buttons
  scroll with the canvas they cover. The grid keeps this component's physical LTR geometry under
  `dir="rtl"`, so the frozen gutter stays on the same physical side as the labels the canvas paints.
  Matrix mode only, like `matrixGeometry`: the property is read in calendar mode but has no effect
  there, since a calendar's axes are a different geometry (the `data.weekdayLabelWidth` weekday
  gutter, month band, and the optional `columnX`/`rowY` overrides). Unset (`'none'`, the default) keeps the labels in the
  scrolling bitmap, and an unsupported value normalizes to it.
  The union is re-exported from the package root as `LyraHeatmapStickyLabels`, so a typed consumer
  can annotate a variable or a framework prop with it. Everything positioned in canvas coordinates
  moves into the scrollport with the cells: `[part="tooltip"]` renders inside it, so it stays on
  the cell it describes through a scroll instead of drifting by the scroll offset, and because
  `overflow: auto` clips whatever leaves the scrollport, the tooltip is kept inside the visible
  window too — clamped along the inline axis and flipped to below its cell when a frozen band
  leaves no room above it. Arrow-key navigation scrolls the focused cell into that window, clear of
  the frozen bands, which the frozen modes need in their own right: the canvas is the roving tab
  stop, its focus ring is painted into the bitmap rather than carried by a focusable element the
  browser would scroll to, and it calls `preventDefault()` on the arrows
- `maxCellSize?: number` (attribute `max-cell-size`) — ceiling, in CSS px, on the cell size
  `fitToWidth` derives from the host width, in **both** modes. Exists because `fitToWidth` divides
  the _whole_ host width across the grid, so a 5-week calendar or a 3-column matrix in a wide pane
  produces enormous blocks; capping them keeps a cell a cell
- `minCellSize?: number` (attribute `min-cell-size`) — the mirror floor, in CSS px, so a year-long
  calendar in a narrow pane keeps legible, hit-testable cells and overflows its host instead of
  collapsing to hairlines. It can only _raise_ the built-in `4`px floor, never lower it: a value
  below `4` normalizes to `4`. When both clamps are set and `maxCellSize < minCellSize`, the ceiling
  wins. For both: a non-finite value, or an empty attribute, means unset rather than `0`, and unset
  (the default) reproduces the unclamped fit-to-width behavior exactly
- `fitCalendarWindow: boolean = false` (attribute `fit-calendar-window`) — with `fitToWidth`, keeps
  the newest whole calendar weeks that fit at the effective minimum cell size. Set `minCellSize`
  to choose the floor. If the width is too small for one week, the newest week can overflow.
  The window grows and shrinks with the allocation. It applies to evenly spaced calendar columns.
- `valueLabel?: string` (attribute `value-label`) — absence uses the localized default. Every
  supplied string is literal, including `"value"` and `""`; unset the property/attribute to resume
  localization.
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — hides the colour
  legend, under the same name and the same polarity `lr-chart` has always used rather than a third
  spelling for one idea. The whole row leaves the DOM — the gradient bar or `legendStops` swatches,
  the `legend-lo`/`legend-hi` endpoint labels, the `valueLabel` caption, the labelled `annotations`
  entries and the `legend` slot go with it — so it contributes no layout box and assigns no slotted
  content, rather than being painted and then hidden. The legend's own preparation stops with it:
  `--lr-heatmap-color-steps-gradient`, which this component writes onto the host for the legend bar
  and for nothing else, is not written while the legend is hidden, and is removed again if it had
  been. Cells, tooltips, keyboard interaction, selection and the generated accessible summary are
  unaffected — the summary already names the value label independently of the legend.
- `withoutLegendCaption: boolean = false` (attribute `without-legend-caption`, reflected) — omits
  the visible value caption. The value label remains in the accessible summary.
- `legendPlacement: 'top' | 'bottom' = 'bottom'` (attribute `legend-placement`, reflected) — where
  the legend row renders. `'top'` puts it before the grid in DOM order (not just visually), so a
  tall or scrolling matrix keeps its key in view and reading order matches the layout; unsupported
  values normalize to `'bottom'`. These are the block-axis members of the placement vocabulary the
  chart and map legends share; side placements are not offered because the fitted matrix is
  measured against the full host width.
- `axisSelection: 'none' | 'rows' | 'cols' | 'both' = 'none'` (attribute `axis-selection`,
  reflected) — in matrix mode with `multiple` set, lays one native toggle `<button>` over each
  painted row label (`[part="row-label"]`) and/or column label (`[part="col-label"]`). Activating one
  proposes toggling that whole row or column through the existing `lr-selection-change` (source
  `'row'`/`'column'`), like `toggleRowSelection()`/`toggleColumnSelection()`, so day-by-hour pickers
  need no external header buttons. `aria-pressed` renders `"true"` while every interactive cell of
  the axis is selected (the button also gains `row-label-pressed`/`col-label-pressed` and a
  `--lr-heatmap-axis-pressed-color` edge) and `"false"` otherwise. Each axis is one tab stop;
  ArrowUp/ArrowDown (rows) or ArrowLeft/ArrowRight (columns, physical like the grid, also under
  `dir="rtl"`) and Home/End rove between labels. Buttons are named by the label text, falling back
  to the localized default row/column name; `--lr-heatmap-axis-hover-bg` sets their hover fill.
  The painted label band and the pitch between interactive labels both reserve the CSS-resolved
  `--lr-icon-button-size`. With row controls only, the column pitch still fits the available width.
  Column controls keep the entire matrix inside its own horizontal scrollport when their minimum
  widths exceed the allocation. For a compact 24px pitch on fine pointers set
  `--lr-icon-button-size-scope: 24px`; the shared coarse-pointer floor still applies.
  Frozen `stickyLabels` bands keep their buttons. `'none'`, calendar mode and single selection keep
  the canvas-only labels
- `fill: boolean = false` (reflected) — fills a parent with a definite block size (a dialog body,
  a sized flex column, an expand view). The host and `[part="base"]` take `block-size: 100%` and, in
  matrix mode, the grid renders inside the `[part="grid"]` scrollport even without `stickyLabels`;
  that scrollport takes the block size the legend leaves and becomes the single scroller, so frozen
  label bands keep working instead of an outer container scrolling the whole component. Percentage
  trap: without `fill`, `--lr-heatmap-grid-max-block-size: 100%` resolves to `none`, because the
  base is auto-height; and `fill` itself needs a definite parent height, like any percentage.
- `fitBlock: boolean = false` (attribute `fit-block`, reflected) — fits the heatmap within the
  host's own `max-block-size` with no definite parent height: the heatmap takes its content height
  up to that ceiling and, in matrix mode, the grid renders inside the `[part="grid"]` scrollport
  (as under `fill`), which takes the block size the legend leaves and becomes the single scroller.
  A short matrix stays as tall as its content; calendar mode is unchanged. Set the ceiling on the
  element itself; a percentage ceiling only resolves against a definite parent. Without a ceiling
  it changes nothing visible.

  ```html
  <lr-heatmap fit-block sticky-labels="cols" style="max-block-size: 24rem"></lr-heatmap>
  ```
- `scale: 'linear' | 'sqrt' = 'linear'` — governs both modes: in matrix mode, `'sqrt'` compresses the
  color ramp via `sqrtStep()` instead of mapping linearly; in calendar mode, the default `'linear'`
  still buckets by quartile (`quartileBucket()`, unchanged), while `'sqrt'` instead compresses via the
  same `sqrtStep()` magnitude compression as matrix mode, so one heavy day doesn't wash out the rest
- `domain?: [number, number]` (attribute: false) — pins the color ramp's input domain instead of
  deriving it from the data's own extremes, so two heatmaps of comparable data can share a scale
  rather than each normalizing to its own min/max. A reversed pair is normalized; a degenerate,
  non-finite or malformed one falls back to the derived range and does not opt into signed data
- `midpoint?: number` — anchors a diverging ramp's neutral color on this value rather than at the
  middle of the domain, scaling the two halves independently (`lo`→0, `midpoint`→0.5, `hi`→1). A
  midpoint outside the resolved domain degrades to plain normalization rather than distorting the
  ramp; a non-finite midpoint is ignored
- **Signed data.** Setting either `domain` or `midpoint` opts the component into signed data, where
  only a **non-finite** value is no-data. With neither set (the default), a negative value is
  no-data — matching the long-documented `-1` sentinel, since a matrix of counts has no meaningful
  negative. Declaring a domain or midpoint is what disambiguates "a real negative" from "the
  sentinel", so signed datasets render their negative half instead of dropping it. In signed mode a
  structurally absent matrix cell reads as `NaN` so it stays no-data while a real `-1` beside it
  renders on the ramp; in default mode an absent cell still resolves to `-1`, keeping `valueAt()`
  and the `lr-cell-activate` payload unchanged. `scale="sqrt"` rejects negatives in both modes — a
  square root of a negative has no meaning
- `bucketCount: number = 5` (attribute `bucket-count` — calendar mode only; non-finite values fall
  back to 5, while finite values are floored and clamped to 2–256 before the color-ramp allocation)
- `annotations: readonly HeatmapAnnotation[] = []` (attribute: false) — `HeatmapAnnotation { row?: number;
col?: number; date?: string; label?: string }`: matrix mode matches by `row`/`col`, calendar mode
  by `date` (whichever pair matches the active `mode`; the other fields are ignored). Draws a
  stroked ring over the matching cell; an annotation with a `label` also gets its own
  `[part="legend-annotation"]` entry in the legend. The collection is clone-owned, bounded, and
  frozen; reassign a new array after changes.
- `label: string | null = null` — accessible chart name, as on `lr-chart`: a host `aria-label` still
  wins, and a blank label falls back to the generated row/column (or day) and value-range summary.
  While a label names the chart, that summary moves to the `[part="description"]` accessible
  description. The selected-cell and projection-limit wording stay appended to the name.
- `description: string | null = null` — accessible chart description wired through
  `aria-describedby` to the canvas (or the `accessibleCells` grid, or the `matrixSource` canvas or
  exact window). A host `aria-describedby` (IDREFs or `ariaDescribedByElements`) is projected onto
  the same element alongside the internal descriptions, never replacing them.
  It REPLACES the generated summary as the description rather than adding to it; without a `label`
  the summary still names the chart. Blank text is ignored.
- `selectedCell: HeatmapSelectedCell | null = null` (attribute: false) — `HeatmapSelectedCell {
row?: number; col?: number; date?: string }`, matched the same way as `annotations`. Draws a
  persistent ring (independent of keyboard focus) over the matching cell, appends a "Selected: ..."
  description to the host's own `aria-label`, and adds localized selected wording to the keyboard
  announcement when the focused cell is the selection. Purely a controlled property — mirrors
  `<lr-lite-chart>`'s `selectedIndices`, this component never mutates it itself. Unset (the default,
  `null`) draws no selection state.
- `multiple: boolean = false` — opts into controlled multi-cell selection through `selectedCells`.
  The existing `selectedCell` is ignored while enabled and resumes when disabled. Single-cell
  behavior is unchanged when omitted.
- `selectedCells: readonly HeatmapSelectedCell[] = []` (attribute: false) — clone-owned selection
  input, inspected up to `MAX_HEATMAP_CELLS` (10,000) entries. Duplicates, non-object entries,
  non-integer/out-of-grid coordinates and non-interactive cells are ignored; a non-array value
  selects nothing. Matrix records use `{ row, col }`; calendar
  records use `{ date }`, including interactive calendar gaps. The component never assigns this
  property in response to user input. It draws selected rings and, with `accessibleCells`, exposes
  per-cell `aria-selected` plus grid `aria-multiselectable="true"`. The localized accessible summary
  reports the selected count through `heatmapSelectedCount`.

  `lr-selection-change` is a non-cancelable proposal: frozen `HeatmapSelectionChangeDetail {
  selectedCells: readonly Readonly<HeatmapSelectedCell>[]; source: HeatmapSelectionSource }`, with
  source `'pointer' | 'keyboard' | 'row' | 'column'`. Assign the event's array back to `selectedCells`
  to accept it; property assignments are silent. Output is deduplicated in row/column order. Click
  or Enter/Space toggles one cell and retains `lr-cell-activate`. Pointer dragging paints or erases
  according to the starting cell, previews transient selection, and proposes once on release;
  pointer cancellation, Escape, disconnect, data/mode changes discard the gesture. A drag does
  not emit a cell click. Shift+arrows (or Shift+Home/End) extends/contracts a rectangle from the anchor while retaining
  unrelated pre-range selection. Directions remain physical under RTL, matching the canvas.

  `toggleRowSelection(row: number): void` and `toggleColumnSelection(col: number): void` propose
  whole-axis toggles for application-owned controls: remove an entirely selected axis, otherwise
  add its interactive cells. Shift+Space and Ctrl/Meta+Space invoke those actions for the focused
  row/column. Calendar rows are weekday rows 0–6 and columns are zero-based weeks. Invalid indices
  and calls outside `multiple` mode are no-ops. For a narrow day/hour matrix, use `accessibleCells`
  and `stickyLabels="both"` to retain usable targets within the component's own scrollport.

  ```js
  import '@aceshooting/lyra-ui/components/lr-heatmap.js';
  const heatmap = document.querySelector('lr-heatmap');
  heatmap.multiple = true;
  heatmap.accessibleCells = true;
  heatmap.addEventListener('lr-selection-change', event => {
    heatmap.selectedCells = event.detail.selectedCells;
    // Derive filter state from the accepted row/column coordinates.
  });
  ```
- `accessibleCells: boolean = false` (attribute `accessible-cells`) — renders `[part="cells"]` with
  at most 400 `[part="cell"]` native buttons around the active cell. The semantic grid exposes the
  full row/column counts, buttons expose localized `aria-label`s and explicit `aria-selected`, and
  roving arrow and Home/End navigation still reaches every canonical cell. The canvas remains the visual and
  pointer surface but is hidden from the accessibility tree. Controlled refresh focus follows the
  preservation/clamping behavior above.
- `cellText?: (pos: MatrixCellPos | CalendarCellPos, value: number) => string` (attribute: false) —
  formats the per-cell hover tooltip and keyboard announcement text; receives the cell
  position (`MatrixCellPos { row, col }` in matrix mode, `CalendarCellPos { week, weekday, date }` in
  calendar mode) and its value. `CalendarCellPos.date` is a **required** ISO `yyyy-mm-dd` string,
  present for every grid position — including a sparse gap position with no matching entry in `days`
  at all, which still sits on a real calendar day (that case simply reports the `-1` "no data" value
  alongside it, or `NaN` once `domain` or `midpoint` opts into signed data). It lets a callback key off the date without re-deriving the grid's own
  anchor-week arithmetic; `MatrixCellPos` is unchanged, and so is `lr-cell-activate`'s detail.
  Unset (the default) falls back to localized matrix row/column/value or calendar date/value
  templates. The default English catalog renders "Row X, Col Y: value" (matrix) / "Jan 15: value"
  — short month + day, **not** a weekday abbreviation (calendar). Matrix row/column placeholders,
  no-data wording, template order, calendar wording/date formatting, and numeric values all follow
  `locale` plus `registerLyraLocale()`/`.strings`; use `cellText` for application-specific wording.
- `valueFormatter?: (value: number) => string` (attribute: false) — formats every number the
  heatmap prints itself: the gradient legend's `legend-lo`/`legend-hi` endpoints, a `legendStops`
  entry without its own `label`, the value range in the generated accessible summary, and the
  value inside the default cell tooltip/announcement (`cellText` still replaces that whole
  string). A throwing formatter or a `null`/`undefined` result falls back to the locale-aware
  default; any other result is converted to text. Unset, the locale-aware default applies; CSV
  export keeps raw numbers either way.
- `cellInteractive?: (pos: MatrixCellPos | CalendarCellPos, value: number) => boolean` (attribute:
  false) — opts individual cells out of the interaction model; receives the cell position and its
  value, return `false` to make that cell present-but-non-interactive (no hover tooltip, click, or
  keyboard roving-focus stop) without losing the layout/color-ramp machinery. Unset (the default)
  keeps every cell interactive, unchanged.
- `data.columnX?: (index: number) => number` (calendar branch only) — overrides the
  internal week-column x-coordinate formula (`CAL_PAD_LEFT + week * (cellSize + CAL_GAP)`) used
  consistently across drawing, hit-testing, the focus ring, and month-label positioning, so a
  consumer can pixel-align this calendar's week columns with a sibling `<lr-lite-chart>`'s bars
  (see that component's own `barX`) by supplying the same coordinate function to both. Unset (the
  default) is the original formula, unchanged.
- `data.rowY?: (weekday: number) => number` (calendar branch only) — the vertical
  analogue of `columnX`: overrides the internal weekday-row y-coordinate formula (`CAL_LABEL_H +
weekday * (cellSize + CAL_GAP)`), consulted consistently by drawing, hit-testing, and the focus
  ring (also consulted at `weekday = 7` to size the canvas height, mirroring `columnX` at
  `week = weekCount`). Unset (the default) is the original formula, unchanged. Ignored in matrix
  mode.
- `cellColor?: (pos: MatrixCellPos | CalendarCellPos, value: number) => string | undefined`
  (attribute: false) — overrides a cell's computed ramp/no-data color entirely for an exact value;
  return a CSS color string to force that cell to it, or `undefined` to fall back to the normal ramp
  math unchanged. Lets a consumer designate a value as categorically outside the ramp (e.g. a real
  zero-count day rendered as a neutral hairline, distinct from both "no data" and the ramp's own
  lightest step) without a synthetic ramp color, which can't safely reserve an exact value on a
  skewed dataset. A `var()`, `color-mix()` or `currentColor` result resolves in the heatmap's own
  theme scope; one that does not resolve paints the no-data fill. Unset (the default) reproduces the
  exact ramp/no-data behavior for every cell.
- `data.weekdayLabelText?: (jsWeekday: number) => string | undefined` (calendar branch only) —
  overrides the weekday-axis label text; receives the real JS weekday index (`0` Sunday ..
  `6` Saturday) for a row that would otherwise render a label and, when it returns a string, uses it
  instead of the built-in `Intl.DateTimeFormat`-derived short weekday name. Unset (the default)
  uses the locale-derived name. A callback that throws or returns a non-string keeps the built-in
  label (the same holds for `monthLabelText`), and an empty calendar still labels Mon/Wed/Fri.
- `data.monthLabelText?: (jsMonth: number, year: number) => string | undefined` (calendar branch
  only) — the month-axis analogue of `weekdayLabelText`: receives the real JS month
  index (`0` January .. `11` December) and full year for a month boundary that would otherwise
  render a label, and, when it returns a string, uses it instead of the built-in
  `Intl.DateTimeFormat`-derived short month name. Unset (the default) uses the locale-derived name. Lets month labels track the same locale signal (e.g. an app's own i18n
  store) as `weekdayLabelText` and the component's other localizable strings, instead of always
  following the browser/OS-language default.
  Month labels are measured before painting: overlapping labels yield to the month occupying
  more week columns, boundary labels shift inside the canvas, and labels wider than the entire
  calendar are ellipsized. The calendar keeps its physical left-to-right axes under RTL.
- `colorSteps?: readonly string[]` (attribute: false) — a clone-owned, bounded, frozen discrete array (≥2 entries) of CSS colors used as
  exact ramp steps instead of linearly interpolating between `--lr-heatmap-scale-lo`/`-hi`;
  governs both `mode`s and both `scale` values, discretizing whichever scale would otherwise
  interpolate continuously into `colorSteps.length` buckets instead. Unset (the default, or fewer
  than 2 entries) keeps the 2-endpoint interpolation. Scope-dependent colors (`currentColor`,
  `inherit`, `var()`, `light-dark()`), here and in the `--lr-heatmap-*` color tokens, resolve in
  the heatmap's own theme scope and repaint when it changes. Invalid colors use the canvas
  fallback color and prevent the custom legend gradient from being assigned.
- `legendStops?: readonly HeatmapLegendStop[]` (attribute: false) — clone-owned, bounded, frozen `HeatmapLegendStop { value: number;
color?: string; label?: string; partOfRamp?: boolean }` (a nullish entry, or one with neither a
  finite `value` nor a string `label`, is skipped rather than printed as `NaN`): a discrete legend key rendered **instead of** the
  `--lr-heatmap-scale-lo`/`-hi` gradient bar and its `[part="legend-lo"]`/`[part="legend-hi"]`
  endpoint labels — one `[part="legend-stop"]` per entry, in array order, each a
  `[part="legend-swatch"]` filled with that entry's `color` plus a `[part="legend-stop-label"]`.
  `color` is optional: omit it, pass an empty string, or pass an invalid CSS color for a
  **caption-only** stop, which renders its `[part="legend-stop-label"]` alone with no
  `[part="legend-swatch"]` element in the DOM at all — so a leading "0" or trailing "more" caption
  around a run of colored stops doesn't leave an empty swatch box in the row.
  A stop's label defaults to the component's own locale-aware numeric formatting of `value`, so an
  explicit `label` can replace the number ("none", "≥ 90%"). With a valid `color`, `label: ''`
  renders only the swatch without a caption gap and uses the formatted value as its accessible
  name. Exists
  for the consumer who supplies `cellColor`: because that callback overrides a cell's color
  entirely, the built-in two-endpoint bar can end up describing a ramp the grid no longer uses —
  supplying the same colors here keeps the legend honest instead of hiding `::part(legend)` and
  re-implementing swatches, labels and annotation entries by hand. Strictly presentation: the stops
  are never consulted by the color ramp, the bucket math, the tooltip, or the generated accessible
  name, so adding them changes nothing a cell renders. Labeled `annotations` still render their
  `[part="legend-annotation"]` entries after the stops. Unset (the default) or an empty array
  reproduces the exact gradient legend, unchanged. Reassigning stops whose `value`/`color`/`label`/
  `partOfRamp` fields are unchanged does not schedule a canvas redraw. The assignment still takes
  a fresh frozen ownership snapshot, so mutating and reassigning the same caller array is detected
  while mutation without reassignment remains isolated. A dev-mode-only warning fires when a stop's
  `color` doesn't match the corresponding `colorSteps` entry — set `partOfRamp: false` on a stop
  that is a real, distinctly-colored swatch deliberately outside the sequential ramp (e.g. a fixed
  "no data" color next to an N-step ramp) to exclude just that stop from the comparison; defaults to
  `true`. A caption-only stop (no `color`) is already excluded regardless of this flag.

**Getters/methods:** `exportData('csv'|'png', options?: LyraCsvTextOptions)` returns a spreadsheet-safe CSV snapshot of the
underlying matrix/calendar values (`options.delimiter` defaults to `,`, `'auto'` picking `;` for a decimal-comma effective locale; `options.decimal` (`'.'`, `','` or `'auto'`) defaults to `'auto'` with the auto delimiter, else `'.'`; `options.lineEnding` defaults to CRLF; PNG ignores them) or a PNG data URL for the most recently completed canvas paint.
The CSV form reads `data` directly (not any bounded render cache) and omits no-data cells — one
`row,column,value` row per real matrix cell, or `date,value` per real calendar day, where the first
numeric record for a date owns it and a later duplicate is not exported again. Malformed records
(a `null` day, a non-array row) are skipped rather than failing the export, and the work is bounded
by the populated entries, so a sparse array or an oversized `length` adds no rows or time. Finite numeric
values retain their precision without display rounding or locale formatting; text cells remain
guarded against spreadsheet formulas. The PNG form
includes the painted axes, cells, focus/selection/annotation overlays, and frozen
label bands while `stickyLabels` is enabled; the DOM legend, tooltip, and accessible-cell buttons
are deliberately excluded. It returns `''` before a completed paint, while rendering is deferred or
zero-sized, after disconnect, or when the browser cannot encode the snapshot. `refreshTheme()` —
redraws canvas content after an upstream design-token or color-scheme change; called automatically
on theme changes, exposed for a consumer that needs to force a redraw manually. `matrixGeometry: Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined` — the gutter/cell geometry the last matrix-mode draw actually painted with,
in CSS pixels; `undefined` in calendar mode. Lets a light-DOM consumer line up with the canvas
without hardcoding the same numbers `row-label-width`/`col-label-height`'s `"auto"` resolution would
otherwise keep private. For the case that motivated it — a frozen header or gutter on a tall or wide
matrix — prefer `stickyLabels`, which freezes the band inside the component and needs no mirror at
all; the getter remains the way to align a *separate* element (a sibling chart, a custom overlay)
with the grid. `LyraHeatmapMatrixGeometryChangeDetail` contains `padLeft`, `padTop`, and `cellSize`
(the horizontal pitch), plus optional `rowHeight` when vertical pitch differs and optional
`cellWidth`, `cellHeight`, and `cellRadius` for custom matrix
presentation. When those optional fields are absent, painted width/height are `cellSize - 1` and
radius is zero. The getter and geometry-change event always share one frozen snapshot, including
changes to the resolved row pitch, gaps, and radius. Use `rowHeight ?? cellSize` to position rows.

`calendarGeometry: Readonly<LyraHeatmapCalendarGeometry> | undefined` (read-only; assignment is
ignored) is the calendar-mode counterpart: the frozen snapshot of the last calendar draw with
`padLeft` (weekday gutter), `padTop` (month band), `cellSize`, `cellWidth`, `cellHeight`,
`cellGapX`, `cellGapY`, `cellRadius`, `weekCount`, and `firstDayOfWeek`. `undefined` outside
calendar mode and before the first calendar draw; the same object is returned until the painted
geometry changes, at which point `lr-calendar-geometry-change` fires with that same frozen object as
its `detail`, mirroring `matrixGeometry`/`lr-matrix-geometry-change`. With `data.columnX`/`data.rowY`,
those callbacks position individual columns/rows instead of `padLeft`/`padTop` plus the gaps.
With an active, nonempty fitted window, `visibleStart` and `visibleEnd` give the inclusive ISO
dates at the edges of the painted weeks, including any leading and trailing no-data days.

For a GitHub-style contribution graph with rounded, visibly spaced cells, stay in calendar mode and
set `cell-gap-x="3" cell-gap-y="3" cell-radius="2"` — week columns, weekday/month labels, date
selection, `lr-cell-activate`, and `cellText` keep working with no matrix rebuild.

For a fluid day/hour matrix, keep all 24 hour strings in `data.colLabels` and use
`fit-to-width cell-gap-x="1" cell-gap-y="2" cell-radius="2" col-label-interval="3"`.
For a dense matrix with 144 time columns and 20 rows, use `fit-to-width row-height="28"` to fit
columns while keeping readable rows. Row height includes the trailing separator and stays `28px`
when the host resizes. The existing `minCellSize` floor and accessible target sizes can require
horizontal overflow in a narrow allocation; choose `sticky-labels` when you want a scrollport.
For a single fluid square cell, use `fit-to-width` with equal horizontal and vertical gaps.

**Events:** `lr-selection-change` (not cancelable; frozen readonly `HeatmapSelectionChangeDetail { selectedCells, source }` proposal in multiple mode, with `source: 'pointer' | 'keyboard' | 'row' | 'column'`; accept it by assigning `selectedCells`). `lr-cell-activate` (fired on click, or Enter/Space on the keyboard-focused cell —
`detail: { row, col, value }` in matrix mode, `detail: { date, value }` in calendar mode),
`lr-matrix-geometry-change` (fired after a matrix-mode draw whose resolved `matrixGeometry` differs
from the previous draw — e.g. after `row-label-width="auto"`/`col-label-height="auto"` resolves
against new content or a resize; `detail` is the same object `matrixGeometry` returns; never fired
in calendar mode), `lr-calendar-geometry-change` (the calendar-mode counterpart — fired after a
calendar-mode draw whose resolved `calendarGeometry` differs from the previous draw, e.g. after
`cellGapX`/`cellGapY`/`cellRadius` changes or a `fitToWidth` resize; `detail` is the same object
`calendarGeometry` returns; never fired in matrix mode)

**Slots:** `legend` — custom content rendered inside the built-in `[part="legend"]` row, after the
gradient/`legendStops` swatches, the trailing `valueLabel` caption, and any labeled `annotations`
entries. Presentation-only, like `legendStops`: slotted content is never consulted by the color
ramp, the bucket math, the tooltip, or the generated accessible name. Nothing is rendered, and the
slot itself is absent from the shadow root, while `withoutLegend` is set. Available since 13.0.0.

**CSS parts:** `base`, `canvas`, `grid` (the matrix scrollport for axis controls, frozen labels,
`fill` or `fitBlock`), `row-labels`/`col-labels` (the frozen label bands,
rendered only for the axis `stickyLabels` names), `cells` (opt-in per-cell overlay), `cell` (one opt-in native cell
button), `tooltip` (hover tooltip, positioned over the hovered cell and scrolling with the
content whenever `[part="grid"]` is present),
`live-region` (visually-hidden, `aria-hidden` mirror of the keyboard-focused cell; the actual
announcement uses the shared light-DOM polite sink), `projection-limit` (localized assistive
disclosure when bounded canonicalization truncates input), `legend`, `legend-lo`, `legend-hi` (both omitted, along with the gradient
bar between them, while `legendStops` is supplied), `legend-stop` (one per `legendStops` entry),
`legend-swatch` (that stop's color chip, not rendered at all for a caption-only stop),
`legend-stop-label` (that stop's text), `legend-value-label` (the trailing `valueLabel` caption that
closes the legend row, present in both the gradient and the `legendStops` branch),
`legend-annotation` (one per labeled `annotations` entry), `row-label` and `col-label` (the
`axisSelection` toggle buttons, also carrying `row-label-pressed`/`col-label-pressed` while their whole
axis is selected), and `description` (the screen-reader-only
chart description: `description`, or the generated summary while `label` names the chart; absent
when neither applies)

With `matrixSource` set, additional CSS parts are `source-summary` (complete matrix and displayed viewport summary),
`source-status` (loading text), `source-error` (localized failure), `source-retry` (retry button), and
`source-exact-window`
(the bounded exact grid rendered when `accessibleCells` is true).

**Themeable custom properties:** `--lr-heatmap-scale-lo` (default `var(--lr-color-brand-quiet)`),
`--lr-heatmap-scale-hi` (default `var(--lr-color-brand)`) — the sequential color-ramp endpoints
(matrix mode) or quartile-bucket ramp endpoints (calendar mode), resolved via `getComputedStyle` each
draw (any valid CSS color syntax — hex/rgb/hsl/oklch/named — works, resolved through a scratch
canvas). Private defaults follow the theme (including dark mode), while inherited or direct public
values remain authoritative; the hard-coded `#cde2fb`/`#0969da` pair in the source is
only a last-resort constant for the case where the custom property resolves to an empty string (no
stylesheet applied at all), not the shipped default.
`--lr-heatmap-no-data-fill` (default `var(--lr-color-no-data)` — the no-data cell fill, same
resolve-via-`getComputedStyle` pattern), `--lr-heatmap-label-font` (default
`var(--lr-size-10px) var(--lr-font)` — the canvas-drawn axis/month/weekday label font),
`--lr-heatmap-focus-ring-color` (default
`var(--lr-focus-ring-color)` — the canvas-drawn ring stroked around the keyboard-focused cell;
also reused by `[part="canvas"]`'s own `:focus-visible` outline so the two stay visually in sync),
`--lr-heatmap-hover-ring-color` (defaults to the effective `--lr-heatmap-focus-ring-color`) —
the pointer-hover outline on the canvas and accessible cells. Set it to `transparent` to omit
that outline while retaining keyboard-focus and pressed feedback. Leaving it unset preserves
existing hover styling; native forced-color adjustment remains enabled.
`--lr-heatmap-axis-hover-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 12%, transparent)`) fills a hovered `axisSelection` row
or column label, and `--lr-heatmap-axis-pressed-color` (default `var(--lr-color-brand)`) draws the
edge marking a fully selected one.

`--lr-heatmap-color-steps-gradient` (default
`linear-gradient(to right, var(--lr-heatmap-scale-lo), var(--lr-heatmap-scale-hi))` — the gradient
painted on the continuous legend bar; the component writes it onto the host itself while
`colorSteps` is supplied and the legend is rendered, and removes it again when either stops being
true — `withoutLegend` takes the legend row, this property's only reader, out of the DOM — so it is
a read-out rather than a knob you set). `--lr-heatmap-annotation-color` (default `var(--lr-color-danger)` — the canvas-drawn ring
stroked around an annotated cell, deliberately not one of the sequential ramp colors so it stays
visible regardless of what it's drawn over). `--lr-heatmap-selected-color` (default
`var(--lr-color-success)` — the canvas-drawn ring stroked around the persistent `selectedCell`, a
dedicated token distinct from both the focus ring and the annotation ring so a host can retheme it
independently). `--lr-heatmap-tooltip-bg` (default
`var(--lr-color-surface)`) and `--lr-heatmap-tooltip-color` (default `var(--lr-color-text)`) —
unlike the canvas-drawn tokens above, `[part="tooltip"]` is a real DOM element and consumes these
directly, no `getComputedStyle` bridging needed. `--lr-heatmap-sticky-label-bg` (default
`var(--lr-color-surface)` — the backdrop painted under a frozen `stickyLabels` band, resolved via
`getComputedStyle` like the other canvas-drawn tokens; it must stay **opaque**, since it covers the
same labels the scrolling canvas painted underneath it) and `--lr-heatmap-grid-max-block-size`
(default `none` — the block-size ceiling of the `[part="grid"]` scrollport, consumed directly by
that real DOM element; set it to give a frozen column band vertical scrolling to stay behind).
The legend row reads `--lr-heatmap-legend-font-size` (default `var(--lr-font-size-xs)`),
`--lr-heatmap-legend-color` (default `var(--lr-color-text-quiet)`), `--lr-heatmap-legend-gap`
(default `var(--lr-space-xs)`), `--lr-heatmap-legend-padding` (default `0`),
`--lr-heatmap-legend-bg` (default `transparent`), `--lr-heatmap-legend-radius` (default `0`),
`--lr-heatmap-legend-font-family` (default `inherit`), `--lr-heatmap-legend-divider` (border
shorthand, default `none`; drawn on the legend edge facing the grid: its block start under the
default bottom placement, its block end under `legendPlacement = 'top'`) and
`--lr-heatmap-legend-swatch-size` (default `var(--lr-size-0-6rem)`, stop swatches and annotation
rings), `--lr-heatmap-legend-swatch-radius` (default `var(--lr-radius-xs)`, a `legendStops` swatch's
corners), `--lr-heatmap-legend-justify` (default `normal`, the row's `justify-content`),
`--lr-heatmap-grid-justify` (`start` default, `center` or `end`: where the whole surface sits
inside the host once `fit-to-width` is capped by `max-cell-size`, logical so it follows the writing
direction; the legend stays within the surface's width) and
`--lr-heatmap-legend-offset` (default `var(--lr-space-xs)`, the distance between the grid and the
legend on whichever edge `legend-placement` puts it); the continuous ramp reads `--lr-heatmap-legend-ramp-inline-size` (default
`var(--lr-size-6rem)`), `--lr-heatmap-legend-ramp-block-size` (default `var(--lr-size-0-5rem)`)
and `--lr-heatmap-legend-ramp-radius` (default `var(--lr-size-2px)`). The suffixes match the chart
and map legend tokens. Also consumes `--lr-color-text-quiet` (axis label
color), `--lr-space-xs`, `--lr-radius`/`--lr-shadow-m` (tooltip box), and `--lr-focus-ring-width`/
`--lr-focus-ring-offset` (the real `[part="canvas"]:focus-visible` DOM outline, stroked in the
same color as `--lr-heatmap-focus-ring-color`).

Escape dismisses the hover tooltip while preserving focus.

**Optional peer deps:** none.

```html
<lr-heatmap value-label="requests"></lr-heatmap>
<script>
  const hm = document.querySelector("lr-heatmap");
  hm.data = {
    kind: "matrix",
    rowLabels: ["Mon", "Tue", "Wed"],
    colLabels: ["00h", "06h", "12h", "18h"],
    values: [
      [3, 8, 12, 4],
      [1, 2, 9, 5],
      [0, 4, 6, 2],
    ],
  };
</script>
```

```html
<!-- Calendar mode: a GitHub-contributions-style day grid -->
<lr-heatmap value-label="commits"></lr-heatmap>
<script>
  document.querySelector("lr-heatmap").data = {
    kind: "calendar",
    days: [
      { date: "2026-01-01", value: 3 },
      { date: "2026-01-02", value: 0 },
    ],
    firstDayOfWeek: 1,
  };
</script>
```

**9.0 migration:** replace the independent `mode`, `rowLabels`, `colLabels`, `values`, `days`,
`firstDayOfWeek`, `columnX`, `rowY`, `weekdayLabelText`, and `monthLabelText` members with one
`data` assignment as shown above. There are no runtime aliases: this removes stale cross-mode state
and gives every scale/count/paint/selection/event path the same bounded projection. Replace the old
magic `value-label="value"` localization sentinel by removing the attribute; a supplied `"value"`
is now literal.

**Known gotchas:**

- Matrix and calendar projections use `maxCells` (10,000 by default); calendar span scales from
  the default 530 weeks with that budget. Color-step/legend-stop/annotation projections each display
  at most 256 entries. Their owned snapshots and `selectedCells` retain at most 10,000 entries and
  50,000 cloned values; deeply nested records can reach the value budget first.
  `[part="projection-limit"]` and the generated accessible summary disclose visual projection and
  input loss; changed notices are announced politely. The semantic grid mounts at most 400 cell
  buttons while preserving full navigation.
- Calendar duplicates use a first-valid-wins ISO-date identity. Invalid dates are dropped. `data.columnX`
  and `data.rowY` results must be finite, nonnegative, monotonic and non-overlapping; an invalid,
  throwing or hostile result safely falls back to the normal coordinate for that position.
- Annotation, controlled selection and keyboard focus use independent concentric canvas rings;
  selection/focus also use distinct dash patterns so forced-color rendering does not collapse the
  three public states into one overwritten outline. Under `forced-colors: active`, the heatmap
  automatically resolves system colors (`Canvas`, `GrayText`, `Highlight`, `CanvasText`) via
  `getComputedStyle` for the canvas ramp, no-data cell boundaries, axis labels, overlays, and
  continuous legend bar so consumers do not need manual forced-colors media queries.
- The legend is a wrapping flex row. Long unbroken stop labels, the trailing `valueLabel`, and
  annotation labels wrap within the host instead of forcing the heatmap wider than its allocation.
- `legendStops` _replaces_ the lo/hi gradient bar rather than adding to it: supplying it removes
  `[part="legend-lo"]`, `[part="legend-hi"]` and the bar from the DOM, so a stylesheet targeting
  those parts silently stops applying. It is also presentation-only — it never feeds back into the
  cell colors, so the stops and a `cellColor` callback have to be kept in agreement by the consumer
  (the point of the property is that they _can_ be, from one shared function).
- the `ResizeObserver` only actually resizes the drawn grid **when `fit-to-width` is set**, in either
  mode. Without it (the default), `draw()` sizes the canvas as `PAD_LEFT + cols * cellSize` (matrix
  mode) or `CAL_PAD_LEFT + weekCount * cellSize` (calendar mode), never from the host's measured
  width, so a container-resize redraw is a geometric no-op; the stylesheet's
  `canvas { inline-size: 100% }` is also dead code in that case, since `draw()` unconditionally sets
  an inline `canvas.style.width/height` that wins over it.
- `maxCellSize`/`minCellSize` are no-ops without `fit-to-width` — an explicit `cellSize` is an exact
  request and is never clamped. And the canvas is sized _from the clamped_ cell size, so a capped
  grid deliberately leaves the host's remaining width unfilled: the canvas simply ends early rather
  than stretching to fill. `fit-to-width` derives that cell size from the host's own measured
  `clientWidth`, so do **not** make the host itself shrink-to-fit (`display: inline-block`,
  `inline-size: fit-content`, floating it, ...) to chase the capped canvas — that makes the host's
  width a function of its own rendered content while the content's width is derived from the host's
  width, a circular sizing dependency the browser cannot resolve stably. Keep the host at its normal
  block-level, fully-sized width and position the canvas within it instead:
  `::part(canvas) { margin-inline: auto }` centers it, `::part(canvas) { margin-inline-start: auto }`
  end-aligns it. Reach for `::part(canvas)`, not `::part(base)`: `[part="base"]` is a flex column, so
  `::part(base) { align-items: center }` also centers the canvas, but shrink-wraps every other base
  child along with it — the legend row included, which loses its full-width wrap layout and
  collapses to the canvas's own (possibly capped) inline size.
- the host is `role="group"` (not `role="img"`) with a dimensions+range summary `aria-label`
  (calendar mode: a day-count + range summary instead). In default canvas mode,
  `[part="canvas"]` is itself a named `role="application"`, focusable, keyboard-operable,
  per-cell-interactive control (roving arrow-key focus, shared light-DOM announcements,
  `lr-cell-activate`). `role="img"` would flatten that interactive subtree for some assistive tech.
  With `accessibleCells`, the canvas becomes `aria-hidden` and the native cell-button overlay owns
  the interactive semantics instead.

---
