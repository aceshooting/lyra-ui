<!-- GENERATED from llms/retrieval/lr-rag-eval-dashboard.md -->

# `lr-rag-eval-dashboard`

- **Import** `import '@aceshooting/lyra-ui/components/lr-rag-eval-dashboard.js';` (stable alias, registers tag)
- **Class** `LyraRagEvalDashboard`, unregistered from `@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 20 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `metric`: `--lr-rag-eval-dashboard-item-hover-bg`; `run`: `--lr-rag-eval-dashboard-item-hover-bg`; `slice`: `--lr-rag-eval-dashboard-item-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-rag-eval-dashboard`

At most 500 metric controls render (the active metric is always one of them); a longer list adds a localized `metrics-limit` part notice. Latest metric cards are computed in one pass over the admitted runs. Removing the `chart-height` attribute restores `220px`. The trend chart's `lr-datum-activate` and `lr-category-activate` stay inside. When a focused run, metric or slice control, or the trend chart holding focus, disappears, focus moves to a surviving control (its own group first), or to the region. `.strings` overrides reach every composed child.

Controlled RAG evaluation overview with latest metric cards, per-metric trends, evaluation slices,
and run history. The host computes metrics and owns evaluation execution. Metric cards show
localized no-data text if no run in the current slice provides a finite measurement. The default
entry registers `lr-lite-chart`, `lr-stat`, and `lr-empty` lazily on first render of the state that
uses them; `updateComplete` waits for that registration and each child's first render. For
server-rendered child markup, import those child entries before rendering.

**Properties:** `metrics: LyraRagEvaluationMetric[] = []` and
`runs: LyraRagEvaluationRun[] = []`
(attribute: false); `metricId: string = ''` (attribute `metric-id`; the first metric is used when
unset, while an id that matches no metric selects none, renders no chart and shows the localized
`metric-unavailable` state); `slice: string = ''`;
`headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`, the run-history heading sits one
level below; `'none'` keeps the visible text without heading semantics); `label?: string` (visible heading and
fallback overall-region name; a non-empty host `aria-label` makes the host the sole overall owner,
while an explicitly empty host label stays empty on the region);
`withoutChart: boolean = false` (attribute `without-chart`, reflected — omits the trend chart);
`chartHeight: string = '220px'` (attribute `chart-height`).

`LyraRagEvaluationMetric = { id, label, category, format? }`, where category is
`'retrieval' | 'generation' | 'system' | custom-string` and format is `'number' | 'percent'`; a
percent value is a fraction shown as-is, so 1.5 reads 150% and -0.2 reads -20%, matching the chart.
`LyraRagEvaluationRun = { id, label, metrics: Record<string, number>; slice?, timestamp?, metadata? }`.
The bounded run-history buttons share one Tab stop and move with ArrowUp/ArrowDown/Home/End;
activation still emits the existing run events.

Metrics and runs are canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before metric fallback, slice derivation/filtering, cards, charts,
history, counts, rendering, or actions. A metric row needs string `label` and `category` values; a
blank or non-string run `slice` adds no slice control.

At most the 500 most recent of the currently filtered runs (the array end is newest) render as
`run` buttons and feed the trend chart; a filtered set past that length renders a localized
`limit` notice after the run history rather than mounting an unbounded number of rows.
Input admission itself retains the newest bounded run tail and reports any earlier loss in
`input-limit`. Latest metric cards still consider every admitted filtered run, including a finite
metric outside the 500-row history window. Slice controls are capped at 500 including All: at most
499 named slices, reserving the selected slice when it exists. `slices-limit` reports the displayed
and full admitted slice counts. Run, metric, and slice projections are reused across presentation
updates; localized formatting remains live. Initial and reconnect omission notes are quiet;
later changed omissions are politely announced.

**Events:** `lr-metric-change-request` (`{ metricId }`), `lr-slice-change-request` (`{ slice }`) and
`lr-run-activate` (frozen `{ runId, run }`). All are controlled intents; the component does not mutate the
corresponding selection properties.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `heading`, `slices`, `slice`, `slice-selected`, `metrics`, `metric`,
`metric-selected`, `metric-category` (the caller-supplied category rendered visibly on each metric),
`chart`, `metric-unavailable` (an unmatched controlled `metricId`), `runs`, `runs-heading`, `run`,
`limit` (localized notice that only the most recent 500
filtered runs are shown), `metrics-limit` (localized notice that only the first 500 metric controls
are shown), `input-limit` (localized notice when `runs` or `metrics` exceeds the collection input limit), `slices-limit`, `empty`.

**Themeable custom properties:** `--lr-rag-eval-dashboard-selected-border-color` (default
`var(--lr-color-brand)`) — border color shared by the controlled active slice and metric.

All numbers use `effectiveLocale`. The chart is built from the
filtered run order; the host computes every metric and owns evaluation execution.
**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-rag-eval-dashboard.js";
```

**Pointer-state tokens:** `--lr-rag-eval-dashboard-item-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-rag-eval-dashboard-item-active-bg` for the slice, metric and run buttons.
