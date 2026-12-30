<!-- GENERATED from llms/charts/lr-chart.md -->

# `lr-chart`

- **Import** `import '@aceshooting/lyra-ui/components/lr-chart.js';` (stable alias, registers tag)
- **Class** `LyraChart`, unregistered from `@aceshooting/lyra-ui/components/charts/chart/chart.class.js`
- **Family** `components/charts/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md)
- **Deprecations** none
- **Optional peers** `chart.js`; `chartjs-plugin-annotation`, `chartjs-plugin-datalabels`, `chartjs-plugin-zoom` only for extra features — see `llms/peers.md`
- **Themeable via** 19 parts, 55 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `canvas`: `--lr-chart-canvas-hover-outline-color`, `--lr-chart-canvas-hover-outline-width`
- [Shared guides](../index.md#library-wide-topics)

---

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
representatives additionally emit `lr-datum-activate` with declared-series index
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
`components/lr-chart.js`: the latter is `<lr-chart>`'s registration entry, so it defines the element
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
`resetZoom()`), `lr-datum-activate` (fired when pointer input lands on an intersecting data
point/segment, when a generated-table value is activated, or when Enter/Space activates the
keyboard-current canvas datum; `detail: { kind, datasetIndex: number, index: number, label: string |
undefined, value: unknown }`). For scatter/bubble points, `label` prefers the per-point label and
`value` is the complete `LyraChartPoint`, including optional `r`, `id`, and `label`. A primitive
`id` survives the same pointer, data-table, and keyboard activation paths; invalid ids are omitted.
`kind` is `'bar'|'point'|'segment'|'slice'`. A canvas line chart reports `segment`, while an SVG lite line chart activates a point mark and reports `point`. For scatter/bubble, the event carries the `LyraChartPoint` value,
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

`lr-datum-activate` still accompanies activation and keeps its plotted-index meaning. While replacement/refinement is pending, actions on the committed visible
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
tokens `--lr-chart-legend-gap` (default `var(--lr-space-xs)`), `--lr-chart-legend-margin-block-start`
(default `0`, block-start margin above the legend), `--lr-chart-legend-padding` (block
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
`--lr-chart-canvas-hover-outline-width` (default `var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`) — the width of
an interactive `[part="canvas"]`'s own `:hover` outline (non-interactive canvases — `config.options.events: []`, or disabled tooltips without zoom or sync — omit the hover outline while keeping `:focus-visible`). Unlike the tokens above, this one is a real CSS
declaration on a DOM element (the outline is painted by the stylesheet, not by Chart.js), so it is
consumed directly with no `getComputedStyle` bridging; it is an inline `var()` fallback at the point
of use, so it can be set on the element or any ancestor, and left unset the outline is exactly the
`--lr-border-width-thin` it always was. `--lr-chart-canvas-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))`) independently controls that outline's color;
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
  palette fallbacks. A directly authored fill is used as-is; an unoverridden line or radar area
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
