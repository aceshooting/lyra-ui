<!-- GENERATED from llms/charts/lr-lite-chart.md -->

# `lr-lite-chart`

- **Import** `import '@aceshooting/lyra-ui/components/lr-lite-chart.js';` (stable alias, registers tag)
- **Class** `LyraLiteChart`, unregistered from `@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js`
- **Family** `components/charts/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md)
- **Deprecated property** `scale` / `scale` since `unreleased`; use property `scale-type`; removal not before `41.0.0` — scaleType is the spelling lr-chart and lr-histogram use for the value axis scale.
- **Optional peers** none
- **Themeable via** 48 parts, 63 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-lite-chart`

`loading: boolean = false` (reflected) swaps the plot for a plot-sized, decorative skeleton (`[part="loading"]`) and sets `aria-busy="true"` on the host, so the chart keeps its height when data arrives; it holds still under reduced motion.

Use the property-only `categoryBands` array for inclusive category annotations. Give each entry
`start`, `end` and a `label`. Endpoints accept zero-based indices or exact category keys
(the first matching label for raw data, the category ID for prepared categories). Invalid or
reversed ranges are skipped. Prepared numeric series have no category bands.
Set `placement: 'strip'` to reserve a row above the marks or use the default `'behind'`.
Set `pattern: 'diagonal'` for hatching or use the default `'solid'`. A CSS color or color token
in `fill` overrides `--lr-chart-category-band-fill`. Set `edge` to `'solid'`, `'dashed'` or
`'dotted'` to draw both boundaries. Set `fill: 'none'` to leave the interior unpainted.
Style the stroke with `--lr-chart-category-band-edge-color` or `::part(category-band-edge)`.
The annotation uses `accessibleLabel` when supplied, otherwise `label`. This name appears
on hover and in the readout for each mark inside the band during keyboard navigation or
category synchronization. Overlapping bands contribute their names in array order.
Visible labels can extend past the band into the plot. They shift inward at either plot edge
and use an ellipsis if the full label is wider than the plot. Hover and assistive technology
still get the full annotation name. Set `labelVisible: false` to omit the printed text
while keeping the annotation named.

`LyraLiteChartCategoryBand {
  readonly start: number | string;
  readonly end: number | string;
  readonly label: string;
  readonly accessibleLabel?: string;
  readonly labelVisible?: boolean;
  readonly placement?: 'behind' | 'strip';
  readonly fill?: string;
  readonly pattern?: 'solid' | 'diagonal';
  readonly edge?: 'none' | 'solid' | 'dashed' | 'dotted';
}`

```js
chart.categoryBands = [
  { start: 'April', end: 'June', label: 'Spring', placement: 'strip' },
  { start: 3, end: 5, label: 'Counts collected by hand', labelVisible: false, edge: 'dashed', fill: 'none' },
];
```

### Category x zoom

