## Synchronized categorical charts

`lr-chart` and `lr-lite-chart` accept `syncGroup: string = ''` (attribute `sync-group`). Give
related charts the same trimmed, case-sensitive nonempty group to synchronize their visible active
category across pointer interaction and existing keyboard navigation. Empty or whitespace-only
groups preserve native tooltip behavior. Group membership works across arbitrary shadow roots in
one owner document; separate documents, including iframes, remain independent.
The synchronization controller loads on first eligible group use. A lite chart keeps its native
SVG titles until that controller attaches.

Synchronization supports vertical categorical bar and line charts, including multiple series and
stacking. Lite pie and doughnut charts also synchronize by category. Core raw `config` uses its effective type, datasets, index axis and x scale: horizontal,
continuous/time x scales and other chart types do not participate. Match keys are exact unformatted,
nonempty category labels from each chart's own admitted/effective data. Category order may differ;
`xLabel`, axis formatting, source values and pixel coordinates do not determine matches. Duplicate
labels use the first category with an eligible rendered mark on each recipient; the initiating chart
retains the exact category touched. Prefer unique labels to avoid this ambiguity. Hidden datasets,
Opted-in lite gap marks contribute localized missing-value tooltip rows. Skipped nulls, non-finite or unrendered values, and zero bars omitted by lite `skipZero` are ineligible.

The source and matching recipients show a decorative `sync-crosshair` and a tooltip, each using its own category position,
eligible series and formatted values. Core retains its native Chart.js canvas tooltip, including
visual options and callbacks; canvas content has no CSS part. Lite exposes its noninteractive
positioned DOM tooltip through `sync-tooltip`. Core
reuses Chart.js tooltip content, including configured callbacks/filter, `formatter`,
`valueFormatter` and title/footer formatters; `withoutTooltip` and effective raw tooltip suppression
still suppress its tooltip while retaining its crosshair. Lite uses its existing `formatter` visual
surface / `pointText` / localized mark message. Within a group the positioned tooltip replaces the
native SVG title tooltip; accessible mark names remain intact. DOM content is text and uses bidi
isolation. Both renderers expose the DOM crosshair and share `--lr-chart-tooltip-bg`,
`--lr-chart-tooltip-color`, `--lr-chart-sync-crosshair-color` (default `var(--lr-color-text)`) and
`--lr-chart-sync-crosshair-width` (default `var(--lr-border-width-thin)`). Overlays stay within their
chart allocation, add no tab stops and respect forced colors. The DOM crosshair and lite tooltip
add no motion; core keeps its existing animation and reduced-motion behavior.

Keyboard focus establishes a category; arrows/Home/End follow existing navigation, including RTL
key behavior. Only the initiating chart performs its usual keyboard announcement. Recipients never
move focus, auto-scroll, announce, change `selectedIndices`, or emit activation events. Click and
Enter/Space keep their activation contract. The latest source interaction owns the group: owner
pointerleave/pointercancel, Escape or keyboard blur out of the navigation surface clears all peers;
a stale leave from an earlier source cannot clear a newer interaction. Missing peer matches clear
that peer. Source chart-content/visibility changes conservatively clear the group, while recipient changes
recompute their own match. Group changes, disconnect, incompatible configuration and adoption
remove membership; reconnect does not restore stale owned state. Resize reprojects geometry and
scroll either reprojects recipients or clears the owning interaction. Numeric/time interpolation,
zoom/pan and selection synchronization are outside this API.

```js
import '@aceshooting/lyra-ui/components/lr-chart.js';
import '@aceshooting/lyra-ui/components/lr-lite-chart.js';
```

```html
<lr-chart sync-group="quarterly" type="line"></lr-chart>
<lr-lite-chart sync-group="quarterly"></lr-lite-chart>
```

Assign each chart's own `.labels` and `.datasets` through property bindings as usual.

## Breaking changes in 23.0.0: removed chart aliases

The aliases removed in 23.0.0 no longer affect rendering: use `size="s"` instead of `compact`,
`zoomable` instead of `zoom`, and `with-data-table` instead of `show-data-table`. Replace
`begin-at-zero="false"` with `without-zero-baseline`; omit both controls to keep the zero baseline.
Box and lite charts use `with-legend` instead of `legend` and continue to hide their legends by default.
Listen to `lr-point-activate` instead of `lr-point-click`, and theme canvas tooltip text with
`--lr-chart-tooltip-color` instead of `--lr-chart-tooltip-text`.

For `lr-lite-chart`, use the native host `aria-label`; an explicitly empty host label remains
authoritative. With no host label, `label` and then the generated chart name provide the fallback.

## `lr-chart` (core)

The chart, lite-chart and box-plot data-table buttons share the resting style hooks
`--lr-chart-data-table-toggle-border-color`, `--lr-chart-data-table-toggle-bg`,
`--lr-chart-data-table-toggle-color`, `--lr-chart-data-table-toggle-inline-size` and
`--lr-chart-data-table-toggle-justify` (grid `justify-self`). Lite-chart and box-plot
accept the same suffixes under their own component prefix, which takes precedence.


Chart.js wrapper used directly and by the eight typed Chart.js tags plus `lr-histogram`;
`lr-lite-chart` and `lr-box-plot` are independent implementations. It supports both a simplified
series surface and a raw Chart.js `config` passthrough (mirrors Web Awesome's `wa-chart` `config`
property).

For horizontal scalar bars, tooltip values come from parsed x rather than the category y, including
an effective raw `config.options.indexAxis` override. Both formatter APIs follow this rule;
structured points retain their y-value formatting.


If the browser cannot acquire a 2D canvas context, a localized visible message replaces the plot
and the generated or slotted data table becomes visible. No failed Chart.js instance is retained.
Changing the data or calling `refreshTheme()` retries rendering, so the plot recovers when the
canvas capability becomes available.

**Properties:**
- `maxRecords: number = 1000` (`max-records`) — rendered record budget, normalized to 2–1,000.
  With `preparedData = null`, allocated chart width can reduce the rendered row count further;
  the limit also applies to raw `config.data`. Prepared summaries instead undergo aggregate
  admission, including gap and exact-point overlay capacity, without width-based resampling
  (see below). The eight typed aliases and `lr-histogram` inherit this property.
- `axes: LyraChartAxes = 'both'` — `'x' | 'y' | 'both' | 'none'`, controlling complete cartesian
  axes: labels, ticks, borders and grid lines. The `y` setting includes `y2`; invalid values use
  `both`. Radial charts ignore this setting. Use `grid` when only grid lines should disappear.
- `size: LyraSize = 'm'` — plot density on the shared size scale. `s` (and the smaller `xs`/`2xs`)
  hides cartesian axes and removes automatic plot padding; `m` and larger keep the full plot.
  Combine `size="s"` with `withoutLegend` and a short `height` (for example `64px`) for an inline
  histogram or sparkline. Tooltips, accessible data, formatting and keyboard activation remain
  available. `config` still wins over generated options, so explicit scale visibility or layout
  padding can override the preset. Leaving the compact tier restores `axes`. Radial charts are
  unaffected.

  For a monthly histogram above `lr-slider`, give both controls the same inline allocation and
  use `lr-bar-chart size="s" without-legend height="64px"`. Map range values to bin edges: with
  twelve months, set the slider's `min=0`, `max=12`, `step=1` and treat its values as the half-open
  interval `[minValue, maxValue)`. Equal edges select no months. Use `with-value`,
  `value-display="formatted"` and `value-placement="label"` to display application-formatted month
  names without a separate readout listener. Commit filtering on `lr-change`; `lr-input` remains
  available for live previews. Chart categories retain their authored physical order: for an RTL
  slider that starts at the right edge, reverse both histogram labels and counts. The Monthly
  Range bar-chart story demonstrates both directions without scale configuration.
- `type: LyraChartType = 'bar'` — `LyraChartType = 'line' | 'bar' | 'scatter' | 'pie' | 'doughnut' |
  'radar' | 'polarArea' | 'bubble'` — every named default used by a typed `lr-*-chart` is
  already a first-class member, so `<lr-chart type="pie">` needs no subclass or cast to work;
  unknown runtime attribute/property values fall back to `bar` before reaching Chart.js
- `preparedData: LyraChartPreparedData | null = null` (property only) — a whole-source prepared
  summary or indexed spatial source; `LyraChartPreparedData = LyraPreparedSeriesData |
  LyraPreparedCategoryData | LyraSpatialChartSource`. Takes
  precedence over `labels`, `datasets` and `config.data`; see the prepared-data contract below.
- `description: string | null = null` — accessible chart description
- `grid: 'x'|'y'|'both'|'none' = 'both'` — controls cartesian grid lines. On a radial chart, `x`
  controls angle lines and `y` controls concentric grid lines
- `indexAxis: 'x'|'y' = 'x'` (attribute `index-axis`) — Chart.js index axis. `'y'` is Chart.js's own
  mechanism for horizontal bars (it also flips `line`/`area` types onto a horizontal category axis).
  Use `index-axis="y"` for a horizontal bar
- `label: string | null = null` — accessible chart label. Host `aria-label` has highest precedence
  by presence, including an explicit empty string
- `max: number | null = null`, `min: number | null = null` — finite value-axis bounds. They apply to
  the cartesian value axis selected by `indexAxis`, or the radial `r` scale; non-finite writes are
  omitted before Chart.js sees them
- `annotations: readonly LyraChartAnnotation[] = []` (attribute: false) — declarative reference
  lines and shaded bands: a threshold, an event year, a regime change, a highlighted period.
  `LyraChartAnnotation { axis?: 'x' | 'y'; value?: number; from?: number; to?: number; label?:
  string; tone?: LyraVariant }` — `tone` is the shared `LyraVariant` vocabulary
  (`'neutral' | 'brand' | 'success' | 'warning' | 'danger'`), not a chart-local copy. A finite `value` renders
  a reference line on that axis; a finite `from`/`to` pair renders a band bounded on that axis and
  spanning the other. `axis` defaults to `'y'`. An entry with neither (or non-finite numbers) is
  dropped rather than handed to Chart.js; a reversed range is normalized. Labelled entries are
  included in the generated accessible description, mirroring `lr-heatmap` — the label is
  consumer-supplied text and so is not localized, and an unlabelled line has no nameable meaning to
  announce. Needs the optional `chartjs-plugin-annotation` peer, loaded on first actual demand, so a
  page with no annotated charts never downloads it; without it the chart still renders, and a
  console warning plus a localized visible warning and light-DOM announcement explain the no-op.
  The plugin is registered globally, like `chartjs-plugin-zoom` and unlike
  `chartjs-plugin-datalabels`: it draws nothing unless a chart supplies annotation options, so the
  registration is unobservable to charts that set none, and registration is also what installs the
  plugin's own element defaults
- `scaleType: 'linear' | 'logarithmic' = 'linear'` (attribute `scale-type`, type
  `LyraChartScaleType`) — scale type for the **value** axis; the categorical axis is never
  affected. `'logarithmic'` plots data spanning several orders of magnitude (prices, latency
  percentiles, file sizes) honestly, where a linear axis collapses everything below the maximum
  into the baseline. Inherited by `lr-line-chart`, `lr-scatter-chart` and `lr-bar-chart`, and
  applied to the secondary `y2` axis too when one is present. A logarithmic axis cannot represent
  zero (`log(0)` is `-Infinity`), so the zero baseline is not forwarded in that mode and non-positive
  points are dropped by Chart.js's own log scale. Chart.js rejects an unregistered scale type at
  construction, so `LogarithmicScale` is registered with the core — it ships inside the `chart.js`
  module already loaded, adding no download weight
- `plugins: LyraChartPlugin[] = []` — peer-neutral per-instance Chart.js plugin structures,
  combined without duplicates with Lyra's
  on-demand data-label plugin and any `config.plugins` entries
- `labels: readonly string[] = []` (attribute: false)
- `datasets: readonly LyraChartSeries[] = []` (attribute: false) — `LyraChartSeries { readonly
  label: string; readonly data?: readonly (number|null)[]; readonly points?: readonly
  LyraChartPoint[]; readonly color?: string|readonly string[]; readonly stack?: string; ... }`.
  - `stack` is a Chart.js dataset `stack` group id: series sharing one `stack` value on the same
    (stacked) axis accumulate into one stack; a different id starts an independent stack Chart.js
    draws side by side with the first on that axis. Omitted series share one implicit group, so a chart that never sets `stack` sums all series together. Only meaningful on an
    axis that is actually stacked — see `stacked`/`stackedAxes` below.
  `LyraChartPoint { readonly x: number; readonly y: number; readonly r?: number; readonly id?:
  string | number; readonly label?: string; readonly colorValue?: number }`: `r` is the bubble
  radius, and the optional primitive
  `id` is retained by activation events for application navigation or selection. Objects, symbols,
  and non-finite numeric ids are omitted. The optional per-point `label` is retained by events, CSV
  export, keyboard announcements, generated summaries, and the accessible table. Point wording is localized as
  whole messages: `chartPointCoordinates`, `chartBubblePointCoordinates`, and
  `chartLabeledPoint` own coordinate names, order, separators, and the label wrapper. A caller's
  point label is interpolated verbatim rather than translated or parsed. The optional finite
  `colorValue` is a numeric third variable that `lr-scatter-chart` maps through its opt-in
  `color-scale` ramp (see "`lr-scatter-chart` color scale and point emphasis"); non-finite values
  are ignored. At runtime, non-record
  dataset entries are dropped while valid sibling series remain usable; an omitted `data`/`points`
  payload is still a valid empty series.
  - On `lr-scatter-chart` or `lr-line-chart`, supply `{ type: 'band', bandPoints: [{ x, lower, upper }, ...] }`
    for a numeric confidence interval. Order vertices along x. Each series has independent x coordinates.
    Missing or nonfinite endpoints interrupt the fill; reversed bounds are reordered. The numeric band
    selects a proportional x axis on the line chart. The y axis includes both bounds unless an explicit
    scale limit overrides it. Set `without-zero-baseline` for automatic numeric bounds without a zero baseline.
    Overlay a fitted curve with `{ type: 'line', points: [{ x, y }, ...], dash: true }` and ordinary
    scatter observations with `points`. A band's tooltip, keyboard description, table and CSV include x
    and both bounds. `legend: false` keeps a helper painted while excluding it from the legend, accessible
    summary, keyboard navigation and generated data table. CSV retains all source series; `noTooltip`
    independently controls hover. `fitAxes: false` keeps a series out of automatic linear axis
    bounds, so a fitted curve, band or reference marker that runs past the observations no longer
    stretches the x or y axis; it still paints, clipped to the plot area. Explicit `min`/`max`
    still win, and an axis whose visible series all set `fitAxes: false` keeps its full extent.
    Logarithmic and category axes ignore the flag. Use LiteChart's `timeComparison` for prepared epoch-millisecond series
    with calendar ticks and nearest observations across independent timelines.
  - `pointRadius` takes a single number (applied to every point) **or** an array matching `data`'s
    length that sizes each point independently — passed straight through to Chart.js, which
    supports both natively. Useful for emphasizing a single outlier or the latest reading without
    splitting the series in two.
  - `dash` dashes a line-type series' stroke: `true` draws the default `[4, 4]` dash, and an
    array is a custom canvas `setLineDash()` pattern in CSS pixels (`[8, 3, 2, 3]` for dash-dot,
    `[1, 3]` for dots), copied on admission. An empty array draws solid; an array with a negative
    or non-finite entry, or with more than 16 entries, falls back to the default dash. An authored
    dash wins over the forced-colors dash cycle. Every Chart.js-backed line or area chart
    (`lr-chart`, `lr-line-chart`, a mixed-type line series) honors it; `lr-lite-chart` series have
    no dash option.
  - `segmentColors` colors each *segment* (the line drawn between two consecutive points) by the
    segment's **starting** point index, so `['red', 'green']` over 3 points paints the first
    segment red and the second green; a shorter array cycles. When rows are sampled, each
    represented segment retains the original source starting-point index modulo the palette length.
    Wired to Chart.js's
    `segment.borderColor` scriptable option, so it is only meaningful for line-type series.
    Typical use is threshold/anomaly banding along one line. A series that omits it (or passes an
    empty array) emits no `segment` key at all, leaving line rendering untouched.
  - `type: 'band'` with `lower` and `upper` (one bound per category) draws a filled range — a
    confidence interval, a p10–p90 envelope or a min/max range — beneath every line on `line` and
    `bar` charts; `data` is ignored. The fill is the series color at `--lr-chart-band-opacity`
    (default `0.2`), or at the band's own `bandOpacity` (0-1, clamped; a non-finite value is
    ignored, and other series types ignore it), which also sets that band's legend swatch. The value scale widens to the lower bounds unless `min`/`max` are configured,
    and a band never stacks. Mismatched `lower`/`upper` lengths clamp to the shorter one with a
    development warning; a row missing either bound is a gap, and reversed bounds are reordered.
    The tooltip, generated table cell and keyboard announcement read the localized
    `chartBandRange` range (`{lower} to {upper}`), formatters receive the bounds with
    `statistic: 'min'`/`'max'`, CSV export writes `<label> lower` and `<label> upper` columns, the
    summary range starts at the lowest bound, and the legend swatch (`data-band`) shows a
    translucent fill inside a solid edge. `appendData()` streams a band row as a gap. On other
    chart types a band plots its upper bounds as a plain series.

    ```html
    <lr-chart type="line" id="forecast"></lr-chart>
    <script type="module">
      const chart = document.querySelector('#forecast');
      chart.labels = ['Mon', 'Tue', 'Wed', 'Thu'];
      chart.datasets = [
        { label: 'p10–p90', type: 'band', lower: [8, 9, 11, 10], upper: [14, 16, 18, 17] },
        { label: 'p25–p75', type: 'band', lower: [10, 11, 13, 12], upper: [12, 14, 16, 15], bandOpacity: 0.35 },
        { label: 'Median', data: [11, 12, 14, 13] },
        { label: 'Target', data: [12, 12, 12, 12], dash: [8, 3, 2, 3] },
      ];
    </script>
    ```
- `hiddenDatasets?: readonly number[]` (attribute: false) — complete controlled DOM-legend
  visibility state. Leave it `undefined` (the default) to honor each effective dataset's declarative
  `hidden` value; pass `[]` to deliberately show every dataset, or a canonical list of zero-based
  indexes to hide those datasets. A defined value wins over the declarative defaults. Duplicate,
  non-integer, negative, and out-of-range indexes are discarded. The component writes the accepted
  legend-toggle snapshot back to this property so a host can persist it, and a programmatic write
  reconciles Chart.js and the DOM legend silently without emitting either legend-visibility event.
- `datasetKeys` and `datumKeys` (property only, `readonly LyraChartLegendKey[] | undefined`)
  enable identity-based visibility for datasets and radial categories respectively. Supply one unique
  string or finite number per entry in effective source order, before sampling. Numeric and string keys
  are distinct. Translate or repeat display labels freely. Assign the reordered keys alongside new
  chart data. Each complete mapping takes precedence over its corresponding index property. An
  omitted, incomplete, duplicate, or invalid mapping selects the existing index contract for that axis.
- `hiddenDatasetKeys` and `hiddenDatumKeys` (property only, `readonly LyraChartLegendKey[] | undefined`)
  control visibility with the corresponding key mapping. An unset or empty preference shows every
  item in keyed mode. Assignments reconcile silently. Accepted toggles write a unique key list back
  to the corresponding property, retaining hidden identities which have left the current source.
  When an identity returns it remains hidden. Both the cancelable proposal and the accepted event
  include the target `datasetKey` or `datumKey` and the complete `hiddenDatasetKeys` or `hiddenDatumKeys`
  preference alongside the current source indexes. Each event snapshot is frozen. The key list
  holds up to 10,000 identities. At capacity, hiding a new item retires the oldest absent key.
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — the legend shows by
  default; set this to hide it. Renders a wrapping DOM legend (when shown) whose keyboard-operable
  buttons toggle dataset visibility. The DOM surface preserves long public labels that a canvas legend
  would clip. Its pressed state follows `hiddenDatasets` whenever that controlled snapshot is
  defined, otherwise the effective dataset's declarative `hidden` value before Chart.js is ready
  and across chart type/plugin rebuilds.
