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
slot itself is absent from the shadow root, while `withoutLegend` is set. Available since 13.0.0;
this doc previously said "Slots: none" for several releases after that, which was a documentation
gap rather than a behavior change — the slot has worked, unannounced, the whole time.
