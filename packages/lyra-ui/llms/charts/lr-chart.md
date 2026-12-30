## `lr-chart` (core)

The chart, lite-chart and box-plot data-table toggles share the resting style hooks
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
  announce. Some hundred entries are fine, thousands are slow: a change to 1,000, 3,000 or 10,000
  lines took about 0.25, 0.7 or 3 seconds in one measurement. Needs the optional `chartjs-plugin-annotation` peer, loaded on first actual demand, so a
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
  LyraChartPoint[]; readonly color?: string|readonly string[]; readonly borderRadius?:
  LyraChartBorderRadius; readonly maxBarThickness?: number; readonly stack?: string; ... }`.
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
  - `borderRadius?: LyraChartBorderRadius` sets a uniform pixel radius or per-corner object
    (`{ topLeft?, topRight?, bottomLeft?, bottomRight? }`) on bar series, overriding theme and
    `config.options` bar radius defaults.
  - `maxBarThickness?: number` caps bar thickness in CSS pixels on bar series.
  - `pointRadius` takes a single number (applied to every point) **or** an array matching `data`'s
    length that sizes each point independently — passed straight through to Chart.js, which
    supports both natively. Useful for emphasizing a single outlier or the latest reading without
    splitting the series in two.
  - `dash` dashes a line-type series' stroke: `true` draws the default `[4, 4]` dash, and an
    array is a custom canvas `setLineDash()` pattern in CSS pixels (`[8, 3, 2, 3]` for dash-dot,
    `[1, 3]` for dots), copied on admission. An empty array draws solid; an array with a negative
    or non-finite entry, or with more than 16 entries, falls back to the default dash. An authored
    dash wins over the forced-colors dash cycle. Every Chart.js-backed line or area chart
    (`lr-chart`, `lr-line-chart`, a mixed-type line series) honors it; a line series of
    `lr-lite-chart` has its own `dash`, whose `true` draws `6 4`.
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
  whole dataset continues to hide its ring. Accessible data and CSV export retain hidden values;
  the keys on the canvas leave out hidden datasets and slices.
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
  tick, tooltip, legend, and generated accessible-table values; the callback receives `(value,
  context, axis?)` where `context` is `'tick' | 'tooltip' | 'legend' | 'table'` and `axis` is
  `'x' | 'y' | 'y2' | 'r' | undefined`. Never runs against the categorical x-axis's own labels
- `y2ValueFormatter?: LyraChartValueFormatter` (attribute: false) — optional formatter dedicated to
  secondary `y2` axis ticks, tooltips, legends, data labels, table cells, and exports; falls back
  to `valueFormatter` when unset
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
  `lr-datum-activate` use. A `tick` call carries `axis` but none of those four. A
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
- `area: boolean = false` — chart-wide default for whether line series fill the region under
  their line and radar series fill their polygon; a series's own `fill` overrides it, rendered
  with a translucent version of its color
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
  [Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts/charts-foundations.md#synchronized-categorical-charts). Only effective vertical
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
  total (not `0`). Bands belong to no stack and are not counted. The generated accessible table receives one formatted total column per stacked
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
- `withDataTable: boolean = false` (attribute `with-data-table`, reflected) — makes the always-available
  accessible data table visible rather than screen-reader-only.
  While the table is hidden, a series with more than 64 rows gives it an evenly spread sample of 64;
  a visible table shows them all.
- `dataTableToggle: boolean = false` (attribute `data-table-toggle`, reflected) — renders a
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