- `legendMode: LyraChartLegendMode = 'auto'` (attribute `legend-mode`) — `auto` resolves to `datum`
  on pie, doughnut and polar-area charts and to `dataset` everywhere else, so a single-dataset slice
  chart labels every slice rather than emitting one aggregate row that identifies only the first
  colour. `dataset` forces dataset toggles even on a slice chart. `datum` shows one category toggle
  per slice in pie, doughnut and polar-area charts; other types retain dataset legends. Category names use source labels with localized
  numbered fallbacks. Colors and values come from the first dataset. With multiple datasets/rings,
  a category toggle hides that source index in every ring, matching Chart.js category visibility.
- `hiddenDatums: readonly number[] = []` (attribute: false) — clone-owned hidden source category
  indexes for radial charts. `[]` restores all categories. Invalid, duplicate and out-of-range
  indexes are ignored when applied or emitted. Programmatic changes are silent; accepted datum
  legend toggles write the complete next snapshot. Data and type replacements, reconnection and
  sampling retain source-index meaning. This state is independent of `hiddenDatasets`; hiding a
  whole dataset continues to hide its ring. Accessible data and CSV export retain hidden values.
- `legendDisplay: LyraChartLegendDisplay = 'auto'` (attribute `legend-display`) — `auto` preserves
  the existing label with optional legend formatting. `label` always shows labels alone, even when
  `formatter`/`valueFormatter` supplies values for tooltips or axes. `value` appends the formatted
  numeric value. `percentage` appends a locale-formatted share independently of these callbacks:
  the denominator is the sum of absolute represented legend values, including hidden entries.
  `value-percentage` appends both, as `label: value (percentage)`. Dataset entries use sampled
  sums; category entries use the first dataset's represented values. Zero totals give 0%. The
  `formatter`/`valueFormatter` callback backing `value` and `value-percentage` also receives that
  same share as `percentage` in its `surface: 'legend'` context (`LyraChartFormatterContext`), so a
  custom formatter can render its own combined text without recomputing it from raw data. These
  options affect the DOM legend. Independently of legend display, the context-object formatter
  receives `percentage` for pie, doughnut and polar-area tooltips and generated table cells. Each
  dataset uses its own sampled absolute total, including hidden slices. A zero total gives zero.
  For example, use `new Intl.NumberFormat(locale, { style: 'percent' }).format(percentage)`
  when the share is defined. Grouped tooltip title and footer callbacks receive the same share.
  Simplified pie/doughnut datasets with magnitudes above `Number.MAX_SAFE_INTEGER` are uniformly
  rescaled for finite canvas geometry. Lyra tooltips, data labels, legends, events and CSV retain
  original values; direct Chart.js callbacks see the rescaled peer data. Explicit `config.data`
  keeps its authored numeric values; the shared rendering sample still applies.
- `legendPosition: LyraChartLegendPosition = 'top'` (attribute `legend-position`) — accepts the
  Chart.js `left|top|right|bottom|center|chartArea|{ [scaleId]: number }` positions plus logical
  `start`/`end`; the additive `auto` chooses right above 480px and bottom below that allocation
  width. Logical positions swap under RTL, and a literal `left`/`right` stays on the physical edge
  it names in both directions — the rendered DOM legend honors both, so `legend-position="start"`
  really does paint at the reading-start edge under `dir="rtl"`
- `valueFormatter?: LyraChartValueFormatter` (attribute: false) — formats numeric (value-axis)
  tick, tooltip, legend, and generated accessible-table values; the callback receives the value
  and `'tick'`, `'tooltip'`, `'legend'`, or `'table'` context. Never runs against the categorical
  x-axis's own labels (line/bar's `labels` strings) — Chart.js's category scale passes the tick
  index to `ticks.callback`, not the label text
- `formatter?: LyraChartFormatter` (attribute: false) — the family-wide context-object formatter:
  `({ value, surface, datasetIndex?, index?, label?, seriesLabel?, statistic?, axis?, percentage? }) => string`.
  `surface` identifies `visual`, `spoken`, `export`, `tick`, `tooltip`, `legend`, or `table`.
  `statistic`, when present for a structured datum, color encoding, or stack total, is one of `x`, `y`, `r`,
  `color`, `min`, `q1`, `median`, `q3`, `max`, or `total`. It takes precedence over the legacy positional
  `valueFormatter` where both are supplied. The legacy callback remains a visual/table compatibility
  hook; use `formatter` when a generated spoken value or CSV cell must use the same unit text.
  `axis` names the scale the number is plotted on — `'x'` wherever it carries numbers rather than
  categories (scatter/bubble, and a horizontal bar/line), `'y'`/`'y2'` for the two cartesian value
  axes, `'r'` for a radar/polar-area ring, and `undefined` where there is no axis at all (a
  pie/doughnut slice). Two value axes usually exist precisely because they carry different units,
  so without it one formatter cannot render a secondary axis correctly. `datasetIndex`, `index`,
  `label` and `seriesLabel` reach the `tooltip`, `legend`, `visual`, `table`, `export` and `spoken`
  surfaces, with indexes in source space — the same space the data table, the CSV export and
  `lr-point-activate` use. A `tick` call carries `axis` but none of those four. A
  `stackTotals`/`tableTotals` stack total is also an exception: it is a sum
  *across* the stack's datasets, so it carries `statistic: 'total'`, the category `index`/`label`
  and the stack's own `axis`, but no `datasetIndex` and no `seriesLabel` — naming the topmost
  series would make a unit-switching formatter render that one series' unit for a cross-series
  number. `lr-lite-chart`'s total cells drop the same two fields.
- `tooltipTitleFormatter?: LyraChartTooltipGroupFormatter` (attribute: false) — tooltip title
  formatter (e.g. a scatter point's own name). `LyraChartTooltipGroupFormatter = (items:
  readonly LyraChartFormatterContext[]) => string`: unlike `formatter`, which runs once per item,
  this runs once per tooltip render and receives every hovered item's context at once (one entry
  per dataset the tooltip covers, each in the same shape `formatter`'s `'tooltip'` surface already
  produces). Unset (the default) leaves Chart.js's own default title — the shared category label.
- `tooltipFooterFormatter?: LyraChartTooltipGroupFormatter` (attribute: false) — tooltip footer
  formatter (e.g. a category's stack total under the items), in the same shape and calling
  convention as `tooltipTitleFormatter`. Unset (the default) leaves Chart.js's own default: no
  footer.
- `area: boolean = false` — chart-wide default for whether line-type series fill the region under
  their line; a series's own `fill` overrides it, rendered with a translucent version of its color
- `sampling="none"` plots every mark on a category line or bar axis for up to 10,000
  category × series positions. It accepts both simplified data and raw Chart.js configurations.
  Above that ceiling the usual plot budget applies. The generated table and keyboard model
  retain their `max-records` and width bounds. Omit the attribute or use `"auto"` for
  ordinary plot sampling.
- `zoomable: boolean = false` — wheel/drag/pinch zoom on `zoom-axis` (default `x`). Pan stays disabled. Shows the `reset-zoom-button` while zoomed.
  On sampled line and bar category axes, completed zooms sample the inclusive source window
  again. Narrowing a window brings previously omitted categories into the plot and generated
  table. The budget includes adjacent context for zooming back out. `lr-zoom` reports
  `detail.range.startIndex` and `endIndex` in original category order, or `min` and `max`
  for the numeric x axis (y for y-only zoom). The inclusive category range type is
  `LyraChartCategoryRange { readonly startIndex: number; readonly endIndex: number }`.
  Reset emits `{ zoomed: false }`.
  A data update while zoomed keeps the zoomed range. `resetZoom()` and changes that rebuild the
  chart instance, such as a chart-type or plugin change, reset it. If the reset button has keyboard
  focus when it disappears, focus returns to the canvas.
- `zoomAxis: LyraChartZoomAxis = 'x'` (attribute `zoom-axis`) accepts `x`, `y`, or `xy`.
  Each enabled axis uses its original extent. `zoomLimits?: LyraChartZoomLimits` is a
  property with optional `x` and `y` bounds. Each accepts `min` and `max` as a finite
  number or `'original'`. Omitted sides use the original extent. Numeric sides narrow that
  extent. A reversed or disjoint range falls back to the original extent. Category limits
  use source indexes; spatial limits use original coordinate units. For a percentage plot,
  set `zoom-axis="xy"` and assign `chart.zoomLimits = { y: { min: 0, max: 100 } }`.
  Changing these settings clears an active zoom before applying the new limits.
- `height: string = '280px'` — a valid CSS length used only as the component's private fallback.
  A consumer-set `--lr-chart-height` always takes precedence; invalid values remove that fallback
  and likewise leave the public token/default in control.
- `xLabel: string | null = null` (attribute `x-label`)
- `yLabel: string | null = null` (attribute `y-label`)
- `y2Label: string | null = null` (attribute `y2-label`). An explicitly empty `yLabel` or `y2Label`
  names a stack-total table column plainly "Total"; unset uses the localized axis name.
- `withoutZeroBaseline: boolean = false` (attribute `without-zero-baseline`) — lets a linear value
  axis start at the data minimum instead of always including zero.
- `stacked: boolean = false` — stacks the `x`/`y`(/`y2`) scale entries `buildScales()` returns; only
  meaningful for `bar`/`line` types (scatter/bubble's linear `x` scale and the radial `r` scale used
  by radar/polar-area are out of scope)
- `stackedAxes?: Partial<Record<'y' | 'y2', boolean>>` (attribute: false) — per-value-axis override
  of `stacked`, keyed by `'y'`/`'y2'`. An axis absent from this record — including every axis when
  the whole property is unset — falls back to `stacked`, so a chart that never sets this renders
  byte-identically to before. Lets a `stacked` bar series on the primary axis sit next to an
  unstacked overlay series on `y2` (via `LyraChartSeries.axis: 'y2'`): e.g. `stacked` plus
  `stackedAxes: { y2: false }`. The shared categorical axis (`x` for a vertical bar/line, or `y`
  under a horizontal `indexAxis`) has no entry of its own — it always mirrors the resolved `'y'`
  value, matching Chart.js's own paired index/value-scale stacking contract.
- `withoutAnimation: boolean = false` (attribute `without-animation`, reflected) — disables Chart.js
  construction animation. The reduced-motion preference also disables it. Both take precedence
  over `config.options.animation`.
- `syncGroup: string = ''` (attribute `sync-group`) — opt-in exact category coordination; see
  [Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md#synchronized-categorical-charts). Only effective vertical
  categorical bar/line configurations participate; other types, horizontal charts and continuous
  x scales keep this setting inert. Core keeps its native canvas tooltip and existing tooltip tokens.
- `withoutTooltip: boolean = false` (attribute `without-tooltip`, reflected) — disables the
  Chart.js tooltip plugin for this instance
- `dataLabels: boolean = false` (attribute `data-labels`) — draws each point's value on the chart via
  the optional `chartjs-plugin-datalabels` peer (see `peers.md`). Unset (the default) leaves labels
  off; because the plugin is registered **per chart instance** (not globally), a `<lr-chart
  data-labels>` never affects any other chart on the page. If the peer is unavailable or cannot
  register, the core chart remains usable, labels stay disabled, and a localized visible
  `feature-warning` plus assertive announcement explains the nonfatal limitation. The screen-reader
  equivalent is the always-present accessible data table (`with-data-table` makes it visible) —
  labels are a purely visual, canvas-only addition and add no new a11y surface.
- `stackTotals: boolean = false` (attribute `stack-totals`) — on an actually-stacked axis (`stacked`
  or `stackedAxes`, bar/line only), draws the per-category stack total above each stack, via the
  same `chartjs-plugin-datalabels` peer. Computed per `LyraChartSeries.stack` group as well as per
  axis: two stack groups sharing one axis each get their own total, drawn above their own topmost
  dataset, and a dataset on an axis that isn't stacked (e.g. an unstacked `stackedAxes` overlay)
  never gets one. Null/undefined points are skipped; a category whose every value is null shows no
  total (not `0`). The generated accessible table receives one formatted total column per stacked
  axis (a dual-axis stack gets separately labelled primary- and secondary-axis columns); with
  multiple stack groups on one axis, that column still totals only the implicit group of series
  that never set their own `stack` id — a per-group breakdown is available programmatically but not
  yet surfaced as extra table columns. The table totals do not depend on the optional visual-label
  peer being installed. If that peer is unavailable, the chart retains its core rendering and
  generated table totals while a localized nonfatal warning explains that the canvas labels cannot
  be drawn.
- `config?: LyraChartConfiguration` (attribute: false) — peer-neutral configuration structurally
  compatible with Chart.js's `ChartConfiguration`, deep-merged over the generated
  config; any nested key wins without clobbering sibling generated keys. This is the raw Chart.js
  escape hatch, so a caller-supplied `config.type` is passed through rather than normalized.
  With `preparedData = null`, explicit `config.data.labels` and `config.data.datasets` arrays are
  authoritative independently:
  an omitted member still comes from the simplified `labels`/`datasets` properties, while an
  explicit array replaces that generated member rather than concatenating with it. This effective
  model drives canvas rendering, `appendData()`, export, the accessible name/summary, keyboard
  navigation and activation events, the DOM legend, and the generated fallback table.
  For generated **bar** series, an explicit series `width` wins. Otherwise authored bar
  `borderWidth`/`borderRadius` defaults in `options.datasets.bar`, its nested `elements.bar`,
  `options.elements.bar`, or root `options` are left for Chart.js to resolve, including scriptable,
  indexable and `barBorderWidth`/`barBorderRadius` forms. Unset values retain Lyra's `--border-width`
  and `--border-radius` defaults; removing config restores those defaults. Raw `config.data.datasets`
  remain authoritative on that legacy route. Dense charts with transparent borders should set
  `config.options.datasets.bar.borderWidth = 0` (or the public `--border-width: 0` CSS hook):
  a one-pixel transparent stroke can consume the fill of a bar narrower than two pixels.
  As a declarative alternative, place one `<script type="application/json">` in the default slot;
  an explicitly assigned `config` property wins over the slotted object. Invalid/non-object JSON is
  ignored without evaluating script or exposing prototype-pollution keys to the merge.
  The chart keeps the same configuration slot as its canvas renderer loads, including when hydrating.
  The copy is bounded per member: `config.data` keeps at most 10,000 entries per array and 100,000
  values in total, while `options` and `plugins` have their own bounds, so a large data set never
  displaces the caller's options.
- `withDataTable: boolean = false` (attribute `with-data-table`) — makes the always-available
  accessible data table visible rather than screen-reader-only.
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`) — renders a
  localized disclosure button (`part="data-table-toggle"`) above the data table so a *sighted*
  reader can reveal the numbers on demand. `withDataTable` alone is all-or-nothing, which left
  consumers wrapping a duplicated table in their own `<details>`. With the toggle on,
  `withDataTable` becomes the disclosure's **initial** state rather than its whole behavior; the
  table stays in the DOM in both states, so assistive technology never loses it, and the button
  carries `aria-expanded` plus `aria-controls` pointing at the `data-table` wrapper. Until the
  reader activates it, the disclosure follows `withDataTable`; afterwards the reader's selected
  state remains authoritative for that mounted chart. A supplied `slot="data-table"` follows this
  same disclosure state. Unset, nothing renders.
- `chartArea: LyraChartArea | undefined` (readonly) — current Chart.js chart-area geometry in
  canvas-local coordinates (`top`, `left`, `right`, `bottom`, `width`, `height`), when a chart is
  drawn
- `chart: LyraChartInstance | undefined` (readonly-by-convention) — peer-neutral structural view of
  the live Chart.js instance; absent before load and after disconnect. A same-task DOM move
  (`moveBefore()`, or removal and re-insertion in one task) keeps it, as it keeps `lr-lite-chart`'s
  prepared data, `lr-box-plot`'s plot and `lr-chart-3d`'s renderer; a genuine disconnect releases
  them a microtask later
- `appendData(label, values, maxPoints?)` — appends one aligned numeric category and keeps a
  rolling window of the newest `maxPoints` (at most 10,000, also the default: `labels` and each
  series keep only the first 10,000 entries of a longer assigned array, with a localized `limit`
  notice). Existing canonical points are reused without re-admission. Each labels/datasets member is written back to the surface
  that owns it: an explicitly overridden `config.data` member stays in `config`, while an omitted
  member continues through the simplified property and retains its generated Chart.js styling.
  Point-based scatter/bubble series are left unchanged because appending their x/y/r coordinates
  needs a richer caller-defined contract. `appendData()` is inactive while `preparedData` is set.

**Prepared whole-source data:** The full chart and its eight typed subclasses accept prepared
series/category summaries or a spatial source. Compatibility follows the effective type (`config.type` when supplied,
otherwise writable `type`), including after changing a typed tag's default:

| Effective type | Accepted prepared kind |
| --- | --- |
| `line` | `series` |
| `bar` | `series` or `categories` |
| `pie`, `doughnut`, `radar`, `polarArea` | `categories` |
| `scatter`, `bubble` | `spatial`, with linear scales; see the spatial contract below |

The following summary admission rules describe `series` and `categories`. A series descriptor supplies `revision`, series IDs/labels, whole-source `counts`
(`sourceCount`, `validCount`, `invalidCount`), full `xDomain`/`yDomain`, ordered `samples`, and an
exact `getPoint(ref, { signal })` reader. Samples carry `x`, `y`, original `sourceIndex` and
`breakBefore`; domains may be `null` for an all-invalid series. A category descriptor supplies
`revision`, whole-source `counts`, category IDs/labels, `categoryCounts`, aligned numeric series
values, and `aggregation: 'count' | 'sum' | 'mean' | 'host-defined'`. Category counts must conserve
the full valid observation count. Rendering and export do not enumerate or read the original
source. The generated accessible table and localized summary disclose that displayed values are
a summary and report whole-source valid/invalid counts. Series scales retain the supplied whole
domains; endpoint trend remains based on the original overview after an interior point reveal.

Admission copies the bounded summary and validates own data fields, unique IDs, safe counts,
finite domains/coordinates, sample order and gap flags. Sparse or accessor-backed descriptor
arrays are invalid; their accessors are not invoked. Each series/category collection admits at
most 1,000 entries before aggregate limits apply. IDs are limited to 256 UTF-16 units, labels to
1,024, and their combined metadata to 65,536. Malformed, incompatible or oversized summaries show
a localized visible error rather than falling back to legacy input or silently resampling.

`maxRecords` (normalized to 2–1,000) is a global peer-entry capacity across all series, not a
per-series sample target. Every line-gap separator consumes an entry. Series input requires
`maxRecords >= 5` and reserves two additional entries for an isolating separator and one exact
point: four overview points without gaps need at least six entries. Semantic samples including
the selected overlay stay within 9,000; rectangular generated-table data cells stay within 1,000,
including the overlay reservation across every series. Category values also share the global
peer-entry and rectangular-cell limits. An admitted descriptor reaches the plot and table without
a second sampling stage; line gaps stay disconnected.

The host owns the descriptor and its readers. After changing a host-authored descriptor or its
revision, assign `preparedData` again (the same identity is accepted) or call the chart's unnamed
`requestUpdate()`. The chart revalidates and captures a fresh bounded snapshot; unrelated
presentation changes reuse it. Setting `preparedData = null` cancels source work and restores the
current legacy inputs. Source replacement, explicit refresh, disconnect and adoption invalidate
pending readers; late replies cannot replace the current view. The chart retains one bounded
overview and one displayed refinement/overlay, while reader closures may retain host-owned source
data. These bounds do not release data retained by the host.

**Complete spatial scatter/bubble source:** supply `preparedData: LyraSpatialChartSource` to
`lr-chart`, `lr-scatter-chart` or `lr-bubble-chart` with an effective scatter/bubble type and
`scaleType: 'linear'` (the default). Other effective types, logarithmic scales and
`lr-lite-chart` reject this kind visibly; invalid spatial input never restores raw data silently.
`labels`, raw `datasets` and `config.data` are inactive. Effective `config.type` still has its
established precedence over writable `type`. Clearing `preparedData` restores the current raw
route. Existing series/category preparation and histogram distribution contracts are separate.

```ts
import type { LyraChartPreparedData } from
  "@aceshooting/lyra-ui/components/charts/chart/chart.class.js";
import type {
  LyraSpatialChartSource, LyraSpatialChartSeries, LyraSpatialChartPoint,
  LyraSpatialBounds, LyraSpatialBin, LyraChartSpatialPointSelectDetail,
  LyraSpatialBinSelectDetail,
} from "@aceshooting/lyra-ui/utilities/data-spatial.js";
```

