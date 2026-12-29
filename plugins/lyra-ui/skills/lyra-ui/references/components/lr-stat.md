<!-- GENERATED from llms/data/lr-stat.md -->

# `lr-stat`

- **Import** `import '@aceshooting/lyra-ui/components/lr-stat.js';` (stable alias, registers tag)
- **Class** `LyraStat`, unregistered from `@aceshooting/lyra-ui/components/data/stat/stat.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 17 parts, 80 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-stat-column-gap`, `--lr-stat-gap`, `--lr-stat-padding`; `row`: `--lr-stat-rows-gap`; `rows`: `--lr-stat-rows-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-stat`

KPI/stat card — value + unit + label + optional icon/trend/caption.

Passive slotted content preserves normal pointer activation and Control/Meta/Shift intent. The
platform primary modifier and Shift activate a new browsing context through the real anchor;
listeners may cancel that activation. Nested interactive controls retain their own actions.
Temporary target and relation values are restored after activation unless the listener changed those
attributes itself.

Removing `caption` or `sub` omits the attribute fallback without hiding assigned slot content.
The property then reads `''`, and later supplied values render normally.

`--lr-stat-align` (default `normal`) aligns the vertical tile's
stacked content: `center` centres the label, value row, icon and trend chips and their text, and
`start`/`end` work too; the actions row, breakdown rows and spark keep the full tile width. `--lr-stat-border-color` (default `var(--lr-color-border-subtle)`, or
`var(--lr-color-border)` on a linked tile) is the resting edge colour; hover and press keep their
`--lr-stat-link-*` tokens. `--lr-stat-label-line-height` (default `inherit`) sets the label's line
height.

**Renamed in 8.0.0 — breaking:** `appearance` is now `frame`. Library-wide, `appearance` means only
"how a control fills itself" and `frame` means "whether a container draws itself as a bounded card";
this property was always the second. There is no alias — `appearance` on `<lr-stat>` is an unknown
attribute now, so a stat left on `appearance="plain"` silently renders full card chrome again.

**Properties:**

- `label: string = ''`
- `accessibleLabel: string | null = null` (attribute `aria-label`) — when `href` is safe, this
  host-level override names the real whole-card anchor; removing it, or leaving it empty or
  whitespace-only, keeps the natural label/value/unit name
- `value: string = ''`
- `unit: string = ''`
- `href?: string` — when it resolves to a safe URL, the root is a real whole-stat `<a>`; unsafe
  URL schemes keep the stat non-interactive. The anchor is stretched behind the visible content,
  so public slots remain semantic siblings rather than interactive descendants of the link
- `target?: string` — forwarded to the anchor while `href` is active; a nonempty target always adds
  `noopener noreferrer` to the anchor's `rel`
- `rel?: string` — author link-relationship tokens (`nofollow`, `external`, …) merged with that
  guard; `opener` is dropped
- `variant: LyraVariant = 'neutral'` (reflected) — the library's shared
  one semantic-tone vocabulary, tinting `[part="value"]`. **`brand` is new in 8.0.0**, so a stat
  whose headline is the primary metric no longer has to borrow `emphasis` (which is a card-chrome
  accent) to read as branded. `null`, an unsupported value or a removed attribute normalizes to
  `neutral`
- `deltaPercent: number | null = null` (attribute `delta-percent`) — a finite percentage delta;
  `null` hides the trend pill and any non-finite assignment normalizes to `null`
- `caption: string = ''`
- `goodDirection: 'up'|'down' = 'up'` (attribute `good-direction`) — which trend direction counts
  as "good"; `down` is for cost/latency/error-rate-style metrics where a _decrease_ is the win. It
  changes the color and the announced judgment, never the arrow. `null`, an unsupported value or a removed attribute normalizes to `up`.
