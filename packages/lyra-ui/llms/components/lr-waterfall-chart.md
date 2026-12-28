<!-- GENERATED from llms/data/lr-waterfall-chart.md -->

# `lr-waterfall-chart`

- **Import** `import '@aceshooting/lyra-ui/components/lr-waterfall-chart.js';` (stable alias, registers tag)
- **Class** `LyraWaterfallChart`, unregistered from `@aceshooting/lyra-ui/components/data/waterfall-chart/waterfall-chart.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `selectedId` / `selected-id` since `unreleased`; use property `selected-key`; removal not before `41.0.0` — The value is a step key, and other collections name such a value a key.
- **Deprecated property** `showConnectors` / `show-connectors` since `unreleased`; use property `without-connectors`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Deprecated property** `showTable` / `show-table` since `unreleased`; use property `with-data-table`; removal not before `41.0.0` — Charts share the name with-data-table for the visible data table.
- **Deprecated property** `showValues` / `show-values` since `unreleased`; use property `without-values`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 21 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-waterfall-chart`

Peer-free inline SVG waterfall bridge chart for financial variance, budget attribution, and
cumulative feature-contribution (SHAP) breakdowns. Sequential `delta` bars float from the previous
running total and connect via dashed bridge lines into baseline-anchored `subtotal` and `total`
bars, handling all-positive, all-negative, zero-crossing, and zero-delta values cleanly.

Positive, negative, subtotal, neutral, and total bars pair semantic colors with distinct SVG
`<pattern>` hatch/dot encodings so differences remain legible for colorblind readers and under
`@media (forced-colors: active)`. Every bar participates in RTL-aware roving-tabindex keyboard
navigation, updates the live inspection readout, and mirrors into an accessible `Step` / `Delta` /
`Running Total` table that screen readers can always inspect and sighted users can reveal via the
table toggle.

`steps` is an owned collection: each assignment is detached into a frozen snapshot bounded to
10,000 source entries; up to 200 valid steps render, with a localized `limit` notice when truncated
or when the admission bound is exceeded.

**Properties:**

- `steps: readonly LyraWaterfallStep[] = []` (property only) — ordered steps forming the waterfall
  bridge. Malformed entries or missing/blank labels are skipped without breaking valid neighbors.
- `orientation: LyraWaterfallOrientation = 'vertical'` (attribute `orientation`, reflected) —
  `'vertical'` (columns along the inline axis) or `'horizontal'` (rows stacked top-to-bottom).
  Invalid values normalize to `'vertical'`.
- `withoutConnectors: boolean = false` (attribute `without-connectors`, reflected) — leaves out the
  dashed bridge connectors from each bar's ending total to the next bar.
- `withoutValues: boolean = false` (attribute `without-values`, reflected) — leaves out the formatted
  value labels beside each bar.
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — omits the built-in
  polarity and total legend.
- `withDataTable: boolean = false` (attribute `with-data-table`, reflected) — toggles visual presentation of
  the accessible `Step` / `Delta` / `Running Total` data table below the chart. The always-rendered
  `table-toggle` header button switches it too (no opt-in `data-table-toggle` property is needed).
- `showConnectors: boolean = true` (attribute `show-connectors`), `showValues: boolean = true` (attribute
  `show-values`) and `showTable: boolean = false` (attribute `show-table`) — deprecated; use the three
  properties above, the first two with the opposite meaning.
- `formatValue?: (value: number, step?: LyraWaterfallStep) => string` (property only) — custom value
  formatter. Unset, throwing, or nullish results fall back to `Intl.NumberFormat(effectiveLocale)`
  with explicit signs (`+`/`-`) for non-zero deltas.
- `selectedKey: string = ''` (attribute `selected-key`) — identifier of the currently selected step;
  `''` while none is selected.
- `selectedId?: string` (attribute `selected-id`) — deprecated; use `selectedKey` (`selected-key`).
  It still reads `undefined` while none is selected.
- `label?: string` (attribute `label`) — accessible chart name. A host `aria-label` takes precedence.
- `emptyLabel?: string` (attribute `empty-label`) — custom empty-state message when `steps` has no
  valid entries. Defaults to the localized `noData` copy.

`type LyraWaterfallStepKind = 'delta' | 'subtotal' | 'total'`

`type LyraWaterfallOrientation = 'vertical' | 'horizontal'`

