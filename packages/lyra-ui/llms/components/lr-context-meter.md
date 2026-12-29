<!-- GENERATED from llms/data/lr-context-meter.md -->

# `lr-context-meter`

- **Import** `import '@aceshooting/lyra-ui/components/lr-context-meter.js';` (stable alias, registers tag)
- **Class** `LyraContextMeter`, unregistered from `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 21 parts, 27 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `legend-swatch`: `--lr-context-meter-segment-color`; `segment`: `--lr-context-meter-segment-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-context-meter`

A segmented bar or ring that shows fixed capacity usage or each category's share of the observed
total. Supply absolute quantities and the component calculates their shares.

**Properties:**

- `thresholds: readonly LyraContextMeterThreshold[] = []` (`{ at, variant }`)
  (attribute: false) — capacity mode only: segments without their own `tone` take the variant of the
  last entry (by `at`) whose `at` is at most the used amount (in `total`'s unit, clamped to `total`),
  the same rule as `<lr-gauge>`'s `thresholds`; otherwise they stay `neutral`.
- `segments: ContextMeterSegment[] = []` (attribute: false, JS-only) — `{ label: string; value:
number; tone?: 'brand' | 'success' | 'warning' | 'danger' | 'neutral'; color?: string; disabled?:
boolean }[]`. `value` is an absolute quantity. In capacity mode it is measured against `total`.
  `color`, when supplied, is a sanitized arbitrary CSS color that takes precedence over `tone`.
  `disabled`, when set, marks that band non-actionable while `interactive` is set: its control
  renders genuinely disabled (no tab stop, no hover/press affordance) and activating it emits no
  `lr-segment-activate-request`. An optional field present with the value `undefined` counts as
  omitted; any other wrong-typed value skips that segment.
- `total: number = 0` — the full capacity segments are measured against (e.g. a model's context
  window size).
- `mode: ContextMeterMode = 'capacity'` (`'capacity' | 'proportion'`, reflected) — capacity mode
  measures usage against `total`. Proportion mode uses the sum of the normalized segment values,
  displays it in `[part="summary"]`, and exposes a group with the total and the breakdown.
  If every normalized segment value is zero, the track is empty and legend shares are zero.
- `unit: string = ''` — optional caller-provided wording appended to the proportion total, such as
  `"crossings"`. The `contextMeterProportionTotal` message controls the count and unit order.
- `shape: ContextMeterShape = 'bar'` (`'bar' | 'ring'`, reflected) — the v9 geometry name;
  `variant` remains reserved for semantic tone across Lyra.
- `label: string = ''` — overall accessible caption, e.g. `"128K context window"`. Also rendered
  visually (`[part="label"]`) when set.
- `withLegend: boolean = false` (attribute `with-legend`, reflected) — renders a static
  `[part="legend"]` key below the meter, one swatch/label pair per `segments` entry, each swatch
  painted from that segment's resolved `color`/`tone`. Without it a segment's own label is exposed
  only through a hover `title` (desktop-only, undiscoverable) and the visually-hidden breakdown
  list, so a meter split across more than two or three categories reads as unlabeled colour to a
  sighted user. By default it is presentational: it toggles nothing and emits nothing, mirroring
  `lr-sequence-strip`'s `withLegend`, and the whole subtree is `aria-hidden`, since `segment-list`
  already exposes the same names. While `interactive` is set its rows become the same filter
  buttons as the bands and the legend stays in the accessibility tree. Under
  `shape="ring"` the host stops being a fixed square so the key flows below the ring instead of
  being clipped.
- `legendDisplay: ContextMeterLegendDisplay = 'label'` (attribute `legend-display`) — what each
  legend row shows beside its swatch: `'label'` (the default), `'label-value'`, `'label-percent'` or `'label-value-percent'`, adding
  `[part="legend-value"]` and `[part="legend-percent"]` spans. The share is the same clamped ratio
  the bar or ring paints, so the key can never disagree with the band it stands for, and both
  numbers are formatted through `effectiveLocale`. Combinable rather than mutually exclusive,
  unlike `lr-chart`'s `label | value | percentage` legend vocabulary, because a part-to-whole key is
  ordinarily read as "count AND share". A foreign attribute value normalizes to `'label'`. No
  effect while `withLegend` is unset. In proportion mode the enabled legend always shows each
  label, count, and share.
- `valueFormatter?: (value: number, context: { readonly locale: string }) => string` (attribute:
  false) — formats every token count: the used/total summary, each segment's title and breakdown
  entry, and `[part="legend-value"]`. Same shape as `lr-budget-meter`'s `valueFormatter`; receives
  `effectiveLocale`. A throwing formatter or a `null`/`undefined` result falls back to the locale
  number format; any other result is converted to text.
- `proportionFormatter?: (share: number, context: { readonly locale: string }) => string`
  (property only) — formats the share in each visible `legend-percent` span. The share is the
  same unrounded fraction (0 to 1) the segment paints, and `locale` is the effective locale.
  Use it to display positive shares below 1% as `<1%` while rounding larger shares to whole
  percentages. When unset, throwing, or returning a nullish value, the legend uses its
  default locale percentage. Counts, segment geometry, tooltips and the hidden breakdown
  continue to use their normal formats.
- `interactive: boolean = false` (reflected) — opt-in filter mode. Every band, and every legend row,
  becomes a real `<button>` emitting the cancelable `lr-segment-activate-request`; the ring's arcs carry
  `role="button"` with their own tab stop and Enter/Space handling, since an SVG shape cannot be a
  native button. In this mode, and only in this mode, `[part="legend"]` drops `aria-hidden` so the
  rows are reachable, and the visually-hidden `[part="segment-list"]` steps aside because the
  buttons already expose the same label/count pairs with their pressed state attached. A band's
  inline size IS its share, so a small band is a small pointer target: pair `interactive` with
  `withLegend` where that matters, since the legend row is the same action at full row height. The
  ring's arcs share one bounding box, so a focused arc reports itself by dimming as well as by the
  shared focus outline — an outline alone cannot say *which* arc.
- `selectedIndices: readonly number[] = []` (attribute: false) — indexes rendered as
  `aria-pressed="true"` plus a `segment-selected`/`legend-item-selected` part token on both the band
  and its legend row; every other control renders `aria-pressed="false"`. Meaningful only while
  `interactive` is set. Uncontrolled by default: an activation nobody vetoes toggles the index here
  itself. `preventDefault()` on `lr-segment-activate-request` suppresses that write, which is how a consumer
  that owns the selection takes control. A synchronous assignment to `selectedIndices` also
  takes control of the selection. Non-integer and out-of-range entries are ignored.

Accessible summaries, segment tooltips, and ring titles format normalized nonnegative quantities
using `effectiveLocale` (up to three fraction digits, more below one, so a small quantity never reads
0). A host `aria-label`, else `label`, names the nested meter owner, which then speaks the generated
aggregate summary as its `aria-valuetext`.
In proportion mode that same label precedence names the group, whose description is the observed
total. Without a label, the total names the group.

```ts
import '@aceshooting/lyra-ui/components/lr-context-meter.js';