- `rows: readonly StatRow[] = []` (attribute: false) — `StatRow { readonly label: string; readonly
value: string; readonly exactValue?: string }`; at most the first 10,000 rows are snapshotted and
  frozen at assignment. Only own data elements and fields are read: accessors are never invoked, a
  hole or a record with an accessor-backed field is skipped, and a non-object entry keeps its
  position as a blank row. The empty default is frozen too. Reassign `rows` after changing it. The snapshot renders as a simple
  label/value breakdown list (`[part="rows"]`/`[part="row"]`/
  `[part="row-label"]`/`[part="row-value"]`) beneath the caption, hidden entirely when empty. A row's
  optional `exactValue` mirrors the headline `exactValue`/`exact-value` pattern: rendered as a `title`
  tooltip on that row's `[part="row-value"]` and gives it `tabindex="0"`, independently per row —
  unset rows are unaffected. In a linked stat the card link is the only tab stop and reveals every
  exact value while it has keyboard focus. If the input exceeds the admission limit, `[part="limit"]` displays
  the retained and supplied counts using the `statRowsInputLimit` message. Later limit changes are
  announced politely.
- `emphasis: boolean = false` (reflected) — visual emphasis (e.g. for a "headline" stat in a group):
  a brand-colored accent edge, orthogonal to the status `variant`; status semantics still win over
  it — `emphasis` only additionally tints `[part="value"]` brand-colored when `variant` is still
  `'neutral'` (including a removed `variant` attribute), never overriding an actual `success`/`warning`/`danger` value color
- `exactValue: string = ''` (attribute `exact-value`) — rendered as a `title` attribute on
  `[part="value"]` for a hover tooltip (e.g. `value="$1.2K" exact-value="$1,204.37"`). An unlinked
  value with exact text is a tab stop and exposes that text as its accessible description; while it
  has keyboard focus (`:focus-visible`) the exact text is also shown on its own line below the
  value, since browsers show no `title` tooltip on keyboard focus. Rows and a linked stat's card
  link reveal theirs the same way. `--lr-stat-value-hover-color` sets the hover color for neutral exact values.
  Values use the surrounding text font with tabular digits, so text values such as names render in
  every script; set `--lr-stat-value-font-family: var(--lr-font-mono)` for the previous monospace look.
- `sub: string = ''` — a secondary line distinct from `caption`, e.g. a comparison-period label,
  rendered as `[part="sub"]` between the trend pill and the caption; hidden entirely when unset
- `prose: boolean = false` (reflected) — shrinks/lightens `[part="value"]` and hides
  `[part="unit"]`, for rendering a loading/status message in place of a numeric value; the hidden
  unit is also left out of the value's accessible name and role and of a linked stat's name
- `size?: LyraSize` (reflected, unset by default) — density on the library's one size ladder,
  `'2xs'|'xs'|'s'|'m'|'l'|'xl'` or `'small'|'medium'|'large'`. `s` and the steps below it select the
  compact density (tighter padding and gap for constrained spaces); `m` and above keep the default
  density, and leaving it unset keeps that default. An unsupported value normalizes to unset
  and removes the attribute.
- `frame: 'card'|'plain' = 'card'` (reflected) — container treatment, on the library-wide `frame`
  vocabulary. `'card'` keeps the bordered, filled, padded box that stretches to fill its
  parent; `'plain'` removes the border, background, padding, corner radius **and** the
  `block-size: 100%` stretch, so the stat can sit inline in prose, a toolbar, or a table cell.
  `plain` wins over the compact density when both are set (there is no padding left to tighten), and it drops
  `emphasis`'s accent edge — that edge is card chrome — while `emphasis`'s brand value tint still
  applies. A `plain` stat with a safe `href` swaps the card's border-color/lift hover affordance
  (invisible with no border) for an underline on `[part="value"]`; the `:focus-visible` ring is
  unchanged. `null`, an unsupported value or a removed attribute normalizes to `card`
- `orientation: 'vertical'|'horizontal' = 'vertical'` (reflected) — layout axis. `null`, an
  unsupported value or a removed attribute normalizes to `vertical`. `'vertical'` stacks
  label, value, trend, sub and caption. `'horizontal'` lays label, value+unit, trend, sub and caption
  out on a single wrapping baseline row; `[part="spark"]` and `[part="rows"]` have no sensible place
  on a text baseline and stay stacked on their own full-width line beneath that row
- `fill: boolean = false` (reflected) — the host and `[part="base"]` take `block-size: 100%` of the
  parent (a grid track, flex item or sized cell) and, in the vertical orientation, push the
  `fillAnchor` region to the block end, so a row of KPI tiles shares one height and alignment. It
  also stretches a `frame="plain"` stat