`zoomable: boolean = false` opts bar and line charts with a category x axis (raw `labels`/`datasets`
or prepared categories) into x zoom with no peer dependency. Drag across the plot to draw the
`zoom-selection` band and release to zoom to the categories it covers. Touch drags horizontally
(the plot sets `touch-action: pan-y`, so vertical page scrolling still works), and `pointercancel`
drops an interrupted drag. From a focused mark, Shift+ArrowLeft/ArrowRight extend a selection one
rendered category at a time (Shift+Home/End reach the window's ends) and Enter applies it; Escape
cancels a pending selection. The arrows follow the painted order: category plots keep
left-to-right order under RTL, so ArrowRight always moves right. Double-click on the plot, Escape,
the `reset-zoom-button` part or `resetZoom()` restore the full range; a mouse release that ends a
drag never activates the mark under it. A `zoomable` or `with-overview` chart reserves a row of
`--lr-icon-button-size` above the plot, where the `reset-zoom-button` sits at the plot's inline end
(one line, ellipsized), so the control never covers marks and showing it never moves the plot.

`xRange: LyraChartCategoryRange | null = null` (property only) is the applied window in inclusive
original category indexes, `{ startIndex, endIndex }`. Assign it to set or restore a window; the
write is silent. Endpoints clamp to the data, and a window covering every category is the
unzoomed view. A user zoom or reset emits cancelable `lr-zoom-request` with
`LyraLiteChartZoomDetail { zoomed: boolean; range?: LyraChartCategoryRange }` (the same shape as
`lr-chart`'s category zoom) and then updates `xRange`, unless the listener calls
`preventDefault()` to apply the window itself. `lr-zoom` follows with the same detail once `xRange`
holds the window; it is not cancelable and does not fire for a vetoed proposal. Events, `selectedIndices`, `categoryBands`,
`annotations` and callbacks keep original indexes.

While zoomed, the marks, x labels, value-axis domain, bands, annotations and the generated data
table or list cover only the window; the `zoom-range` part states it ("Showing {start} to {end}",
key `liteChartZoomRange`), and zoom and reset are announced politely (`liteChartZoomRange`,
`liteChartZoomReset`; keyboard selection uses `liteChartZoomSelection`). The reset control reads
`resetZoom`. `barX` and `barSlotWidth` position the whole category run, so a zoomed window uses
its own evenly divided slots. CSV export keeps every category. Pie, doughnut and prepared ordered
series ignore zoom. Theme the band with `--lr-lite-chart-zoom-selection-fill` (default
`color-mix(in srgb, var(--lr-color-brand) 18%, transparent)`) and
`--lr-lite-chart-zoom-selection-border-color` (default `var(--lr-color-brand)`); forced colors
paint it in `Highlight`, and it never animates. The reset button shares `lr-chart`'s
`--lr-chart-reset-zoom-button-hover-bg` and `--lr-chart-reset-zoom-button-active-bg`.

```js
import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
const chart = document.querySelector('lr-lite-chart');
chart.zoomable = true;
chart.addEventListener('lr-zoom', (event) => loadFinerBuckets(event.detail.range ?? null));
chart.xRange = { startIndex: 24, endIndex: 47 }; // restore a saved window
```

**Range control.** While zoomed, Shift+drag on the plot pans the window (a plain drag still selects
a narrower one). From a focused mark, ArrowLeft/ArrowRight at the first or last rendered mark pan
the window one category and Home/End there pan it to the start or end of the data; the revealed
category takes focus and the new window is announced. `-` widens the window and `+` narrows it by a
factor of two (around the focused category when one has focus); a fully widened window reports
`{ zoomed: false }`. Every pan or step goes through the cancelable `lr-zoom-request` like a drag.

`defaultWindow: LyraLiteChartDefaultWindow | null = null` (property only) is the resting window
shown while `xRange` is `null`: `{ last: n }` (`LyraLiteChartLastWindow { readonly last: number }`) keeps the newest `n`
categories in view and slides as data is appended, `{ startIndex, endIndex }` stays on fixed
indexes. `resetZoom()`, double-click and Escape return to it (`lr-zoom` then carries its range and
`xRange` becomes `null`), and the `reset-zoom-button` shows only while the window differs from it. A
count or range covering every category, or an invalid value, rests on the full range; with a
narrower resting window, widening to everything stores the explicit full range in `xRange`.

`followLatest: boolean = false` (attribute `follow-latest`) slides an `xRange` that ends on the
newest category with appended data, from `appendData()` or longer `labels`/`datasets`, keeping its
width; the move is silent like a programmatic write. Without it a window stays on its indexes. It
also makes the input bound keep the newest entries of an over-long `labels`/`datasets` array
instead of the first ones. When
`appendData(label, values, maxPoints)` drops the oldest categories, a window that is not following
moves down with its categories (and clears once they all leave).

`withOverview: boolean = false` (attribute `with-overview`) adds the `overview` strip under bar and
line category plots, aligned with the plot area and kept left-to-right under RTL like the plot: the
`overview-track` sparkline of every visible series over the whole range (`overview-line`, at most
256 min/max buckets), the `overview-window`, and two `overview-handle` grips
(`overview-handle-start`, `overview-handle-end`) at `--lr-icon-button-size`. All three are
`role="slider"` in tab order start, window, end, named by `liteChartOverviewStart` ("Window start"),
`liteChartOverviewWindow` ("Visible window") and `liteChartOverviewEnd` ("Window end"); the handles'
`aria-valuetext` is the category label and the window's is the `liteChartZoomRange` sentence.
ArrowLeft/ArrowRight (and Up/Down) move by one category, PageUp/PageDown by a tenth of the range,
Home/End to the limits; the window slider pans with a fixed width. Drag a handle to resize, drag the
window to pan, or press the track to centre the window there. A window narrower than one and a
half hit targets pushes the two handles apart around its middle (inside the strip), so each handle
and the window body stay separately grabbable; the window, slider values and keys keep the exact
categories, and a handle drag moves relative to the press. It works without `zoomable` (which
gates only the plot gestures), never animates, and paints in system colors under forced colors.
Theme it with `--lr-lite-chart-overview-window-fill`, `--lr-lite-chart-overview-window-border-color`
and `--lr-lite-chart-overview-line-color`.

Downsampled history with finer server data: keep the coarse series, and on `lr-zoom-request` fetch finer
points for the requested categories, splice them in and point `xRange` at them. The window is
index-based, so set it after replacing the data:

```js
chart.addEventListener('lr-zoom-request', async (event) => {
  const range = event.detail.range;
  if (!range) return restoreCoarse();                    // back to the full or resting view
  event.preventDefault();                                // apply the window once data is ready
  const { labels, data, startIndex, endIndex } = await fetchFiner(coarseLabels[range.startIndex], coarseLabels[range.endIndex]);
  chart.labels = labels;                                 // coarse before + fine window + coarse after
  chart.datasets = [{ label: 'Load', data }];
  chart.xRange = { startIndex, endIndex };               // the spliced fine categories
});
```

**Long histories.** A `zoomable` or `with-overview` chart admits up to 200,000 `labels` and 200,000
values per series (1,000,000 values across all series, about 8 MB of numbers plus the labels)
instead of 10,000, because the overview is bucketed and the plot and table sample only the shown
window; `appendData()` uses the same bound. Past it, and on charts that cannot zoom, the `limit`
notice says which end was dropped: `liteChartInputLimitFirst` ("...the last entries were dropped")
normally, `liteChartInputLimitLast` ("...the earliest entries were dropped") under
`follow-latest` or `time-axis`, which keep the newest; `labels` and every series then drop the
same leading categories, so they stay aligned. A host override of the shared `chartInputLimit`
key (in `strings`, or in the catalog registered for the locale) still shows for either end until
the end-specific key is overridden too. Turning `zoomable`, `with-overview`,
`follow-latest` or `time-axis` on or off re-admits the last assigned arrays while the host still
holds them. While the chart can zoom, a sampled window's `data-truncation` notice is the quiet
hint `liteChartZoomSampled` ("The chart and its data table show a sample of this range. Zoom in to
see every point.", marked `data-hint` and not announced) instead of the sampling warning; it disappears once the window fits
`maxRecords`. `maxRecords` does not scale with the plot width.

```html
<lr-lite-chart zoomable with-overview follow-latest type="line"></lr-lite-chart>
<script type="module">
  const chart = document.querySelector('lr-lite-chart');
  chart.defaultWindow = { last: 720 };
  chart.labels = hourLabels;                 // 8,760 hourly buckets fit without trimming
  chart.datasets = [{ label: 'Load', data: hourly }];
</script>
```

A live dashboard replaces a host slider and "Latest" button with
`<lr-lite-chart zoomable with-overview follow-latest .defaultWindow=${{ last: 48 }}>`: the strip is
the slider, Escape or the reset control is "Latest", and polling with `appendData()` keeps the
newest window in view.

The data table disclosure uses `--lr-lite-chart-data-table-toggle-bg`, `--lr-lite-chart-data-table-toggle-color` and
`--lr-lite-chart-data-table-toggle-border-color` at rest. Set `--lr-lite-chart-data-table-toggle-inline-size` for its logical width
and `--lr-lite-chart-data-table-toggle-justify` for its grid alignment. Each falls back to the corresponding chart-family token (`--lr-chart-data-table-toggle-bg`, `--lr-chart-data-table-toggle-color`, `--lr-chart-data-table-toggle-border-color`, `--lr-chart-data-table-toggle-inline-size`, and `--lr-chart-data-table-toggle-justify`).

`categoryAlignment?: LyraLiteChartCategoryAlignment` (attribute `category-alignment`) controls
categorical line and bar placement in `layout="fit"`. Set `band` to center each mark in its
category lane, or `edge` to place the first and last mark centers on the plot edges (matching
sibling slider endpoints). A single category is centered in both modes. Unset, bars use `band`
and lines use `band` when `sync-group` is nonblank and `edge` otherwise. Prepared ordered series
keep their numeric x coordinates. Use `--lr-lite-chart-plot-padding-inline` (default `0px`) to
inset the plot symmetrically so edge-aligned bars keep room at both ends, and
`--lr-lite-chart-bar-stroke` / `--lr-lite-chart-bar-stroke-width` (defaults `none` / `0`) for
stacked bar separation.

`syncGroup: string = ''` (attribute `sync-group`) opts into
[Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts/charts-foundations.md#synchronized-categorical-charts). Its DOM `sync-crosshair` and
`sync-tooltip` parts use the shared crosshair and tooltip tokens described there.

The SVG renderer supports grouped or stacked bars, multi-series lines, pies and doughnuts
without a charting peer. Use `type="pie"` or `type="doughnut"` with one series. Each finite
positive value occupies its share of the series total clockwise from twelve o'clock.
The generated table includes the other categories and their finite source values, including
zero and negative numbers. When the record budget samples categories, omitted slices leave
their angular space empty. If the sampled endpoints and extrema would leave the plot empty,
the largest positive category replaces the final sampled row in both the plot and the table.
Multiple series keep the table available and show a localized
rendering message. A plot, category band, missing-category gap or annotation whose code could not load
shows and announces a localized message too; the next chart update tries it again. A series with no positive values shows the localized empty state.

Supply `datasets[0].colors[index]` for a category color. A missing or invalid entry falls back to
the series `color`, then to the chart palette at the original category index. Forced colors pair
system colors with category textures. With `with-legend`, activating a category button focuses its
slice. A slice supports `selectedIndices`, `pointText`, category synchronization and the same
arrow-key navigation and activation events as a bar. Use the `center` slot for a label or value
over the plot. For example:

```html
<lr-lite-chart type="doughnut" label="Requests by channel" with-legend data-table-toggle>
  <strong slot="center">100 requests</strong>
</lr-lite-chart>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
  const chart = document.querySelector('lr-lite-chart');
  chart.labels = ['Web', 'Email', 'Phone'];
  chart.datasets = [{ label: 'Requests', data: [45, 35, 20] }];
</script>
```

Deliberate omissions, assessed and not implemented: `lr-chart`'s per-series `LyraChartSeries.stack`
group and per-axis `stackedAxes` have no `lr-lite-chart` counterpart. `stacked` here is already
chart-wide only (see below) and this component has exactly one value scale — no `y2` — so "an
unstacked overlay on a second axis," the motivating case for `stackedAxes`, has no equivalent
shape to express. A per-series stack-group id would also need the hand-rolled SVG bar-geometry
pass (linear/sqrt/log stack compression, `minBarHeight`) to track independent running offsets per
group instead of one per category, which is a materially larger, higher-risk change than this
component's existing single-stack model. `tooltipTitleFormatter`/`tooltipFooterFormatter` are
similarly absent: this component's default hover tooltip is a native SVG `<title>` on each mark — one
self-contained string per mark, generated by `pointText` — not a Chart.js-style multi-item tooltip
with separate title/body/footer regions for several datasets sharing a hovered category, so there
is no "every item in the tooltip" surface to hook a title or footer formatter onto.

**Properties:**
- `withoutTooltip: boolean = false` (attribute `without-tooltip`) hides native mark titles and
  synchronized tooltips. Mark accessible names and synchronized crosshairs remain.
- `annotations` adds reference lines and ranges using the chart annotation record shape. Set
  `axis: 'x'` for zero-based category indexes or use the default y-axis numeric values. Prepared
  continuous series accept y annotations. Polar charts do not have these axes.
  Visible reference and category-band labels use a surface-colored glyph outline, preserving the
  band fill and data around the text. Labelled x annotations get up to three reserved rows above
  the plot (and above any `placement: 'strip'` band), so a reference label never paints over the
  tallest mark; labels that would overlap move to another row, and labels sharing a row split the
  space between them. Close y-annotation labels share the plot width side by side instead of
  overlapping. Every label fits its lane, with its full name exposed to assistive technology.
  On bar charts (and band-aligned categories) an x range covers whole categories, so
  `{ axis: 'x', from: 2, to: 2 }` shades category 2; x lines stay at category centers. In
  `layout="scroll"`, an x annotation at an unsampled index sits between its sampled neighbours.
- `axes: 'both' | 'x' | 'y' | 'none' = 'both'` controls cartesian tick and title visibility.
  Hiding the x axis (`axes="y"` or `"none"`) also releases the category-label band below the
  plot, so it is the category counterpart of `without-value-axis`; bars then reach the bottom edge.
  `grid: 'both' | 'x' | 'y' | 'none' = 'y'` controls drawn grid lines on the visible axes.
  The x grid applies to categorical charts.

- `type: LyraLiteChartType = 'bar'` — `'bar' | 'line' | 'pie' | 'doughnut' | 'scatter'`.
  `type="scatter"` renders a peer-free inline SVG scatter plot with numeric X and Y axes
  supporting linear and logarithmic scales (`xScale`, `yScale`, or `scaleType`), gridlines, ticks,
  reference annotations, keyboard navigation, activation events, and CSV export (`series, label, x, y`).
  A dataset's `points` array of `{ x, y, r?, color?, label? }` entries takes precedence over
  `data`. Without `points`, each finite `data` value supplies `y`. For `x`, the chart converts the
  corresponding nonblank string in `labels` with `Number()` and uses the result if finite.
  For example, `labels: ['10', '90']` gives x coordinates 10 and 90. JavaScript callers can
  also supply finite numbers directly. Missing, blank or nonnumeric labels and non-finite
  results fall back to the zero-based index.
- `maxRecords: number = 1000` (attribute `max-records`) — rendered record budget, normalized to
  2–5,000; values above the hard maximum of 5,000 clamp to it, and blank, non-numeric or
  non-finite values or a removed attribute use the default of 1,000. Unlike `lr-chart` and
  `lr-histogram` (2–1,000), raise it past 1,000 only for a many-series comparison that needs the
  room: each record is an SVG mark plus a data-table or data-list entry, so a 264-series line
  comparison that mounts in about 0.1–0.2 s at 800 entries takes about 1–2 s at 5,000.
  With `preparedData = null`, fit
  layouts also sample to the measured allocation width; callbacks and events retain original
  source category indexes, and scroll category widths follow the sampled categories. The width bound
  thins only the plot and its keyboard stops; the generated data table and data list are sampled by
  `maxRecords` alone, so a narrow viewport or a resize never removes rows from them. Prepared input
  instead uses the global entry admission limits described below.
- `preparedData: LyraChartPreparedData | null = null` (property only) — a bounded whole-source
  series or category summary. It takes precedence over `labels` and `datasets`; see the prepared
  route below for original coordinates, activation identities and exact-point lookup. The shared
  union also names `LyraSpatialChartSource`; lite rejects that kind visibly and has no spatial
  density, ID-reveal or scatter/bubble route.
- `labels: readonly string[] = []` (attribute: false)
- `datasets: readonly LyraLiteChartSeries[] = []` (attribute: false) —
  `LyraLiteChartSeries { readonly nullStyle?: LyraLiteChartNullStyle; readonly label: string; readonly data: LyraLiteChartNumericData;
  readonly points?: readonly LyraLiteChartPoint[];
  readonly color?: string; readonly colors?: readonly string[]; readonly legend?: boolean;
  readonly legendGroup?: string; readonly dash?: boolean | readonly number[] }`, where
  `LyraLiteChartPoint { readonly x: number; readonly y: number; readonly r?: number; readonly color?: string; readonly label?: string }`.
  For bars, `colors[index]` overrides `color` at the original category index. Omitted and invalid
  entries use the series color. For example, `{ label: 'Visits', data: [12, 18],
  color: 'teal', colors: ['coral'] }` draws the first bar coral and the second teal.
  Line strokes, line points and series legend swatches use the series color.
  `color` accepts a valid CSS `color`, while invalid values,
  declaration-breaking input, and `url()` paint servers fall back to the built-in palette. A
  runtime entry without an array or numeric typed array in `data`, and without `points`, is dropped
  while valid siblings continue to render. `LyraLiteChartNumericData` is `readonly (number|null)[]`
  or a numeric typed array such as `Float32Array`.
- `seriesColors: readonly (readonly [seriesId: string, color: string])[] = []` (property only) —
  colors for `preparedData` series keyed by prepared series ID (a category summary's `seriesId`
  included). Each color is a CSS color, including `var()` and `color-mix()`, and paints the series'
  marks, legend swatch and any time band it is the lower bound of. The first pair for an ID wins;
  unlisted IDs and invalid colors keep the palette. Reassign a new array after changes.
- Series without an explicit color use `--lr-chart-color-1`..`--lr-chart-color-8` by dataset
  index; the ninth series reuses the first color, and so on. Give more than eight series a
  distinguishing color through `color` (raw `datasets`) or `seriesColors` (prepared data).
- `withLegend: boolean = false` (attribute `with-legend`, reflected) shows a named group of legend items
  (deliberately opt-in because single-series and compact lite charts typically label marks directly,
  unlike `lr-chart` and `lr-histogram-core` which show their legend by default and opt out with
  `without-legend`):
  series toggle buttons on Cartesian charts (reflecting `dash` on swatches via `data-dash`,
  omitting `legend: false` series, collapsing series sharing `legendGroup` into one toggle, and
  rendering `timeComparison.bands` entries that opt in with `legend: true` using `data-encoding="band"` swatches) and slice
  focus buttons on pie/doughnut charts.
- `legendDisplay: LyraChartLegendDisplay = 'auto'` (attribute `legend-display`) controls secondary
  legend readout text (`'auto' | 'label' | 'value' | 'percentage' | 'value-percentage'`) inside
  `<span part="legend-text">` on both polar slice legends and Cartesian legends; `formatter`
  receives `surface: 'legend'` with `percentage`; the localized `chartValuePercentageLabel` message joins
  value and percentage, and `legendText` applies to polar slices too.
  Click a button or use Enter or Space to toggle its series. A visible series has
  `aria-pressed="true"`. Hidden buttons retain their swatches and expose `::part(legend-item-hidden)`.
- `hiddenDatasets?: readonly number[]` controls visibility by original dataset index, including when
  the legend is omitted. Unset or an empty array shows all series. The chart ignores invalid,
  duplicate and out-of-range indexes. Hidden series leave the plot, value scale, stack totals,
  keyboard navigation, synchronized tooltips, and generated data table. Colors, formatters and
  activation events keep their original dataset indexes. CSV exports retain the full input.
  The legend remains operable when every series is hidden.
- `legendPosition: 'top'|'bottom'|'start'|'end' = 'bottom'` (attribute `legend-position`) — logical
  placement for the DOM legend; side positions are bounded and stack responsively in narrow hosts
- `label: string | null = null`, `description: string | null = null` — canonical accessible name
  and description; host `aria-label` wins by presence, including an explicit empty string
- `aria-label` (host attribute) — names the chart's `<svg>` ahead of every other source, by
  presence.
- `height: string = '280px'` — accepts a valid CSS `height` as a private fallback. A consumer-set
  `--lr-chart-height` always wins; invalid values, declaration-breaking input, and `url()` remove
  the fallback and leave the public token/default in control.
- `xLabel: string = ''` (attribute `x-label`)
- `yLabel: string = ''` (attribute `y-label`)
- `withoutZeroBaseline: boolean = false` (attribute `without-zero-baseline`) — lets the value axis
  start at the data minimum instead of always including zero.
- `stacked: boolean = false` — sums each category's bars into one segmented bar instead of grouping
  them side by side; ignored for legacy `type="line"`. Prepared ordered series reject `stacked`
  in either chart type because their source indexes are independent; prepared categories retain
  category stacking.
- `tickFormat?: (value: number) => string` (attribute: false) — formats a y-axis tick value for
  display (e.g. `(v) => \`$${v.toFixed(2)}\`` for currency, or a duration formatter for `"42s"`).
  Falls back to the built-in "nice numbers" formatter when unset. The returned string is painted
  bidi-isolated, so `2.4 MiB/s` keeps its number-unit order under `dir="rtl"` (see
  [Formatted labels in right-to-left layouts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts/formatted-labels-in-right-to-left-layouts.md#formatted-labels-in-right-to-left-layouts)).
- `formatter?: LyraChartFormatter` (attribute: false) — family-wide context-object formatter used
  by visual/tooltips, spoken text, legends, tables, and CSV export. It takes precedence over the
  older surface-specific hooks, which remain available as compatibility fallbacks.
  Every surface names this chart's single value scale as `axis: 'y'`, and the `visual` surface now
  carries the category `index` as well as the series, so one formatter written against
  `lr-chart`'s dual-axis context serves both components unchanged. On pie and doughnut charts the
  visual, table and spoken contexts of a slice also carry `percentage`: its share, from 0 to 1, of
  the sum of the positive finite values in the same dataset. A zero or negative slice gives 0.
- `tableCellFormatter?: LyraLiteChartTableCellFormatter` (attribute: false) — formats each finite
  numeric cell in the built-in multi-series accessible table. The callback receives `(value,
  context)`, where `context` is `{ kind: 'value' | 'total'; datasetIndex: number | null; index:
  number; label: string; seriesLabel: string | null }`; total cells have `datasetIndex` and
  `seriesLabel` set to `null`. Unset cells retain locale-aware `Intl.NumberFormat` output.
- `tableTotals: boolean = false` (attribute `table-totals`) — adds a localized total column to the
  multi-series accessible table when `type="bar"` and `stacked` are both active. Ignored for
  grouped bars, line charts, and the single-series `data-list`.
- `withDataTable: boolean = false` (attribute `with-data-table`, reflected) — makes the generated accessible
  table visible rather than screen-reader-only. Same meaning as `lr-chart`'s property of the same
  name.
  While it is hidden and a sampled chart holds more than 2,000 values, the table or data list carries
  an evenly spread sample of 64 rows; a visible table shows every sampled row.
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`, reflected) — renders a
  localized disclosure button (`part="data-table-toggle"`, with `aria-expanded` and
  `aria-controls`) above the table, so a *sighted* reader can reveal the numbers on demand;
  `withDataTable` then becomes the disclosure's **initial** state rather than its whole behavior.
  The table stays in the DOM in both states, so assistive technology never loses it. This matters
  more here than on `lr-chart`: this component exists to avoid the Chart.js peers, so without it an
  app that chose it for exactly that reason had to either hand-roll a `<details>` around a
  duplicated table or adopt `lr-chart` and pull in Chart.js for a button — the cheap component
  stuck with the expensive workaround. A supplied `slot="data-table"` follows the same disclosure
  state. Unset, nothing renders and behavior is unchanged.
  Themeable via `--lr-lite-chart-data-table-toggle-hover-bg` and
  `--lr-lite-chart-data-table-toggle-active-bg`, which fall back to the family-wide
  `--lr-chart-data-table-toggle-hover-bg` and `--lr-chart-data-table-toggle-active-bg` and then to `var(--lr-color-brand-quiet)` and
  that colour mixed by `--lr-color-mix-active`. The button sits in its own row directly above the
  table.
- `layout: 'fit' | 'scroll' = 'fit'` (reflected) — `'fit'` (default) is the original squeeze-the-
  whole-plot-to-host-width behavior, unchanged. `'scroll'` gives bars a fixed `barWidth` instead: plot
  content width becomes `categoryCount * barWidth` (can exceed the host's measured width), and
  `[part='base']` becomes horizontally `overflow-x: auto` so the user scrolls to see every bar at a
  legible fixed width instead of them compressing as category count grows. The plot content width
  is capped at 1,000,000px, so hostile category counts or widths cannot produce
  unbounded geometry.
- `barWidth: number = 32` (attribute `bar-width`, px) — each bar's fixed width in `layout="scroll"`
  mode; ignored in the default `'fit'` mode. An excessive value is reduced as needed by the
  1,000,000px scroll-content ceiling.
- `barSlotWidth?: number` (attribute `bar-slot-width`, px, bar type only) — a fixed per-category slot
  width (category pitch) for the default `layout="fit"`, replacing the derived
  `plotW / labels.length` slot. Bar group width follows from that slot and `barGapRatio` as usual,
  default x-origins stay `plotX + index * barSlotWidth`, and `barX` still overrides each origin — so
  bars can share an external column pitch (e.g. a sibling `<lr-heatmap>`'s cell pitch) without
  `layout="scroll"`. A bar chart with a fixed slot width is drawn as SVG, also with
  `renderer="canvas"`. The plot never overflows or scrolls: the SVG keeps the measured host width,
  gridlines span the whole plot, and a pitch too wide for the host is clipped at the chart's edge.
  Under `dir="rtl"` category order stays physical left-to-right exactly like the derived slot (the
  plot starts after the small left-hand pad because the value axis sits on the right), with no
  scroll-induced shift. Ignored in `layout="scroll"`, where `barWidth` is the pitch, and for
  `type="line"`. Unset reads `undefined` and keeps the derived slot; `NaN`, `Infinity`, `0` and
  negative values fall back to it, and a finite value is capped so the category run stays within
  1,000,000px.
- `maxLabels?: number | 'auto'` (attribute `max-labels`) — decimates which category axis labels
  actually render *text*: after legacy sampling or prepared-summary admission, it selects from
  those retained categories, always shows the first and last retained label, and roughly evenly
  distributes the rest between them. A number is authoritative up to the retained category count. `'auto'`
  re-selects after each resize from the resolved tick positions and the widest rendered caller
  label, using the same deterministic 7px-per-character estimate as label ellipsis. Whenever the
  first and last labels fit side by side, it keeps at least 10px of breathing room between every
  adjacent pair of labels; when even those two do not fit, only they remain and label ellipsis
  prevents overlap. Each label is measured where it paints: centered on its tick, except the first
  and last category, which anchor toward the plot interior (mirrored under RTL) and so occupy their
  whole width on the inner side of their tick. Label centers are spaced evenly between those two
  boundary labels, so neither boundary pair is crowded. A `barX` that reorders the ticks away from
  source order falls back to the width-only cap (plot width divided by the widest label plus 10px).
  It therefore responds to either `layout` mode without DOM text measurement or browser-specific
  font metrics. Unset (the default) renders every label, unchanged. Each rendered category label
  is allocation-aware: narrow/long text is ellipsized before paint, with the complete caller label
  retained as its accessible name. If even the ellipsis cannot fit, the tick keeps that accessible
  name without painting text; a later wider lane restores the label. With `preparedData = null`, the global `maxRecords` safety
  sampler (1,000 records by default) may independently bound marks and labels for very large category×series input.
- `barX?: (index: number) => number` (attribute: false, bar type only) — overrides the internal
  per-category x-origin formula (`plotX + i * slot`) used by both bars and their axis labels, so a
  consumer can pixel-align this chart's bars with a sibling `<lr-heatmap>` calendar's week columns
  (see that component's own `columnX`) by supplying the same coordinate function to both — pair it
  with `barSlotWidth` set to the heatmap's cell pitch so the bar widths match the columns too. Unset
  (the default) is the original formula, unchanged. Neither this callback nor the default origins
  mirror under `dir="rtl"`. The callback runs once per rendered category per
  render and its finite result is shared by that category's bars and label; a non-finite result
  falls back to the normal slot position.
- `pointText?: (label: string, value: number, datasetIndex: number) => string` (attribute: false) —
  overrides the per-bar/per-point native SVG `<title>` text (mirrors `lr-heatmap`'s `cellText`).
  The same text is written to `aria-label`, because WebKit accessibility APIs do not consistently
  derive an ARIA command name from an SVG `<title>`; the title remains the native browser tooltip.
  Falls back to the built-in raw-value template when unset.
- `legendText?: (label: string, datasetIndex: number) => string` (attribute: false) — appends
  formatter-supplied text (e.g. a value or percentage share) after each series' label in the
  built-in legend row, mirroring `pointText`/`tickFormat`'s opt-in-hook convention. Falls back to
  the label alone when unset; no-op while `withLegend` is `false`.
- `axisLabelText?: (label: string, index: number) => string | null` (attribute: false) — a
  display-only override for one category-axis tick's text; returning `null` renders no tick there at
  all. Effective category labels (`labels` for legacy input, descriptor labels for prepared
  categories) remain authoritative for table row headers, per-mark `<title>`/accessible names,
  live announcements and CSV export, so blanking
  a tick never blanks the same category where a reader or a spreadsheet needs it. When every
  rendered tick resolves to `null` or empty text and there is no `xLabel`, the category band
  collapses and the marks fill the height. Complements
  `maxLabels` rather than replacing it: that even decimation is applied FIRST, so a category it
  already dropped never reaches this callback — use this one for ticks that must line up with an
  external grouping boundary (a month, a release, a shift change) and leave `maxLabels` unset there.
  The returned string is ellipsized to the tick's own slot exactly like a source label, with the
  full text kept as the tick's accessible name; a return value that is neither a string nor `null`
  falls back to the source label rather than reaching the DOM. A sparse tick (e.g. one month name
  every few weeks) may grow into adjacent ticks whose resolved text is `null` or empty before it is
  ellipsized, in either `layout`: a centered tick grows symmetrically, up to half the gap to the
  nearest labelled tick on each side, so it never reaches into a labelled neighbor's slot. A tick
  whose adjacent ticks are all labelled is ellipsized.
- `roundedBars: boolean = false` (attribute `rounded-bars`, bar type only) — draws each bar as a
  rounded-top-corner shape instead of a square-cornered `<rect>`.
- `skipZero: boolean = false` (attribute `skip-zero`, bar type only) — omits a bar entirely (no
  mark/tabindex/tooltip) for a value that is exactly `0`.
- `nullStyle: LyraLiteChartNullStyle = 'skip'` (attribute `null-style`) — use `'gap-mark'` to draw
  a full-height placeholder for each sampled `null` in bar or line series. Each dataset can override
  the chart’s setting with its own `nullStyle`. The `gap-mark` part takes its fill from
  `--lr-lite-chart-gap-color`. Its hover tooltip and accessible name identify the series, category,
  and localized `noData` message. The category table also displays that message and preserves numeric
  zeros, including when `skipZero` hides their bars. Missing observations leave line paths broken
  and cannot activate a datum. Non-finite numeric values are skipped.
- `missingCategories: readonly (number | string)[] = []` (property only) identifies whole
  categories without observations in a bar or line chart. Use a zero-based source index, a raw
  label (first exact match), or a prepared category ID. For raw data, any finite value in any
  dataset, including zero or a value in a hidden series, keeps the category observed. For prepared
  categories, `categoryCounts[index] === 0` distinguishes an empty aggregate from an observed zero.
  Ordered numeric series ignore this setting. Each declared missing category in the displayed
  sample gets one full-height `category-gap` in the category lane and one localized `noData` entry
  spanning the table's value columns. Arrow navigation and synchronized tooltips can read the
  placeholder. Clicking it or pressing Enter or Space emits no datum activation. A category gap
  uses `--lr-lite-chart-gap-color` and replaces the individual series gap marks for that category.
- `valueAxisGutter?: number | 'auto'` (attribute `value-axis-gutter`) — value-axis gutter width in
  CSS px. A finite number is authoritative (clamped to 0…1,000,000px as before). `'auto'` sizes the
  gutter from the exact value-tick strings rendered in that pass — `formatter` output first, then
  `tickFormat`, then the component's `effectiveLocale` number formatting — measuring each with the
  resolved tick font (`--lr-chart-tick-font-size` and `--lr-font`) plus 14px for the tick offset and
  breathing room; server rendering, which has no canvas, estimates about 0.6em per glyph. Automatic
  sizing never shrinks below the legacy 36px default. In `layout="fit"` it is bounded to the smaller
  of 240px or 40% of the measured SVG width, so a pathological formatter result cannot consume the
  plot. In `layout="scroll"` the cap is 240px: that SVG has an explicit content width, so deriving a
  percentage cap from its own ResizeObserver result would create a shrinking feedback loop. The
  gutter remains at logical start under RTL. Unset keeps 36px unless a measured tick label would not
  fit in it; then it widens just enough to show the label, within the same bounds as `'auto'`.
- `barGapRatio?: number` (attribute `bar-gap-ratio`) — overrides the internal 0.2 `BAR_GROUP_GAP`
  fraction of a category slot left as a gap between categories. Unset keeps the fixed 0.2. Internal
  grouped-bar gaps are bounded within the remaining category width so supported multi-series groups
  retain positive, nonoverlapping bars for ratios below 1. A ratio of 1 reserves the whole slot as
  gap and leaves zero-width bars.
- `maxBarWidth?: number` (attribute `max-bar-width`, px, bar type only) — optional maximum width
  of a single bar in CSS pixels (or via `--lr-lite-chart-max-bar-width`, property takes precedence).
  When set to a positive finite number, clamped bars and grouped bar clusters center cleanly within
  their category slot. Unset leaves bars sized by the category slot and `barGapRatio`.
- `reverseCategories: boolean = false` (attribute `reverse-categories`, reflected) — opt-in
  category axis reversal (painting index 0 on the right and the last category on the left, matching
  an RTL sibling slider or reversed bin order) without changing the default left-to-right plot
  contract. Arrow navigation, automatic label decimation, label growth, and zoom/pan follow the
  painted order.
- The `scale-type`, `x-scale`, and `y-scale` attributes also accept `'log'` as a shorthand for
  `'logarithmic'`. `scale` (attribute `scale`) is a deprecated second spelling of `scaleType`; both
  share one value, so the last write wins.
- `xScale: LyraLiteChartAxisScale = 'linear'` (attribute `x-scale`) — `'linear' | 'logarithmic'`
  horizontal axis scale for `type="scatter"`.
- `yScale?: LyraLiteChartAxisScale` (attribute `y-scale`) — optional `'linear' | 'logarithmic'`
  vertical axis scale override for cartesian and scatter plots; when unset, falls back to `scaleType`.
- `scaleType: 'linear' | 'sqrt' | 'logarithmic' = 'linear'` (attribute `scale-type`) — `'sqrt'` (**bar type only**) maps a bar's
  value to height via `Math.sqrt(value / domainMax)` instead of the standard linear `niceDomain`
  fraction (mirroring `lr-heatmap`'s matrix-mode `sqrt` scale), so a skewed dataset's smaller bars
  aren't washed out by one dominant value; under `'sqrt'` gridlines/tick labels stay on the linear
  domain and `type="line"` ignores it entirely.
  `'logarithmic'` is the base-10 value axis for data spanning several orders of magnitude, where a
  linear axis collapses everything below the maximum into the baseline. Unlike `'sqrt'` it applies
  to **bars, line points and gridlines alike**, since a log axis whose gridlines stayed linear
  would misrepresent the plot. Value ticks use positive, bounded steps within that same domain:
  powers of ten across whole decades, with positive numeric steps for spans smaller than a decade.
  Both domain bounds remain represented, with space reserved between interior ticks and the bounds.
  Linear and square-root tick selection is unchanged. When the linear `lo` is not positive (the
  zero baseline is on by default, so `lo` is normally `0`, which has no logarithm) the lower bound is
  the power of ten strictly below the smallest *positive* datum — deriving the floor from the data
  is what makes a 1…1000 series span three even decades instead of collapsing onto one, and
  starting a decade below it gives the smallest value a visible height (a count of 1 never looks
  like an empty histogram bin) and a round bottom tick. Values at or below that floor (including zero and negatives, which have no
  real logarithm) pin to the axis floor rather than producing `-Infinity` geometry, and a degenerate
  domain falls back to the linear fraction. `lr-chart`'s own `scaleType` is the Chart.js-backed
  equivalent for the full charts. With `stacked` and `'logarithmic'`, the finite sum of positive
  raw values determines the log-mapped total extent; positive raw fractions partition that extent.
  Nonpositive segments have zero natural log height. With `minBarHeight` unset, the stack stays
  within the plot and its top agrees with the log axis. The square-root mode retains its separate
  signed-total compression and proportional allocation, with linear gridlines.
- `withoutValueAxis: boolean = false` (attribute `without-value-axis`) — suppresses gridlines and
  value-axis tick labels; x-axis category labels remain. Whenever the value axis is hidden
  (`without-value-axis`, `axes="x"`, or `axes="none"`), the value-axis side uses the same `8px`
  padding as the opposite side so the plot is horizontally symmetric unless an explicit numeric
  `valueAxisGutter` is supplied.
- `barInteraction: LyraLiteChartBarInteraction = 'point'` (attribute `bar-interaction`) switches
  categorical bar charts between per-point activation and one button per category. Set
  `bar-interaction="category"` for a full-plot-height target across each rendered bar group.
  Its horizontal origin, width and gaps follow the same `barX`, `barSlotWidth` and `barGapRatio`
  as the bars. Grouped and stacked bars keep their colors, individual titles and table values.
  Arrow keys move between categories and Home/End reach the first/last. Enter, Space or a click
  anywhere in a category target emits one `lr-category-activate` with `{ index, label }`.
  The index identifies the original row of a sampled chart or the plotted category in prepared
  data. Use it to update `selectedIndices` in the owner. Point-specific events belong to point
  mode. Categories without a rendered bar have no button, including all-zero categories when
  `skipZero` is set. Explicit missing-category placeholders remain available for navigation.
  Ordered numeric series, lines and polar charts retain their individual mark interactions.
- `categoryText?: (label: string, index: number) => string` (property only) supplies a category
  button's accessible name and its lane tooltip. The fallback uses the original category label
  or a localized one-based position for an unlabeled row. The event always carries the original label.
- `selectedIndices: readonly number[] = []` (attribute: false) — names **source category indices**,
  not positions in the sampled SVG output. Finite integer entries whose source rows are represented
  in the bounded rendered sample select matching bars and line points, which receive
  `data-selected`. Interactive marks expose an explicit `aria-pressed` state. In category mode,
  the enclosing `::part(category-target)` button owns that state.
  For a multi-series chart, a selected source category selects the matching rendered mark in every
  dataset. Empty is the default. For prepared input, these remain plotted indexes (including
  separator offsets), not original source indexes; use `revealSourcePoint()` for source lookup.
  Style the built-in highlight through `--lr-lite-chart-selected-outline-color` and
  `--lr-lite-chart-selected-outline-width`. Note
  `::part(bar)[data-selected]` and `::part(point)[data-selected]` are **invalid CSS** — Shadow Parts
  forbids an attribute selector after `::part()` — so they silently never match; the outline is
  painted inside the shadow root and exposed through that token instead.
- `labels`, `datasets`, and `selectedIndices` are clone-owned, bounded, frozen snapshots. Mutating
  a previously assigned array or nested series data has no effect; create and reassign a new
  collection. `labels` keeps its first 10,000 entries; each series keeps its first 10,000 values,
  fewer when more than four series share the 45,000-value bound, so a long series is shortened
  rather than dropped (200,000 per array while `zoomable` or `with-overview`, and the newest
  entries under `follow-latest` or `time-axis`; see Long histories). A localized `limit` notice
  says which end was dropped, separately from the `data-truncation` rendering notice.
- `minBarHeight?: number` (attribute `min-bar-height`) — optional minimum visible bar height for
  small non-zero values; finite input is capped at 1,000,000px before derived SVG geometry is
  calculated. Authored floors can exceed the available plot height. Linear, square-root and
  logarithmic stacks push subsequent segments along their signed pixel cursor; zero values remain unfloored.
- `appendData(label, values, maxPoints?)` — appends one aligned category and keeps a rolling window
  of the newest `maxPoints` categories, never more than the `datasets` bound above (also the
  default). The immutable window copy remains proportional to the retained window; existing
  canonical points are not re-admitted. Hidden generated multi-series table formatting coalesces
  append-only updates during idle, with a 250ms timeout. Visible tables, single-series data lists,
  keyboard announcements and exports remain immediate. External data, formatter or locale changes
  and explicit refreshes cancel deferred work. When the window drops categories, numeric
  `selectedIndices`, `missingCategories` and `categoryBands` endpoints and x-axis `annotations`
  shift down with their categories, and entries left entirely outside the window are removed;
  label and category-ID references are unchanged. `appendData()` is inactive while `preparedData`
  is supplied.
  The buffer behind long streams loads at the first append on an SVG chart and together with the
  canvas renderer on a canvas chart. Until it is there, or when it cannot load, appends redraw the
  chart through its normal update; the data and every public property are the same either way.

**Prepared whole-source data:** use `prepareLyraSeriesData` or `prepareLyraCategoryData` from
`@aceshooting/lyra-ui/utilities/data-preparation.js`, or supply a compatible bounded descriptor.
Ordered series support `line` and `bar`; category aggregates support `bar`, `pie` and `doughnut`. The shared descriptor
contract and validation limits are described under `lr-chart` above. Invalid, incompatible or
over-budget input shows a localized visible message instead of reading legacy arrays or sampling
again. `maxRecords` bounds entries across all series, and every line-gap separator costs an entry.
Ordered-series admission additionally reserves two render entries for an isolating separator and
one exact point. The 9,000 semantic-sample ceiling includes that one extra observation. Unlike
`lr-chart`, `lr-lite-chart` does not apply the 1,000 rectangular-cell ceiling: many series with
uneven sample counts render as long as their entries fit `maxRecords`, and the accessible list
names each admitted observation. Category aggregates use the global entry limit without an
exact-point reservation.

Each ordered series retains its own original x coordinates, source indexes and disconnected gaps;
nonmonotonic x remains in source order. Full x domains drive horizontal positions; full y domains
drive value geometry and the accessible min/max/trend summary, with the existing value-scale and
zero-baseline settings. Categorical synchronization,
`barX` and `barSlotWidth` are inactive for ordered series. Their accessible alternative uses a
bounded list even with multiple series, naming each observation's original index and x/y values.
Category input retains the category table/list behavior. The summary reports complete valid and
invalid observation counts as well as the displayed count.

The host owns the descriptor and reader closures. Reassign `preparedData` (including the same
identity), or call unnamed `requestUpdate()`, after changing a descriptor or its revision.
Presentation changes reuse the captured summary. Replacement, explicit refresh, disconnection and
adoption cancel pending source work and prevent obsolete replies from replacing the current view.
Setting `preparedData = null` restores the current legacy arrays. Reader closures may retain
host-owned backing data; component admission does not release that storage.

`revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean>` looks up an original series ID and
source index. It may refine a bounded source-index neighborhood through an optional host
`queryRange`; it never guesses an index from x or scans the full source. The component retains one
bounded overview and one current refinement/overlay. Pending work exposes busy/loading state;
invalid replies retain the completed view and show a localized failure. Revealing does not select
or activate a point. The `zoomable` x zoom below applies to category axes, not to prepared
ordered series.

**Events:** Prepared point activation additionally emits noncancelable `lr-source-point-select` with
`LyraChartSourcePointSelectDetail { revision, seriesId, sourceIndex, point: { x, y } }`, or
noncancelable `lr-source-category-select` with
`LyraChartSourceCategorySelectDetail { revision, seriesId, categoryId, value, observationCount }`.
These carry original source identity;
the existing point/datum events retain plotted-index meaning. Actions on the displayed view stay
bound to its committed revision while a replacement is pending; obsolete detached marks cannot
act on the new model.

**Events:** `lr-datum-activate` — canonical family activation with `kind: 'bar'|'point'|'slice'`,
`datasetIndex`, `index`, `label`, and `value`, for a pointer or Enter/Space activation. When
different series' expanded line-point targets overlap, pointer activation selects the closest
rendered point in two-dimensional screen space; an exact distance tie retains the point whose
target received the click.
- `lr-category-activate` reports a categorical bar activation in category mode. Its
  `LyraLiteChartCategoryActivateDetail` contains the data index and original label.
- `lr-zoom-request` (`detail: LyraLiteChartZoomDetail`, see above) — a user zoom or reset
  proposes a new x window while `zoomable` or `withOverview` is set; `range: { startIndex, endIndex }` holds inclusive
  original category indexes while zoomed. Cancelable: `preventDefault()` keeps `xRange` unchanged so
  a controlling host can apply the window itself.
- `lr-zoom` (the same detail) — the accepted window is applied. Not cancelable.
- `lr-legend-visibility-change-request` proposes a user toggle. Its
  `LyraChartLegendVisibilityChangeDetail` contains `datasetIndex`, the proposed `visible` boolean,
  and the complete sorted `hiddenDatasets` snapshot. Cancel the request to retain the existing visibility.
- `lr-legend-visibility-change` publishes the committed snapshot after an accepted toggle updates
  `hiddenDatasets`. Programmatic assignments are silent.

**Methods:** `appendData(label, values, maxPoints?)` appends a category and per-series values; `resetZoom()` restores the resting x window (`defaultWindow`, else the full range); `revealSourcePoint(ref)` locates and reveals a prepared source observation; `exportData('csv' | 'svg' | 'png', options?)` returns a spreadsheet-safe CSV snapshot, a standalone SVG
document, or a PNG data URL of the rendered plot. With `preparedData = null`, CSV rows cover the canonical record count — the maximum of `labels.length` and every
`dataset.data.length` — and use empty cells for missing labels/values, so a longer or ragged series
is never truncated or shifted. The method does not download a file; pair it with
`lr-export-button` for download UX. Prepared exports synchronously serialize the current bounded
summary/refinement and start no source reads. Ordered-series CSV keeps the label-plus-series
column schema: each observation gets a row labelled with its original index and localized x/y
coordinates, a value in its own series column, and empty cells for other series. `skipZero` may
hide a zero bar but does not omit that admitted value from CSV. SVG exports the current rendered
view. Complete raw-source export remains host-owned.

`exportData('svg')` and `exportStandaloneSvg()` return the same standalone SVG document for files and
other viewers. `exportData('svg', { standalone: false })` returns the raw rendered markup instead: it
references theme tokens such as `var(--lr-chart-color-1, …)` and relies on the component stylesheet, so
outside the component the marks paint black and the grid lines disappear.

The chart loads its standalone SVG and PNG export code after its first render. Once a visible
chart has data, await `updateComplete` and export immediately. The first export
measures the plot if the browser has yet to report its size.

```js
await chart.updateComplete;
const svg = chart.exportData('svg');
const png = chart.exportData('png');
```

Both return `''` before that code has loaded or if it could not load (a development build warns), while
an update is pending, and before the plot has a layout. The next export call or chart update tries a
failed load again.

In the standalone document (also `''` without `XMLSerializer`), each
element carries its live computed fill, stroke, opacity, stroke width and dashes, font family, size,
weight and text anchor as concrete presentation attributes (colors as sRGB, an alpha folded into
`fill-opacity`/`stroke-opacity`), `style` attributes are dropped, assigned `slot="center"`
content on pie/doughnut charts is materialized into concrete centered SVG `<text>` nodes with
resolved typography and fill (replacing `<foreignObject><slot>`), and the root gets `xmlns`, its
rendered `width`/`height` and a `viewBox`. The exporter writes resolved styles to a copy of the plot.
The file names the web fonts without embedding them. `lr-data-view` saves this form from its SVG download.

`exportData('png')` synchronously rasterizes the rendered plot at its CSS size times
`devicePixelRatio` with a transparent background, like the canvas charts' current-canvas PNG. It
also returns `''` when the canvas
cannot draw or encode. `snapshotPng(options?: LyraChartSnapshotOptions): Promise<string>` follows
`lr-chart`'s contract: it waits for pending updates, defaults to the rendered plot size at one
pixel per CSS pixel, and takes `width`, `height`, `includeLegend` and `background`. A supplied
size scales the current view uniformly and centres it rather than laying the plot out again, and
the plot needs a layout box even then (a chart in a `display: none` panel rejects with
`InvalidStateError`). The image is drawn from the live SVG and its computed styles, never from
serialized markup: theme tokens arrive as resolved colors, forced-colors textures are kept, label
text is drawn as text, and each tick keeps its own reading direction under RTL. Text uses the
document's loaded fonts, so a web font still loading paints in its fallback. Slotted `center`
content, the overview strip, gradients and filters are not reproduced.

Axis titles retain their complete `xLabel`/`yLabel` values and accessible names. In the browser,
visible titles fit their plot allocation using the rendered SVG font; long titles end with an
ellipsis. If even the ellipsis cannot fit, the title remains accessible without painting text.
Fitting refreshes after rendering, allocation changes, inherited or host font changes, font loading,
and reconnection. Server rendering retains the original title until browser layout is available.

The axis gutter/title and y-axis labels mirror to logical start under RTL. The first and last
rendered category-axis tick labels anchor toward the plot's interior (`text-anchor="start"`/`"end"`)
instead of centering, so a long boundary label (e.g. a wide date string) never overhangs past the
plot's own clipped edge; every other tick still centers. Band-centered categories (bars and
band-aligned lines) keep a boundary label centered unless it would overflow the SVG edge. Because
SVG's `start`/`end` anchors mirror with the inherited `direction: rtl`, the chart swaps which
boundary tick gets which keyword under RTL, so each still grows toward the plot interior. Built-in mark summaries are complete localized templates and format values with
`effectiveLocale`. Arrow keys follow the painted order: category plots stay left-to-right under
RTL, so ArrowRight moves to the mark on the right in either direction; prepared ordered series
mirror their x axis under RTL, so there ArrowLeft moves to the next observation, as it does for
pie and doughnut slices.

**Performance:** focus movement patches the active marks without rebuilding the SVG. Derived table
content reuses canonical input identity; arbitrary formatter callback results are not cached by a
serialized content fingerprint. With `preparedData = null`, the shared sampling plan bounds marks, keyboard records and
generated alternatives by `maxRecords`, retaining endpoints and bucket extrema within the available
budget. A pie or doughnut sample that misses every positive share replaces its last row with the
largest share. Fit layouts also use allocation width. The value axis still spans admitted data; a finite
sample cannot retain every extremum from arbitrarily many series, so pre-aggregate when every spike
must be represented.

**Slots:** `data-table` supplies a complete, paginated, or virtualized accessible alternative.
`center` places a label or value at the center of a pie or doughnut plot.

**CSS parts:** `base`, `loading` (the visible loading placeholder while `loading` is set), `description` (accessible summary and visible prepared loading/error text), `error` (the same prepared-data failure text, or the message for a plot, its bands or its annotations whose code could not load; it carries both `description` and `error`), `overview` (the
`with-overview` strip under the plot), `overview-track` (the decorative whole-range sparkline), `overview-line` (one
series' sparkline path), `overview-window` (the shown x window, a slider that pans it), `overview-handle` (either
window-edge slider; also `overview-handle-start` or `overview-handle-end`), `overview-handle-start`,
`overview-handle-end`, `grid-line`, `axis-label`, `axis-title`,
`time-band` (filled interval between two prepared time series), `time-readout` (shared nearest-sample text),
`sync-crosshair` (decorative synchronized category line), `sync-tooltip` (noninteractive positioned
text tooltip while `syncGroup` is active), `bar`, `point` and `slice` (each carries
`data-selected` when its category index is in `selectedIndices`), `category-target` (the named
button surrounding a bar group in category mode, with explicit pressed state), `center` (slotted polar caption), `line`, `gap-mark` (noninteractive missing-value marker),
`annotation` (a cartesian reference line or range, with its label when supplied),
`category-gap` (keyboard-readable category placeholder), `category-band`,
`category-band-fill`, `category-band-edge`, `category-band-label`, `legend`, `legend-item`, `legend-item-hidden`
(the legend button for a hidden series), `legend-swatch`, `legend-text` (extra per-item text after
the series label, as `legendDisplay` selects), `live-region` (the current mark
announcement for keyboard users), `data-list` (a visually hidden sampled list of plotted data
points — single-series legacy/category input or any prepared ordered series), `data-table` (the generated/slotted alternative container),
`data-table-toggle` (the `dataTableToggle` disclosure button), `table`
(the generated semantic category×series table for multi-series legacy/category input), and
`data-truncation` (the visible/announced sampling notice), `limit` (the input-admission notice),
`reset-zoom-button` (restores the full x range while zoomed), `zoom-selection` (the decorative band
over a zoom selection in progress), `zoom-range` (the sentence stating the zoomed window), `plot-canvas` (lazy dense Canvas 2D surface when active), and `canvas-crosshair` (hover indicator over `plot-canvas`).

**Screen-reader data alternative (legacy or prepared categories):** a single bar or line series
uses a flat `data-list` by default, with one `<li>` per plotted mark in keyboard order. Pie and
doughnut charts use a table. A bar or line chart also uses a table when it has multiple series,
uses per-series gap marks, or displays a declared missing category. The table has a localized
`<caption>` (the shared `chartData` string), one
`<th scope="col">` per series (plus a leading `chartCategory` corner header), and one
`<th scope="row">` per category label with its per-series values in the body — so a screen-reader
user hears the values grouped by series rather than one flattened N×M sequence.
Finite table cells use `tableCellFormatter` when supplied and otherwise use the component's
effective locale. A stacked multi-series bar chart with `tableTotals` adds a localized total
column; null/non-finite inputs are skipped, while an all-missing category leaves the total cell
blank instead of reporting a misleading zero. This data alternative is sampled by `maxRecords`
only (rows times series stay within it); built-in SVG marks and keyboard targets use the same
sample, further thinned to the measured width in fit layouts. When `maxRecords` sampling occurs,
a localized `data-truncation` notice is shown and announced; provide `slot="data-table"` for a
complete paginated, virtualized, or application-owned alternative, which suppresses the generated
sample; the notice then says only the plot is sampled. A plot thinned only by its width shows the
plot-only notice too, since the generated alternative is still complete. A chart that can zoom
shows the unannounced `liteChartZoomSampled` hint instead of the sampled-table warning. Legend `formatter` totals
(`surface: 'legend'`) sum every finite value of the series, never only the plotted sample.

**Themeable custom properties:** `--lr-chart-height` (same public host-level property and precedence
as `lr-chart`; it always wins over the `height` property's private fallback);
`--lr-chart-sync-crosshair-color` (default `var(--lr-color-text)`) and
`--lr-chart-sync-crosshair-width` (default `var(--lr-border-width-thin)`) style the synchronized
category line; `--lr-chart-tooltip-bg` (default `var(--lr-color-surface)`) and
`--lr-chart-tooltip-color` (default `var(--lr-color-text)`) style the positioned synchronized tooltip;
`--lr-chart-grid-color`, `--lr-chart-tick-color`, `--lr-chart-tick-font-size` (default
`var(--lr-font-size-2xs)`), `--lr-chart-legend-color` — same token
*names* as `lr-chart`, so a host already theming `lr-chart` themes this for free;
`--lr-chart-color-1`, `--lr-chart-color-2`, `--lr-chart-color-3`, `--lr-chart-color-4`,
`--lr-chart-color-5`, `--lr-chart-color-6`, `--lr-chart-color-7`, and `--lr-chart-color-8` (each
defaulting to the matching `var(--lr-color-chart-N)` ramp entry) — the per-series colors, so one element can be recolored
without moving the library-wide ramp; `--lr-chart-legend-side-max` (default
`var(--lr-size-15rem)`) caps side legend allocation; the shared legend layout tokens
`--lr-chart-legend-gap` (default `var(--lr-space-s)`), `--lr-chart-legend-margin-block-start`
(default `0`), `--lr-chart-legend-padding` (default
`var(--lr-space-xs)`), `--lr-chart-legend-font-size` (default `var(--lr-font-size-xs)`),
`--lr-chart-legend-swatch-size` (default `var(--lr-size-0-7em)`) and
`--lr-chart-legend-swatch-radius` (default `var(--lr-radius-xs)`), `--lr-chart-legend-justify`
(default `center`) and `--lr-chart-legend-item-line-height` (default `inherit`) restyle the legend without
`::part()` rules. For interactive legend buttons, `--lr-chart-legend-item-min-height` and
`--lr-chart-legend-item-padding` set the target size. The `--lr-chart-legend-item-hover-bg`
and `--lr-chart-legend-item-active-bg` tokens set the hovered and pressed fills.
`--lr-lite-chart-selected-outline-color` (default
`var(--lr-color-brand)`) — the stroke drawn on
selected `[part='bar']` and `[part='point']` marks whose category index is in `selectedIndices`;
`--lr-lite-chart-selected-outline-width` (default `var(--lr-border-width-medium)`) — that stroke's width.
Unlike `lr-chart` (canvas-rendered, needs `getComputedStyle`-based re-theming on every draw), this
is plain SVG/DOM and reads these via native CSS `var()` — no JS-side resolution step, and no
`refreshTheme()` method needed (there's nothing to go stale). The chart updates by itself only when a
theme change alters a font it measures or forced colors; neither that nor a class or style change on
an ancestor ends a drag or drops a pending range selection. `--lr-chart-pattern-step`
(default `var(--lr-space-2xs)`) sizes the forced-colors legend texture, exactly as on `lr-chart`.

**Forced colors:** under `forced-colors: active` the `--lr-color-chart-*` ramp behind
`--lr-chart-color-1..8` is remapped onto the small repeating system-color cycle the platform
exposes, so series 1/4/7 (and 2/5/8, 3/6) would otherwise paint identically. `lr-lite-chart` then
encodes each series a second way, using the same eight-way vocabulary as `lr-chart`: `[part='bar']`
takes a per-series SVG texture fill, `[part='line']` takes a per-series `stroke-dasharray`, and
`[part='legend-swatch']` carries a `data-encoding` attribute selecting the matching CSS texture.
Nothing is opt-in, the encodings exist only while the media query matches, and no author color is
substituted.

**Optional peer deps:** none. This is the point of the component.

```html
<lr-lite-chart type="bar" stacked with-legend x-label="Week" y-label="Commits"></lr-lite-chart>
<script>
  const c = document.querySelector('lr-lite-chart');
  c.labels = ['W1', 'W2', 'W3', 'W4'];
  c.datasets = [
    { label: 'Docs', data: [4, 6, 3, 8] },
    { label: 'Bugs', data: [3, 2, 5, 4] },
  ];
</script>
```

**Known gotchas:**
- No horizontal-bar mode (unlike `lr-chart`'s `index-axis="y"`) — deliberately cut from scope, not a
  stub: bars are always vertical.
- No dual y-axis (`Series.axis: 'y2'`) — every series shares one y-axis/domain.
- Series colors default to the shared categorical ramp (round-robin by dataset index) when `color`
  is unset or invalid — the same eight `--lr-color-chart-1..8` tokens `lr-chart` uses, so both
  chart implementations agree on the palette and both follow a `--lr-theme-color-chart-*` retheme.
  Being plain SVG, they resolve through native `var()` at paint time, so a theme or color-scheme
  change needs no JS-side redraw pass here.
- Bar/point elements are real focusable DOM nodes (`role="button"` with one roving `tabindex="0"`);
  each carries the same localized text as an explicit `aria-label` and native SVG `<title>`, giving
  every engine a command name while retaining the tooltip. The `<svg>` itself uses
  `role="group"`, not `role="img"` — an image role would conflict with genuinely interactive
  descendants (axe's `nested-interactive` rule).
- Dense transparent hit regions expand toward 24px only while remaining inside the neighboring
  mark's midpoint lane; stacked segments keep their own vertical region. This prevents a
  later-painted mark from stealing pointer input from an adjacent datum. Cross-series line targets
  are additionally arbitrated by two-dimensional screen distance.
- In narrow allocations, category labels are ellipsized to their available lane and retain the
  complete label through `aria-label`; SVG overflow is contained within the host.
- Tick values use a standard "nice numbers" (1/2/5 × 10ⁿ) rounding step, not exact data min/max —
  intentional (readable axis labels), matches how most charting libraries pick tick steps.

---

### Irregular time series

Give `lr-lite-chart` a prepared line series with epoch-millisecond `x` values
and set `time-axis="hour"`, `"day"`, or `"month"`. Marks follow elapsed time.
Ticks fall on UTC calendar boundaries and use the chart locale. Set `time-zone` (property `timeZone`) to an IANA zone
(`time-zone="Asia/Beirut"`) or `local` for the browser's zone to place ticks on that zone's hour,
day and month boundaries and to format tick labels and the default time readout there; blank,
unset or unresolvable values keep UTC. Across a daylight-saving change a skipped boundary (such as
a midnight that never occurs) starts at the transition, and a repeated wall-clock hour is labelled
once at its first occurrence; marks keep their elapsed-time positions. The chart skips
boundaries to fit its width and respects a numeric `max-labels` ceiling.
Omitting `time-axis` preserves the numeric prepared series presentation. Lines connect points in
source order. Sort timestamped observations before preparing them for a chronological line.

All prepared series share one aggregate rendering budget, which also bounds the SVG marks and the
accessible table: all displayed entries across every series (gap separators included) plus two must
stay within `max-records` (1,000 by default, up to 5,000 when raised). The chart
does not thin a prepared summary; one over budget shows the unavailable state. For N equal-length
gap-free series, pass `maxPointsPerSeries: Math.floor((maxRecords - 2) / N)` (fewer when a series
has null gaps) to `prepareLyraSeriesData`. The default of 500 points per
series fits one series. A fleet comparison of 264 thin station traces, each split by one null gap,
needs 264 × (points + 1) + 2 entries: about 12 points per station fit `max-records="4000"`, and 17
fit the 5,000 maximum.

**Very large many-series comparisons.** Past 5,000 entries, first aggregate before preparing: a
percentile band (`timeComparison.bands`) and a median line usually say more than hundreds of
individual traces. To plot every trace anyway, move raw category-aligned arrays (shared `labels`,
one `datasets` entry per series, `null` for gaps) to `lr-chart` with `sampling="none"`: its canvas
plot draws every mark for up to 10,000 category × series positions, about 37 points for each of
264 series, while its generated table and keyboard model stay sampled at `max-records` (at most
1,000). `lr-chart` needs the optional `chart.js` peer. It is not an escalation for
`preparedData`: there `lr-chart` admits at most 1,000 entries and a 1,000-cell rectangular table.
These carry over by the same name: `type` (`line`/`bar`), `labels`, `datasets` (`label`, `data`,
`color`), `hiddenDatasets`, `stacked`, `annotations`, `label`, `description`, `height`, `xLabel`,
`yLabel`, `formatter`, `withoutTooltip`, `withoutZeroBaseline`, `withDataTable`,
`dataTableToggle`, `zoomable`, `scaleType` (without `'sqrt'`) and `syncGroup`; `maxRecords` keeps its name but is capped at 1,000
there. These do not: `preparedData` summaries, `seriesColors` (use each dataset's `color`),
`timeComparison`, `timeAxis`/`timeZone`, `nullStyle`, `withLegend` (`lr-chart` shows its legend
unless `without-legend`), `layout`, `categoryBands`,
`missingCategories`, `xRange`, `followLatest` and `withOverview`.

Each prepared series owns its timestamps. For a comparison, prepare the measured line, each
bound and each reference line as separate series. Bind the optional `timeComparison` property:

```js
chart.timeComparison = {
  series: { measured: { tolerance: 3_600_000 }, maximum: { dash: [6, 4], tolerance: 0 },
    p10: { boundOnly: true }, p90: { boundOnly: true } },
  bands: [{ lower: 'p10', upper: 'p90', label: 'Population range', opacity: 0.25 }],
  format: (time, rows) => [new Date(time).toISOString(),
    ...rows.map(row => `${row.label}: ${row.value ?? '—'}`)].join(' · '),
};
```

`lower` and `upper` are prepared series IDs. The `time-band` part fills their overlapping
time intervals using linear interpolation between adjacent observations. Increasing timestamps
are required for band bounds. Null gaps interrupt the fill. Each nearest-sample row contains
`id`, `label`, `sampleTime` and `value`. A missing value or a distance greater than the
series' tolerance in milliseconds produces a null value. A time strictly inside a null gap (after
the last observation before the gap and before the first one after it) also produces a null value,
even when one of those neighbours lies within the tolerance. Without a tolerance the nearest
displayed observation is eligible at any distance. Pointer movement and keyboard focus update
the `time-readout` part. Without a custom formatter, the chart formats rows in its locale.
Dash patterns accept `true` or up to 16 nonnegative lengths. Set `boundOnly: true` on a series
entry, such as `p10: { boundOnly: true }`, for a band edge that only bounds a fill (a percentile or
mean ± k·std band): it draws no stroke or points and has no legend entry, readout row, keyboard stop
or part in the generated chart name, while its values stay in the accessible data list. Set `legend: true` on a `timeComparison.bands` entry to show a non-interactive band swatch entry for it in `with-legend`. Without a
legend toggle such a band shows until `hiddenDatasets` hides one of its bounds. Forced colors use the chart's
accessible series encodings. Category charts continue to support the canvas chart's band
datasets and dashed lines.

```js
import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
import { prepareLyraSeriesData } from '@aceshooting/lyra-ui/utilities/data-preparation.js';

const points = observations.map(({ timestamp, temperature }) => ({
  x: Date.parse(timestamp), y: temperature,
})).sort((left, right) => left.x - right.x);
const chart = document.querySelector('lr-lite-chart');
chart.type = 'line';
chart.timeAxis = 'day';
chart.preparedData = await prepareLyraSeriesData([{
  id: 'temperature', label: 'Temperature',
  input: { revision: 'v1', count: points.length, read: (start, count) => points.slice(start, start + count) },
}]);
```

Set `--lr-lite-chart-point-radius` and `--lr-lite-chart-point-active-radius`
to CSS lengths to style resting and hovered, focused or selected line points.
Their transparent pointer targets retain their own radius.

### High-density Canvas 2D fast path

- `renderer: 'auto' | 'svg' | 'canvas' = 'auto'` (reflected) — selects the plot surface. `'svg'` forces inline SVG; `'canvas'` opts directly into the lazy Canvas 2D renderer. `'auto'` uses the canvas when there are more points than `canvasThreshold` and one of these holds: a series holds a typed array, `canvasThreshold` is not 1,000, `maxRecords` is above it, the chart is a scatter chart, or a line chart has more than 2,000 points (10,000 when `zoomable` or `with-overview`). Pie, doughnut, `layout="scroll"` and prepared charts always use SVG, and so do bar charts with `barX`, `barSlotWidth` or category interaction.
- `canvasThreshold: number = 1000` (attribute `canvas-threshold`) — point-count threshold above which `renderer="auto"` can switch to the lazy pixel-column envelope Canvas 2D surface (`plot-canvas` and `canvas-crosshair` parts) with O(log N) hover hit-testing for line charts. A scatter chart compares every point that is not farther away in x than the nearest one found so far: few near dense data, up to all points when the pointer is far from all of them or many share one x. It adds no SVG marks.
- Keys on the canvas plot: ArrowLeft/ArrowRight and Home/End move between categories, ArrowUp/ArrowDown between the series that have a value there (with one series they move between categories too). Enter or Space activates the mark that the crosshair shows. A `sync-group` shares the active category as in the SVG plot, for bars and lines.
