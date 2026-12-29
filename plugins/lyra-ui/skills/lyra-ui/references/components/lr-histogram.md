<!-- GENERATED from llms/charts/lr-histogram.md -->

# `lr-histogram`

- **Import** `import '@aceshooting/lyra-ui/components/lr-histogram.js';` (stable alias, registers tag)
- **Class** `LyraHistogram`, unregistered from `@aceshooting/lyra-ui/components/charts/chart/histogram.class.js`
- **Family** `components/charts/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md)
- **Deprecations** none
- **Optional peers** `chart.js`; `chartjs-plugin-annotation`, `chartjs-plugin-datalabels`, `chartjs-plugin-zoom` only for extra features — see `llms/peers.md`
- **Themeable via** 19 parts, 55 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `canvas`: `--lr-chart-canvas-hover-outline-color`, `--lr-chart-canvas-hover-outline-width`
- [Shared guides](../index.md#library-wide-topics)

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
  samples across filter changes. Supply 2–1,001 strictly increasing boundaries; `-Infinity` is
  accepted as the first boundary and `Infinity` as the last when at least one finite boundary is
  present (open-ended outer bars format as `< hi`/`≤ hi` and `≥ lo`/`> lo`). For example,
  `[0, 20, 60, 100]` gives [0, 20), [20, 60), and [60, 100] under default `bin-closure="left"`.
  Values outside finite outer boundaries are excluded unless `with-tail-bins` is set, and empty
  intervals keep their positions. Invalid boundaries show the unavailable state. Clear the
  property to restore automatic equal-width bins.
- `binClosure: LyraHistogramBinClosure = 'left'` (attribute `bin-closure`, reflected) chooses
  whether interior bins are lower-inclusive `[lo, hi)` (`'left'`, final bin closed) or
  upper-inclusive `(lo, hi]` (`'right'`, first bin closed).
- `withTailBins: boolean = false` (attribute `with-tail-bins`, reflected) renders
  `belowCount`/`aboveCount` from a prepared `distribution` or outliers outside finite `binEdges`
  as open-ended underflow (`< first`) and overflow (`> last`) bars, retaining zero-count tail bars
  when the corresponding outer boundary is finite so tail slots stay aligned across filter changes.
- `binLabelFormatter?: LyraHistogramBinLabelFormatter` is a property-only callback
  `(lower, upper, upperInclusive, index, count) => string` for the category labels of automatic, fixed and
  prepared histogram bins. The callback receives exact numeric bounds, whether the upper edge is
  inclusive, the zero-based bin index, and the bin's observation count (existing 1–4 argument
  formatters continue to work unchanged). For automatic or fixed bins with edges 0, 20 and 40,
  label the intervals `[0, 20)` and `[20, 40]` under the default `'left'`, or `[0, 20]` and
  `(20, 40]` under `'right'`. Both renderers use the labels in the plot and data table.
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
  hides the `limit` notice: the distribution summary, and the notice that samples, zones or category
  colors beyond the input limit were left out. It stays
  available to assistive technology, either in the description of the plot or as a visually hidden notice. Announcements are unchanged.
- `zones: readonly LyraHistogramZone[] = []` colors ungrouped bars by their numeric lower edges.
  `LyraHistogramZone { readonly from: number; readonly color: string }`.
  The highest finite threshold at or below the lower edge supplies the color. Earlier bins use
  the default series color. Category stacks use their category colors.
- `lr-datum-activate` includes `binRange: readonly [number, number]` and
  `upperInclusive: boolean` alongside `kind`, `datasetIndex`, `index`, `label`, and `value`.
  For a sample `x` and endpoints `[lo, hi]`, filter with
  `x >= lo && (upperInclusive ? x <= hi : x < hi)` by default. Replace `x >= lo` with `x > lo`
  for the overflow bar under either closure. With `bin-closure="right"`, also use `x > lo`
  for every automatic or fixed bin after the first in-range bin. That first bin has index 0,
  or 1 if an underflow bar precedes it. Constant input with automatic boundaries produces
  one inclusive bin with equal endpoints.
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
  [Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts/charts-foundations.md#synchronized-categorical-charts). Matches use the generated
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
  observed `domain` (null only without valid observations), strict increasing `edges` (allowing
  `-Infinity` as the first edge and `Infinity` as the last when at least one finite edge is
  present, matching `binEdges`),
  exact `binCounts`, `belowCount` and `aboveCount`. There are at most 1,000 bins and 1,001 edges;
  valid empty input may have no edges. Every occupied interval and represented extremum must
  agree with the observed domain and counts. Accessors, sparse arrays and malformed descriptors
  are rejected without invoking getters. All bins must fit effective `maxRecords` (2–1,000) and
  the inherited rectangular accessible-table and metadata budgets; no bins are sampled or merged.
- Plot, table, CSV and `binnedBuckets()` expose the exact in-range bins. Prepared bins always
  use left closure regardless of `binClosure`. The last in-range bin includes its upper edge
  if that edge is finite.
  Below/above observations appear in the full summary alongside whole-source valid/invalid
  counts and the observed range. Enable `with-tail-bins` to show them as bars.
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

**Events:** `lr-zoom`, `lr-datum-activate`, `lr-datum-visibility-change-request`
(cancelable), `lr-datum-visibility-change`, `lr-legend-visibility-change-request` (cancelable), and
`lr-legend-visibility-change` — inherited; `lr-datum-activate`'s `index` is the bucket index and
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
`--lr-chart-canvas-hover-outline-color`, `--lr-chart-pattern-step`, `--lr-chart-band-opacity`, the legend layout tokens `--lr-chart-legend-gap`, `--lr-chart-legend-margin-block-start`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`, `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`, `--lr-chart-legend-swatch-size`, `--lr-chart-legend-swatch-radius`, plus `--lr-chart-legend-side-max` — inherited from `LyraChart`, identical in meaning, together with the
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