- `fillAnchor: 'caption'|'value' = 'caption'` (attribute `fill-anchor`, reflected) — controls which
  part drops to the block end under vertical `fill`: `'caption'` (default) pushes only the caption
  and trailing breakdown rows; `'value'` anchors the value row, trend, sub, spark, caption and rows
  together at the block end while keeping the label at the top. `null`, an unsupported value or a
  removed attribute normalizes to `'caption'`
- `rowWrap: StatRowWrap = 'wrap'` (attribute `row-wrap`, reflected) — `'wrap' | 'nowrap' | 'stack'`.
  Controls how breakdown rows (`[part="row"]`) wrap: `'wrap'` (default) wraps label and value onto
  additional lines, `'nowrap'` keeps each row on one line (ellipsizing an overflowing label while
  keeping the value intact; a focused `exactValue` still reveals on its own line), and `'stack'`
  places each value beneath its label. `null`, an unsupported value or a removed attribute
  normalizes to `'wrap'`
- `truncate: boolean = false` (reflected) — keeps the value on one line and ellipsizes what does not
  fit; unset, a long value wraps
- `loading: boolean = false` (reflected) — replaces the value and unit with a size-stable, decorative
  skeleton (`[part="value-skeleton"]`, `--lr-stat-skeleton-width`, default `5ch`), sets
  `aria-busy="true"` on the host and holds still under reduced motion, so the tile does not jump
  when the real value arrives. While it is set, the unit and `exactValue` are neither exposed to
  assistive technology nor focusable, and a linked stat's name omits the pending value

**Events:** none.

**Slots:** `start` (leading icon), `caption` (rich caption content —
overrides the `caption` attribute when slotted content is provided), `spark` (a sparkline, e.g. `<lr-sparkline
slot="spark">`, or other compact trend visual — `lr-stat` only reserves the slot and doesn't
render one itself), `sub` (rich sub-line content — overrides the `sub` attribute when slotted content
is provided), `actions` (compact controls such as `<lr-help>` or an `<lr-icon-button>`, placed at the
inline end of the label row in `[part="actions"]`, which collapses while empty). In a linked stat, an interactive slotted descendant keeps its own focus and action;
clicking non-interactive slotted content still follows the whole-card link. Host `click()`,
`focus()` and `blur()` reach the whole-card anchor of a linked stat (a `focus()` before the first
render is applied once it has rendered).

**CSS parts:** `base` (a `<div>`, or an `<a>` for a safe `href`), `icon`, `label` (carries `hidden`,
and is collapsed, whenever `label` is empty — a label-less stat leaves no blank line above the
value), `actions`, `value-row`, `value`, `value-skeleton` (the loading placeholder that replaces the value
while `loading` is set), `unit`, `trend`, `sub`, `spark`,
`caption`, `rows`, `row`, `row-label`, `row-value` — `[part="value"]` gets `aria-labelledby` pairing
it with `[part="label"]`'s generated id whenever `label` is non-empty (so tabbing straight to the
`exactValue`-focusable value still announces e.g. "Revenue $1.2K USD", including the visible unit,
not just the bare value); each
`[part="row-value"]` is paired the same way with its own row's `[part="row-label"]`.
Present metric and row labels expose the `term` role; their named values expose `definition`,
which supports these accessible names. A unit-only headline value also exposes `definition`
and includes the unit in its name. Values without a label or unit remain plain text; setting
`exactValue` still adds the existing focus stop and exact-value tooltip in an unlinked stat. Also `limit` (the notice showing how many rows were admitted when input exceeded the limit).