`LyraSpatialChartSource` extends `LyraSpatialPointSource<LyraSpatialChartPoint>` with
`kind: 'spatial'`, readonly `series`, and optional `radiusDomain`. It supplies immutable `revision`
(nonempty string at most 256 UTF-16 units or finite number), safe nonnegative global `count`, and
complete `bounds: { minX, maxX, minY, maxY } | null`; bounds are finite/ordered and null exactly for
an empty source. Methods/metadata and returned payload fields must be own data properties:
`query({ signal, bounds, maxPoints, maxBins })` returns `{ points, bins, matchedCount }`, and
`getPoint(id, { signal })` returns an exact original point or `null`. Both accept synchronous or
PromiseLike results. Indexing, aggregation and provider backing storage remain host-owned.

A `LyraSpatialChartPoint` is `{ id, sourceIndex, seriesId, x, y, radius?, label? }`. ID is globally
unique across series, nonblank and at most 256 UTF-16 units. Original `sourceIndex` is a safe
zero-based index below `count`; x/y are finite within global bounds. Required `seriesId` names one
of 1–1,000 declared `LyraSpatialChartSeries { id, label, color? }` records. Series IDs are unique,
nonblank and at most 256 units, labels at most 1,024, optional scalar colors at most 256, and all
series metadata together at most 65,536. Point labels are at most 1,024 units. Every declared
series gets a stable dataset/legend position, including empty series; no per-series population is
inferred from representatives. Source colors/labels govern these datasets; missing colors use the
existing series palette. Bounded duplicate/conflicting records reject, while global uniqueness
and complete-source consistency remain provider obligations.

A `LyraSpatialBin` is `{ bounds, count }` with positive safe count. All bin counts sum exactly to
`matchedCount <= source.count`, accounting for every matching observation across all series.
Representatives are point overlays of that same population and never increase the total. Bins
can leave spatial holes but cannot overlap interiors; normal-axis ownership is half-open with
inclusive final viewport edges. Representatives must belong to a bin and cannot outnumber its
population. Empty/collapsed global axes retain their exact semantics; no artificial domain extent
is added. The summary exposes global count/bounds, current viewport count/bounds and, for bubbles,
the complete radius domain. It distinguishes complete all-series density from bounded overlays.

Bubble sources require an own `radiusDomain`: finite nonnegative `{ min, max }` for a nonempty
source, exactly `null` for an empty source. Every bubble point requires finite nonnegative
`radius` within that complete domain; missing radius rejects instead of borrowing a raw-point
default. Scatter permits absent/null radius metadata and absent radius; a supplied radius requires
a valid containing domain. Scatter still paints ordinary markers. Semantic radius, including very
large finite values, remains unchanged in events/table/export; only bubble paint radius is bounded
to finite plot geometry. Density count controls its separate fill, never bubble radius.

`viewport: LyraSpatialBounds | null = null` (property only) uses global bounds when null. An explicit
viewport must lie within them with positive span on each noncollapsed global axis; collapsed axes
stay exactly collapsed. `selectedPointId: string = ''` (property only) controls one exact overlay,
independently of imperative reveal. For normalized `M = maxRecords` (default/maximum 1,000), spatial
mode requires `M >= 3`. Two exact slots fit inside M; the remaining `A = M - 2` permits
`ceil(A / 2)` bins and `A - ceil(A / 2)` representatives: default 499 + 499 + two exact slots.
Unused quotas are not borrowed. Exact selected/revealed points deduplicate against representatives
and each other. The source is never width-resampled after admission. Per-query metadata is at most
997,000 UTF-16 units; series metadata, current/pending responses, exact records and bounded intent
strings share the existing 2,000,000-unit envelope. Query and exact lookup each allow one physically
unsettled call plus only the latest desired intent; ignored abort holds its permit until settlement.
No full point array, per-cell occupancy map or all-ID index is retained.

Source geometry uses private normalized linear peer axes to handle extreme finite coordinates
without overflow; displayed ticks, formatters, semantic data, table and events retain original
units. A collapsed axis paints at its center with its actual coordinate as the tick. Source data,
axes, linear type and x/y orientation cannot be overridden by geometry-changing raw config.
`zoomable` updates the semantic viewport on each axis selected by `zoom-axis` and queries that viewport. The default x-only mode preserves y. `resetZoom()` sets viewport null. Programmatic viewport
supports both axes; no pan interface is added.

`hiddenDatasets`/legend toggles hide declared-series point overlays only. Complete all-series density
and its counts remain unchanged, and the summary/legend explains this distinction. Hidden or
outside-viewport exact records can stay retained without drawing. The bounded table/CSV include
admitted records from hidden series; spoken table text marks those point series hidden.
`revealSourcePoint(id: string): Promise<boolean>` directly resolves an exact original ID, minimally
pans an explicit viewport while preserving its representable size, then makes that point keyboard
current and focuses the canvas. Null viewport stays global. It does not select, change controlled
visibility or emit activation. Hidden-series, missing, invalid, disconnected, canceled, obsolete or
unrepresentable-pan targets resolve `false`. The existing `LyraSeriesPointRef` overload remains for
ordered-series data and returns false for spatial input.

**Events:** Canvas keyboard navigation visits visible points, then density bins, using arrows/Home/End and
RTL-aware horizontal movement; Enter/Space activates the current bounded item. Point hits win over
density underneath. Exact/representative point activation emits noncancelable immutable
`lr-spatial-point-select` with `LyraChartSpatialPointSelectDetail`, shaped as `{ revision, point }`, preserving
original ID/sourceIndex/series/x/y/radius/label. Only admitted
representatives additionally emit `lr-point-activate`/`lr-datum-activate` with declared-series index
and current plotted point offset. Exact-only overlays do not invent plotted-record events.
Bin activation emits noncancelable immutable `lr-spatial-bin-select` with
`LyraSpatialBinSelectDetail { revision, bounds, count }`; bins never synthesize point events. `selectedPointId` stays controlled and programmatic writes are silent.

The generated long-form table uses one data cell per distinct admitted point or bin, plus its row
header; bins + points + exact overlays stay within M and the existing 1,000-cell bound. Point text
includes original source position/coordinates/radius; bin text includes count and bounds. Existing
data-table disclosure, fallback and slot behavior apply. Spatial `exportData('csv')` synchronously
exports only this bounded admitted snapshot, with header
`kind,seriesId,seriesLabel,id,sourceIndex,label,x,y,radius,minX,maxX,minY,maxY,count`.
Point rows leave bin fields blank; bin rows leave point fields blank. Hidden-series records remain
included. Numeric precision stays unlocalized by default; existing export formatters receive
original values and source index/label metadata for points, and strings remain formula-safe. No provider reads or full raw-source CSV is
implied. PNG follows the current rendered plot.

Same-reference `preparedData` assignment or keyless `requestUpdate()` refreshes the immutable
source; named presentation changes reuse accepted results. Replacement, type/budget/viewport
changes and lifecycle cancellation revoke obsolete requests/actions/reveals. Disconnect/adoption
clear ownership and reconnect uses current input. Provider closures may retain their own storage.
Appending remains inactive while preparedData is supplied.

**Exported spatial declarations:**

Inherited fields are repeated below to show each complete effective contract.

`LyraSpatialBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}`

`LyraSpatialPoint {
  readonly id: string;
  readonly sourceIndex: number;
  readonly x: number;
  readonly y: number;
}`

`LyraSpatialBin {
  readonly bounds: LyraSpatialBounds;
  readonly count: number;
}`

`LyraSpatialQuery<T extends LyraSpatialPoint> {
  readonly points: readonly T[];
  readonly bins: readonly LyraSpatialBin[];
  readonly matchedCount: number;
}`

`LyraSpatialPointSource<T extends LyraSpatialPoint> {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly bounds: LyraSpatialBounds | null;
  query(request: LyraSourceRequest & {
    readonly bounds: LyraSpatialBounds;
    readonly maxPoints: number;
    readonly maxBins: number;
  }): LyraSourceValue<LyraSpatialQuery<T>>;
  getPoint(id: string, request: LyraSourceRequest): LyraSourceValue<T | null>;
}`

`LyraSpatialChartPoint extends LyraSpatialPoint {
  readonly seriesId: string;
  readonly radius?: number;
  readonly label?: string;
  readonly id: string;
  readonly sourceIndex: number;
  readonly x: number;
  readonly y: number;
}`

`LyraSpatialChartSource extends LyraSpatialPointSource<LyraSpatialChartPoint> {
  readonly kind: 'spatial';
  readonly series: readonly LyraSpatialChartSeries[];
  readonly radiusDomain?: LyraNumericDomain | null;
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly bounds: LyraSpatialBounds | null;
  query(request: LyraSourceRequest & {
    readonly bounds: LyraSpatialBounds;
    readonly maxPoints: number;
    readonly maxBins: number;
  }): LyraSourceValue<LyraSpatialQuery<LyraSpatialChartPoint>>;
  getPoint(id: string, request: LyraSourceRequest): LyraSourceValue<LyraSpatialChartPoint | null>;
}`

`LyraChartSpatialPointSelectDetail {
  readonly revision: LyraSourceRevision;
  readonly point: LyraSpatialChartPoint;
}`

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
Point datasets expand into `<series> x`, `<series> y`, and, when present, `<series> r` and
`<series> label` columns so radius and per-point labels are not flattened away. CSV keeps its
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

**CSS parts:** `base`, `plot` (the fixed-height canvas/overlay region), `canvas`,
`sync-crosshair` (decorative category line during an admitted synchronized interaction; the native
canvas tooltip has no CSS part), `legend` (the
wrapping DOM legend), `legend-item` (a dataset/category visibility button), `legend-item-hidden`
(added while the dataset/category is hidden), `legend-swatch`,
`reset-zoom-button`, `description`, `notices` (wrapper for nonfatal feature warnings and
bounded-alternative truncation notices), `data-table`, `data-table-button` (activates a value in the generated table),
`data-table-toggle` (the `dataTableToggle` disclosure button), `data-truncation` (the bounded-alternative
notice), `limit` (input-admission notice), `feature-warning` (a nonfatal missing optional-feature warning), `center` (the
chart-area-centered wrapper for the `center` slot), `error` (neutral visible message rendered in
place of `canvas` when the optional `chart.js` peer dependency fails to load; the failure transition
is announced through the shared document-level light-DOM assertive sink)

