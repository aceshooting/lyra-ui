<!-- GENERATED from llms/data/lr-gauge.md -->

# `lr-gauge`

- **Import** `import '@aceshooting/lyra-ui/components/lr-gauge.js';` (stable alias, registers tag)
- **Class** `LyraGauge`, unregistered from `@aceshooting/lyra-ui/components/data/gauge/gauge.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `showThresholds` / `show-thresholds` since `unreleased`; use property `with-thresholds`; removal not before `41.0.0` — Optional parts that are off by default use the with- prefix.
- **Optional peers** none
- **Themeable via** 7 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-gauge`

Dependency-free SVG radial, full-circle ring, or linear meter (no charting library).

Removing `label` omits the visible SVG label in radial, linear, and ring shapes and restores the
localized gauge name unless `aria-label` is authored. The property then reads `''`;
explicitly empty labels remain empty and later labels render normally.

Linear captions share the track width and ellipsize when their combined text exceeds it. The radial and ring shapes remain
square when constrained by their container.
Ring and radial values and labels use their rendered text bounds to stay inside the inner arc. Long labels shorten at whole
character clusters, and the tooltip and accessible meter retain the complete label and value.

**Properties:**

- `value: number = 0`
- `min: number = 0`
- `max: number = 100`
- `shape: GaugeShape = 'radial'`, where `GaugeShape = 'radial'|'ring'|'linear'` (reflected —
  `radial` is a 270° sweep; `ring` is a
  full circle that begins at 12 o'clock)
- `size?: LyraSize` (reflected, unset by default) — density tier on the library's one size ladder:
  `'2xs'|'xs'|'s'|'m'|'l'|'xl'`, or the Web Awesome / Shoelace spellings `'small'|'medium'|'large'`,
  which are accepted as authored rather than rewritten to the short form. A tier pins the host font
  size, and because the whole gauge box is expressed in `em` the frame, the stroke geometry and both
  SVG captions scale together — `8em` square for `radial`/`ring`, `12em` by `1.5em` for `linear`,
  each multiplied by that tier's font size. Leaving it unset keeps the inherited ambient text size
  and the exact geometry the gauge rendered before the ladder reached it, so existing markup is
  untouched. An unsupported value normalizes to the omitted state and removes the attribute.
- `label: string = ''`
- `valueText?: string` (attribute `value-text` — overrides both the visible text and the host's
  default `aria-valuetext`; an empty string falls back to the numeric `value`)
- `uncertain: boolean = false` (reflected) adds a diagonal hatch over the filled stroke in every
  shape while preserving the color selected by `variant` or `thresholds`. The accessible reading
  includes the localized uncertainty message alongside any caller-supplied value text.
- `withoutValue: boolean = false` (attribute `without-value`, not reflected) — omits the decorative
  `part="value"` caption, the same way an empty `label` already omits `part="label"`.
  `aria-valuenow`/`aria-valuetext` and the host's accessible name are unaffected either way, since
  the caption itself is always `aria-hidden`. The caption shows by default because a gauge's whole
  purpose is showing the reading it announces.
- `variant: LyraProgressVariant = 'brand'` (reflected) — the same shared semantic-tone vocabulary
  `<lr-progress-bar>` uses (`'neutral'|'brand'|'success'|'warning'|'danger'`). The fallback color
  whenever `thresholds` is empty or matches nothing.
- `thresholds: readonly LyraGaugeThreshold[] = []` (attribute: false) — `LyraGaugeThreshold {
  readonly at: number; readonly variant: LyraProgressVariant }`. Value-to-variant color mapping:
  the LAST entry, after sorting by `at` regardless of authored order, whose `at` is `<=` the
  current `value` wins; an entry whose `at` is not a finite number never matches. The same rule
  serves a higher-is-worse domain like CPU load (`[{at: 0, variant: 'success'}, {at: 70, variant:
  'warning'}, {at: 90, variant: 'danger'}]`) and a higher-is-better one like battery charge
  (`[{at: 0, variant: 'danger'}, {at: 20, variant: 'warning'}, {at: 50, variant: 'success'}]`) —
  only the authored pairs differ.
- `withThresholds: boolean = false` (attribute `with-thresholds`, reflected; deprecated alias
  `showThresholds` / `show-thresholds`, not reflected) draws one tick at each distinct
  in-range threshold on a linear gauge. Both endpoints are eligible. The fill color continues
  to follow `thresholds` and the current `value`. Past 100 distinct in-range thresholds the ticks
  and their announcement are omitted rather than half-drawn. At most the first 10,000 `thresholds`
  entries are read; an entry that throws on read is skipped while its neighbors still apply.
- `target?: number` places a longer mark on a linear track at an optional reference value.
  A blank, non-finite, or out-of-range target is omitted. The target and thresholds use the range
  after normalizing reversed bounds. Both kinds of marks require a non-degenerate range.
- `targetKind: GaugeTargetKind = 'neutral'` (attribute `target-kind`) describes the target as a
  reference value (`'neutral'`), an inclusive lower limit (`'floor'`), or an inclusive upper
  limit (`'ceiling'`). It affects the text for the mark.

**Events:** none.

**Slots:** none.

**CSS parts:** `base` (the `<svg>`), `track`, `fill`, `value` (omitted while `without-value` is
set), `label` (rendered only while `label` is non-empty), `threshold` (each threshold tick),
`target` (the longer target mark).

**Themeable custom properties:** `--lr-gauge-fill` (fill stroke; overrides `variant`/`thresholds`
entirely and falls back to the effective variant's shared semantic token —
`--lr-color-brand` by default). Each variant also has its own scoped fill, read as the innermost
fallback before the shared token so a consumer can retint one variant without `--lr-gauge-fill`'s
uniform override touching the others: `--lr-gauge-neutral-fill` (default `var(--lr-color-neutral-on-normal)`),
`--lr-gauge-brand-fill` (default `var(--lr-color-brand)`), `--lr-gauge-success-fill` (default
`var(--lr-color-success)`), `--lr-gauge-warning-fill` (default `var(--lr-color-warning)`), and
`--lr-gauge-danger-fill` (default `var(--lr-color-danger)`). `--lr-gauge-track-color` (default
`var(--lr-color-border)`) strokes the unfilled track. `--lr-gauge-uncertain-pattern` (default
`var(--lr-color-surface)`) sets the hatch stripe paint. Forced-colors mode uses system colors
for both the fill and the stripes.

**Optional peer deps:** none.

```html
<lr-gauge value="72" min="0" max="100" label="CPU"></lr-gauge>
<lr-gauge
  shape="ring"
  value="84"
  label="Coverage"
  style="--lr-gauge-fill: var(--lr-color-success)"
></lr-gauge>
<lr-gauge shape="linear" value="0.4" max="1" value-text="72°F"></lr-gauge>
<lr-gauge shape="linear" value="78" value-text="78%" label="Load" uncertain></lr-gauge>
<lr-gauge id="days-off" shape="linear" label="Days off" value="14" max="24"
  with-thresholds target="17" target-kind="floor"></lr-gauge>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-gauge.js';

  document.querySelector('#days-off').thresholds = [
    { at: 0, variant: 'danger' },
    { at: 12, variant: 'warning' },
    { at: 17, variant: 'success' },
  ];
</script>
<!-- compact dashboard meter: a slim, captionless, thresholded row -->
<lr-gauge
  shape="linear"
  size="xs"
  without-value
  aria-label="Spend"
  value="84"
  max="100"
></lr-gauge>
<!-- automatic threshold coloring: same rule, opposite direction -->
<lr-gauge id="cpu" value="82" label="CPU"></lr-gauge>
<script>
  cpu.thresholds = [
    { at: 0, variant: 'success' },
    { at: 70, variant: 'warning' },
    { at: 90, variant: 'danger' },
  ];
</script>
<lr-gauge id="battery" value="15" label="Battery"></lr-gauge>
<script>
  battery.thresholds = [
    { at: 0, variant: 'danger' },
    { at: 20, variant: 'warning' },
    { at: 50, variant: 'success' },
  ];
</script>
```

**9.0 migration:** rename geometry `type`/`GaugeType` to `shape`/`GaugeShape`, and formatted-value
`valueLabel` to the declarative `valueText`/`value-text`. There are no legacy aliases.

**Known gotchas:**

- In the radial and ring shapes, a `label` of several words that is too long for one line takes two,
  and the value moves up for it. Text that still does not fit, in any shape, is visibly abbreviated
  with an ellipsis instead of being compressed into unreadable hairline glyphs; a nested SVG
  `<title>` supplies the full hover tooltip, while the host accessible label and `aria-valuetext`
  retain the complete text.
- The host defaults to `role="meter"` for a finite, non-degenerate range and `role="img"`
  otherwise. An authored host role remains authoritative across value updates; removing it restores
  the generated default.
- Visible reference marks are included in the native tooltip and the meter's localized
  `aria-valuetext`. The `valueText` property supplies the visible caption and can replace the
  generated value text. An authored `aria-valuetext` controls the spoken reading directly.
  With either override or a reading that is unavailable, the marks are provided through the
  default `aria-description`. The author can set `aria-description` or `aria-describedby`
  to provide a custom description. The SVG and its captions are hidden from assistive technology.
- The text for the marks can be customized through `.strings`. Use `gaugeTarget`,
  `gaugeTargetFloor`, or `gaugeTargetCeiling` with `{target}`. Use `gaugeThresholds` with
  `{thresholds}` for the localized list of visible threshold values. Use `gaugeUncertain` for
  the uncertainty message, which appears in the accessible description when the gauge has no
  valid meter range.
- `thresholds` recolors the fill from `value` alone — no reactive application-state wiring needed
  for the common success/warning/danger case. It never rewrites the `variant` property or its
  reflected attribute; the resolved color is tracked separately so a component reading back
  `variant` always sees the value it set. `--lr-gauge-fill` still overrides both `variant` and
  `thresholds` unconditionally, for a color outside the shared semantic-tone vocabulary.
- no documented component-specific sizing custom property. The host box is fixed em values
  (`8em` radial/ring, `12em`/`1.5em` linear) against the host font size, so `size` is the supported
  way to step it; for a dimension off the ladder, set plain CSS `width`/`height` (or `font-size`)
  on the element instead. The linear track stretches to fill its allocation. The captions keep
  their proportions and size against the host font, including when the track narrows. Combine a
  small tier (or a small host `font-size`) with `without-value` for a slim,
  thresholded dashboard meter, matching `<lr-progress-bar size="xs">`'s footprint but with
  `role="meter"` and one `thresholds` array instead of a hand-written ratio-to-variant mapping.
- Divide-by-zero guarded, and radial/linear share one component via the `shape`
  attribute.
- non-finite `value` text remains blank unless `valueText` supplies a truthful fallback; that
  fallback is included in the generated `role="img"` accessible name. Non-finite `min`/`max` use finite default domain
  bounds. The fill and `aria-valuenow` clamp to that domain. The numeric caption and the
  generated text with reference marks use the actual finite reading.

---
