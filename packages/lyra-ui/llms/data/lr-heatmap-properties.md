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
- `cellGapX?: number` / `cellGapY?: number` (attributes `cell-gap-x` / `cell-gap-y`) —
  trailing horizontal/vertical gaps in CSS pixels, unset by default: then matrix mode uses `1` and calendar
  mode `2`, and `calendarGeometry` holds the painted values. In matrix mode they are subtracted from the
  horizontal `cellSize` / vertical `rowHeight ?? cellSize` pitch. Negative values clamp to zero, non-finite values use `1`, and oversized
  gaps leave at least one painted pixel. Custom geometry with `accessibleCells` grows the minimum
  pitch and caps gaps to preserve the `--lr-icon-button-size` target floor. In calendar mode they
  replace the calendar's `2px`
  spacing between week columns / weekday rows, adding to the pitch (painted cells stay `cellSize`
  square), clamped from zero to `cellSize - 1`; a non-finite value, or removing the attribute,
  restores the original spacing. With none set, calendar geometry is unchanged. Explicit gaps feed
  painting, hit-testing, `fitToWidth`, month/weekday label placement, state rings, and semantic
  cells; caller-supplied `data.columnX`/`data.rowY` origins still win.
- `cellRadius?: number` (attribute `cell-radius`) — painted corner radius in CSS pixels,
  clamped from zero to half the smaller painted side; unset and non-finite values use zero. Custom cell
  fills, focus/selection/annotation rings, semantic overlays, and PNG canvas output share the same
  bounds, in both modes (calendar cells round only once it is set). Custom gaps are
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
- `multiple: boolean = false` (reflected) — opts into controlled multi-cell selection through `selectedCells`.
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