const meter = document.querySelector('lr-context-meter');
if (meter) {
  meter.mode = 'proportion';
  meter.label = 'Crossing types';
  meter.unit = 'crossings';
  meter.withLegend = true;
  meter.segments = [
    { label: 'Rail', value: 9, tone: 'brand' },
    { label: 'Road', value: 4, tone: 'warning' },
    { label: 'Other', value: 3, tone: 'neutral' },
  ];
}
```

**Events:** `lr-segment-activate-request` — a band or its legend row was activated while `interactive` is
set. `detail: { index: number; label: string; value: number }`, bubbling and composed like every
library event. **Cancelable, and a real veto point**: the default action is this component toggling
`index` in its own `selectedIndices`, so `preventDefault()` keeps the current selection and hands
that state entirely to the consumer. Never emitted in the default presentational mode. Because the
event dispatches synchronously *before* the write, a listener reading `selectedIndices` inside its
own handler sees the pre-activation value. Reentrant activation during dispatch is ignored.
Replacing the segment collection, disabling interaction, or disconnecting during dispatch cancels
the default write. `lr-segment-selection-change` reports the committed selection as
`{ selectedIndices: readonly number[] }` after a default toggle. The event is noncancelable.

When segment input exceeds the admission limit, `[part="limit"]` displays the retained and supplied
counts using the `contextMeterInputLimit` message. Later limit changes are announced politely.

**Slots:** none.

**CSS parts:** `base` (a `<div>` for `bar`, an `<svg>` for `ring`), `semantic` (the hidden semantic
node in capacity mode or the containing group in proportion mode), `summary` (the visible observed
total and optional unit in proportion mode), `track` (the unfilled/empty capacity), `segment` (one occupied segment — carries
`data-tone` and, for custom colors, `--lr-context-meter-segment-color`), `segment-list` (the hidden
category list), `segment-item` (one hidden category/value entry), `label`, and — only under
`withLegend` — `legend`, `legend-item`, `legend-swatch` (carrying the same `data-tone` and custom
color hook as `segment`) and `legend-label`, plus `legend-value` and `legend-percent` under the
matching `legendDisplay` settings. While `interactive` is set, `segment` and `legend-item` are
`<button>`s (a `role="button"` arc under `shape="ring"`) and a selected one carries a second part
token — `segment-selected` / `legend-item-selected` — because nothing but a pseudo-class may follow
`::part()`, so the state has to live in the part name. In forced-colors mode a selected legend row
is painted in the system highlight colors and keeps the keyboard focus outline. Two further state tokens join them, and they
compose: `segment-empty` / `legend-item-empty` on a band whose `value` is 0, and
`segment-disabled` / `legend-item-disabled` on a band whose `segments` entry sets `disabled`. The
empty pair is DERIVED and carries no built-in treatment — it is the hook for your own "nothing in
this bucket" styling, and a zero band stays actionable. The disabled pair is DECLARED: that control
renders genuinely disabled (no tab stop, no hover or press affordance) and activating it emits no
`lr-segment-activate-request`. Inertness is never inferred from a zero value, because a zero band is
legitimately clickable in a budget meter. All of these state tokens render only while `interactive`
is set; a presentational meter carries the bare `segment` and `legend-item` parts. Also `limit` (the notice showing how many segments were admitted when input exceeded the limit).

**Themeable custom properties:** `--lr-context-meter-segment-color` is set per segment when its
`color` field is supplied, and is read by both `segment` and its matching `legend-swatch` so the
two can never disagree. `--lr-context-meter-legend-gap` accepts a row/column gap shorthand
(default `var(--lr-space-2xs) var(--lr-space-s)`), and `--lr-context-meter-legend-margin-block-start`
(default `var(--lr-space-xs)`) separates the legend from the track.
`--lr-context-meter-gap` (default `var(--lr-space-xs)`) spaces the stacked parts of the bar shape and
`--lr-context-meter-legend-item-gap` (default `var(--lr-space-2xs)`) the swatch, label and count. `--lr-context-meter-legend-font-size` (default
`var(--lr-font-size-xs)`) and `--lr-context-meter-legend-color` (default `var(--lr-color-text-quiet)`)
style legend text. `--lr-context-meter-legend-swatch-radius` (default `var(--lr-radius-xs)`) rounds
the swatches, and `--lr-context-meter-legend-value-font-weight` and
`--lr-context-meter-legend-value-color` (both default `inherit`) style the absolute counts. `--lr-context-meter-legend-swatch-size` (default `var(--lr-size-0-625rem)`)
sizes a legend chip on both axes. Pill-style legend filters take `--lr-context-meter-legend-item-padding`
(default `0`, `var(--lr-space-2xs)` interactive), `--lr-context-meter-legend-item-radius` (default `0`,
`var(--lr-radius-xs)` interactive), and, for a selected interactive row,
`--lr-context-meter-legend-item-selected-bg` (a colour that the row's hover and press fills are mixed
from; unset leaves it unfilled) and
`--lr-context-meter-legend-item-selected-color` (held through hover and press; unset, those keep their
own), instead of
styling `::part(legend-item)` / `::part(legend-item-selected)`. The `bar`-shape track is independently retunable:
`--lr-context-meter-track-size` (default `var(--lr-size-0-5rem)`) is its block size (and so the
block size of its filled segments), `--lr-context-meter-track-radius` (default
`calc(var(--lr-radius) * 0.5)`) its corner radius, `--lr-context-meter-track-bg` (default
`color-mix(in srgb, var(--lr-color-border) 30%, transparent)`) the colour of its unfilled
remainder (the ring track's stroke too), and `--lr-context-meter-segment-seam-color` (default `var(--lr-color-surface)`) the
hairline seam painted between adjacent segments.
`--lr-context-meter-selected-ring-color` (default `var(--lr-color-text)`) and
`--lr-context-meter-selected-ring-width` (default `var(--lr-border-width-thick)`) paint the inset
ring marking a selected `bar`-shape band or legend row. It is drawn inward, because the track clips
its own overflow and an outward ring would be invisible, and it is a ring rather than an outline so
that it composes with the hover, press and focus outlines instead of being replaced by them — a
selected band stays visibly selected exactly while it is being pointed at or focused, and its focus
ring stays intact. `--lr-context-meter-selected-arc-stroke` (default `16`, in this component's
`0 0 100 100` viewBox units) is the stroke width of a selected `ring`-shape arc: every arc shares
one bounding box, so a selected arc reports itself by thickening in place rather than by an outline
that would trace the whole ring identically for every selection.
`--lr-context-meter-disabled-opacity` (default `var(--lr-opacity-disabled)`) dims a band or legend row whose entry sets
`disabled`; the band keeps its own colour, since that colour is the datum. Each `data-tone` band
color is independently retintable, scoped to just this component rather than the shared token
every other component also reads: `--lr-context-meter-tone-brand-bg` (default
`var(--lr-color-brand)`), `--lr-context-meter-tone-success-bg` (default `var(--lr-color-success)`),
`--lr-context-meter-tone-warning-bg` (default `var(--lr-color-warning)`) and
`--lr-context-meter-tone-danger-bg` (default `var(--lr-color-danger)`) — each read by the bar
segment, its legend swatch, and (as the `stroke`) the ring shape's arc, so all three surfaces for a
tone stay in sync. Otherwise the component consumes shared tokens
`--lr-space-xs`, `--lr-color-text-quiet`, `--lr-font`, `--lr-radius`, `--lr-color-border`,
`--lr-transition-base`.

**Optional peer deps:** none.

```html
<lr-context-meter label="128K context window" total="128000"></lr-context-meter>

