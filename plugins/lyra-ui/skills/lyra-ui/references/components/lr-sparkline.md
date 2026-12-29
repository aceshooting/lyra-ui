<!-- GENERATED from llms/data/lr-sparkline.md -->

# `lr-sparkline`

- **Import** `import '@aceshooting/lyra-ui/components/lr-sparkline.js';` (stable alias, registers tag)
- **Class** `LyraSparkline`, unregistered from `@aceshooting/lyra-ui/components/data/sparkline/sparkline.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `appearance` / `appearance` since `unreleased`; use property `fill-style`; removal not before `41.0.0` — appearance is reserved for the shared surface vocabulary; sparkline area treatment uses fill-style.
- **Optional peers** none
- **Themeable via** 5 parts, 6 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-sparkline`

Zero-dependency inline SVG trend chart (mirrors `<wa-sparkline>`). Its default allocation is one
`em` tall at a `4 / 1` aspect ratio, so it can sit directly in text; authored block size changes
both dimensions through the aspect ratio.

An empty or removed `data` attribute uses the `values` collection. With no usable fallback samples,
no trend path is rendered. Attribute removal preserves `null` property readback, and supplying later
space-separated samples restores the attribute-driven path.
Derived values reuse the input array identity. Reassign after changes, or call `requestUpdate()`
after mutating the current array, to refresh the projection.
Large inputs retain at most 500 plotted samples, using the first and last finite samples plus
bucket minima and maxima in source order. The accessible summary reports the full finite count
and actual final value. Admission scans the current array or numeric string once without keeping
a second full numeric array; this existing input path still performs synchronous work proportional
to input length. The generated summary announces a negative-zero final value as `0` and a nonzero
final value below `1e-18` in scientific notation. Invalid samples are omitted, so plotted positions refer to finite-sample order.

**Properties:**

- `fillStyle: 'gradient'|'line'|'solid' = 'solid'` (attribute `fill-style`, reflected) — `solid`
  fills the area below the stroke, `gradient` fades that fill toward the baseline, and `line`
  renders only the stroke. Deprecated `appearance` forwards to `fillStyle` without reflecting back
  onto the host attribute
- `curve: 'linear'|'natural'|'step' = 'linear'` (reflected) — straight segments, smooth cubic
  interpolation, or horizontal/vertical steps
- `data: string | null = ''` — space-separated finite numbers such as `"5 4 4 3 4 2 3"`; at least two
  finite values are required. Invalid/non-finite tokens are dropped, and a remaining series shorter
  than two values renders the named empty wrapper without an invalid SVG path
- `label: string = ''` — accessible name of the SVG, trimmed; blank uses a generated summary
- `trend?: 'positive'|'negative'|'neutral'` (reflected) — selects semantic Lyra-token defaults for
  the line and fill. The public color custom properties below always override it

**Additive Lyra extensions:**

- `values: readonly number[] = []` (attribute: false) — property-only programmatic data source used
  while `data` is empty; foreign/non-array assignments, including a revoked proxy, render the empty
  state rather than throwing. Only own numeric data elements are read: holes, accessor-backed
  elements (never invoked) and inherited prototype values are skipped. An array whose length
  exceeds 1,000,000 is scanned through its present index keys, at most 1,000,000 of them, so a huge
  sparse length does no work for its holes
- `mark: LyraSparklineMark = 'line'`, where `LyraSparklineMark = 'line'|'bar'` (reflected) —
  chooses line/path versus bounded rectangle geometry. Fill treatment remains solely on the
  `fill-style` (`fillStyle`) axis
- `min?: number` (defaults to data minimum)
- `max?: number` (defaults to data maximum)
- `accessibleLabel: string | null = null` (attribute `aria-label`) — programmatic compatibility
  name for the additive `values` path. Naming precedence is an authored host `aria-label`
  (including an intentional empty value), then nonempty `label`, then a nonempty programmatic
  `accessibleLabel`, then the localized generated summary

**Prepared whole-source input:**

- `preparedData: LyraPreparedSeriesData | null = null` (attribute: false) — accepts exactly one
  ordered series with at most 500 semantic samples. While non-null it takes precedence over
  `data` and `values`, without reading either legacy input. Clearing it restores the legacy route.
  Invalid, accessor-backed, multiseries or oversized descriptors show localized unavailable text
  through `status`; they are never resampled or replaced by the raw fallback.