**Themeable custom properties:** `--lr-stat-bg` (default `var(--lr-color-surface)`) is
`[part="base"]`'s RESTING background — accepts solid colors and CSS gradients (`linear-gradient(...)`).
The linked card's pressed state layers a translucent overlay tint over `--lr-stat-bg` rather than
passing it through `color-mix()`, preserving gradients while still allowing `--lr-stat-link-active-bg`
to override the pressed fill directly; `frame="plain"` still drops the fill entirely.
`--lr-stat-column-gap` (default `var(--lr-space-s)`) sets the inline column gap between items when
`orientation="horizontal"`.
`--lr-stat-radius` (default `var(--lr-radius)`) sets the card's corner radius. `--lr-stat-padding` (default `var(--lr-space-m)`) and
`--lr-stat-gap` (default `var(--lr-space-xs)`) control `[part="base"]`'s padding and gap in every
rendering path — the default card, the compact density (`size="s"` and below; own defaults `var(--lr-space-s)` /
`var(--lr-size-0-125rem)`), `frame="plain"` (own default `0` for padding), and the internal
`.linked-content` wrapper used when `href` is set, so one override reaches a linked and an
unlinked stat identically; that gap is also the space between the caption, sub, spark and rows
sections. `--lr-stat-rows-gap` (default `var(--lr-size-0-125rem)`) spaces the breakdown rows inside
`[part="rows"]`. `--lr-stat-trend-good-color` (default `var(--lr-color-success)`)
and `--lr-stat-trend-good-bg` (default `color-mix(in srgb, var(--lr-color-success) 8%,
transparent)`) — text/background of `[part="trend"]` when its polarity (per `goodDirection`) is
"good"; `--lr-stat-trend-bad-color` (default `var(--lr-color-danger)`) and `--lr-stat-trend-bad-bg`
(default `color-mix(in srgb, var(--lr-color-danger) 8%, transparent)`) — the "bad"-polarity
counterparts. All four are independent of the headline value's `variant="success"`/`"danger"` tint,
so retinting the trend pill doesn't also recolor the value, and vice versa.
`--lr-stat-value-color` (default `inherit`) colors a neutral headline value;
`--lr-stat-value-brand-color` (default `var(--lr-color-brand)`),
`--lr-stat-value-success-color` (default `var(--lr-color-success)`),
`--lr-stat-value-warning-color` (default `var(--lr-color-warning)`), and
`--lr-stat-value-danger-color` (default `var(--lr-color-danger)`) independently color the headline
value for each non-neutral `variant`. `--lr-stat-emphasis-border-color` and
`--lr-stat-emphasis-value-color` (both default `var(--lr-color-brand)`) independently color the
emphasis accent edge and a neutral emphasized headline without retinting `variant="brand"`.
Linked-card interaction paint is independently themeable through
`--lr-stat-link-hover-border-color` (default `var(--lr-color-brand)`),
`--lr-stat-link-hover-shadow` (default `var(--lr-shadow-s)`),
`--lr-stat-link-active-border-color`/`--lr-stat-link-active-shadow` (defaulting to their hover
counterparts), and `--lr-stat-link-active-bg` (defaulting to the existing active color mix). These
are point-of-use fallbacks, so values inherit from a theme ancestor and a value on `lr-stat` wins.
Set `--lr-stat-unit-font-family` (default `inherit`) to choose a separate face for the unit.
`--lr-stat-sub-color` and `--lr-stat-sub-font-size` style the supporting row and default to
`inherit` and `var(--lr-font-size-sm)`. `--lr-stat-spark-margin` adds space around the spark
slot wrapper and defaults to `0`.

Set `--lr-stat-value-row-gap` to adjust the space between the value and unit independently, and
`--lr-stat-unit-font-weight` to set the unit weight. The trend chip accepts `--lr-stat-trend-font-size`,
`--lr-stat-trend-font-weight`, `--lr-stat-trend-padding` and `--lr-stat-trend-radius`.
`--lr-stat-shadow` sets the resting card shadow. `--lr-stat-row-font-size` sets the breakdown
typography, `--lr-stat-row-value-font-family` overrides the family inherited from the headline
value font token, and `--lr-stat-row-gap` (default `var(--lr-space-xs)`, or `0` under
`row-wrap="stack"`), `--lr-stat-row-flex-wrap` (default `wrap`, or `nowrap` under
`row-wrap="nowrap"`), `--lr-stat-row-label-white-space` (default `normal`),
`--lr-stat-row-label-overflow-wrap` (default `anywhere`), `--lr-stat-row-value-white-space`
(default `normal`), and `--lr-stat-row-value-overflow-wrap` (default `anywhere`) fine-tune
breakdown row wrapping. `--lr-stat-row-label-color` (default `var(--lr-color-text-quiet)`) and
`--lr-stat-row-value-color` (default `inherit`) colour the breakdown labels and values.