<lr-context-meter shape="ring" total="128000"></lr-context-meter>
<script type="module">
  const [meter, ringMeter] = document.querySelectorAll("lr-context-meter");
  const segments = [
    { label: "System prompt", value: 2200, tone: "neutral" },
    { label: "Conversation history", value: 61000, tone: "brand" },
    { label: "Retrieved context", value: 30800, tone: "warning" },
  ];
  meter.segments = segments;
  ringMeter.segments = segments;
</script>
```

An internal visually-hidden semantic node carries `role="meter"` plus `aria-valuenow`,
`aria-valuemin`, and `aria-valuemax` whenever `total > 0`; without a valid positive total it uses
`role="group"` and omits numeric meter attributes. Its accessible name is the host `aria-label`, else
`label`, with the generated summary as `aria-valuetext`; with neither set, the summary is the name. A separate
visually-hidden segment list exposes
each labeled quantity, while the visible track, segments, ring SVG, and visible label remain
`aria-hidden`. The summary's "used" figure is the sum of
`segments[].value`, clamped to `total` whenever `total > 0` so the announced text can never claim
more than 100% used (e.g. `segments` summing to `150000` against `total="128000"` still announces
`"128,000 of 128,000 used"`) — matching what the _visual_ meter shows, since each segment's ratio is
independently clamped so the running cumulative fill across all segments can never exceed 100% of the
bar/ring either: an over-`total` `segments` array renders as a fully (not over-) filled meter, with
later segments truncated or squeezed to zero width/arc-length as the budget runs out. `total <= 0`
(or non-finite) renders zero segments — an empty track/ring — and the announced summary falls back to
just `"{used} used"` with no `"of {total}"` clause, regardless of what's in `segments`. Ring geometry
(a 40-radius circle centered at 50,50) has its RADIUS/CENTER match `lr-gauge`'s own radial numbers,
so both components' rings sit on the same circle within their viewBox. The stroke does not match:
at 12px it is intentionally heavier than `lr-gauge`'s 10px, since tightly-packed multi-tone arcs
need more width to stay visually distinct than a gauge's single fill arc.

**Known gotchas:**

- The ring variant's per-segment `<title>` and the bar variant's per-segment `title=` attribute are
  native mouse-hover tooltips only — they sit inside `aria-hidden` markup. Screen readers use the
  hidden meter/group summary and segment list instead.
- `shape="ring"` fixes the host at `8em × 8em` (`:host([shape='ring'])`) — the bar shape's
  `inline-size: 100%` does not apply in ring mode; resize it via `font-size` or an explicit
  width/height override on the host instead.
- Segment order is significant for the ring's cumulative `stroke-dashoffset` — later entries in
  `segments` render further around the circle (starting at 12 o'clock, going clockwise); there's no
  independent sort/z-order control.

**Additional API surface:**

- `part="segment-item"` — One visually-hidden segment label/count pair.
- `part="segment-list"` — The visually-hidden list exposing the segment breakdown.
- `part="semantic"` — The hidden semantic node in capacity mode or the containing group in proportion mode.

---
