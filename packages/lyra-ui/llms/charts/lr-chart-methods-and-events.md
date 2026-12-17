**Methods:** `renderChart()` requests a connected/visibility-gated render or incremental update.
`resetZoom()` resets any active zoom/pan to the original view. `refreshTheme()` forces
a redraw so the `--lr-chart-*` tokens below are re-read from the current computed style. A
built-in `ThemeWatcher` checks the live canvas theme inputs when `prefers-color-scheme` flips or an
ancestor's `class`/`style`/`data-theme`/`data-color-scheme` attribute mutates, and redraws when they
change. A consumer rarely needs to call it by hand; it remains public as the
escape hatch for theme changes those signals can't observe. Canvas redraw remains visibility-gated;
when a DOM legend is present its computed swatch colors are refreshed too.
`snapshotPng(options?: LyraChartSnapshotOptions): Promise<string>` renders the current data, legend
visibility and theme to a PNG data URL. Use it for an export action before a connected chart first
enters the viewport. It waits for the renderer and draws on a separate canvas, preserving page focus,
scroll position and the live chart. The returned image contains the plot and axes by default.
Supply `width` or `height` in integer pixels to override the corresponding allocated plot dimension.
For a chart with no layout allocation (for example inside a hidden panel), supply both.
An export supports up to 16,384 pixels per side and 16,777,216 total pixels.
`background` paints a CSS color under the whole image, legend included; it is resolved in the
chart's theme scope, so `var(--lr-color-surface)` works. Omitted, the PNG stays transparent.
`InvalidStateError` indicates a disconnected chart, unavailable data, or a missing allocated dimension.
`NotSupportedError` indicates a missing renderer. Invalid explicit dimensions or an invalid
`background` reject with `RangeError`; a canvas that cannot draw or encode rejects with `OperationError`.
The Chart.js chart subclasses, `lr-box-plot`, `lr-lite-chart` and the histogram's built-in SVG mode
support the same method.

Pass `{ includeLegend: true }` to append the rendered legend below the plot. The key uses the
formatted dataset or slice labels, current swatches, text color and direction. Hidden entries
keep their strikethrough. Rows wrap to the exported plot width and increase the total PNG
height. A chart with its legend disabled exports only the plot. The size limits include the key.

`exportData('csv' | 'png', options?)` returns a spreadsheet-safe CSV snapshot or the current PNG data URL
when Chart.js is loaded. Numeric datasets retain the compact one-column-per-series CSV shape.
Point datasets expand into `<series> x`, `<series> y`, and, when present, `<series> r`,
`<series> label` and `<series> color` columns so radius and per-point labels are not flattened away. CSV keeps its
existing leading `label` column and series-column schema outside spatial mode. With nonspatial
prepared data it synchronously
exports only the current displayed bounded summary, refinement or exact overlay: series use x/y
columns and categories use numeric columns. It does not fetch full-source values, call a reader,
or add revision/source-ID columns.

`revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean>` resolves one original series
position, where `LyraSeriesPointRef { readonly seriesId: string; readonly sourceIndex: number }`.
`sourceIndex` is the original zero-based position, never a plotted offset. The chart calls
`getPoint(ref, { signal })` directly without scanning the source; the `prepareLyraSeriesData`
helper's reader performs one exact `[sourceIndex, 1]` read. A host may additionally supply
`queryRange({ seriesId, startIndex, endIndex, maxPoints, signal })` for a bounded original-index
neighborhood, with exclusive `endIndex`. Its allowance accounts for peer gaps, the overlay and
rectangular table expansion; returned indices, coordinates, order and capacity are validated. The
helper does not invent this optional capability. A revealed point is isolated from omitted path
segments and preserves full counts/domains. The promise resolves `false` for disconnected,
incompatible, missing, invalid, canceled or obsolete results, including readers that ignore abort.
Calling this method alone emits no activation event.

For ordered-series `preparedData`, zoom and pan remain summary-only. They never infer a source-index range from an x-axis interval or
call `queryRange` automatically, even when it is supplied; refinement is requested only by an
explicit `revealSourcePoint()` call.

**The categorical series ramp.** Eight tokens, `--lr-color-chart-1` … `--lr-color-chart-8`, with a
separate set of values for light and dark mode. A series that sets no `color` of its own is assigned
one of them by index. In the default light palette, adjacent indices alternate between darker and
lighter colors with at least 1.5:1 luminance contrast. The first series retains its original color.

The ramp is **generated, not hand-picked**, by a search that maximises worst-case separation between
every pair of series under all three dichromacies, over a candidate pool that already clears 3:1
against the surface (WCAG 1.4.11 — a chart series is a non-text graphical object conveying data).
The consequence worth designing around: the ramp separates on **lightness** as well as hue. Hue is
exactly the channel colour-vision deficiency collapses, so two series that differ only in hue become
the same series under red-green colour blindness; lightness is the channel every form of colour
blindness preserves. That is also why the eight colours are not evenly lit — an evenly-lit
categorical ramp cannot satisfy the constraint at all.

