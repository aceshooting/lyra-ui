<!-- GENERATED from llms/data/lr-funnel.md -->

# `lr-funnel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-funnel.js';` (stable alias, registers tag)
- **Class** `LyraFunnel`, unregistered from `@aceshooting/lyra-ui/components/data/funnel/funnel.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `12.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-funnel`

Dependency-free conversion funnel (no charting library): an ordered set of stages, each drawn as a
bar whose length is that stage's share of the **first** stage, read top-to-bottom as progressive
drop-off. It sits beside `lr-gauge` and `lr-heatmap` as an analytics primitive rather than a general
chart type.

Supply `stages` and `comparison` as aggregate counts or measures computed across their complete
cohorts. A few stages can summarize one million underlying observations when each value includes
every applicable cohort member. The host or server performs the raw-event aggregation; the
component receives stage totals, and each comparison cohort normalizes to its own first stage.
The 500-stage rendering ceiling bounds stage cardinality independently of the observation count.

When a positive finite stage value divided by a positive finite baseline overflows to `Infinity`,
the main or comparison data fill clamps to 100%. Nonfinite input normalization, nonpositive-baseline
behavior, percentage and drop-off text, and overflow border styling keep their existing rules.

It is deliberately not a sorted bar chart: it normalizes to the first stage rather than to the data
maximum, draws no value axis, and reads as stage-to-stage retention rather than category comparison.
Reach for `lr-bar-chart`/`lr-lite-chart` when you actually want a value axis and category comparison.

The whole chart is plain HTML — stage names, absolute values, shares and drop-off percentages are
real text inside an `<ol>`, so there is no sighted-only drawing needing a separate transcript. The
list carries the accessible name; a host `aria-label` overrides `label`.
`stages` and `comparison` are owned collections: each assignment is detached into a frozen
snapshot of at most the first 10,000 source positions, and the getters return that snapshot.
Mutating the caller's array afterwards has no effect; assign a new array to publish a change.
Validation runs synchronously over the admitted positions, resolves at most the first 501 valid
stages to detect overflow and renders at most 500. A `stages` source longer than 10,000 positions
shows a localized `limit` notice with the admitted and source counts. A `comparison` source over the
limit shows a general `limit` notice.

**Properties:**

- `stages: readonly LyraFunnelStage[] = []` (property only; every share is measured against
  `stages[0]`)
- `comparison: readonly LyraFunnelStage[] = []` (property only — an optional baseline/peer cohort
  drawn behind each bar as a dashed outline, normalized to **its own** first stage so a cohort's
  funnel *shape* stays comparable against a baseline whose absolute volumes are not)
- `comparisonLabel: string = ''` (attribute `comparison-label`; falls back to a localized generic
  label)
- `label: string = ''` (accessible name for the stage list)
- `withoutDropoff: boolean = false` (attribute `without-dropoff`, reflected) — omits the change
  from the previous stage otherwise rendered above each later stage.
- `sharePrecision: number = 0` (attribute `share-precision`; fraction digits for every share and
  drop-off percentage, clamped to `0`–`20`)
- `valueFormatter?: (value: number) => string` (attribute: false) — formats each stage's absolute
  value (`[part="stage-value"]`); shares and drop-offs stay percentages. A throwing formatter or a
  `null`/`undefined` result falls back to the locale number format; any other result is converted
  to text. Unset, the locale number format applies.

```ts
interface LyraFunnelStage {
  readonly label: string;
  readonly value: number;
  readonly color?: string; // CSS color; unparseable values fall back to --lr-funnel-bar-color
}
```

At most 500 valid stages render, each as its own bar row; a `stages` array past that length renders
a localized `limit` notice after the list rather than mounting an unbounded number of bars. Every
stage's share is still measured against the true first stage regardless of truncation.

**Events:** none.

**Slots:** none.

**CSS parts:** `base`, `stages` (the `<ol>`), `stage`, `dropoff`, `stage-header`, `stage-label`,
`stage-value`, `stage-share`, `comparison-value`, `track`, `bar`, `bar-overflow` (a second token on
`bar` when the stage exceeds the first stage), `comparison-bar`, `empty`, `limit` (localized notice
shown when `stages` exceeds the 500-stage render ceiling or the 10,000-position admission bound, or
`comparison` exceeds that bound)

**Themeable custom properties:** `--lr-funnel-bar-color` (default `var(--lr-color-brand)`),
`--lr-funnel-comparison-color` (default `var(--lr-color-border-strong)`), `--lr-funnel-track-color`
(default `var(--lr-color-surface-raised)`), `--lr-funnel-bar-size` (track thickness, default
`var(--lr-size-1-5rem)`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-funnel.js';
</script>

<lr-funnel id="signup" label="Self-serve signup" share-precision="1"></lr-funnel>

<script type="module">
  const funnel = document.querySelector('#signup');
  funnel.stages = [
    { label: 'Visited pricing', value: 12480 },
    { label: 'Started trial', value: 4310 },
    { label: 'Converted to paid', value: 512 },
  ];
  // Normalized to ITS OWN first stage, so a 380-visitor account still compares against a
  // 12,480-visitor peer group.
  funnel.comparison = [
    { label: 'Visited pricing', value: 380 },
    { label: 'Started trial', value: 141 },
    { label: 'Converted to paid', value: 12 },
  ];
  funnel.comparisonLabel = 'Acme Corp';
</script>
```

**Known gotchas:**

- **Shares are of the first stage, not of the previous one.** `stage-share` answers "how much of the
  top of the funnel is left here?"; the separate `dropoff` row answers "what changed since the
  previous stage?". Both are rendered because the percentage is usually the interesting number and
  the absolute count is the credibility check.
- **A zero or negative first stage cannot define a share.** Every `stage-share` is omitted, every bar
  is zero-length, and only the absolute values render. Nothing is silently divided by zero and no
  `NaN` reaches the geometry.
- **A stage larger than the first stage is legal** (funnel re-entry). Its share is reported
  truthfully above 100% in text, while the bar clamps to the track and gains the `bar-overflow` part
  token so you can style it.
- **Drop-off is omitted, not zeroed, when the previous stage is non-positive** — a change relative to
  zero is undefined.
- **A comparison series of a different length pairs by index.** Extra comparison entries are ignored;
  stages past its end simply get no comparison bar. A comparison series whose own first value is
  zero or negative draws nothing.
- **Malformed stage entries are omitted independently.** Non-record entries and records without a
  string `label` cannot suppress valid neighbors in either series. Accessor properties are never
  invoked; the caller's arrays are never rewritten.
- **A missing or non-finite `value` renders the localized `noData` text** in place of the number, with
  no share, drop-off or bar, so one bad row cannot take the chart with it and is never read as a
  measured zero.
- Values, shares and drop-off percentages all format through the component's effective locale
  (`locale` attribute, or an inherited one) — never a hardcoded `en`.
- Bars grow from the inline-start edge and every dimension is a logical property, so `dir="rtl"`
  needs no extra work. The component never sets its own `dir`.
- Layout responds to the **container** (`container-type: inline-size` on `base`), not the viewport:
  below roughly `18rem` of allocated width the stage name moves to its own line so the value and
  share stay together. Bar motion is a token-driven transition that stops under
  `prefers-reduced-motion`.
- No events, no interaction model, no zoom/pan. If you need a clickable funnel, wrap the element and
  handle clicks yourself.