`LyraWaterfallStep {
  readonly id?: string;
  readonly label: string;
  readonly value: number;
  readonly kind?: LyraWaterfallStepKind;
  readonly color?: string;
  readonly note?: string;
}`

`LyraWaterfallStepEventDetail {
  readonly id: string;
  readonly index: number;
  readonly step: LyraWaterfallStep;
  readonly kind: LyraWaterfallStepKind;
  readonly start: number;
  readonly end: number;
  readonly delta: number;
  readonly runningTotal: number;
}`

`LyraWaterfallHoverEventDetail {
  readonly id: string | null;
  readonly index: number | null;
  readonly step: LyraWaterfallStep | null;
  readonly kind: LyraWaterfallStepKind | null;
  readonly start: number | null;
  readonly end: number | null;
  readonly delta: number | null;
  readonly runningTotal: number | null;
}`

`LyraWaterfallChartEventMap {
  'lr-step-select': CustomEvent<LyraWaterfallStepEventDetail>;
  'lr-step-hover': CustomEvent<LyraWaterfallHoverEventDetail>;
}`

**Events:**

- `lr-step-select` (`CustomEvent<LyraWaterfallStepEventDetail>`) — fired when a bar is clicked or
  activated with `Enter` or `Space`. Detail payloads are detached and frozen.
- `lr-step-hover` (`CustomEvent<LyraWaterfallHoverEventDetail>`) — fired when pointer hover or
  keyboard focus moves onto a bar, and with all-`null` fields when inspection clears.

**Slots:** none.

**CSS parts:** `base`, `header`, `legend`, `legend-item`, `legend-swatch`, `legend-label`,
`table-toggle`, `plot-frame`, `plot`, `axis`, `baseline`, `connector`, `bar`, `bar-selected`,
`bar-label`, `bar-value`, `readout`, `table-wrap`, `table`, `empty`, `limit`

**Themeable custom properties:** `--lr-waterfall-positive-color` (default `var(--lr-color-success)`),
`--lr-waterfall-negative-color` (default `var(--lr-color-danger)`), `--lr-waterfall-total-color`
(default `var(--lr-color-brand)`), `--lr-waterfall-neutral-color` (default `var(--lr-color-neutral)`),
`--lr-waterfall-connector-color` (default `var(--lr-color-border-strong)`), `--lr-waterfall-height`
(default `auto`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-waterfall-chart.js';
</script>

<lr-waterfall-chart id="arr-bridge" label="Quarterly ARR bridge"></lr-waterfall-chart>

<script type="module">
  const chart = document.querySelector('#arr-bridge');
  chart.steps = [
    { id: 'open', label: 'Opening ARR', value: 1200, kind: 'total' },
    { id: 'new', label: 'New logos', value: 420 },
    { id: 'churn', label: 'Churn', value: -165 },
    { id: 'close', label: 'Ending ARR', value: 1455, kind: 'total' },
  ];
</script>
```

**Known gotchas:**

- **`subtotal` and `total` bars anchor at zero (`start = 0`).** If a `subtotal` or `total` step
  supplies a finite `value`, the bar rises or drops to that value and resets the running total
  there; if `value` is omitted or non-finite, it automatically uses the current running total.
  `LyraWaterfallStep` requires `value`, so TypeScript passes `value: Number.NaN` for that.
- **Explicit signs on deltas.** The default `Intl.NumberFormat` uses `signDisplay: 'exceptZero'`
  for `delta` steps (so positive deltas display `+420`, negative deltas `-165`, and zero `0`) and
  unsigned formatting for `subtotal`/`total` bars and running totals.
- **Keyboard navigation follows reading direction.** `ArrowRight`/`ArrowDown` move forward in LTR,
  while `ArrowLeft`/`ArrowDown` move forward in RTL; `Home`/`End` jump to the first/last bar,
  `Enter`/`Space` select the focused bar, and `Escape` clears active hover/focus inspection.
- **Zero-value deltas stay visible and focusable.** A `delta` of `0` draws a 2px hairline bar at the
  running total so keyboard users and pointer users can still inspect and select it.
- **Accessible table is always available to assistive technology.** When `with-data-table` is not set, the
  `<table>` stays in the DOM visually hidden so screen readers can browse exact numbers; toggling
  `with-data-table` reveals it visually with horizontal scroll containment for 320px viewports.