The separation guarantee is *pairwise across all eight*, so any subset of the ramp — and any
ordering of it — inherits it; you can pick entries 1 and 5 as freely as 1 and 2. What forfeits the
guarantee is supplying your own colours through `Series.color` or replacing the ramp with a set
chosen by hue alone. An eight-hue set at one lightness looks tidier on screen and is unreadable to
the ~8% of men with red-green colour-vision deficiency.

**`--lr-theme-color-chart-1` … `-8` is the retheme hook.** Each internal `--lr-color-chart-N` reads
the matching `--lr-theme-color-chart-N` application input and falls back to the generated value, so
setting the theme inputs once at `:root` recolours every chart in the app with no per-component
override and no `::part()` rule. Charts are canvas-rendered, so a live theme change is picked up by
the built-in `ThemeWatcher` (or `refreshTheme()`) rather than by CSS alone.

Under `forced-colors: active` the ramp deliberately collapses onto the three system colors the mode
actually guarantees (`Highlight`/`LinkText`/`CanvasText`, cycling), so colour alone stops separating
more than three series there. The chart therefore adds a **non-colour encoding automatically** in
that mode, cycling eight variants by series index: a canvas fill pattern (stripes, crosshatch, dots,
checker), a `borderDash` stroke pattern, a `pointStyle` shape, and the matching texture on the DOM
legend's `legend-swatch`, which carries a `data-encoding` attribute naming the variant (`solid`,
`horizontal`, `vertical`, `diagonal`, `reverse-diagonal`, `crosshatch`, `dots`, `checker`). Nothing
is opt-in and no author colour is substituted. Direct labels via `dataLabels` are still worth adding
when a chart must stay readable with no legend at all. Prepared spatial scatter and bubble plots match the legend textures and add
distinct point shapes.

The instance method `seriesPalette(): string[]` resolves that ramp through `getComputedStyle` and
returns the concrete, theme-aware colors — the exact same values the chart hands an uncolored
series, with any `--lr-theme-color-chart-*` override already applied.

The module also exports `seriesPalette(scope?: Element | null): string[]`, which can run before a
chart exists. Omit `scope` to read `document.documentElement`, pass an element to resolve its theme
scope, or pass `null` to request the light-mode fallback directly. When a scope has no component
token layer yet, the helper reads the `--lr-theme-color-chart-N` inputs directly. Both forms return
a fresh eight-color array each call (safe to mutate) and let chart-adjacent UI, KPI tiles, or the
`Series` array itself come from one source of truth.

Use `createSeriesColorScale` with the full category ranking once per dimension. Each category
keeps its color when a filter removes or reorders its neighbors. The first seven distinct keys
get named colors by default. Set `maxNamed` to change the count, including zero to fold every
key. Counts above eight cycle the ramp. Unknown and overflow keys share `otherKey` and
`otherColor`, which defaults to `var(--lr-color-text-quiet)`. The helper returns CSS token
expressions so scoped theme changes continue to apply.

```ts
import { createSeriesColorScale } from '@aceshooting/lyra-ui/components/charts/chart/chart-colors.js';

const scale = createSeriesColorScale(['Search', 'Direct', 'Referral'], { maxNamed: 2 });
const totals = new Map<string, number>();
for (const { category, count } of visibleRows) {
  const key = scale.fold(category);
  totals.set(key, (totals.get(key) ?? 0) + count);
}
const keys = [...totals.keys()];
doughnut.labels = keys.map(key => key === scale.otherKey ? otherLabel : key);
doughnut.datasets = [{ label: seriesLabel, data: keys.map(key => totals.get(key)!), color: keys.map(scale.colorOf) }];
```

Use the same `scale.colorOf(key)` for a bar or line dataset's `color`, a map point, and its
legend swatch. Label the overflow group in the user's locale. A named category can have the
same visible label as the overflow group and still keep a distinct key.

The same module also exports `ChartThemeColors`, the resolved chrome colours a chart paints around
its series. Every field is an already-resolved CSS colour string, because canvas silently ignores a
raw `var(--lr-…)` string and would paint nothing; `<lr-box-plot>` consumes the same shape, so a
consumer drawing its own canvas overlay beside a chart can match the grid, tick, legend and tooltip
chrome exactly rather than re-deriving it.

Import the standalone form from `components/charts/chart/chart-colors.js`, not from
`components/lr-chart.js`: the latter is `<lr-chart>`'s registration entry, so it defines the element (and pulls in `<lr-skeleton>`)
as a side effect. `chart-colors.js` is side-effect-free and carries nothing but the palette helpers,
so a KPI tile that only needs eight color strings stays a ~1KB import.

```ts
import { seriesPalette } from '@aceshooting/lyra-ui/components/charts/chart/chart-colors.js';

const colors = seriesPalette();
const series = [
  { label: 'Revenue', data: [12, 19], color: colors[0] },
  { label: 'Costs', data: [7, 11], color: colors[1] },
];
```