**Themeable custom properties:** `--lr-chart-height` (the public, consumer-owned plot-height hook;
it sizes the `plot` region and the host's minimum block size, while a visible table or wrapping
legend grows the host in normal flow. The `height` property writes only a private fallback, so this
public token wins across valid, invalid, and unset `height` updates. Set it on the host or an
ancestor, not a shadow-tree descendant, since custom properties only cascade downward);
`--lr-chart-grid-color` (default `var(--lr-color-border-subtle)`),
`--lr-chart-sync-crosshair-color` (default `var(--lr-color-text)`) and
`--lr-chart-sync-crosshair-width` (default `var(--lr-border-width-thin)`) style the synchronized
category line;
`--lr-chart-tick-color` (default `var(--lr-color-text-quiet)`), `--lr-chart-legend-color`
(default `var(--lr-color-text)`), `--lr-chart-tooltip-bg` (default `var(--lr-color-surface)`),
`--lr-chart-tooltip-color` (default `var(--lr-color-text)`) — each resolved fresh via
`getComputedStyle` on every draw (Chart.js renders to canvas, not the DOM, so it can't consume CSS
`var()` directly), driving the grid lines, tick labels **and axis titles** (`xLabel`/`yLabel`/
`y2Label` title text reuses `--lr-chart-tick-color` too — there's no separate title-color token),
legend text, and tooltip background/text respectively. The tooltip text color applies to the
title, body and footer, including text from `tooltipFooterFormatter`. On ordinary Chart.js
configurations, an explicit `config.options.plugins.tooltip.footerColor` value or scriptable
callback takes precedence for the footer. `--lr-chart-tick-font-size` (default
`var(--lr-font-size-xs)`, any CSS length unit) — the axis tick-label font size, same
`getComputedStyle` resolution and same token *name* as `lr-lite-chart`'s SVG equivalent, though not
the same default: `--lr-font-size-xs` is 12px at the standard root, matching Chart.js's own
built-in tick font size that every canvas chart rendered, while
`lr-lite-chart`'s SVG axis labels default to the smaller `--lr-font-size-2xs` (10px). Also sizes the radar/polarArea `r`-scale `pointLabels` (the spoke
labels) once set, but NOT by default: Chart.js's `RadialLinearScale` gives `pointLabels` its own
distinct built-in default (10px, not this token's 12px tick default), so leaving the token unset
keeps that separate default rather than adopting the tick size; setting the token brings both the
ticks and the point labels to the same size; plus
`--lr-chart-legend-item-hover-bg` / `--lr-chart-legend-item-active-bg`; the DOM legend layout
tokens `--lr-chart-legend-gap` (default `var(--lr-space-xs)`), `--lr-chart-legend-padding` (block
padding, default `var(--lr-space-xs)`), `--lr-chart-legend-font-size` (default `1em`),
`--lr-chart-legend-item-min-height` (default `var(--lr-icon-button-size)`; lowering it below the
shared hit-area floor trades pointer target size for density), `--lr-chart-legend-item-padding`
(default `var(--lr-space-2xs)`), `--lr-chart-legend-swatch-size` (default `var(--lr-space-s)`) and
`--lr-chart-legend-swatch-radius` (default `var(--lr-radius-xs)`), `--lr-chart-legend-justify`
(default `normal`, the legend row's `justify-content`) and `--lr-chart-legend-item-line-height`
(default `inherit`), shared by every chart rendering
this legend (`lr-chart`, its typed aliases such as `lr-doughnut-chart`, and `lr-box-plot`);
`lr-lite-chart` honors the same gap, padding, font-size, swatch-size, swatch-radius, justify
(default `center`) and item line-height names
with its own defaults (`var(--lr-space-s)` gap, `var(--lr-font-size-xs)` text, `var(--lr-size-0-7em)`
swatch); `--lr-chart-band-opacity` (default `0.2`) sets the fill alpha of `type: 'band'` series;
`--lr-chart-data-table-button-hover-bg` / `--lr-chart-data-table-button-active-bg`,
`--lr-chart-data-table-toggle-hover-bg` / `--lr-chart-data-table-toggle-active-bg` (the
`dataTableToggle` disclosure button), and
`--lr-chart-reset-zoom-button-hover-bg` / `--lr-chart-reset-zoom-button-active-bg` — independent
background hooks for each DOM control's hover and pressed states. Hover defaults to
`--lr-color-brand-quiet`; pressed defaults to its standard active color mix. Override one pair
without repainting the other controls;
`--lr-chart-legend-side-max` (default `var(--lr-size-15rem)`) caps the side-positioned legend track;
the responsive grid also limits it to one third of the chart allocation and stacks it below the
plot in narrow containers;
`--lr-chart-canvas-hover-outline-width` (default `var(--lr-border-width-thin)`) — the width of
`[part="canvas"]`'s own `:hover` outline. Unlike the tokens above, this one is a real CSS
declaration on a DOM element (the outline is painted by the stylesheet, not by Chart.js), so it is
consumed directly with no `getComputedStyle` bridging; it is an inline `var()` fallback at the point
of use, so it can be set on the element or any ancestor, and left unset the outline is exactly the
`--lr-border-width-thin` it always was. `--lr-chart-canvas-hover-outline-color` (default
`var(--lr-chart-grid-color, var(--lr-color-border))`) independently controls that outline's color;
it follows a set `--lr-chart-grid-color`, but left unset it stays on the control-grade
`--lr-color-border` rather than the grid lines' decorative `--lr-color-border-subtle` default.

`--lr-chart-pattern-step` (default `var(--lr-space-2xs)`) is the tile size of the texture painted on
`[part="legend-swatch"]` while `forced-colors: active` matches — the legend half of the non-colour
encoding described under "The categorical series ramp" above, and the reason repeated system colours
stay tellable apart in the DOM legend. It has no effect outside forced colors, where the swatch is a
plain colour chip. It scales the tile, not the mark inside it: the stripe/crosshatch line width
stays `--lr-border-width-thin` and the `dots` radius stays absolute, so a larger step spaces those
marks further apart rather than thickening them (the percentage-based `checker` variant is the one
that scales with the step). It does not touch the **canvas** pattern, whose 8×8 bitmap geometry is
part of the encoding algorithm and is not themeable. Unlike
the properties above it is declared by the shadow stylesheet on the swatch itself, not inherited
from the host, so setting it on `lr-chart` does nothing — override it through the part:

```css
lr-chart::part(legend-swatch) {
  --lr-chart-pattern-step: 0.5rem;
}
```

Plus shared `--lr-space-xs`.

The mirrored Chart styling hooks are also available on all nine tags. All canvas-bound values are
resolved to concrete colors/CSS-pixel numbers on every draw; `rem` uses the live root font size and
`em` uses the chart's own font size rather than a hard-coded conversion.

- `--border-color-1`, `--border-color-2`, `--border-color-3`, `--border-color-4`,
  `--border-color-5`, `--border-color-6` — first six dataset/slice stroke colors, each falling back
  to matching `--lr-color-chart-N`
- `--fill-color-1`, `--fill-color-2`, `--fill-color-3`, `--fill-color-4`, `--fill-color-5`,
  `--fill-color-6` — first six dataset/slice fill colors, with the same Lyra
  palette fallbacks. A directly authored fill is used as-is; an unoverridden line-area fallback
  retains Lyra's translucent area treatment
- `--border-radius` → `--lr-radius`; `--border-width` → `--lr-border-width-thin`
- `--grid-border-width` → `--lr-border-width-thin`; `--grid-color` →
  `--lr-chart-grid-color`
- `--line-border-width` → `--lr-border-width-medium`; `--point-radius` → `--lr-space-2xs`

**Optional peer deps:** `chart.js` (mandatory peer, lazy-imported on every `connectedCallback()`
regardless of options), `chartjs-plugin-zoom` (lazy-imported *additionally* only when `zoomable` is
— or later becomes — `true`; never fetched for a chart that keeps `zoomable` unset/false; both the
`^2.0.0` line, which pulls in `hammerjs`, and the dependency-free `^3.0.0` line are supported),
`chartjs-plugin-datalabels` only when `data-labels` or
`stack-totals` is enabled, and `chartjs-plugin-annotation` only when `annotations` contains a usable
entry. Each capability load is memoized once per page, registering only the tree-shaken
controller/element/scale subset actually used. A failed zoom, data-label, or annotation peer is not
a failed chart: the canvas, legend, and accessible alternative remain usable; the requested
enhancement is disabled and a localized static `feature-warning` is visibly rendered and
announced. In particular, unavailable data labels do not remove generated table totals.

```html
<lr-chart type="line" x-label="Day" y-label="kWh"></lr-chart>
<script>
  const c = document.querySelector('lr-chart');
  c.labels = ['Mon', 'Tue', 'Wed'];
  c.datasets = [{ label: 'Production', data: [12, 19, 7], color: '#2563eb' }];
</script>
```

**Known gotchas:**
- supported `type` values are normalized before reaching Chart.js; unknown runtime attribute or
  property values fall back to `bar`. Each typed `lr-*-chart` tag supplies its named chart type as
  a default while retaining the mirrored writable `type` surface.
- a built-in `ThemeWatcher` automatically rethemes an already-drawn chart when its canvas theme
  changes after `prefers-color-scheme` flips or an ancestor's
  `class`/`style`/`data-theme`/`data-color-scheme` attribute mutates (coalesced to one redraw, with
  unchanged theme inputs skipped). `refreshTheme()` stays public for out-of-band changes those
  signals can't observe.
- the focusable canvas is an interactive `application`, not a static image: Arrow keys move through
  finite data, Home/End jump to the endpoints, and Enter/Space activates the current datum. Its
  localized `aria-roledescription` identifies the application as a chart; the generated table is
  the non-canvas alternative.
- generated `scales` are keyed off the *effective* type (`config.type` ?? `type`, see
  `effectiveType()`) and are type-appropriate: no scale at all for `type="pie"`/`"doughnut"` (true of
  `<lr-chart type="pie">` directly, not just the `lr-pie-chart`/`lr-doughnut-chart` subclasses),
  and a single radial `r` scale (respecting `withoutZeroBaseline`) for `type="radar"`/`"polarArea"`
  (`lr-radar-chart`/`lr-polar-area-chart`), instead of always generating the cartesian `x`/`y`/
  `y2` block. `xLabel`/`yLabel`/`y2Label` are still silently inert for all four of those types (a
  radial scale and "no scale" both have nowhere to put an axis title) — reach a titled radial scale
  only via raw `config`.
- `annotations` loads and registers `chartjs-plugin-annotation` on first actual demand; consumers
  do not hand-register it or route ordinary reference lines/bands through raw `config`. A chart
  with no usable annotations never requests the peer. Raw `config` remains the escape hatch for
  plugin-specific annotation options outside the declarative surface.
  Declarative labels use a surface-colored glyph outline to stay readable over plot marks and bands
  without covering nearby data with a label background.
- while the `chart.js` peer is resolving, `render()` swaps in a `<lr-skeleton shape="rect">` for
  the canvas, and the **host element itself** (not the skeleton) carries `aria-busy="true"` — set/
  cleared in `updated()` off the private `loading` state (same lazy-load pattern as
  `lr-graph`/`lr-map`/`lr-flag`). Chart.js's own ~1000ms draw-in animation only ever fires on
  initial construction or a type change that rebuilds the `Chart` instance (every in-place data
  update already passes `'none'` to `Chart#update()` and never animates regardless); that
  construction-time animation is additionally skipped when `without-animation` is set or under
  `prefers-reduced-motion: reduce`.
  The raw `config` passthrough is deep-merged with `__proto__`/`constructor`/`prototype` keys skipped
  unconditionally, so a JSON-sourced `config` (e.g. parsed from an API response) can't reach up and
  pollute `Object.prototype` through the merge.
- lazy-redraw + change gating: with `IntersectionObserver` available, canvas construction waits
  for its first delivered visibility decision. Off-screen charts remain unconstructed until
  visible, and later off-screen property changes skip redraws until visibility returns. Without
  the observer, drawing starts when the peer and canvas are ready. An empty delivered callback
  retains the visible fallback. Peer loading and accessible DOM may settle while visibility is
  pending. Independently, `updated()` only reaches
  Chart.js when at least one of `type`, `labels`, `datasets`, `preparedData`, `viewport`, `selectedPointId`,
  `sampling`, `maxRecords`, `grid`, `axes`, `size`, `indexAxis`,
  `hiddenDatasets`, `datasetKeys`, `hiddenDatasetKeys`, `legendPosition`, `min`, `max`, `plugins`,
  `scaleType`, `annotations`, `syncGroup`, the internal resolved auto legend
  position, `valueFormatter`, `formatter`, `tooltipTitleFormatter`, `tooltipFooterFormatter`, `area`,
  `height`, `xLabel`, `yLabel`, `y2Label`, `withoutZeroBaseline`,
  `stacked`, `stackedAxes`, any `without*` control, `dataLabels`, `stackTotals`, `config`, the parsed
  slotted config, `zoomable`, `zoomAxis`, `zoomLimits`, `locale`, `strings`, or the internal loading state actually changed in
  that update (so an
  unrelated property/state update draws nothing; an unnamed `requestUpdate()` also refreshes
  prepared input when set). Resize callbacks
  ignore unchanged inline sizes and coalesce into one animation-frame task; a responsive legend
  position change and its reactive update share that same single redraw. `refreshTheme()`, resize,
  optional-plugin completion, and histogram data changes all use the same connected/visible gate.
  A theme refresh may still rerender the cheap DOM legend while off-screen so its computed swatches
  do not go stale, but it does not repaint the canvas there.
- Chart.js receives `effectiveLocale`; generated summary values use the same locale. Cartesian y/y2
  axes swap logical sides under RTL, and host `aria-label` is forwarded to the canvas and data-table
  caption.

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
unzoomed view. A user zoom or reset emits cancelable `lr-zoom` with
`LyraLiteChartZoomDetail { zoomed: boolean; range?: LyraChartCategoryRange }` (the same shape as
`lr-chart`'s category zoom) and then updates `xRange`, unless the listener calls
`preventDefault()` to apply the window itself. Events, `selectedIndices`, `categoryBands`,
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
`{ zoomed: false }`. Every pan or step goes through the cancelable `lr-zoom` like a drag.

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

Downsampled history with finer server data: keep the coarse series, and on `lr-zoom` fetch finer
points for the requested categories, splice them in and point `xRange` at them. The window is
index-based, so set it after replacing the data:

```js
chart.addEventListener('lr-zoom', async (event) => {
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
and `--lr-lite-chart-data-table-toggle-justify` for its grid alignment. Each falls back to the corresponding chart-family token.

`categoryAlignment?: LyraLiteChartCategoryAlignment` (attribute `category-alignment`) controls
categorical line placement. Set `band` to center each point in the same category lane as a bar,
or `edge` to place the first and last points on the plot edges. A single point is centered in both
modes. Unset, a line uses `band` when its `sync-group` is nonblank and `edge` otherwise. Bars
keep their band centers, and prepared ordered series use their numeric x coordinates. Points,
lines, ticks, hit targets, and crosshairs share the same coordinates. Give stacked chart panels
the same plot width and value-axis gutter for vertical alignment.

`syncGroup: string = ''` (attribute `sync-group`) opts into
[Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md#synchronized-categorical-charts). Its DOM `sync-crosshair` and
`sync-tooltip` parts use the shared crosshair and tooltip tokens described there.

The SVG renderer supports grouped or stacked bars, multi-series lines, pies and doughnuts
without a charting peer. Use `type="pie"` or `type="doughnut"` with one series. Each finite
positive value occupies its share of the series total clockwise from twelve o'clock.
The generated table includes the other categories and their finite source values, including
zero and negative numbers. When the record budget samples categories, omitted slices leave
their angular space empty. If the sampled endpoints and extrema would leave the plot empty,
the largest positive category replaces the final sampled row in both the plot and the table.
Multiple series keep the table available and show a localized
rendering message. A series with no positive values shows the localized empty state.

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
  `grid: 'both' | 'x' | 'y' | 'none' = 'y'` controls drawn grid lines on the visible axes.
  The x grid applies to categorical charts.

- `type: LyraLiteChartType = 'bar'` — `'bar' | 'line' | 'pie' | 'doughnut'`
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
  `LyraLiteChartSeries { readonly nullStyle?: LyraLiteChartNullStyle; readonly label: string; readonly data: readonly (number|null)[];
  readonly color?: string; readonly colors?: readonly string[] }`.
  For bars, `colors[index]` overrides `color` at the original category index. Omitted and invalid
  entries use the series color. For example, `{ label: 'Visits', data: [12, 18],
  color: 'teal', colors: ['coral'] }` draws the first bar coral and the second teal.
  Line strokes, line points and series legend swatches use the series color.
  `color` accepts a valid CSS `color`, while invalid values,
  declaration-breaking input, and `url()` paint servers fall back to the built-in palette. A
  runtime entry whose required `data` member is not an array is dropped while valid siblings
  continue to render.
- `seriesColors: readonly (readonly [seriesId: string, color: string])[] = []` (property only) —
  colors for `preparedData` series keyed by prepared series ID (a category summary's `seriesId`
  included). Each color is a CSS color, including `var()` and `color-mix()`, and paints the series'
  marks, legend swatch and any time band it is the lower bound of. The first pair for an ID wins;
  unlisted IDs and invalid colors keep the palette. Reassign a new array after changes.
- Series without an explicit color use `--lr-chart-color-1`..`--lr-chart-color-8` by dataset
  index; the ninth series reuses the first color, and so on. Give more than eight series a
  distinguishing color through `color` (raw `datasets`) or `seriesColors` (prepared data).
- `withLegend: boolean = false` (attribute `with-legend`) shows a named group of series buttons on Cartesian charts.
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
  [Formatted labels in right-to-left layouts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md#formatted-labels-in-right-to-left-layouts)).
- `formatter?: LyraChartFormatter` (attribute: false) — family-wide context-object formatter used
  by visual/tooltips, spoken text, legends, tables, and CSV export. It takes precedence over the
  older surface-specific hooks, which remain available as compatibility fallbacks.
  Every surface names this chart's single value scale as `axis: 'y'`, and the `visual` surface now
  carries the category `index` as well as the series, so one formatter written against
  `lr-chart`'s dual-axis context serves both components unchanged.
- `tableCellFormatter?: LyraLiteChartTableCellFormatter` (attribute: false) — formats each finite
  numeric cell in the built-in multi-series accessible table. The callback receives `(value,
  context)`, where `context` is `{ kind: 'value' | 'total'; datasetIndex: number | null; index:
  number; label: string; seriesLabel: string | null }`; total cells have `datasetIndex` and
  `seriesLabel` set to `null`. Unset cells retain locale-aware `Intl.NumberFormat` output.
- `tableTotals: boolean = false` (attribute `table-totals`) — adds a localized total column to the
  multi-series accessible table when `type="bar"` and `stacked` are both active. Ignored for
  grouped bars, line charts, and the single-series `data-list`.
- `withDataTable: boolean = false` (attribute `with-data-table`) — makes the generated accessible
  table visible rather than screen-reader-only. Same meaning as `lr-chart`'s property of the same
  name.
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`) — renders a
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
  `--lr-chart-data-table-toggle-hover-bg`/`-active-bg` and then to `var(--lr-color-brand-quiet)` and
  that colour mixed by `--lr-color-mix-active`. The button sits in its own row directly above the
  table.
- `layout: 'fit' | 'scroll' = 'fit'` (reflected) — `'fit'` (default) is the original squeeze-the-
  whole-plot-to-host-width behavior, unchanged. `'scroll'` gives bars a fixed `barWidth` instead: plot
  content width becomes `categoryCount * barWidth` (can exceed the host's measured width), and
  `[part='base']` becomes horizontally `overflow-x: auto` so the user scrolls to see every bar at a
  legible fixed width instead of them compressing as category count grows. The plot content width
  is capped at 1,000,000px, so hostile category counts or widths cannot produce
  unbounded geometry. Bar type only.
- `barWidth: number = 32` (attribute `bar-width`, px) — each bar's fixed width in `layout="scroll"`
  mode; ignored in the default `'fit'` mode. An excessive value is reduced as needed by the
  1,000,000px scroll-content ceiling.
- `barSlotWidth?: number` (attribute `bar-slot-width`, px, bar type only) — a fixed per-category slot
  width (category pitch) for the default `layout="fit"`, replacing the derived
  `plotW / labels.length` slot. Bar group width follows from that slot and `barGapRatio` as usual,
  default x-origins stay `plotX + index * barSlotWidth`, and `barX` still overrides each origin — so
  bars can share an external column pitch (e.g. a sibling `<lr-heatmap>`'s cell pitch) without
  `layout="scroll"`. The plot never overflows or scrolls: the SVG keeps the measured host width,
  gridlines span the whole plot, and a pitch too wide for the host is clipped at the chart's edge.
  Under `dir="rtl"` category order stays physical left-to-right exactly like the derived slot (the
  plot starts after the small right-hand pad because the value axis sits on the right), with no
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
  a tick never blanks the same category where a reader or a spreadsheet needs it. Complements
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
- `scaleType` (attribute `scale-type`) is an alias for `scale`.
- `scale: 'linear' | 'sqrt' | 'logarithmic' = 'linear'` — `'sqrt'` (**bar type only**) maps a bar's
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
  value-axis tick labels; x-axis category labels remain.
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
`datasetIndex`, `index`, `label`, and `value`. `lr-point-activate` is emitted for the same pointer
or Enter/Space activation with the `lr-chart`-compatible detail. When
different series' expanded line-point targets overlap, pointer activation selects the closest
rendered point in two-dimensional screen space; an exact distance tie retains the point whose
target received the click.
- `lr-category-activate` reports a categorical bar activation in category mode. Its
  `LyraLiteChartCategoryActivateDetail` contains the data index and original label.
- `lr-zoom` (`detail: LyraLiteChartZoomDetail`, see above) — a user zoom or reset
  proposes a new x window while `zoomable` is set; `range: { startIndex, endIndex }` holds inclusive
  original category indexes while zoomed. Cancelable: `preventDefault()` keeps `xRange` unchanged so
  a controlling host can apply the window itself.
- `lr-legend-visibility-change-request` proposes a user toggle. Its
  `LyraChartLegendVisibilityChangeDetail` contains `datasetIndex`, the proposed `visible` boolean,
  and the complete sorted `hiddenDatasets` snapshot. Cancel the request to retain the existing visibility.
- `lr-legend-visibility-change` publishes the committed snapshot after an accepted toggle updates
  `hiddenDatasets`. Programmatic assignments are silent.

**Methods:** `appendData(label, values, maxPoints?)` appends a category and per-series values; `resetZoom()` restores the full x range; `revealSourcePoint(ref)` locates and activates a prepared source observation; `exportData('csv' | 'svg' | 'png', options?)` returns a spreadsheet-safe CSV snapshot, the current SVG
markup, or a PNG data URL of the rendered plot. With `preparedData = null`, CSV rows cover the canonical record count — the maximum of `labels.length` and every
`dataset.data.length` — and use empty cells for missing labels/values, so a longer or ragged series
is never truncated or shifted. The method does not download a file; pair it with
`lr-export-button` for download UX. Prepared exports synchronously serialize the current bounded
summary/refinement and start no source reads. Ordered-series CSV keeps the label-plus-series
column schema: each observation gets a row labelled with its original index and localized x/y
coordinates, a value in its own series column, and empty cells for other series. `skipZero` may
hide a zero bar but does not omit that admitted value from CSV. SVG exports the current rendered
view. Complete raw-source export remains host-owned.

`exportData('svg')` returns the raw rendered markup: it references theme tokens such as
`var(--lr-chart-color-1, …)` and relies on the component stylesheet, so outside the component the
marks paint black and the grid lines disappear. `exportStandaloneSvg()` returns a standalone SVG
document for files and other viewers (`''` before the plot renders or without `XMLSerializer`): each
element carries its live computed fill, stroke, opacity, stroke width and dashes, font family, size,
weight and text anchor as concrete presentation attributes (colors as sRGB, an alpha folded into
`fill-opacity`/`stroke-opacity`), `style` attributes are dropped, and the root gets `xmlns`, its
rendered `width`/`height` and a `viewBox`. The live plot is not modified. Web fonts are named, not
embedded. `lr-data-view` saves this form from its SVG download.

`exportData('png')` synchronously rasterizes the rendered plot at its CSS size times
`devicePixelRatio` with a transparent background, like the canvas charts' current-canvas PNG. It
returns `''` while an update is pending, before the plot has a layout box, or when the canvas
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
plot's own clipped edge; every other tick still centers. Because SVG's `start`/`end` anchors already
mirror with the inherited `direction: rtl`, and the plot's own boundary swaps sides with it too, this
anchoring keeps working correctly under RTL without inverting which rendered category gets which
keyword. Built-in mark summaries are complete localized templates and format values with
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

**CSS parts:** `base`, `loading` (the visible loading placeholder while `loading` is set), `description` (accessible summary and visible prepared loading/error text), `error` (the same prepared-data failure text, which carries both `description` and `error`), `overview` (the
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
the series label, rendered only when `legendText` is set), `live-region` (the current mark
announcement for keyboard users), `data-list` (a visually hidden sampled list of plotted data
points — single-series legacy/category input or any prepared ordered series), `data-table` (the generated/slotted alternative container),
`data-table-toggle` (the `dataTableToggle` disclosure button), `table`
(the generated semantic category×series table for multi-series legacy/category input), and
`data-truncation` (the visible/announced sampling notice), `limit` (the input-admission notice),
`reset-zoom-button` (restores the full x range while zoomed), `zoom-selection` (the decorative band
over a zoom selection in progress), and `zoom-range` (the sentence stating the zoomed window).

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
`--lr-chart-legend-gap` (default `var(--lr-space-s)`), `--lr-chart-legend-padding` (default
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
`refreshTheme()` method needed (there's nothing to go stale). `--lr-chart-pattern-step`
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
`dataTableToggle`, `zoomable` and `syncGroup`; `maxRecords` keeps its name but is capped at 1,000
there. These do not: `preparedData` summaries, `seriesColors` (use each dataset's `color`),
`timeComparison`, `timeAxis`/`timeZone`, `nullStyle`, `withLegend` (`lr-chart` shows its legend
unless `without-legend`), `scale` (`scaleType` there), `layout`, `categoryBands`,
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
or part in the generated chart name, while its values stay in the accessible data list. Without a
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

## Typed subclasses: `lr-line-chart`, `lr-bar-chart`, `lr-pie-chart`, `lr-doughnut-chart`, `lr-radar-chart`, `lr-polar-area-chart`, `lr-bubble-chart`, `lr-scatter-chart`

The inherited `sampling` attribute accepts `auto` (default) or `none`. For category line and bar plots, `none` admits up to 10,000 category × series positions before the regular budget applies. Other plot types keep their own admission rules.

Each is `LyraChart` with a named default `type` — respectively `line`, `bar`, `pie`, `doughnut`,
`radar`, `polarArea`, `bubble`, `scatter`. In parity with the mirrored tags, `type` remains writable
and accepts the full `LyraChartType` vocabulary; the tag name is a convenient default, not a lock.

`lr-radar-chart` and `lr-polar-area-chart` hide the radial scale's tick labels by default, like the
mirrored tags; the data table and tooltips still carry the values. Show them with
`config = { options: { scales: { r: { ticks: { display: true } } } } }`. `<lr-chart type="radar">` keeps
its tick labels.

`syncGroup: string = ''` (attribute `sync-group`) is inherited. The default vertical categorical
`lr-line-chart` and `lr-bar-chart` configurations can participate in
[Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md#synchronized-categorical-charts). The other six default chart
types leave it inert; changing `type` or raw `config` to an admitted vertical categorical bar/line
configuration enables participation regardless of the tag. Horizontal or continuous-x
configurations remain outside synchronization.

`preparedData: LyraChartPreparedData | null = null` is inherited as a property-only input. Its
compatibility follows the effective writable type: ordered series for `line`/`bar`, categories for
`bar`/`pie`/`doughnut`/`radar`/`polarArea`, and `LyraSpatialChartSource` (`kind: 'spatial'`)
for `scatter`/`bubble` with linear scales. Changing `type`
can therefore make a previously admitted descriptor incompatible; it does not convert the
descriptor. Whole-source counts/domains, aggregate gap/overlay/table admission, explicit exact
point reveal, bounded displayed CSV export and refresh/unset behavior follow the core contract.
Zoom on prepared series and category descriptors uses their bounded summaries. Spatial zoom updates and queries its explicit viewport.
The spatial contract includes complete all-series density, bounded representatives plus independent
selected/revealed exact overlays, semantic radius/original coordinates, and the spatial event/table/CSV
routes described above. Scatter/bubble typed class entries re-export spatial source/point/series,
viewport and immutable spatial event-detail types; import them from their granular class routes.

Everything else is inherited verbatim from `lr-chart`; each name below has the same type, default,
and behavior there. **See `llms/components/lr-chart.md` for the details, code example, and gotchas
of every entry in these lists.**

**Properties:** `description`, `grid`, `axes`, `size`, `indexAxis` (`index-axis`), `label`, `hiddenDatasets`, `datasetKeys`, `hiddenDatasetKeys`, `legendPosition`
(`legend-position`), `hiddenDatums`, `datumKeys`, `hiddenDatumKeys`, `legendMode` (`legend-mode`), `legendDisplay` (`legend-display`),
`max`, `min`, `plugins`, `scaleType` (`scale-type`), `annotations`,
`stacked`, `stackedAxes`, `withoutAnimation` (`without-animation`),
`withoutLegend` (`without-legend`), `withoutTooltip` (`without-tooltip`), `xLabel` (`x-label`),
`yLabel` (`y-label`), plus additive `labels`, `datasets`, `valueFormatter`, `formatter`,
`tooltipTitleFormatter`, `tooltipFooterFormatter`, `area`, `zoomable`, `zoomAxis` (`zoom-axis`),
`zoomLimits`, `preparedData`,
`viewport` (property only, default null), `selectedPointId` (property only, default ''),
`height`, `y2Label` (`y2-label`), `withoutZeroBaseline` (`without-zero-baseline`), `dataLabels`
(`data-labels`), `stackTotals` (`stack-totals`), `config`, `withDataTable`
(`with-data-table`), `dataTableToggle` (`data-table-toggle`), `maxRecords` (`max-records`, default
`1000`, range 2–1,000), `chartArea` (readonly), and `chart`.
`type` differs only in its initial value.

**Methods:** `appendData(label, values, maxPoints?)`, `exportData('csv' | 'png', options?)`, `snapshotPng(options?)`, `seriesPalette()`, `renderChart()`, `resetZoom()`,
`refreshTheme()`, `revealSourcePoint(ref: LyraSeriesPointRef): Promise<boolean>` and
`revealSourcePoint(id: string): Promise<boolean>` (spatial only).

**Events:** `lr-zoom` (`detail: { zoomed: boolean, range? }`), `lr-datum-activate`, `lr-point-activate` (`detail: { datasetIndex,
index, label, value }`), `lr-legend-visibility-change-request` (cancelable), and
`lr-legend-visibility-change` (commit; both legend events carry `datasetIndex`, `visible`, the
complete `hiddenDatasets` snapshot, and optional `datasetKey`/`hiddenDatasetKeys`).
Prepared activation additionally emits `lr-source-point-select` or `lr-source-category-select`
with the core chart's immutable original-reference details. Spatial activation uses
`lr-spatial-point-select`/`lr-spatial-bin-select` with the exact core source semantics;
existing activation events retain
plotted indices. The typed component entries re-export `LyraChartPreparedData`,
`LyraChartSourcePointSelectDetail`, `LyraChartSourceCategorySelectDetail`, `LyraPreparedSeriesData`,
`LyraPreparedCategoryData` and `LyraSeriesPointRef`.
Radial category legends additionally emit `lr-datum-visibility-change-request` (cancelable) and
`lr-datum-visibility-change`, carrying `index`, `visible`, the frozen `hiddenDatums` snapshot,
and optional `datumKey`/`hiddenDatumKeys`.


**Slots:** default JSON configuration script, `data-table`, `center`.

**CSS parts:** `base`, `plot`, `canvas`, `legend`, `legend-item`, `legend-item-hidden`, `legend-swatch`,
`sync-crosshair` (inherited decorative category line, rendered only for an admitted synchronized
configuration; the native canvas tooltip has no CSS part),
`reset-zoom-button`, `description`, `notices`, `data-table`, `data-table-button`, `data-table-toggle`, `data-truncation`, `limit`, `feature-warning`, `center`, `error` (neutral visible message
rendered in place of `canvas` when the optional `chart.js` peer dependency fails to load; the
failure transition is announced through the shared document-level light-DOM assertive sink — see
`llms/components/lr-chart.md`). `lr-scatter-chart` alone adds its color bar parts `color-legend`,
`color-legend-label`, `color-legend-bar`, `color-legend-step`, `color-legend-ticks` and
`color-legend-tick`, rendered only while `color-scale` is set and a finite domain exists (from a point
`colorValue` or explicit `color-min`/`color-max`; see "`lr-scatter-chart` color scale and point emphasis" below).

**Themeable custom properties:** `--lr-chart-height`, `--lr-chart-grid-color`,
`--lr-chart-sync-crosshair-color`, `--lr-chart-sync-crosshair-width`,
`--lr-chart-tick-color`, `--lr-chart-tick-font-size`, `--lr-chart-legend-color`, `--lr-chart-tooltip-bg`,
`--lr-chart-tooltip-color`, `--lr-chart-legend-item-hover-bg`,
`--lr-chart-legend-item-active-bg`, `--lr-chart-data-table-button-hover-bg`,
`--lr-chart-data-table-button-active-bg`, `--lr-chart-data-table-toggle-bg`, `--lr-chart-data-table-toggle-border-color`,
`--lr-chart-data-table-toggle-color`, `--lr-chart-data-table-toggle-inline-size`,
`--lr-chart-data-table-toggle-justify`, `--lr-chart-data-table-toggle-hover-bg`,
`--lr-chart-data-table-toggle-active-bg`, `--lr-chart-reset-zoom-button-hover-bg`,
`--lr-chart-reset-zoom-button-active-bg`, `--lr-chart-canvas-hover-outline-width`, and
`--lr-chart-canvas-hover-outline-color`, `--lr-chart-pattern-step`, `--lr-chart-band-opacity`, the legend layout tokens `--lr-chart-legend-gap`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`, `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`, `--lr-chart-legend-swatch-size`, `--lr-chart-legend-swatch-radius`, plus `--lr-chart-legend-side-max` — all inherited from `LyraChart`, identical in meaning and default (see
`lr-chart` above); each of the eight variants below reads the same set, so one rule retunes them
together. The mirrored hooks are `--border-color-1`,
`--border-color-2`, `--border-color-3`, `--border-color-4`, `--border-color-5`,
`--border-color-6`, `--fill-color-1`, `--fill-color-2`, `--fill-color-3`, `--fill-color-4`,
`--fill-color-5`, `--fill-color-6`, `--border-radius`, `--border-width`, `--grid-border-width`,
`--grid-color`, `--line-border-width`, and `--point-radius`, also identical to the core chart.

**Optional peer deps:** same as `lr-chart` — `chart.js`, plus `chartjs-plugin-zoom` only once
`zoomable` is set, `chartjs-plugin-datalabels` only once `data-labels`/`stack-totals` is set, and
`chartjs-plugin-annotation` only once `annotations` contains a usable entry.

```html
<lr-bar-chart></lr-bar-chart>
<lr-pie-chart></lr-pie-chart>
<script>
  document.querySelector('lr-bar-chart').labels = ['A', 'B'];
  document.querySelector('lr-bar-chart').datasets = [{ label: 'Count', data: [4, 9] }];

  document.querySelector('lr-pie-chart').labels = ['A', 'B', 'C'];
  document.querySelector('lr-pie-chart').datasets = [{ label: 'Share', data: [30, 45, 25], color: ['#2563eb', '#16a34a', '#dc2626'] }];
</script>
```

**Known gotchas (in addition to the core `lr-chart` list in `llms/components/lr-chart.md`):**
- Changing `type` after construction may rebuild the underlying Chart.js instance; any active zoom
  state is reset and announced before the new type renders.
- `lr-bubble-chart` consumes the exported `LyraChartPoint` shape directly. Set `x`/`y`, optional `r`
  for bubble radius, and optional `label` for the point-level accessible/event/export label; no
  runtime cast is needed.

Further custom properties:

- `--lr-chart-legend-item-line-height` (default `inherit`): Line height of each legend item.
- `--lr-chart-legend-justify` (default `normal`): `justify-content` of the legend row, for example `center` or `flex-end`.

### `lr-scatter-chart` color scale and point emphasis

`lr-scatter-chart` adds an opt-in continuous color encoding for a third numeric variable and
persistent emphasis rings. Nothing changes until you set them.

Give each point a finite `colorValue` (`LyraChartPoint.colorValue`), then set:

- `colorScale: 'none' | 'sequential' | 'diverging' = 'none'` (`color-scale`). `sequential` samples
  `--lr-color-chart-sequential-1..3` and `diverging` samples `--lr-color-chart-diverging-1..3`, read
  live from the chart's scope. A theme change or `refreshTheme()` repaints them. Unknown values
  act as `none`.
- `colorMin: number | null = null` (`color-min`) and `colorMax: number | null = null` (`color-max`):
  the explicit domain. An unset side uses the smallest or largest `colorValue`. Values outside the
  domain are clamped.
- `colorMidpoint: number | null = null` (`color-midpoint`): the diverging neutral value, clamped
  into the domain. When unset, the domain centre is used. The midpoint always paints the middle
  stop.
- `colorSteps: number = 0` (`color-steps`): quantises the ramp into 2–32 equal classes. `0` keeps
  it continuous.
- `colorLabel: string | undefined` (`color-label`): names the variable. Omitted uses the localized
  `scatterColorScale` string ("Color scale"); an explicit `""` shows point colour values without a
  name, and the color bar keeps the localized accessible name.

The scale paints only scatter or bubble datasets built from `datasets` points. A point without a
`colorValue` keeps its series color. In forced-colors mode, the canvas keeps its forced-colors
encoding. Prepared and spatial sources are not colored.

Below the plot, at the top of the `notices` part, the chart renders a color bar: part
`color-legend`, exposed as one `role="img"` named by the localized `scatterColorScaleRange`
("{label}: {min} to {max}"). It contains the visible `color-legend-label`, the ramp
`color-legend-bar`, one `color-legend-step` per quantised class, and the minimum and maximum
`color-legend-tick` texts in `color-legend-ticks`. The bar mirrors under `dir="rtl"`, so the low
end stays at the inline start. `without-legend` hides only the series legend; hide the color bar
with `::part(color-legend) { display: none }`.

The color value also reaches the tooltip (an extra line), the data table, the keyboard
announcement (`{label}: {value}` after the coordinates) and CSV export (a `<series> color` column,
added only when a point carries `colorValue`). Every surface formats it through `formatter` with
`statistic: 'color'` and the surface's own `surface` value. Without a formatter, it uses the
`effectiveLocale` number format.

`selectedPoints: readonly (string | number)[] = []` and `pinnedPoints: readonly (string | number)[] = []`
(property only) match `LyraChartPoint.id` exactly. The chart draws a solid ring around selected
points and a dashed ring around pinned points. A point in both lists gets both rings, with the
pinned ring outside. The data table and keyboard announcement append the localized
`scatterPointSelected` / `scatterPointPinned` states. Points without an `id` cannot be ringed.

Ring tokens: `--lr-scatter-chart-selected-ring-color` (default `var(--lr-color-text)`),
`--lr-scatter-chart-selected-ring-width` (default `var(--lr-border-width-medium)`),
`--lr-scatter-chart-pinned-ring-color` (default `var(--lr-color-brand)`),
`--lr-scatter-chart-pinned-ring-width` (default `var(--lr-border-width-medium)`) and
`--lr-scatter-chart-ring-offset` (default `var(--lr-size-0-125rem)`). Under forced colors, the
ring defaults become `CanvasText` and `Highlight`. Bar size: `--lr-scatter-chart-color-legend-inline-size`
(default `var(--lr-size-12rem)`) and `--lr-scatter-chart-color-legend-block-size`
(default `var(--lr-size-0-5rem)`).

```js
import '@aceshooting/lyra-ui/components/lr-scatter-chart.js';

const chart = document.querySelector('lr-scatter-chart');
chart.colorScale = 'sequential';
chart.colorLabel = 'Cost';
chart.datasets = [{ label: 'Candidates', points: [
  { id: 'a', x: 1, y: 9, colorValue: 120 },
  { id: 'b', x: 4, y: 5, colorValue: 340 },
] }];
chart.selectedPoints = ['a'];
chart.pinnedPoints = ['b'];
```

---

## `lr-histogram`

The inherited `sampling` attribute controls plot admission for the effective category bar chart. Set it to `none` for unsampled marks within the 10,000-position ceiling. The generated table keeps its independent row budget.

Bins numeric values or categorized samples and renders the counts as a bar chart (extends `LyraChart`,
`type` fixed to `'bar'`).

**Properties:**
- `renderer: LyraHistogramRenderer = 'chartjs'` selects the existing Chart.js canvas or the
  peer-free `builtin` SVG renderer. Set `renderer="builtin"` before connecting to skip the
  Chart.js download. Both backends use the same bin membership, including the final upper edge.
  The SVG renderer honors the histogram’s legend position, including logical sides and the
  responsive `auto` setting. It supplies axes, axis labels, an accessible table, and pointer and
  keyboard activation through `lr-lite-chart`. The two backends share `syncGroup`,
  `withoutTooltip`, and the numeric tick, tooltip and table surfaces of `valueFormatter`.
  Both honor `annotations`, `axes`, and `grid`. On the SVG backend, x-axis annotation positions
  are zero-based bin indexes. The SVG renderer always uses vertical bars. Use
  `renderer="chartjs"` for horizontal bars, custom scale bounds, raw tooltip formatters,
  Chart.js plugins or raw canvas configuration.
  Browser registration loads the SVG renderer on first use. Import
  `@aceshooting/lyra-ui/components/lr-lite-chart.js` directly to preload it or render a
  standalone lite chart. On Node, the standard `@aceshooting/lyra-ui/components/lr-histogram.js`
  entry includes the SVG renderer for server rendering.
- `roundedBars: boolean = false` (attribute `rounded-bars`) rounds the top corners of builtin SVG bars.
  Chart.js uses its configured bar radius, including the chart’s `--border-radius` override.
- `samples: readonly LyraHistogramSample[] | null = null` takes categorized observations.
  `LyraHistogramSample { readonly value: number; readonly category: string }`.
  A supplied array takes priority over `values`; `distribution` takes priority over both.
  Finite values with a string category contribute to one colored stack per category, in order of
  first appearance. The newest 10,000 samples are retained. Inputs exceeding 64 categories or
  40,000 category-by-bin cells show an unavailable state. Reassign a new array to update.
- `binEdges: readonly number[] | null = null` fixes the intervals for raw values and categorized
  samples across filter changes. Supply 2–1,001 strictly increasing finite boundaries. For
  example, `[0, 20, 60, 100]` gives [0, 20), [20, 60), and [60, 100]. Values outside the
  domain are excluded and empty intervals keep their positions. Invalid boundaries show the
  unavailable state. Clear the property to restore automatic equal-width bins.
- `binLabelFormatter?: LyraHistogramBinLabelFormatter` is a property-only callback
  `(lower, upper, upperInclusive, index) => string` for the category labels of automatic, fixed and
  prepared histogram bins. The callback receives exact numeric bounds and the zero-based bin
  index. The lower edge is inclusive and only the final bin includes its upper edge. For example, return `[0, 20)` for the first
  bin and `[20, 60]` for the last. Both renderers use the labels in the plot and data table.
  An unset callback, a thrown error, a non-string result or a label over 1,024 UTF-16 code units
  uses the locale's usual range label. A prepared distribution uses default labels for all bins if
  its combined label and identifier metadata would exceed 65,536 UTF-16 code units.
- `categoryColors: readonly (readonly [category: string, color: string])[] = []` maps exact
  sample category names to CSS colors. For example, `[['Morning', 'steelblue'], ['Afternoon', 'darkorange']]`
  keeps those colors when filtering or reordering samples. With a valid partial map, other
  categories receive stable palette colors. An empty map keeps the default series palette order.
  With a valid mapping, interactive legend choices follow category names when samples reorder
  or a category disappears and returns. Up to 10,000 hidden category names are retained.
  `hiddenDatasets` still reports indexes in the current view. A caller assignment replaces
  this remembered preference and controls visibility by index until the next legend interaction.
  Categories appear in the order of their first in-range sample.
- `withoutLimitSummary: boolean = false` (attribute `without-limit-summary`, reflected) visually
  hides the `limit` notice: the distribution summary or the retained-samples notice. The Chart.js
  renderer removes it because its description keeps the summary. The builtin renderer keeps the
  notice for assistive technology only. Announcements are unchanged.
- `zones: readonly LyraHistogramZone[] = []` colors ungrouped bars by their numeric lower edges.
  `LyraHistogramZone { readonly from: number; readonly color: string }`.
  The highest finite threshold at or below the lower edge supplies the color. Earlier bins use
  the default series color. Category stacks use their category colors.
- `lr-datum-activate` includes `binRange: readonly [number, number]` and
  `upperInclusive: boolean` alongside `kind`, `datasetIndex`, `index`, `label`, and `value`.
  For a sample `x` and endpoints `[lo, hi]`, filter with
  `x >= lo && (upperInclusive ? x <= hi : x < hi)`. With automatic boundaries, constant input produces one
  inclusive bin with equal endpoints.
- `bins: number = 10` — finite values are floored and clamped to 0–1,000 before allocation;
  non-finite values produce no buckets
- `values: readonly number[] = []` (attribute: false)
- `seriesLabel: string | undefined` (attribute `series-label`) — dataset label used for the
  legend/tooltip/table; omitted uses the localized "Frequency", and an explicit `""` leaves the series
  unnamed. Inherited `label` keeps its
  chart-wide accessible-name meaning.
- `scaleType` (`scale-type`) chooses a linear or logarithmic frequency axis on either backend.
  `annotations` adds threshold and band markers on both backends.
- `syncGroup: string = ''` (attribute `sync-group`) — inherited exact category coordination for its
  vertical categorical bar configuration; see
  [Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md#synchronized-categorical-charts). Matches use the generated
  bucket range strings, so different bin boundaries do not match unless their labels are exactly
  equal. Horizontal or continuous-x raw configurations do not participate.
- `labels`/`datasets`/`type` are **derived, read-only** (installed as getter/setter pairs on the
  prototype; direct writes are silently ignored) — on the legacy raw route, `labels`/`datasets`
  are computed from `values`/`bins` (memoized per instance, keyed by reference equality on `values`
  plus the normalized `bins`). A supplied `distribution` takes precedence and supplies the exact
  bin categories/counts instead. `type` always reads back `'bar'` regardless of any assignment. This
  specialist owns its controller because a non-bar type would contradict the derived distribution.
- Other `LyraChart` properties are inherited. The Chart.js backend uses the full surface: `description`, `grid`, `axes`, `size`, `indexAxis`
  (`index-axis`), `hiddenDatasets`, `datasetKeys`, `hiddenDatasetKeys`, `hiddenDatums`, `legendPosition` (`legend-position`),
  `legendMode` (`legend-mode`), `legendDisplay` (`legend-display`), `max`, `min`, `plugins`,
  `withoutAnimation` (`without-animation`), `withoutLegend` (`without-legend`), `withoutTooltip`
  (`without-tooltip`), `valueFormatter`, `formatter`, `tooltipTitleFormatter`,
  `tooltipFooterFormatter`, `area`, `zoomable`, `zoomAxis` (`zoom-axis`), `zoomLimits`,
  `config`, `height`, `xLabel` (`x-label`),
  `yLabel` (`y-label`), `y2Label` (`y2-label`), `withoutZeroBaseline` (`without-zero-baseline`),
  `stacked`, `stackedAxes`, `dataLabels` (`data-labels`), `stackTotals` (`stack-totals`), `withDataTable`
  (`with-data-table`), `dataTableToggle` (`data-table-toggle`), `maxRecords` (`max-records`, default
  `1000`, range 2–1,000), `chartArea` (readonly).

**Methods:** `exportData('csv' | 'png', options?)`, `snapshotPng(options?)`, `seriesPalette()`, `resetZoom()`, `refreshTheme()`, and `renderChart()` are inherited.
With `renderer="builtin"`, `exportData('png')` and `snapshotPng()` rasterize the SVG plot under
`lr-lite-chart`'s PNG contract instead of rejecting. `appendSamples(values,
maxSamples?)` appends finite raw samples and keeps a rolling window of the newest `maxSamples`
(at most 10,000, also the default; an assigned `values` array longer than that keeps its newest
10,000 samples, with a localized `limit` notice). The bounded immutable window reuses existing
canonical samples without re-admission. Each completed batch copies each retained sample once into the
new window. When the evicted samples contain neither endpoint and new samples fall inside the existing range,
the histogram reuses its range labels and adjusts counts for just the added and removed samples.
Use `distribution` below to represent a larger whole-source distribution.
Appends inspect newest positions first and stop once the retained window is full. Invalid-heavy
batches yield after 10,000 inspected positions and may finish asynchronously. Concurrent appends
apply in call order; assigning `values` or disconnecting cancels unfinished batches. Pending input
arrays remain caller-owned and must stay unchanged until their batch is applied or canceled.
Unreadable positions are treated as invalid and do not block later queued appends.
`appendData()` remains a working compatibility adapter (no longer deprecated); prefer
`appendSamples()` for new code.

**Prepared whole-source distribution:**

- `distribution: LyraHistogramDistribution | null = null` (attribute: false) — exact bounded
  bins, normally from `prepareLyraHistogram`, imported from
  `@aceshooting/lyra-ui/utilities/data-preparation.js` with its `LyraHistogramDistribution` type.
  A supplied distribution takes precedence over `values`, `bins` and inherited `preparedData`.
  Inherited `preparedData` alone is incompatible with histogram bin semantics and fails visibly.
- Own data properties supply a revision, conserving safe nonnegative source/valid/invalid counts,
  observed `domain` (null only without valid observations), strict finite increasing `edges`,
  exact `binCounts`, `belowCount` and `aboveCount`. There are at most 1,000 bins and 1,001 edges;
  valid empty input may have no edges. Every occupied interval and represented extremum must
  agree with the observed domain and counts. Accessors, sparse arrays and malformed descriptors
  are rejected without invoking getters. All bins must fit effective `maxRecords` (2–1,000) and
  the inherited rectangular accessible-table and metadata budgets; no bins are sampled or merged.
- Plot, table, CSV and `binnedBuckets()` expose the exact in-range bins. Bins are half-open except
  the final upper edge, which is inclusive. Below/above observations stay in the full summary,
  together with whole-source valid/invalid counts and observed range; they are not invented bars.
  The observed range uses the number precision of the narrowest bin label. `valueFormatter`
  formats frequencies, not sample values, so it does not apply to the range.
  Existing point/datum activation keeps the bin index and frequency.
- Assignment or explicit keyless `requestUpdate()` recaptures mutable descriptors, including
  same-reference assignments and coalesced updates. Locale, series-label and bin formatter changes rebuild
  bounded labels. Replacing a same-locale catalog requires explicit `requestUpdate()`.
  Distribution assignment cancels unfinished raw appends; raw append methods are inactive while
  it is supplied. Clearing it restores the previous raw values without stale queued commits.
  Disconnect retains the existing cancellation and peer lifecycle.

The component retains bounded owned copies and the property retains the caller's descriptor until
replaced or cleared. It never reads raw samples to render this route. `prepareLyraHistogram` scans
all positions in bounded yielding chunks and accepts an `AbortSignal`; its source reader execution
and cancellation remain host-owned. Invalid or overbudget distributions use the inherited visible
localized error; valid empty/all-invalid distributions remain valid. No new events or parts are
added; `limit` and the accessible description carry the full distribution summary.

**Events:** `lr-zoom`, `lr-datum-activate`, `lr-point-activate`, `lr-datum-visibility-change-request`
(cancelable), `lr-datum-visibility-change`, `lr-legend-visibility-change-request` (cancelable), and
`lr-legend-visibility-change` — inherited; `lr-point-activate`'s `index` is the bucket index and
`label` the generated bucket range string (`"lo–hi"`; both bounds show two significant digits of
the bin width, with no fraction digits once the width reaches 10 and no forced trailing zero, so
`0–5`, `0.011–0.0148` and `1,000,000–1,100,000`).

The inherited datum-visibility events apply only to radial controllers; the histogram keeps its
bar controller and dataset legend even with `legend-mode="datum"`.

**Events:** The inherited `lr-source-category-select` and `lr-source-point-select` events are not
emitted for histogram bins. Inherited `lr-spatial-bin-select` and `lr-spatial-point-select` are
also not emitted by this fixed-bar specialist: inherited spatial `preparedData` alone is rejected,
and `distribution` supplies bin categories rather than a spatial route.

**Slots:** default JSON configuration script, `data-table`, `center`.

Both histogram renderers accept `slot="data-table"` as a replacement for the generated data
alternative and expose the same `data-table` and `data-table-toggle` parts. Without
`with-data-table`, the alternative is assistive-only. Set `data-table-toggle` to let a reader
reveal it. Removing the supplied table restores the generated alternative.

**CSS parts:** `base`, `plot`, `canvas`, `legend`, `legend-item`, `legend-item-hidden`, `legend-swatch`,
`sync-crosshair` (inherited decorative category line during synchronization; the native canvas
tooltip has no CSS part),
`reset-zoom-button`, `description`, `notices`, `data-table`, `data-table-button`, `data-table-toggle`, `data-truncation`, `limit`, `feature-warning`, `center`, `error` (neutral visible message
rendered in place of `canvas` when the optional `chart.js` peer dependency fails to load; the
failure transition is announced through the shared document-level light-DOM assertive sink —
inherited from `LyraChart`, unaffected by the binning logic).

**Themeable custom properties:** `--lr-chart-height`, `--lr-chart-grid-color`,
`--lr-chart-sync-crosshair-color`, `--lr-chart-sync-crosshair-width`,
`--lr-chart-tick-color`, `--lr-chart-tick-font-size`, `--lr-chart-legend-color`, `--lr-chart-tooltip-bg`,
`--lr-chart-tooltip-color`, `--lr-chart-legend-item-hover-bg`,
`--lr-chart-legend-item-active-bg`, `--lr-chart-data-table-button-hover-bg`,
`--lr-chart-data-table-button-active-bg`, `--lr-chart-data-table-toggle-bg`, `--lr-chart-data-table-toggle-border-color`,
`--lr-chart-data-table-toggle-color`, `--lr-chart-data-table-toggle-inline-size`,
`--lr-chart-data-table-toggle-justify`, `--lr-chart-data-table-toggle-hover-bg`,
`--lr-chart-data-table-toggle-active-bg`, `--lr-chart-reset-zoom-button-hover-bg`,
`--lr-chart-reset-zoom-button-active-bg`, `--lr-chart-canvas-hover-outline-width`, and
`--lr-chart-canvas-hover-outline-color`, `--lr-chart-pattern-step`, `--lr-chart-band-opacity`, the legend layout tokens `--lr-chart-legend-gap`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`, `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`, `--lr-chart-legend-swatch-size`, `--lr-chart-legend-swatch-radius`, plus `--lr-chart-legend-side-max` — inherited from `LyraChart`, identical in meaning, together with the
mirrored `--border-color-1`,
`--border-color-2`,
`--border-color-3`, `--border-color-4`, `--border-color-5`, `--border-color-6`, `--fill-color-1`,
`--fill-color-2`, `--fill-color-3`, `--fill-color-4`, `--fill-color-5`, `--fill-color-6`,
`--border-radius`, `--border-width`, `--grid-border-width`, `--grid-color`,
`--line-border-width`, and `--point-radius` hooks listed on the core chart. The builtin SVG
renderer honors `--fill-color-1` through `--fill-color-6` for its bars and legend swatches,
falling back to `--lr-chart-color-N`. Explicit `categoryColors` and `zones` take precedence. The other
mirrored hooks style the Chart.js canvas only.

**Optional peer deps:** the same `chart.js` peer, plus `chartjs-plugin-zoom` when `zoomable` is set,
`chartjs-plugin-datalabels` when `data-labels` or `stack-totals` is set, and
`chartjs-plugin-annotation` when `annotations` contains a usable entry.

All of the above behave exactly as documented in `llms/components/lr-chart.md` — read that file for
their semantics, defaults, and gotchas.

```html
<lr-histogram bins="12"></lr-histogram>
<script>
  document.querySelector('lr-histogram').values = [1, 2, 2, 3, 5, 5, 5, 8, 13, 13];
</script>
```

**Known gotchas:**
- `bins <= 0` no longer crashes: `binValues()` now returns an empty bucket array for `binCount <= 0`
  (or empty `values`), so the histogram just renders with no bars instead of throwing.
- excessively large finite bin counts are capped at 1,000, preventing an attribute or direct
  property write from requesting an unbounded bucket array.
- non-finite samples in `values` are dropped before bucketing rather than corrupting bucket-index
  math; a constant domain produces one truthful single-value bucket, including at numeric extremes.
- raw `config.options` and plugins remain available, but `config.type` and `config.data` are ignored:
  the histogram owns its bar controller and derives categories from `values`/`bins` on the legacy
  raw route, or from `distribution` when provided, which takes precedence.
- `values`/`bins`/`seriesLabel` changes join the inherited connected-and-visible redraw path. There is no
  second post-update refresh, so a same-tick disconnect cannot recreate Chart.js on a detached
  canvas and off-screen sample updates do not repaint it.
- calling `binValues()` directly (not through `<lr-histogram>`, which always passes its own
  resolved `effectiveLocale`) with an omitted `locale` (or `'auto'`) now resolves to the page's
  active `setLyraLocale()` locale instead of a hardcoded `'en'`, matching `utilities/format.ts`'s
  helpers; an app that never calls `setLyraLocale()` sees no change, and an explicit tag still wins.

Further custom properties:

- `--lr-chart-legend-item-line-height` (default `inherit`): Line height of each legend item.
- `--lr-chart-legend-justify` (default `normal`): `justify-content` of the legend row, for example `center` or `flex-end`.

---

## `lr-histogram-core`

Builtin-only variant of `lr-histogram`. Import `@aceshooting/lyra-ui/components/lr-histogram-core.js`
when every histogram on the page would use `renderer="builtin"`: it renders through
`lr-lite-chart` (registered by the same entry) and its module graph never contains the Chart.js
chart wrapper that `lr-histogram` carries even in builtin mode. It is not a `LyraChart`, so
`instanceof LyraChart`, Chart.js options, plugins, zoom, `config`, `preparedData`, `renderer`,
`max`/`min`, `size`, `indexAxis` and `appendData()` are absent. Use `lr-histogram` for those.

Binning, labels, summaries and events are shared with `lr-histogram` and behave identically to
its builtin renderer:

**Histogram properties:** `values: readonly number[] = []`, `bins: number = 10`,
`binEdges: readonly number[] | null = null`, `binLabelFormatter?: LyraHistogramBinLabelFormatter`
(receives `(lower, upper, upperInclusive, index)`), `samples: readonly LyraHistogramSample[] | null = null`,
`categoryColors: readonly (readonly [category: string, color: string])[] = []`,
`zones: readonly LyraHistogramZone[] = []`, `distribution: LyraHistogramDistribution | null = null`,
`seriesLabel: string | undefined` (`series-label`), `withoutLimitSummary: boolean = false`
(`without-limit-summary`, reflected; the notice stays assistive-only), and
`roundedBars: boolean = false` (`rounded-bars`). The limits, precedence (`distribution`, then
`samples`, then `values`), unavailable states and the 64-category / 40,000-cell matrix ceiling
are those documented for `lr-histogram`.

**Chart properties:** `label: string | null = null`, `description: string | null = null`,
`height: string = '280px'`, `xLabel: string | null = null` (`x-label`),
`yLabel: string | null = null` (`y-label`), `withoutZeroBaseline: boolean = false`
(`without-zero-baseline`), `scaleType: LyraChartScaleType = 'linear'` (`scale-type`),
`maxRecords: number = 1000` (`max-records`; a `distribution` must fit every bin),
`withoutLegend: boolean = false` (`without-legend`), `withoutTooltip: boolean = false`
(`without-tooltip`), `legendPosition: LyraChartLegendPosition = 'top'` (`legend-position`;
`start`/`end` are logical, `left`/`right` stay physical under RTL, `auto` picks an end-side
legend above 480px and a bottom legend below), `hiddenDatasets`, `datasetKeys`,
`hiddenDatasetKeys`, `withDataTable: boolean = false` (`with-data-table`),
`dataTableToggle: boolean = false` (`data-table-toggle`), `syncGroup: string = ''`
(`sync-group`), `annotations` (x positions are zero-based bin indexes),
`axes: LyraChartAxes = 'both'`, `grid: LyraChartGrid = 'both'`, `valueFormatter` (tick, tooltip
and table surfaces) and `formatter`. `labels` and `datasets` are derived and read-only.

**Methods:** `appendSamples(values, maxSamples?)` with the same rolling-window semantics as
`lr-histogram`.

**Events:** `lr-datum-activate` (adds `binRange` and `upperInclusive`), `lr-point-activate`,
`lr-legend-visibility-change-request` (cancelable) and `lr-legend-visibility-change`.

**Slots:** `data-table`. **CSS parts:** `base`, `plot`, `limit`, `error`, plus the forwarded
`data-table`, `data-table-toggle`, `description`, `legend`, `legend-item`, `legend-item-hidden`,
`legend-swatch` and `sync-crosshair`. Bars paint from `--fill-color-1` through `--fill-color-6`,
falling back to `--lr-chart-color-N`; the `--lr-chart-*` tokens style the plot as on
`lr-lite-chart`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-histogram-core.js';
</script>
<lr-histogram-core bins="8" x-label="Response time (ms)" y-label="Requests"></lr-histogram-core>
<script>
  document.querySelector('lr-histogram-core').values = [12, 15, 15, 18, 22, 22, 25, 31, 40];
</script>
```

---

## `lr-box-plot`

The data table disclosure uses `--lr-box-plot-data-table-toggle-bg`, `--lr-box-plot-data-table-toggle-color` and
`--lr-box-plot-data-table-toggle-border-color` at rest. Set `--lr-box-plot-data-table-toggle-inline-size` for its logical width
and `--lr-box-plot-data-table-toggle-justify` for its grid alignment. Each falls back to the corresponding chart-family token.

Box-and-whisker chart from a precomputed five-number summary (no raw sample data sent to the
browser). Does **not** extend `LyraChart` — a deliberately bespoke API.

A bounded set of group summaries can cover every observation in a much larger population: four
groups can, for example, summarize one million observations. Compute each group's five numbers on
the host or server, and keep its sample count, quantile definition, and exact or approximate
provenance in the surrounding description or data table. Raw observation access and quantile
computation remain with the host; the component consumes the summaries. Distinct group counts
still obey the collection and rendering bounds below. Query a bounded group window or use a
paged data browser to traverse a large group catalogue.

If the browser cannot acquire a 2D canvas context, a localized visible message replaces the plot
and the generated or slotted data table becomes visible. No failed Chart.js instance is retained.
Changing the data or calling `refreshTheme()` retries rendering, so the plot recovers when the
canvas capability becomes available.

With `IntersectionObserver` available, canvas construction waits for its first delivered visibility
decision. An off-screen box plot stays unconstructed until visible. Without the observer, drawing
starts when the peers and canvas are ready; an empty delivered callback retains the visible
fallback. Peer loading and accessible DOM can settle while visibility is pending. These rules also
apply when the component reconnects.

The class module also exports
`loadBoxPlotAndRegister(loadChart?: () => Promise<ChartJsModule | null>, importBoxPlot?: () => Promise<unknown>): Promise<BoxPlotModule | null>`.
Import it from `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js` to load and
validate the optional Chart.js box-plot peer and register its `BoxPlotController` and
`BoxAndWiskers` constructors. With no arguments it uses Lyra's Chart.js loader and the installed
`@sgratzl/chartjs-chart-boxplot` package. It returns the validated constructor pair, or `null`
when loading, validation, or registration fails. The optional callbacks replace those two loaders;
their structural parameter and result types are available through the function's declaration.

**Properties:**
- `labels: readonly string[] = []` (attribute: false)
- `datasets: readonly LyraBoxPlotSeries[] = []` (attribute: false) — each series contains readonly
  `LyraBoxPlotSummary { min, q1, median, q3, max }` values. Summaries must be finite and ordered
  `min <= q1 <= median <= q3 <= max`; invalid entries are omitted and caller objects are never
  passed to the mutating peer. A runtime series whose required `data` member is not an array is
  dropped while valid siblings continue to render.
- `hiddenDatasets?: readonly number[]` (attribute: false) — complete controlled visibility snapshot
  for the DOM legend. `undefined` leaves every box series visible; `[]` likewise explicitly makes
  every series visible, while a defined canonical list of zero-based indexes hides those series.
  Duplicate, non-integer, negative, and out-of-range indexes are discarded. Accepted user toggles
  write their complete next snapshot back to this property; programmatic writes reconcile silently.
- `labels`, `datasets`, and `hiddenDatasets` are clone-owned, bounded, frozen snapshots. Mutating a
  previously assigned array or nested series data has no effect; create and reassign a new
  collection. Each series keeps at most its first 7,500 ÷ (number of series) boxes (a
  development-mode warning reports a trim), so a long series is shortened, never dropped.
- `withLegend: boolean = false` (attribute `with-legend`) — renders a wrapping DOM legend whose
  buttons toggle box-series visibility without clipping long labels.
- `legendPosition: 'top'|'bottom'|'start'|'end' = 'bottom'` (attribute `legend-position`) — logical,
  responsive DOM legend placement
- `height: string = '280px'` — valid CSS height used as a private fallback only. A consumer-set
  `--lr-chart-height` always wins; invalid values remove the fallback and leave the public
  token/default in control.
- `xLabel: string = ''` (attribute `x-label`) — category axis title, mirroring `yLabel`
- `yLabel: string = ''` (attribute `y-label`)
- `withoutZeroBaseline: boolean = false` (attribute `without-zero-baseline`) — lets the value axis
  start at the data minimum instead of always including zero.
- `label: string | null = null`, `description: string | null = null` — canonical accessible name
  and description; host `aria-label` wins by presence, including an explicit empty string
- `formatter?: LyraChartFormatter`, `valueFormatter?: LyraChartValueFormatter` — numeric axis,
  tooltip, table, summary, and export formatting. The context-object formatter receives the
  family-wide `spoken` surface for the generated summary and `export` for CSV cells; the legacy
  positional formatter receives `table` for the spoken/export compatibility paths, its normal
  surface name for axis, tooltip, and table work, and no fallback for a `visual` context. The
  context-object formatter takes precedence. Tick calls name `axis: 'y'`. With a formatter
  installed the tooltip keeps all five statistics: under the series name it lists min, Q1, median,
  Q3 and max, one per line, each formatted with its own `statistic` (`min`, `q1`, `median`, `q3`,
  `max`) plus the hovered box's source `datasetIndex`, `index`, `label` and `seriesLabel`.
- `withDataTable: boolean = false` (attribute `with-data-table`) — reveals the accessible data
  table.
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`) — renders a
  localized disclosure button (`part="data-table-toggle"`) above the data table so a *sighted*
  reader can reveal the numbers on demand. `withDataTable` alone is all-or-nothing, which left
  consumers wrapping a duplicated table in their own `<details>`. With the toggle on,
  `withDataTable` becomes the disclosure's **initial** state rather than its whole behavior; the
  table stays in the DOM in both states, so assistive technology never loses it, and the button
  carries `aria-expanded` plus `aria-controls` pointing at the `data-table` wrapper. A supplied
  `slot="data-table"` follows this same disclosure state. Unset, nothing renders.

**Methods:** `exportData('csv'|'png', options?)` returns spreadsheet-safe summary rows or the current canvas
PNG data URL. `await snapshotPng({ width: 800, height: 400 })` captures the current box plot
even before it has entered the viewport. Omit the dimensions to use the allocated plot size.
`refreshTheme()` re-reads canvas theme custom properties after an ancestor theme
change. Canvas work remains connected/visible-gated, while a rendered DOM legend also refreshes
its computed color swatches.

**Events:** `lr-datum-activate` (canonical detail with `kind: 'box'`), `lr-point-activate`,
`lr-legend-visibility-change-request` (cancelable proposed legend
toggle) and `lr-legend-visibility-change` (accepted commit). The two legend events carry
`{ datasetIndex: number, visible: boolean, hiddenDatasets: readonly number[] }`, where
`hiddenDatasets` is the complete sorted, valid next snapshot. Calling `preventDefault()` on the
proposal leaves state untouched and suppresses the commit event.


`lr-point-activate` fires when pointer input lands on a box, or when Enter/Space activates the
keyboard-current box — the same event name and role `lr-chart` and `lr-lite-chart` expose.
Its `detail` is `{ datasetIndex: number, index: number, label: string | undefined, value: LyraBoxPlotSummary |
null }`, where `value` is a fresh copy of that box's five-number summary (never the object you
passed in `datasets`, which the underlying peer may annotate in place). A pointer click that misses every
box emits nothing rather than reporting the nearest one.

**Per-box keyboard access:** the `canvas` part is a focusable `role="application"` surface.
Arrow keys walk the boxes one at a time (Left/Right swap under RTL; Up/Down always mean
previous/next), Home/End jump to the first/last, and Enter or Space activates the current box. Each
move announces that box's series, category, and complete five-number summary through the shared
document-level light-DOM polite sink. The walk visits the same bounded, deterministic sample the
generated data table uses, so a very wide data set stays navigable.

**Slots:** `data-table` — an optional consumer-provided complete, paginated, or virtualized
accessible table alternative.

**Bounded data alternative:** the generated table, automatic canvas name, and generated per-series
description use at most 1,000 category×series records. When sampling is needed, its category and
series indexes are deterministic and retain the first and last endpoint; a localized
`data-truncation` notice is shown and announced. A slotted `data-table` replaces the generated
detailed sample, and the notice then says only the plot is sampled, making it the escape hatch for complete data.

**CSS parts:** `base`, `plot` (the fixed-height canvas region), `canvas`, `legend`,
`legend-item`, `legend-item-hidden` (added to a legend item while its box series is hidden),
`legend-swatch`, `description`, `data-table`, `data-table-toggle` (the `dataTableToggle` disclosure button), `error` (neutral visible message shown
instead of `canvas` when the optional box-plot peer fails to load; the failure transition is
announced through the shared document-level light-DOM assertive sink), `data-truncation` (the
bounded-alternative sampling notice)

**Themeable custom properties:** `--lr-chart-height`, `--lr-chart-grid-color`,
`--lr-chart-tick-color`, `--lr-chart-tick-font-size`, `--lr-chart-legend-color`, `--lr-chart-tooltip-bg`,
`--lr-chart-tooltip-color` — same
public host-level precedence, token names, and defaults as `lr-chart`
(also `getComputedStyle`-resolved and CSS-color-validated on every draw; invalid expressions use
concrete semantic fallbacks rather than retaining a prior canvas paint), but declared in its own stylesheet, not a
re-export: `lr-box-plot` has no `zoomable`, so no `reset-zoom-button` chrome exists here. A `LyraBoxPlotSeries`
that sets no `color` is assigned an entry from the same `--lr-color-chart-1..8` ramp `lr-chart` uses,
so `--lr-theme-color-chart-*` retheming reaches box plots too. That resolved color then layers two
further per-series override tokens for the canvas paint, each wrapping modulo 8 like the underlying
ramp and mirroring `lr-chart`'s own `--border-color-N`/`--fill-color-N` palette-override mechanism
under a box-plot-namespaced name, since box-plot has no raw `config` passthrough to piggyback on:
`--lr-box-plot-border-color-1` through `--lr-box-plot-border-color-8` (defaulting respectively to
`--lr-color-chart-1` through `--lr-color-chart-8`) set the box-outline stroke color, and
`--lr-box-plot-fill-color-1` through `--lr-box-plot-fill-color-8` (the same eight defaults) set the
box fill and its legend swatch. In full, the stroke tokens are `--lr-box-plot-border-color-1`,
`--lr-box-plot-border-color-2`, `--lr-box-plot-border-color-3`, `--lr-box-plot-border-color-4`,
`--lr-box-plot-border-color-5`, `--lr-box-plot-border-color-6`, `--lr-box-plot-border-color-7` and
`--lr-box-plot-border-color-8`; the fill tokens are `--lr-box-plot-fill-color-1`,
`--lr-box-plot-fill-color-2`, `--lr-box-plot-fill-color-3`, `--lr-box-plot-fill-color-4`,
`--lr-box-plot-fill-color-5`, `--lr-box-plot-fill-color-6`, `--lr-box-plot-fill-color-7` and
`--lr-box-plot-fill-color-8`. `--lr-box-plot-border-width` (default `var(--lr-border-width-thin)`)
sets the canvas box-outline stroke width in pixels — the same override mechanism as `lr-chart`'s
`--border-width`. `--lr-box-plot-item-radius` (default `0`) sets the radius, in pixels, of the
individual raw-sample dots drawn alongside each box; `0` disables them. `--lr-chart-pattern-step`
(default `var(--lr-space-2xs)`) sizes the forced-colors legend texture and
`--lr-chart-canvas-hover-outline-width` (default `var(--lr-border-width-thin)`) sizes the `canvas`
hover outline; `--lr-chart-canvas-hover-outline-color` (default `var(--lr-chart-grid-color, var(--lr-color-border))`) sets
its color. `--lr-chart-legend-item-active-bg` and `--lr-chart-legend-item-hover-bg` retune the
pressed and hovered legend rows, the legend layout tokens `--lr-chart-legend-gap`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`, `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`, `--lr-chart-legend-swatch-size`, `--lr-chart-legend-swatch-radius` size and space it, and `--lr-chart-legend-side-max` caps a side legend — the same tokens and defaults as
`lr-chart`. Its own `dataTableToggle` disclosure button carries box-plot-namespaced hooks that
fall back to the family-wide pair: `--lr-box-plot-data-table-toggle-hover-bg` (defaults to
`--lr-chart-data-table-toggle-hover-bg`, then `--lr-color-brand-quiet`) and
`--lr-box-plot-data-table-toggle-active-bg` (defaults to `--lr-chart-data-table-toggle-active-bg`,
then its standard active color mix).

**Forced colors:** under `forced-colors: active` the eight-color ramp is remapped onto the small
repeating system-color cycle the platform exposes, so series 1/4/7 (and 2/5/8, 3/6) would otherwise
paint identically. Each box's fill is therefore textured with a per-series pattern, and its legend
swatch carries the matching CSS texture — the same eight-way encoding `lr-chart` applies to its own
repeated colors. Box-and-whisker elements expose no border-dash or point-style option, so texture is
the only channel here; nothing is opt-in and no author color is substituted.

**Optional peer deps:** `@sgratzl/chartjs-chart-boxplot` plus `chart.js`; both validated capability
loads are memoized per page.

```html
<lr-box-plot y-label="Latency (ms)"></lr-box-plot>
<script>
  const bp = document.querySelector('lr-box-plot');
  bp.labels = ['Run A', 'Run B'];
  bp.datasets = [{ label: 'p50–p99', data: [{ min: 10, q1: 20, median: 30, q3: 45, max: 90 }, { min: 12, q1: 18, median: 25, q3: 35, max: 60 }] }];
</script>
```

**Known gotchas:**
- no raw `config` passthrough — limited to the properties above, plus the `--lr-box-plot-border-width`
  and `--lr-box-plot-item-radius` CSS hooks; the underlying controller's other options
  (`outlierRadius`, `coef`) remain unreachable.
- Chart.js receives `effectiveLocale`; generated numeric summaries use it, the y axis moves to
  logical start in RTL, and live ancestor `lang`/`dir` changes redraw the already-mounted canvas
  without requiring another box property write. Canvas tooltip/axis colors are token-driven, and
  animation is disabled under reduced motion.
- `--lr-chart-height` fixes the `plot` height and the host's minimum height, not the complete host.
  It is consumer-owned and wins over the `height` property's private fallback. A visible or slotted
  table and the wrapping legend remain in normal document flow, grow the
  component, and cannot overlap following content; oversized tables scroll inside the host.
- If `@sgratzl/chartjs-chart-boxplot` fails to load, the component warns to the console and
  fails closed with a localized, neutral visible error part rather than leaving a blank canvas.
  The transition into that state is announced through the shared document-level light-DOM
  assertive sink.

Further custom properties:

- `--lr-chart-legend-item-line-height` (default `inherit`): Line height of each legend item.
- `--lr-chart-legend-justify` (default `normal`): `justify-content` of the legend row, for example `center` or `flex-end`.

---

## `lr-chart-3d`

A bounded three-dimensional scatter, bubble or line chart over immutable typed columns. It always
renders an accessible data table and, only when asked, a WebGL view from the optional
`@aceshooting/lyra-3d` companion. It does not use Chart.js and has no other peer dependency.

The default view is the table: nothing is downloaded and every row is reachable by keyboard.
`engine="webgl"` additionally asks for the graphical renderer. The table stays available while the
renderer loads and whenever it is unavailable, unsupported, lost or failed. There is no built-in
graphical renderer, so a failed WebGL view descends straight to the table.

**Data contract:**
- `data: LyraChart3dColumns | null = null` (attribute: false) — up to 1,000,000 rows as typed
  columns. Required: `ids` (unique, non-empty strings) and Float32Array `x`, `y` and `z`, all as
  long as `ids` and finite. Optional: Float32Array `size`, Uint16Array `category` with a
  `categories` name array (at most 65,536 names), and a `labels` string array. Column order is
  row order: row `i` of every column describes row `i`.
- The columns are immutable by contract. Admission runs once per assigned object, so publish a
  change by assigning a new object; mutating arrays afterwards is not observed. Numeric buffers
  stay caller-owned and are never copied (string columns are snapshotted into frozen arrays), and
  accessor properties on the object you pass are never called.
- Invalid columns — a missing coordinate, a duplicate or empty ID, a length mismatch, a
  non-finite coordinate, a negative or oversized `size`, a category index with no name, or more
  than 1,000,000 rows — are never drawn. The chart shows a localized `error` message that names the
  offending column (`data.x`) or the row ceiling, and announces it. Valid but empty data, and data
  whose rows are all hidden by `hiddenCategories`, show the separate `empty` message.
- `selectedId: string = ''` (attribute `selected-id`) — the selected source row. Programmatic
  writes are silent and move the keyboard cursor and table page to that row when it is visible.
- `label?: string` — the chart's accessible name. A non-blank host `aria-label` wins; unset uses the
  localized default. The name labels the group, the scrollable table region and the table caption.

**Size, type and axes:**
- `type: Chart3dType = 'scatter'` — `'scatter'` draws uniform dots, `'bubble'` draws dots sized by
  the `size` column and adds a diameter column to the table, and `'line'` joins each pair of
  adjacent source rows, independent of category. Any other value normalizes to `'scatter'`.
- `size` holds CSS-pixel diameters from 0 to 1024 and affects only `'bubble'`. Scatter and line
  points use `--lr-chart-3d-point-size`; lines use `--lr-chart-3d-line-width`.
- `xAxis`, `yAxis`, `zAxis: LyraChart3dAxis = {}` (attribute: false) — `label` and `unit`
  (at most 128 and 64 characters). The title is `label (unit)`; an unset label shows the localized
  `X`, `Y` or `Z`. Each axis spans the visible rows' extrema with five locale-aware ticks (one tick
  when the extrema are equal). Coordinates are normalized uniformly across all three axes so the
  data keeps its proportions, and Y is inverted so a larger source value is drawn higher. The table
  and the events always keep the source values. Equal-content assignments are no-ops, so an inline
  object literal in a template does not restart the renderer.

**Camera:**
- `camera?: LyraChart3dCamera` (attribute: false) — a bounded orbit camera in the chart's normalized
  world: `yaw` and `pitch` in radians (pitch is kept short of the poles), a positive `distance`
  and a `target` point; every field is clamped and non-finite values fall back to the defaults
  (yaw 0, pitch 0, distance 5, target at the origin). Y increases downward. Unset, the renderer
  frames all visible rows when it mounts. Writes are silent.
- A user gesture in the graphical view, or the Fit control, updates `camera` and emits
  `lr-camera-change`. `fit()` and `focusRow(id)` are silent and work without a renderer.

**Filtering and paging:**
- `hiddenCategories: ReadonlySet<number>` — category indices (the values of `data.category`) to hide.
  Hidden rows leave the table and the renderer, but the rows that remain keep their IDs and original
  source indices, and a line breaks at a hidden row instead of bridging it. Assign a new set to
  publish a change; values that are not integers from 0 to 65,535 are ignored, and the getter
  returns a detached copy.
- The table shows 200 rows per page, with previous/next controls and a page summary, so no per-row
  DOM exists beyond the current page. The page follows the keyboard cursor and the selected row.

**Keyboard and selection:** one `cursor` button names the current row and reaches every visible row.
Arrow keys move one row (horizontal arrows swap under right-to-left layouts), Home and End jump to
the first and last row, Page Up and Page Down move by one page, and Enter or Space selects the
cursor's row. Keys pressed with Alt, Ctrl or Meta are left to the browser. Each table row also has
a native `row-button` whose `aria-pressed` is `"true"` or `"false"`. Cursor moves are announced politely.
When a point label is absent or contains only whitespace, the point ID names its row and controls.

**Optional WebGL renderer:**
- `engine: Engine3dPreference = 'builtin'` — `'builtin'` shows only the table. `'webgl'` lazily
  requests `@aceshooting/lyra-3d/points`; any other value normalizes to `'builtin'`, so a typo never
  opts an application into a download. Install the companion with `pnpm add @aceshooting/lyra-3d`.
- The renderer mounts the first time the chart is on screen and exposed to users (not `hidden`,
  `inert` or `aria-hidden`), after a WebGL2 capability probe and before anything is downloaded.
  It receives all visible rows, so there is no sampling.
- A failure emits `lr-engine-fallback` with `{ from: 'webgl', to: 'list', reason }`, frozen, once per
  step: `'unavailable'` (companion missing), `'unsupported'` (no WebGL2), `'context-lost'` or `'error'`.
  A visible localized notice (`engine-notice`) and an assertive announcement accompany it. A lost
  context keeps its renderer so a restore can resume it; any other failure retires the renderer
  until an input that restarts the renderer changes. Software rendering is reported the same way.
- A live renderer keeps its context and camera when the data, `type`, `hiddenCategories`, the resolved
  axis titles or the locale change; its buffers are replaced in place. Only `engine`, an emptied
  dataset or a disconnect retires it. `hiddenCategories` reads back a cached read-only snapshot.
  Colors, fonts, point size and line width come from live tokens and are re-resolved
  when an ancestor's attributes, the box size or a color-scheme, forced-colors or reduced-motion
  preference changes. Categories use `--lr-color-chart-1` to `--lr-color-chart-8` and wrap after eight.

**Events:** Cancel `lr-chart-row-select-request` to keep the current selection. An accepted request emits `lr-chart-row-select` (`detail: { id, index }`, frozen — the activated row's ID and its
original zero-based index in the source columns; user activation only), `lr-camera-change`
(`detail: { camera: LyraChart3dCamera }`, frozen — user gestures and the Fit control; programmatic
`camera`, `fit()` and `focusRow()` are silent) and `lr-engine-fallback`
(`detail: { from, to, reason }`, frozen). All bubble and are composed.

**Methods:** `fit()` frames every visible row; `focusRow(id: string): boolean` moves the cursor and
table page to a visible row and aims the camera at it, returning `false` for an unknown or hidden ID.

**Slots:** none.

**CSS parts:** `base` (the named group), `engine` (the graphical viewport, only with `engine="webgl"`),
`engine-notice` (loading, fallback or software-rendering feedback), `toolbar`, `cursor`, `fit-button`
(only while the renderer is ready), `instructions`, `table-container`, `table`, `row`, `row-button`,
`pagination`, `page-button`, `empty` and `error`.

The row selection uses `--lr-chart-3d-selected-bg` and `--lr-chart-3d-selected-color`. Use `--lr-chart-3d-control-hover-bg` for hovered controls and `--lr-chart-3d-control-active-border-color` for the pressed border.

**Themeable custom properties:** `--lr-chart-3d-height` (default `var(--lr-size-24rem)`, the
viewport's block size), `--lr-chart-3d-point-size` (default `var(--lr-space-s)`) and
`--lr-chart-3d-line-width` (default `var(--lr-border-width-thin)`). Category colors use the chart
palette (`--lr-color-chart-1` to `--lr-color-chart-8`, themed through `--lr-theme-color-chart-*`).

**Localization:** `chart3dLabel`, `chart3dEmpty`, `chart3dRow` (`{label}`, `{index}`, `{total}`),
`chart3dInstructions`, `chart3dFit`, `chart3dName`, `chart3dSize`, `chart3dCategory`, `chart3dXAxis`,
`chart3dYAxis` and `chart3dZAxis`, plus the shared `engine3d*`, `largeDataInvalid`,
`largeDataLimit`, `paginationLabel`, `paginationApplied`, `previous` and `next` messages. Numbers,
ticks and page counts use the effective locale.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-chart-3d.js';
</script>

<lr-chart-3d id="samples" label="Sample measurements" type="bubble" engine="webgl"></lr-chart-3d>
<script>
  const chart = document.getElementById('samples');
  chart.xAxis = { label: 'Distance', unit: 'km' };
  chart.data = {
    ids: ['north', 'east', 'south'],
    labels: ['North sample', 'East sample', 'South sample'],
    x: new Float32Array([1, 4, 2]),
    y: new Float32Array([3, 1, 4]),
    z: new Float32Array([2, 5, 1]),
    size: new Float32Array([12, 20, 16]),
    category: new Uint16Array([0, 1, 0]),
    categories: ['Control', 'Treatment'],
  };
  chart.addEventListener('lr-chart-row-select', (event) => console.log(event.detail.id));
</script>
```

**Known gotchas:**
- Assign a new `data` object to publish a change; re-assigning the same object, or mutating its
  arrays, does nothing. Hidden-category and axis writes with unchanged content are no-ops too.
- `size` is ignored unless `type="bubble"`, and `category` indices must stay inside `categories`
  when names are given.
- The cursor label ("row 3 of 40") counts visible rows, while `lr-chart-row-select` reports the
  original source index, which differs whenever categories are hidden.
- The table, not the canvas, is the accessible alternative: keep `label` meaningful and do not hide
  the table behind application CSS.
- Importing the component never loads `@aceshooting/lyra-3d`; only an explicit `engine="webgl"` does.

---

## Formatted labels in right-to-left layouts

Every formatted chart label is bidi-isolated: it paints in the direction of its own first strong
character, like `<bdi>` or a first-strong isolate, rather than in the chart's inherited direction.
A number-first left-to-right string from `tickFormat`, `formatter`, `valueFormatter`,
`tableCellFormatter`, `legendText` or an authored category label (`2.4 MiB/s`, `9:00 AM`, `-3`)
therefore keeps its number-unit order inside `dir="rtl"`, and an Arabic- or Hebrew-script label
keeps its own right-to-left order instead of being forced left-to-right. Axis placement, category
order, boundary anchoring and label fitting are unchanged, and there is nothing to opt into — no
text-direction hook is needed, and a formatter should return plain text without its own isolation
controls.

- `lr-lite-chart`: value-axis ticks, category ticks and axis titles (SVG `unicode-bidi: plaintext`);
  the `legendText`/`formatter` legend value; the generated table's series headers, row headers and
  cells; and, while visible, each value interpolated into a single-series data-list sentence (each
  in its own `<bdi>`).
- `lr-chart` (every typed subclass and `lr-histogram` included) and `lr-box-plot`: Chart.js tick
  labels on every generated scale (radar/polar point labels included), axis titles, every tooltip
  line, annotation labels and the `data-labels`/`stack-totals` labels are drawn inside a Unicode
  directional embedding only where their first-strong direction differs from the canvas's (a
  Chart.js `textDirection` set through `config` counts as the canvas's). A formatted value inside a
  tooltip line (`Series: 2.4 MiB/s`) is also embedded on its own wherever it reads differently from
  the line, so it keeps its order after an Arabic- or Hebrew-script series name. A left-to-right
  chart with left-to-right labels therefore draws the formatter's strings exactly. A DOM legend
  entry that shows a value isolates its label and value each in a `<bdi>`, and so do the generated
  table's headers and cells.
- Labels that a raw `config` passthrough draws on its own — scales, annotations or plugins it adds
  beyond the generated ones — are drawn exactly as given; isolate those strings yourself if they
  need it.
- Isolation adds no bidi control characters to accessible names, live announcements, the visually
  hidden data alternatives or CSV export. `lr-lite-chart`'s per-mark native SVG `<title>` hover
  text stays the plain `pointText`/built-in string: the browser also exposes it as the mark's
  accessible description, where control characters would reach speech and braille output.
- The same rule covers `lr-gauge`'s value and label captions and `lr-heatmap`'s hover tooltip and
  legend scale labels.

---
## Chart streaming and export

`lr-lite-chart` and `lr-chart` expose imperative helpers for live dashboards:
`appendData(label, values, maxPoints?)` appends one aligned category and keeps a rolling window of the
newest `maxPoints` points (at most 10,000 per series, also the default, so a stream never freezes on
its oldest data); when existing series lengths differ, missing cells are padded before the new
category so labels and values remain aligned. `lr-histogram.appendSamples(values, maxSamples?)`
appends finite raw samples and rebins the retained window of at most 10,000 samples. `lr-lite-chart.exportData('csv' | 'svg' | 'png')` returns a spreadsheet-safe CSV snapshot,
the current SVG markup or a PNG data URL. `lr-chart.exportData('csv' | 'png')` returns a CSV snapshot or Chart.js's
current PNG data URL when the optional peer is loaded; point datasets expand x/y and optional
radius/point-label columns. `lr-box-plot.exportData('csv'|'png')` exports all five summary values.
Its default CSV cells preserve numeric precision without display rounding or locale formatting.
An explicit `formatter` still receives the `export` surface and takes precedence over the legacy
`valueFormatter` (`table` context); returned text, including empty strings, is preserved and guarded
against spreadsheet formulas. Every CSV `exportData` takes an optional
`LyraCsvTextOptions { delimiter?: string; decimal?: '.' | ',' | 'auto'; lineEnding?: string }`:
`delimiter` defaults to `,` and `lineEnding` to CRLF (`\r\n`), an empty string keeps the default,
and a field containing the delimiter, a quote or a line break is quoted. `delimiter: 'auto'` picks
`;` when the element's effective locale writes a decimal comma, else `,`. `decimal` is the decimal
mark of finite numeric cells: `'auto'` uses the effective locale's, and it defaults to `'auto'` with
the auto delimiter, else `'.'` (the established output). Pass `{ delimiter: 'auto' }` for a file
that comma-decimal spreadsheets open with numbers as numbers (`fr-FR`: `1234,5` under `;`). Numbers
are never digit-grouped and stay unguarded numeric cells; formatter-supplied text is written as
given; a comma decimal under a comma delimiter is quoted.
Spatial CSV follows the same options; PNG/SVG ignore them.

Across `lr-chart`, `lr-lite-chart` and `lr-box-plot`, a caller formatter (`formatter`,
`valueFormatter`, `tooltipTitleFormatter`/`tooltipFooterFormatter`, and lite-chart's `pointText`,
`legendText`, `tableCellFormatter` and `tickFormat`) that throws or returns `null`/`undefined`
falls through to the next formatter in its chain and then to the built-in text; a non-string
result is converted to a string. A throwing formatter never breaks a render, tooltip or export.
These helpers do not download files; compose them with
`lr-export-button` so the host owns filenames and download policy.

For route-level warming, the side-effect-free chart preload entry exports
`preloadCharts({ zoom?, dataLabels?, annotations?, boxPlot? })`. Core Chart.js is always requested
and optional capabilities only when flagged; the result reports which requested capabilities are
available. `annotations` appears in the result only when requested, and is `true` only after the
optional annotation peer loads.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-charts-chart-box-plot-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotPointDetail {
    datasetIndex: number;
    index: number;
    label: string | undefined;
    value: LyraBoxPlotSummary | null;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotSeries {
    readonly label: string;
    readonly data: readonly LyraBoxPlotSummary[];
    readonly color?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/box-plot.class.js`.
  `LyraBoxPlotSummary {
    readonly min: number;
    readonly q1: number;
    readonly median: number;
    readonly q3: number;
    readonly max: number;
  }`

- **`components-charts-chart-chart-colors-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `createSeriesColorScale(order: readonly string[], options: SeriesColorScaleOptions = {}): SeriesColorScale`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `SeriesColorScaleOptions {
    readonly maxNamed?: number | undefined;
    readonly otherColor?: string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `SeriesColorScale {
    readonly otherKey: string;
    readonly fold: (key: string) => string;
    readonly colorOf: (key: string) => string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `ChartThemeColors {
    grid: string;
    tick: string;
    legend: string;
    tooltipBg: string;
    tooltipText: string;
    tickFontSize: number;
  }`
  Axis tick-label font size in pixels, resolved from `--lr-chart-tick-font-size` (see that
  `@cssprop` on `<lr-chart>`/`<lr-box-plot>`/`<lr-lite-chart>`).
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `seriesPalette(element?: Element | null): string[]`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-colors.js`.
  `translucentAreaColor(scope: Element, color: string): string`

- **`components-charts-chart-chart-core-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `ChartJsModule {
    Chart: ChartConstructorCapability;
    defaults: {
      plugins?: {
        legend?: {
          labels?: {
            generateLabels?: (chart: object) => unknown[];
          };
        };
      };
    };
    LineController: unknown;
    BarController: unknown;
    ScatterController: unknown;
    DoughnutController: unknown;
    PieController: unknown;
    RadarController: unknown;
    PolarAreaController: unknown;
    BubbleController: unknown;
    LineElement: unknown;
    PointElement: unknown;
    BarElement: unknown;
    ArcElement: unknown;
    LinearScale: unknown;
    CategoryScale: unknown;
    RadialLinearScale: unknown;
    LogarithmicScale: unknown;
    Filler: unknown;
    Tooltip: unknown;
    Legend: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadAndRegisterChartModule(importChart?: () => Promise<unknown>, register?: (mod: ChartJsModule) => void): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadChartJs(): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-core-loader.js`.
  `loadChartModule(importChart?: () => Promise<unknown>): Promise<ChartJsModule | null>`

- **`components-charts-chart-chart-feature-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `ChartPluginCapability {
    id: string;
    [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadAnnotationPlugin(importAnnotation?: () => Promise<unknown>): Promise<AnnotationPlugin | undefined>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndAnnotation(loadChart: () => Promise<ChartJsModule | null>, importAnnotation?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<AnnotationPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithAnnotationResult(importAnnotation?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<AnnotationPlugin>>`

- **`components-charts-chart-chart-legend-visibility-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartLegendKey = string | number`
  `LyraChartLegendVisibilityChangeDetail {
    readonly datasetIndex: number;
    readonly visible: boolean;
    readonly hiddenDatasets: readonly number[];
    readonly datasetKey?: LyraChartLegendKey;
    readonly hiddenDatasetKeys?: readonly LyraChartLegendKey[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatumVisibilityChangeDetail {
    readonly index: number;
    readonly visible: boolean;
    readonly hiddenDatums: readonly number[];
    readonly datumKey?: LyraChartLegendKey;
    readonly hiddenDatumKeys?: readonly LyraChartLegendKey[];
  }`
  `LyraChartLegendMode = 'auto' | 'dataset' | 'datum'`
  `LyraChartLegendDisplay = 'auto' | 'label' | 'value' | 'percentage' | 'value-percentage'`

- **`components-charts-chart-chart-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndZoom(importChart?: () => Promise<unknown>, importZoom?: () => Promise<unknown>, needsZoom?: boolean): Promise<{
    mod: ChartJsModule;
    zoomPlugin: ZoomPlugin | undefined;
  } | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndDataLabels(loadChart: () => Promise<ChartJsModule | null>, importDataLabels?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartAndRegisterZoom(loadChart: () => Promise<ChartJsModule | null>, importZoom?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<ZoomPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithDataLabels(importDataLabels?: () => Promise<unknown>): Promise<{
    mod: ChartJsModule;
    plugin: DataLabelsPlugin | undefined;
  } | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithDataLabelsResult(importDataLabels?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<DataLabelsPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithZoom(importZoom?: () => Promise<unknown>): Promise<ChartJsModule | null>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadChartJsWithZoomResult(importZoom?: () => Promise<unknown>): Promise<ChartFeatureLoadResult<ZoomPlugin>>`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-feature-loader.js`.
  `loadDataLabelsPlugin(importDataLabels?: () => Promise<unknown>): Promise<DataLabelsPlugin | undefined>`

- **`components-charts-chart-chart-preload-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `LyraChartPreloadOptions {
    readonly zoom?: boolean;
    readonly dataLabels?: boolean;
    readonly annotations?: boolean;
    readonly boxPlot?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `LyraChartPreloadResult {
    readonly core: boolean;
    readonly zoom?: boolean;
    readonly dataLabels?: boolean;
    readonly annotations?: boolean;
    readonly boxPlot?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart-preload.js`.
  `preloadCharts(options?: LyraChartPreloadOptions): Promise<LyraChartPreloadResult>`

- **`components-charts-chart-chart-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartSnapshotOptions {
    readonly width?: number | undefined;
    readonly height?: number | undefined;
    readonly includeLegend?: boolean | undefined;
    readonly background?: string | undefined;
  }`
  `LyraChartAnnotation {
    readonly axis?: LyraChartIndexAxis;
    readonly value?: number;
    readonly from?: number;
    readonly to?: number;
    readonly label?: string;
    readonly tone?: LyraVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartArea {
    readonly top: number;
    readonly left: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartConfiguration {
    type?: string;
    data?: LyraChartDataConfiguration;
    options?: object;
    plugins?: LyraChartPlugin[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDataConfiguration {
    labels?: unknown[];
    datasets?: LyraChartDatasetConfiguration[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatasetConfiguration {
    type?: string;
    label?: unknown;
    data?: unknown[];
    hidden?: boolean;
    axis?: string;
    yAxisID?: string;
    stack?: string;
    noTooltip?: boolean;
    fill?: unknown;
    backgroundColor?: unknown;
    borderColor?: unknown;
    borderRadius?: unknown;
    borderWidth?: unknown;
    borderDash?: unknown;
    color?: unknown;
    pointStyle?: unknown;
    pointBackgroundColor?: unknown;
    pointRadius?: unknown;
    segment?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartDatumActivateDetail<TKind extends LyraChartDatumKind = LyraChartDatumKind, TValue = unknown> {
    readonly binRange?: readonly [number, number];
    readonly upperInclusive?: boolean;
    readonly kind: TKind;
    readonly datasetIndex: number;
    readonly index: number;
    readonly label: string | undefined;
    readonly value: TValue;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartFormatterContext {
    readonly value: number;
    readonly surface: LyraChartFormatSurface;
    readonly datasetIndex?: number;
    readonly index?: number;
    readonly label?: string;
    readonly seriesLabel?: string;
    readonly statistic?: LyraChartStatistic;
    readonly axis?: LyraChartFormatterAxis;
    readonly percentage?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartFormatterAxis = 'x' | 'y' | 'y2' | 'r'`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `ChartHit {
    datasetIndex: number;
    index: number;
  }`
  `RuntimeChart {
    render?(): void;
    data: {
      labels?: unknown[];
      datasets: LyraChartDatasetConfiguration[];
    };
    options: Record<string, unknown>;
    config: {
      type?: unknown;
    };
    legend?: unknown;
    chartArea?: LyraChartArea;
    destroy(): void;
    update(mode?: string): void;
    toBase64Image?(): string;
    getElementsAtEventForMode(event: Event, mode: string, options: Record<string, unknown>, useFinalPosition: boolean): ChartHit[];
    getDatasetMeta?(index: number): {
      hidden: boolean | null;
    };
    isDatasetVisible(index: number): boolean;
    setDatasetVisibility(index: number, visible: boolean): void;
    getDataVisibility?(index: number): boolean;
    toggleDataVisibility?(index: number): void;
    getZoomedScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
    zoomScale?(id: string, range: { min: number; max: number }, mode?: string): void;
  }`
  `LyraChartInstance extends RuntimeChart {
    // Inherited from RuntimeChart.
    render?(): void;
    data: {
      labels?: unknown[];
      datasets: LyraChartDatasetConfiguration[];
    };
    options: Record<string, unknown>;
    config: {
      type?: unknown;
    };
    legend?: unknown;
    chartArea?: LyraChartArea;
    destroy(): void;
    update(mode?: string): void;
    toBase64Image?(): string;
    getElementsAtEventForMode(event: Event, mode: string, options: Record<string, unknown>, useFinalPosition: boolean): ChartHit[];
    getDatasetMeta?(index: number): {
      hidden: boolean | null;
    };
    isDatasetVisible(index: number): boolean;
    setDatasetVisibility(index: number, visible: boolean): void;
    getDataVisibility?(index: number): boolean;
    toggleDataVisibility?(index: number): void;
    getZoomedScaleBounds?(): Record<string, { min: number; max: number } | undefined>;
    zoomScale?(id: string, range: { min: number; max: number }, mode?: string): void;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartPlugin {
    readonly id: string;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartPoint {
    readonly x: number;
    readonly y: number;
    readonly r?: number;
    readonly id?: string | number;
    readonly label?: string;
     readonly colorValue?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartBandPoint {
    readonly x: number;
    readonly lower: number | null;
    readonly upper: number | null;
  }`
  `LyraChartZoomLimits {
    readonly x?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
    readonly y?: { readonly min?: number | 'original'; readonly max?: number | 'original' };
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraChartSeries {
    readonly label: string;
    readonly data?: readonly (number | null)[];
    readonly points?: readonly LyraChartPoint[];
    readonly bandPoints?: readonly LyraChartBandPoint[];
    readonly legend?: boolean;
    readonly fitAxes?: boolean;
    readonly color?: string | readonly string[];
    readonly fill?: boolean;
    readonly width?: number;
    readonly dash?: boolean | readonly number[];
    readonly noTooltip?: boolean;
    readonly axis?: 'y' | 'y2';
    readonly stack?: string;
    readonly pointColors?: readonly string[];
    readonly pointRadius?: number | readonly number[];
    readonly segmentColors?: readonly string[];
    readonly type?: 'line' | 'bar' | 'band';
    readonly lower?: readonly (number | null)[];
    readonly upper?: readonly (number | null)[];
    readonly bandOpacity?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`.
  `LyraCsvDecimalOption = LyraCsvDecimal | 'auto'` — selects a decimal point, a decimal comma,
  or the effective locale's decimal mark.
  `LyraCsvTextOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly lineEnding?: string;
  }` — CSV export options for `lr-chart`, `lr-lite-chart`, `lr-box-plot`, `lr-heatmap` and
  `lr-pivot-table`. The delimiter defaults to `,` and `'auto'` follows the effective locale.
  The decimal mark defaults to `'auto'` with the auto delimiter and `'.'` otherwise. The
  line ending defaults to CRLF.

- **`components-charts-chart-histogram-bin-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `binValues(values: readonly number[], binCount: number, locale?: string): HistogramBucket[]`
  Import: `@aceshooting/lyra-ui`.
  `HistogramBucket {
    label: string;
    count: number;
  }`

- **`components-charts-chart-histogram-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/histogram.class.js`.
  `binnedBuckets(el: {
    readonly samples?: readonly LyraHistogramSample[] | null;
    readonly distribution?: LyraHistogramDistribution | null;
    readonly bins: number;
    readonly binEdges?: readonly number[] | null;
    readonly values: readonly number[];
  }): HistogramBucket[]`

- **`components-charts-chart-lite-chart-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js`.
  `LyraLiteChartTimeComparison {
    readonly series?: Readonly<Record<string, { readonly dash?: boolean | readonly number[]; readonly tolerance?: number; readonly boundOnly?: boolean }>>;
    readonly bands?: readonly { readonly lower: string; readonly upper: string; readonly label: string; readonly opacity?: number }[];
    readonly format?: (time: number, rows: readonly LyraLiteChartTimeReading[]) => string;
  }`
  `LyraLiteChartTimeReading {
    readonly id: string;
    readonly label: string;
    readonly sampleTime: number | null;
    readonly value: number | null;
  }`
  `LyraLiteChartBarInteraction = 'point' | 'category'`
  `LyraLiteChartExportFormat = 'csv' | 'svg' | 'png'`
  `LyraLiteChartExportOptions extends LyraCsvTextOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly lineEnding?: string;
    readonly standalone?: boolean | undefined;
  }` — `lr-data-view`'s `exportData()` options: the inherited CSV fields shape CSV text, and
  `standalone: true` returns the chart's `exportStandaloneSvg()` form instead of its raw SVG.
  The same module exports the shared `LyraChartSnapshotOptions` interface.
  `LyraLiteChartCategoryActivateDetail {
    readonly index: number;
    readonly label: string;
  }`
  `LyraLiteChartZoomDetail {
    readonly zoomed: boolean;
    readonly range?: LyraChartCategoryRange;
  }`
  `LyraLiteChartSeries {
    readonly nullStyle?: LyraLiteChartNullStyle;
    readonly label: string;
    readonly data: readonly (number | null)[];
    readonly color?: string;
    readonly colors?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/charts/chart/lite-chart.class.js`.
  `LyraLiteChartTableCellContext {
    kind: LyraLiteChartTableCellKind;
    datasetIndex: number | null;
    index: number;
    label: string;
    seriesLabel: string | null;
  }`

- **`components-charts-chart-3d-chart-3d-contracts`** — Data, axis, camera and event types for `lr-chart-3d`.
  `Chart3dType` is `'scatter' | 'bubble' | 'line'`. Import the types with `import type` from
  `@aceshooting/lyra-ui`, or from `@aceshooting/lyra-ui/components/charts/chart-3d/chart-3d.class.js`.
  `LyraChart3dColumns {
    readonly ids: readonly string[];
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly z: Float32Array;
    readonly size?: Float32Array;
    readonly category?: Uint16Array;
    readonly categories?: readonly string[];
    readonly labels?: readonly string[];
  }`
  `LyraChart3dAxis {
    readonly label?: string;
    readonly unit?: string;
  }`
  `LyraChart3dCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: { readonly x: number; readonly y: number; readonly z: number };
  }`
  `LyraChart3dRow {
    readonly id: string;
    readonly index: number;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly size?: number;
    readonly category?: string;
  }`
  `LyraChart3dSelectDetail {
    readonly id: string;
    readonly index: number;
  }`

## Optional chart palette foundations

`@aceshooting/lyra-ui/theme/options/charts.js` exports `LYRA_CHART_PALETTES`,
`getLyraChartPaletteTokens(name)` and `getLyraChartSeriesCue(index)`. The palette names are
`lyra`, `shadcn` and `material`; each has explicit `light` and `dark` data with eight categorical
colors, three sequential stops, and three diverging stops. These are Lyra's own presets. The
categorical set is shared across looks to retain the existing contrast and color-vision separation;
ordered ramps match each look and are also selected by that look’s stylesheet/runtime definition.
The module is pure data/helpers with no chart engine or DOM access.

```js
import { applyLyraStyleScope } from '@aceshooting/lyra-ui/theme.js';
import { getLyraChartPaletteTokens } from '@aceshooting/lyra-ui/theme/options/charts.js';

applyLyraStyleScope(panel, {
  mode: 'dark',
  overrides: getLyraChartPaletteTokens('material'),
});
```

The returned immutable token map composes with other `overrides` using object spread. Existing
canvas charts and `lr-lite-chart` both consume its `--lr-theme-color-chart-1..8` inputs; explicit
series colors and component-local color hooks retain their existing precedence. Scale inputs are
`--lr-theme-color-chart-sequential-1..3` and `--lr-theme-color-chart-diverging-1..3`. Stop 1 is low,
stop 2 is the midpoint and stop 3 is high. Changing chart presets does not change the look or accent.

For custom canvas/SVG drawings, `@aceshooting/lyra-ui/theme/chart-palette.js` exports
`resolveLyraChartPalette(scope, { mode, palette? })` and
`sampleLyraChartScale(scope, scale, position)`. Supply the resolved `light`/`dark` mode explicitly;
`palette` chooses fallback data for missing or invalid scoped tokens. `scope: null` returns
DOM-free preset colors. With a scope, the resolver reads live tokens and resolves CSS expressions
before returning concrete colors safe for both canvas and SVG. Re-resolve after theme changes.

```js
import { resolveLyraChartPalette, sampleLyraChartScale }
  from '@aceshooting/lyra-ui/theme/chart-palette.js';

const palette = resolveLyraChartPalette(panel, { mode: 'dark', palette: 'material' });
const color = sampleLyraChartScale(panel, palette.diverging, 0.75);
context.fillStyle = color;
svgMark.style.fill = color;
```

Sampling uses sRGB interpolation, clamps positions to `0..1`, maps non-finite values to zero,
and returns the exact midpoint at `0.5`. Normalize your numeric domain before sampling; a
meaningful diverging center need not be the arithmetic middle of your domain. Six-digit hex and plain
`rgb()` stops interpolate without a DOM read; with no DOM, other color syntaxes return the nearest stop.
`lr-heatmap` retains its two-endpoint defaults; its `cellColor` callback can consume a precomputed
sampled scale when three-stop or diverging encoding is needed. Resolve/sample once per ramp,
then index cached colors from the callback, avoiding DOM probes per cell.

Use labels and accessible data alongside colors. `getLyraChartSeriesCue(index)` supplies a stable
eight-entry `{ marker, dash }` cycle for custom renderers: `circle`, `square`, `triangle` and
`diamond`, each solid or dashed. Pass a copied `dash` array to canvas `setLineDash()` or join it
for SVG `stroke-dasharray`; render the marker in the chart and its legend. Cues do not install
patterns or change component defaults. Existing charts retain their accessible tables and forced
color encodings. Sequential low-intensity fills and diverging centers may blend into the surface;
show values, labels, or boundaries wherever the distinction conveys information. Do not use
these fills as text colors or assume a color-only plot is accessible.

Ordered scales have a separate contract from categorical series: sequential stop luminance
decreases in light mode and increases in dark mode, with at least 3:1 tonal range between the
endpoints. A diverging midpoint is near-neutral and lighter than both endpoints in light mode,
darker in dark mode; each arm spans at least 3:1 from that midpoint. These are scale-range checks,
not foreground-on-surface contrast guarantees. The eight categorical series retain their 3:1
surface contrast and color-vision separation checks. Use a qualified categorical color or a
separately contrast-tested outline for a required mark boundary; magnitude fill alone is insufficient.

Raw Chart.js datasets accept scoped CSS colors for background, border, point and
hover paint. Use `var(--lr-color-brand)`, `color-mix(...)`, or `light-dark(...)`
as a scalar color, an indexable array entry, or a color callback's return value.
The chart resolves them in its own theme scope and redraws after a theme change.
Canvas gradients, patterns, and the original configuration retain their identities
through color resolution.