`--lr-stat-label-margin-block-start`, `--lr-stat-sub-margin-block-start`,
`--lr-stat-caption-margin-block-start` and `--lr-stat-rows-margin-block-start` (each default `0`) add
space above one part, on top of `--lr-stat-gap`; an empty part takes no room. `fill` still moves a
stacked caption to the block end. For the headline value use `--lr-stat-value-margin`.

Typography follows the application type scale through `--lr-stat-value-font-size` (default
`var(--lr-font-size-2xl)`), `--lr-stat-value-font-weight` (default `var(--lr-font-weight-bold)`),
`--lr-stat-value-letter-spacing` (default `normal`), `--lr-stat-value-line-height` (default
`inherit`), `--lr-stat-value-margin` (default `0`), `--lr-stat-value-text-decoration` (default
`none`; linked `frame="plain"` hover/focus/press underlines still win), `--lr-stat-value-row-align` (default `baseline`,
the value row's `align-items`),
`--lr-stat-label-font-size` (default `var(--lr-font-size-xs)`), `--lr-stat-label-font-weight`
(default `var(--lr-font-weight-semibold)`), `--lr-stat-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-stat-label-letter-spacing` (default `var(--lr-size-0-04em)`),
`--lr-stat-label-text-transform` (default `uppercase`), `--lr-stat-unit-font-size` (default
`var(--lr-font-size-md-sm)`), `--lr-stat-unit-color` (default `var(--lr-color-text-quiet)`),
`--lr-stat-caption-font-size` (default `var(--lr-font-size-sm)`) and `--lr-stat-caption-color`
(default `var(--lr-color-text-quiet)`); `prose` values are independently themeable via
`--lr-stat-prose-value-font-size` (default `var(--lr-size-0-9375rem)`),
`--lr-stat-prose-value-font-weight` (default `var(--lr-font-weight-normal)`),
`--lr-stat-prose-value-font-family` (default `inherit`), `--lr-stat-prose-value-line-height`
(default `var(--lr-stat-value-line-height, inherit)`), and `--lr-stat-prose-value-color` (default
`var(--lr-color-text-quiet)`). The `start` icon
container becomes a chip through `--lr-stat-icon-size` (default `inherit`, its font size),
`--lr-stat-icon-box-size` (default `auto`; the chip's inline and block size, padding included, with
the glyph's line box centred in it), `--lr-stat-icon-padding` (default `0`), `--lr-stat-icon-radius` (default `0`), `--lr-stat-icon-bg`
(default `transparent`) and `--lr-stat-icon-color` (default `var(--lr-color-text-quiet)`).

**Optional peer deps:** none.

```html
<lr-stat
  label="Active users"
  value="1,204"
  delta-percent="4.2"
  variant="success"
>
  <svg slot="start">...</svg>
</lr-stat>
<lr-stat label="Memories" value="128" href="/memories"></lr-stat>
```

**Known gotchas:**

- When `href` makes the whole stat a link, exact-value spans keep their hover tooltips and share
  the card's tab stop. The link exposes the headline exact value as its accessible description
  and reveals it below the value while keyboard-focused.
  Each breakdown value exposes its own exact text when supplied.
- Slotted buttons, links, and other controls are outside the stretched whole-card anchor. Their
  actions never also navigate the stat; use a host `aria-label` when the link destination needs a
  more specific name than the visible label/value/unit.
- no `aria-live` region wraps `value`/`deltaPercent` — an in-place update after first render still isn't
  proactively announced to screen readers. The trend pill's direction/polarity is no longer
  conveyed by icon rotation/color alone, though: a visually-hidden span now spells it out in plain
  language (e.g. "increased 4.2%, good" / "decreased 2%, bad" / "unchanged"), so a screen reader
  landing on the pill (rather than being live-notified of a change) gets the full meaning, not just
  an `aria-hidden` arrow glyph.
- **9.0 migration:** rename `trend`/`trend=` to `deltaPercent`/`delta-percent`; replace the `NaN`
  absence sentinel with `null`. Import shared `LyraVariant` and `LyraFrame` directly; the redundant
  `StatVariant` and stale `StatAppearance` aliases were removed. Calling `click()` on a linked stat
  now activates its whole-card anchor exactly once.

---
