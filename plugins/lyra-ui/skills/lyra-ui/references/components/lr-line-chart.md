<!-- GENERATED from llms/charts/lr-line-chart-and-typed-subclasses.md -->

# `lr-line-chart`

- **Import** `import '@aceshooting/lyra-ui/components/lr-line-chart.js';` (stable alias, registers tag)
- **Class** `LyraLineChart`, unregistered from `@aceshooting/lyra-ui/components/charts/chart/line-chart.class.js`
- **Family** `components/charts/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts.md)
- **Deprecations** none
- **Optional peers** `chart.js`; `chartjs-plugin-annotation`, `chartjs-plugin-datalabels`, `chartjs-plugin-zoom` only for extra features — see `llms/peers.md`
- **Themeable via** 19 parts, 55 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `canvas`: `--lr-chart-canvas-hover-outline-color`, `--lr-chart-canvas-hover-outline-width`
- **Documented with** `lr-bar-chart`, `lr-pie-chart`, `lr-doughnut-chart`, `lr-radar-chart`, `lr-polar-area-chart`, `lr-bubble-chart`, `lr-scatter-chart` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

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
[Synchronized categorical charts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/charts/charts-foundations.md#synchronized-categorical-charts). The other six default chart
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

**Events:** `lr-zoom` (`detail: { zoomed: boolean, range? }`), `lr-datum-activate` (`detail: { kind, datasetIndex,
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
`--lr-chart-canvas-hover-outline-color`, `--lr-chart-pattern-step`, `--lr-chart-band-opacity`, the legend layout tokens `--lr-chart-legend-gap`, `--lr-chart-legend-margin-block-start`, `--lr-chart-legend-padding`, `--lr-chart-legend-font-size`, `--lr-chart-legend-item-min-height`, `--lr-chart-legend-item-padding`, `--lr-chart-legend-swatch-size`, `--lr-chart-legend-swatch-radius`, plus `--lr-chart-legend-side-max` — all inherited from `LyraChart`, identical in meaning and default (see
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
`effectiveLocale` number format; CSV keeps the raw number.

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