**Events:** `lr-zoom` (`detail: { zoomed: boolean, range? }`, fired on zoom-complete and on
`resetZoom()`), `lr-point-activate` (fired when pointer input lands on an intersecting data
point/segment, when a generated-table value is activated, or when Enter/Space activates the
keyboard-current canvas datum; `detail: { datasetIndex: number, index: number, label: string |
undefined, value: unknown }`). For scatter/bubble points, `label` prefers the per-point label and
`value` is the complete `LyraChartPoint`, including optional `r`, `id`, and `label`. A primitive
`id` survives the same pointer, data-table, and keyboard activation paths; invalid ids are omitted.
`lr-datum-activate` emits the same activation with `kind: 'bar'|'point'|'segment'|'slice'` for
family-wide handling. A canvas line chart reports `segment`, while an SVG lite line chart activates a point mark and reports `point`. For scatter/bubble, both events carry the same `LyraChartPoint` value,
including a string or finite-number `id` when supplied; invalid ids are omitted. The public
`LyraChartPoint.id` type is `string | number`, while the activation event's heterogeneous `value`
is typed `unknown`. Validate or explicitly narrow the value itself before reading point fields;
checking `detail.kind === 'point'` alone does not narrow `detail.value` in TypeScript.
Also emitted: `lr-legend-visibility-change-request` (cancelable proposal), and
`lr-legend-visibility-change` (accepted commit). Both legend events carry
`{ datasetIndex: number, visible: boolean, hiddenDatasets: readonly number[] }`; the latter is the
complete, sorted, valid next snapshot. Call `preventDefault()` on the proposal to veto the toggle;
then no property change or commit event occurs.
Prepared datum activation additionally emits `lr-source-point-select` for series or
`lr-source-category-select` for categories. Their immutable details carry the committed original
revision and series/category identity, rather than a plotted offset:

- `LyraChartSourcePointSelectDetail { readonly revision: LyraSourceRevision; readonly seriesId:
  string; readonly sourceIndex: number; readonly point: LyraSeriesObservation }`, where `point`
  is a frozen coordinate snapshot with `readonly x: number` and `readonly y: number | null`.
- `LyraChartSourceCategorySelectDetail { readonly revision: LyraSourceRevision; readonly seriesId:
  string; readonly categoryId: string; readonly value: number; readonly observationCount: number }`.

Existing `lr-point-activate` and `lr-datum-activate` still accompany activation and retain their
plotted-index meanings. While replacement/refinement is pending, actions on the committed visible
view retain its revision; obsolete callbacks cannot activate replacement data. The alias
`LyraChartPreparedData` and both source-event interfaces are exported from the chart component
entry and package root; the component entry also re-exports `LyraPreparedSeriesData`,
`LyraPreparedCategoryData` and `LyraSeriesPointRef`.

**Events:** Category toggles use a separate pair, `lr-datum-visibility-change-request` (cancelable proposal) and
`lr-datum-visibility-change` (accepted noncancelable commit), carrying
`LyraChartDatumVisibilityChangeDetail { index: number, visible: boolean, hiddenDatums: readonly number[] }`.
With a complete `datumKeys` mapping the same events also include `datumKey` and `hiddenDatumKeys`.
Both details and their complete, sorted index snapshots are frozen. `index` is the source category index, including when
the displayed data is sampled; it applies across all rings. Programmatic assignments emit neither
pair. `preventDefault()` leaves both controlled state and the chart unchanged.


```html
<lr-doughnut-chart
  legend-mode="datum"
  legend-display="label"
  .labels=${['A', 'B', 'C']}
  .datasets=${[{ label: 'Distribution', data: [5, 3, 2] }]}
  .hiddenDatums=${[]}
></lr-doughnut-chart>
```

**Slots:** default — one optional `<script type="application/json">` Chart.js configuration;
`data-table` — an optional consumer-provided complete, paginated, or virtualized accessible table
alternative; `center` —
optional overlay content positioned at the chart area's center, useful for doughnut and pie totals.

**Bounded rendering and data alternative (with `preparedData = null`):** simplified and raw
`config.data` canvas rendering, the
DOM legend, generated table, keyboard-operable datum model, generated point-details in the summary,
and automatic canvas name share a sample bounded by `maxRecords` and the allocated width. Numeric
sampling keeps endpoints and bucket extrema, plus representative gaps when the budget permits;
canvas, keyboard datums and accessible sampled rows share source indexes. Per-record styles retain
their source-index meaning. A localized `data-truncation` notice is shown and announced. A bounded
sample cannot preserve every local extremum; pre-aggregate when every spike must remain represented.
Supplying `slot="data-table"` suppresses the generated detailed sample and changes the notice to
say only the plot is sampled. Use that slot for a complete, paginated or virtualized presentation.
Export retains the full admitted semantic dataset. Input admission is separate: at most the first
10,000 entries of each input collection are retained, and a localized `limit` notice discloses
omitted input. Hidden streamed tables refresh during idle, with a 250ms timeout; visible tables,
including canvas-failure fallbacks, refresh immediately. Explicit content refreshes invalidate any
pending streamed snapshot.
