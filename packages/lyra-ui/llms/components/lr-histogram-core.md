<!-- GENERATED from llms/charts/lr-histogram-core.md -->

# `lr-histogram-core`

- **Import** `import '@aceshooting/lyra-ui/components/lr-histogram-core.js';` (stable alias, registers tag)
- **Class** `LyraHistogramCore`, unregistered from `@aceshooting/lyra-ui/components/charts/chart/histogram-core.class.js`
- **Family** `components/charts/` [siblings](../index.md)
- **Status** `experimental` since `35.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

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
`binEdges: readonly number[] | null = null` (accepting `-Infinity`/`Infinity` outer bounds),
`binClosure: LyraHistogramBinClosure = 'left'` (`bin-closure`, reflected; `'left'` `[lo, hi)` or `'right'` `(lo, hi]`),
`withTailBins: boolean = false` (`with-tail-bins`, reflected; renders underflow/overflow tail bars, retaining zero-count tails on finite outer bounds),
`binLabelFormatter?: LyraHistogramBinLabelFormatter`
(receives `(lower, upper, upperInclusive, index, count)`), `samples: readonly LyraHistogramSample[] | null = null`,
`categoryColors: readonly (readonly [category: string, color: string])[] = []`,
`zones: readonly LyraHistogramZone[] = []`, `distribution: LyraHistogramDistribution | null = null`
(accepting `-Infinity`/`Infinity` outer bounds in `distribution.edges` matching `binEdges`),
`seriesLabel: string | undefined` (`series-label`), `withoutLimitSummary: boolean = false`
(`without-limit-summary`, reflected; the notice stays assistive-only), and
`roundedBars: boolean = false` (`rounded-bars`). The limits, precedence (`distribution`, then
`samples`, then `values`), unavailable states and the 64-category / 40,000-cell matrix ceiling
are those documented for `lr-histogram`, and so is the `limit` notice for data that an input limit left out.

**Chart properties:** `label: string | null = null`, `description: string | null = null`,
`height: string = '280px'`, `xLabel: string | null = null` (`x-label`),
`yLabel: string | null = null` (`y-label`), `withoutZeroBaseline: boolean = false`
(`without-zero-baseline`), `scaleType: LyraChartScaleType = 'linear'` (`scale-type`),
`maxRecords: number = 1000` (`max-records`; a `distribution` must fit every bin),
`withoutLegend: boolean = false` (`without-legend`, reflected), `withoutTooltip: boolean = false`
(`without-tooltip`, reflected), `legendPosition: LyraChartLegendPosition = 'top'` (`legend-position`;
`start`/`end` are logical, `left`/`right` stay physical under RTL, `auto` picks an end-side
legend above 480px and a bottom legend below), `hiddenDatasets`, `datasetKeys`,
`hiddenDatasetKeys`, `withDataTable: boolean = false` (`with-data-table`, reflected),
`dataTableToggle: boolean = false` (`data-table-toggle`, reflected), `syncGroup: string = ''`
(`sync-group`), `annotations` (x positions are zero-based bin indexes),
`axes: LyraChartAxes = 'both'`, `grid: LyraChartGrid = 'both'`, `valueFormatter` (tick, tooltip
and table surfaces) and `formatter`. `labels` and `datasets` are derived and read-only.

**Methods:** `appendSamples(values, maxSamples?)` with the same rolling-window semantics as
`lr-histogram`.

**Events:** `lr-datum-activate` (adds `binRange` and `upperInclusive`),
`lr-legend-visibility-change-request` (cancelable) and `lr-legend-visibility-change`.

**Slots:** `data-table`. **CSS parts:** `base`, `plot`, `limit`, `error`, plus the forwarded
`data-table`, `data-table-toggle`, `description`, `legend`, `legend-item`, `legend-item-hidden`,
`legend-swatch` and `sync-crosshair`. Bars paint from `--lr-histogram-fill-color-1`,
`--lr-histogram-fill-color-2`, `--lr-histogram-fill-color-3`, `--lr-histogram-fill-color-4`,
`--lr-histogram-fill-color-5`, and `--lr-histogram-fill-color-6` (with legacy `--fill-color-1`
through `--fill-color-6` accepted as fallback aliases), falling back to `--lr-chart-color-N`; the
`--lr-chart-*` tokens style the plot as on `lr-lite-chart`.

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
