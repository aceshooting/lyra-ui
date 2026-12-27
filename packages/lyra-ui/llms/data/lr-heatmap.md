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