- Geometry uses original numeric x positions against the full `xDomain`, mirrored for RTL, and
  the full `yDomain`; explicit `min`/`max` still override the y scale. Source-index order is kept
  even when x is nonmonotonic. `breakBefore` splits every curve mode and each fill, so gaps are
  never joined. Valid empty/all-invalid input remains an empty graphic.
- The generated accessible summary reports full valid/invalid counts, displayed sample count,
  full y domain and endpoint trend. The naming precedence above still applies.
- Assignment, including the same reference, or explicit keyless `requestUpdate()` recaptures
  mutable descriptors. Named presentation updates reuse the bounded capture. Disconnect releases
  captured geometry; reconnect captures it again. The property still retains the caller's input
  and its closures until replaced or cleared.

Prepare data in host code with `prepareLyraSeriesData`, imported from
`@aceshooting/lyra-ui/utilities/data-preparation.js` (the same module exports
`LyraPreparedSeriesData`). Preparation scans all source positions in bounded yielding chunks and
accepts an `AbortSignal`; the host owns that work, cancellation and assignment of the current
result. Sparkline never calls `getPoint` or `queryRange` and starts no asynchronous source request.
It adds no table, CSV or source-selection event.

**Events:** none.

**Slots:** none.

**CSS parts:** `sparkline` is the outer SVG, `fill` is the
area: a path for the solid fill style, a group with the gradient and its path for the gradient one (color it
with the fill color tokens, on the host or on this part; a `fill` property on the part changes only a solid area), `line` is the stroke path, and the additive `bar` is each
extension-mode rectangle up to 64 samples. From 65 samples on, one `bar` path draws all bars, so `fill` still
applies but the geometry of a rectangle, such as `rx`, does not. `status` is the visible invalid-prepared-input message.

**Themeable custom properties:** `--fill-color` (area/gradient stop color), `--line-color` (stroke
color), and `--line-width` (stroke width). Each reads through the live CSS cascade; line/fill
default to the selected `trend`'s semantic Lyra tokens and `--line-width` falls back to
`--lr-border-width-medium`. Declare `--line-width` on the sparkline itself because this unprefixed name can also reach other elements that read it.
The scoped aliases `--lr-sparkline-line-color`, `--lr-sparkline-fill-color` and
`--lr-sparkline-line-width` take precedence over the mirrored tokens.

**Optional peer deps:** none.

```html
<lr-sparkline
  fill-style="gradient"
  curve="natural"
  trend="positive"
  data="3 5 4 8 6 9 7"
  label="Revenue over the last seven days"
></lr-sparkline>
```

**Known gotchas:**

- The semantic `role="img"` and accessible name live on the SVG that owns the graphic. `label` is
  applied exactly. When neither naming property is present, the `data` and `values` paths both
  synthesize the same localized, effective-locale summary ("Trend of N values, last X"); a blank
  host `aria-label` is ignored, and only an authored empty `aria-label=""` leaves the SVG
  presentational. Invalid `preparedData` renders `[part="status"]` and sets the `unavailable`
  custom state, under which the host sizes to that message instead of the inline chart box.
- flat data (every value equal, so the auto-computed range spans zero) now renders a centered
  midline/mid-height bars instead of collapsing every point to the bottom edge, and a single-value
  additive `values` series renders a visible flat line. Mirrored `data` deliberately requires two
  values. Every legacy rendering mode (`mark="line"` with any fill style, or `mark="bar"`)
  retains at most 500 finite samples from `values` or numeric `data`: the first and last finite
  samples plus each source bucket's minimum and maximum, deduplicated and kept in source order.
  Buckets follow array positions or token offsets in the source string; plotted x positions follow
  finite-sample order. Values are never averaged, and global extrema are retained, so the automatic
  scale covers the full finite input range. `mark="bar"` renders at most 500 `<rect>`s; line marks
  bound the sample count in their path geometry. Prepared input is already bounded and is not
  reduced again.
- Point order mirrors under RTL while the numeric sample order remains unchanged. There are no
  animations, so reduced-motion mode needs no alternate timing branch.
- **9.0 migration:** rename additive `type="bar"`/`"line"` to `mark="bar"`/`"line"`. Replace
  `type="area"` with `mark="line" fill-style="solid"`. `values` is now property-only, matching its
  array type; use mirrored `data` for declarative space-separated samples.

---
