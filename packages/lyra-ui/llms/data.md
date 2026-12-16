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

- `appearance: 'gradient'|'line'|'solid' = 'solid'` (reflected) — `solid` fills the area below the
  stroke, `gradient` fades that fill toward the baseline, and `line` renders only the stroke
- `curve: 'linear'|'natural'|'step' = 'linear'` (reflected) — straight segments, smooth cubic
  interpolation, or horizontal/vertical steps
- `data: string | null = ''` — space-separated finite numbers such as `"5 4 4 3 4 2 3"`; at least two
  finite values are required. Invalid/non-finite tokens are dropped, and a remaining series shorter
  than two values renders the named empty wrapper without an invalid SVG path
- `label: string = ''` — accessible name applied verbatim to the SVG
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
  mirrored `appearance` axis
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
area path for solid/gradient appearance, `line` is the stroke path, and the additive `bar` is each
extension-mode rectangle. `status` is the visible invalid-prepared-input message.

**Themeable custom properties:** `--fill-color` (area/gradient stop color), `--line-color` (stroke
color), and `--line-width` (stroke width). Each reads through the live CSS cascade; line/fill
default to the selected `trend`'s semantic Lyra tokens and `--line-width` falls back to
`--lr-border-width-medium`. Declare `--line-width` on the sparkline itself because this unprefixed name can also reach other elements that read it.
The scoped aliases `--lr-sparkline-line-color`, `--lr-sparkline-fill-color` and
`--lr-sparkline-line-width` take precedence over the mirrored tokens.

**Optional peer deps:** none.

```html
<lr-sparkline
  appearance="gradient"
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
  values. Every legacy rendering mode (`mark="line"` with any appearance, or `mark="bar"`)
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
  `type="area"` with `mark="line" appearance="solid"`. `values` is now property-only, matching its
  array type; use mirrored `data` for declarative space-separated samples.

---

## `lr-stat`

KPI/stat card — value + unit + label + optional icon/trend/caption.

Passive slotted content preserves normal pointer activation and Control/Meta/Shift intent. The
platform primary modifier and Shift activate a new browsing context through the real anchor;
listeners may cancel that activation. Nested interactive controls retain their own actions.
Temporary target and relation values are restored after activation unless the listener changed those
attributes itself.

Removing `caption` or `sub` omits the attribute fallback without hiding assigned slot content.
Removal retains `null` property readback; explicit empty strings remain empty and later supplied
values render normally.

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
  as "good"; inverts arrow/color polarity for cost/latency/error-rate-style metrics where a
  _decrease_ is the win. `null`, an unsupported value or a removed attribute normalizes to `up`.
- `rows: readonly StatRow[] = []` (attribute: false) — `StatRow { readonly label: string; readonly
value: string; readonly exactValue?: string }`; at most the first 10,000 rows are snapshotted and
  frozen at assignment. Only own data elements and fields are read: accessors are never invoked, a
  hole or a record with an accessor-backed field is skipped, and a non-object entry keeps its
  position as a blank row. The empty default is frozen too. Reassign `rows` after changing it. The snapshot renders as a simple
  label/value breakdown list (`[part="rows"]`/`[part="row"]`/
  `[part="row-label"]`/`[part="row-value"]`) beneath the caption, hidden entirely when empty. A row's
  optional `exactValue` mirrors the headline `exactValue`/`exact-value` pattern: rendered as a `title`
  tooltip on that row's `[part="row-value"]` and gives it `tabindex="0"`, independently per row —
  unset rows are unaffected. If the input exceeds the admission limit, `[part="limit"]` displays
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
  parent (a grid track, flex item or sized cell) and, in the vertical orientation, the caption and
  anything after it are pushed to the block end, so a row of KPI tiles shares one height and one
  caption line. It also stretches a `frame="plain"` stat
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
`[part="base"]`'s RESTING background — the tier a dashboard sits at all day, and the companion to
the linked card's existing pressed `--lr-stat-link-active-bg` (whose own default now mixes from
`--lr-stat-bg`, so one override retints both); `frame="plain"` still drops the fill entirely.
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
typography and `--lr-stat-row-value-font-family` can override the family inherited from the headline
value font token.

Typography follows the application type scale through `--lr-stat-value-font-size` (default
`var(--lr-font-size-2xl)`), `--lr-stat-value-font-weight` (default `var(--lr-font-weight-bold)`),
`--lr-stat-value-letter-spacing` (default `normal`), `--lr-stat-value-line-height` (default
`inherit`), `--lr-stat-value-margin` (default `0`), `--lr-stat-value-row-align` (default `baseline`,
the value row's `align-items`),
`--lr-stat-label-font-size` (default `var(--lr-font-size-xs)`), `--lr-stat-label-font-weight`
(default `var(--lr-font-weight-semibold)`), `--lr-stat-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-stat-label-letter-spacing` (default `var(--lr-size-0-04em)`),
`--lr-stat-label-text-transform` (default `uppercase`), `--lr-stat-unit-font-size` (default
`var(--lr-font-size-md-sm)`), `--lr-stat-unit-color` (default `var(--lr-color-text-quiet)`),
`--lr-stat-caption-font-size` (default `var(--lr-font-size-sm)`) and `--lr-stat-caption-color`
(default `var(--lr-color-text-quiet)`); `prose` keeps its own smaller value style. The `start` icon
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

## `lr-data-grid`

Virtualized client/server data grid with multi-sort, column filters, global search, grouping,
trees, row details, paging, pinning, resizing, reordering, selection, copy, and CSV export. Import
the granular registration module when the root bundle is not already loaded:

Duplicate root-row references appear once in rows, paging, facets, and CSV; the first caller-owned
record is retained. Interactive descendants (including open-shadow native controls) run without
`lr-cell-click`; passive content activates the cell.

```js
import "@aceshooting/lyra-ui/components/lr-data-grid.js";
```

The default entry registers the `lr-pagination` pager the first time `paginate` renders it.

Give the grid an accessible name with `label` or a host `aria-label`; the host attribute wins.
Collection inputs are clone-owned readonly snapshots: reassign `data`, `columns`, `groupBy`, and controlled
arrays after changes. Same-array rebinding/in-place mutation is ignored; call `requestUpdate()` after
row edits. Column records copy/freeze synchronously; row identities remain caller-owned.
Column identity uses a nonblank `id`, then a nonblank `field`, then stable definition-object
occurrence; malformed, blank, and later-duplicate identities are omitted first-wins. When `rowKey`
is set, malformed, blank, and later-duplicate row identities are omitted first-wins before
rendering, focus, selection, expansion, or events. Without `rowKey`, stable row-object occurrence
replaces positional identity, so reordering the same records does not transfer DOM or controlled
state to another row.

Pagination exposes the same page-local ARIA row model in client and server modes. The header is row
one; current-page display rows and expanded detail rows begin at two; a footer row, when any
column declares `footer`, is the last row; and `aria-rowcount` covers only that page plus the
header and footer. In server mode, `total` still drives `pageCount` and the pager, but
does not inflate `aria-rowcount` while `aria-rowindex` restarts for each loaded page. Treat these
ARIA values as page-local positions rather than as the dataset-wide total.

Row details remain virtualized as part of their owning row's measured block. `--max-height: none`
still opts out of row virtualization. Wide grids mount columns intersecting the inline viewport
plus overscan, pinned columns, and the focused column; ARIA column positions refer to the complete
visible column sequence. Above 50 columns, CSS-resolved widths stay stable while scrolling; newly
mounted content fits those widths. Column definitions/widths, row projection, allocation, font
changes and explicit refresh recalculate them. Header, body and footer share these tracks.
Search and text filters reuse folded cells, sorting is independent of query changes, and
footers/aggregates reuse results until their row/column inputs change. Call `requestUpdate()` after
changing borrowed row content or callback-dependent external state in place.

**Properties:**

- `appearance: 'outlined' | 'plain' = 'outlined'` (`appearance`, reflected).
- `childRows: string | ((row) => readonly Row[] | undefined) | null = null` (`child-rows`) — dot path or
  callback for nested rows. Tree sorting stays within each parent and paging keeps a subtree with
  its top-level parent. Projection is iterative, cycle-safe, and bounded to `maxRows` total rows and
  64 descendant levels; exceeding a budget renders the localized `tree-limit` notice.
- `cellRange: DataGridCellRange | null = null` (JS-only) — controlled-capable cell range
  `{ anchor, focus }`, each a `{ rowKey, columnId }` address resolved in display order; `null` means
  the active cell alone. Rendered only with `cellSelection`. Malformed ranges read back `null`.
- `cellSelection: boolean = false` (`cell-selection`, reflected) — enables cell-range selection and
  cell copy (see **Editing, cell ranges and clipboard**).
- `canUndo: boolean` and `canRedo: boolean` (read-only, JS-only) — whether `undo()`/`redo()` has a step.
- `columnOrder: readonly string[] = []` (JS-only) — empty preserves declaration order.
- `columns: readonly DataGridColumn<Row>[] = []` (JS-only).
- `data: readonly Row[] = []` (JS-only) — client rows, or the currently loaded server page.
  Flat input beyond `maxRows` rows shows the localized `row-limit` notice; nested input retains its
  `tree-limit` notice when the node or depth budget is reached.
- `maxRows: number = 10000` (`max-rows`) — client-row and tree-descendant admission limit,
  normalized to 1–100,000. Set it before assigning `data`; after raising it, reassign the source
  array to restore excluded rows. Admission reads at most `maxRows` source positions through own
  data descriptors while preserving row object identities. Tree depth remains bounded to 64
  descendant levels, and column definitions retain at most 10,000 entries. Controlled selected
  and expanded keys remain independent of this row-admission cap.
- `dataSource: ((request) => Promise<{ rows, total }>) | null = null` (JS-only) — providing it
  enables server behavior.
- `error: boolean = false` (`error`, reflected) — replaces the body row with the failed-load
  `<lr-empty>` while keeping the header, toolbar, and pager mounted. `loading` takes precedence,
  then `error`, then empty/no-column/no-result states. It is host-controlled: `dataSource`
  rejections emit `lr-data-error` but retain prior rows. Set `error = true` in that listener if a
  rejection should replace them.
- `errorHeading?: string` (`error-heading`) — failed-load heading override. Omitted localizes
  `<lr-table>`'s own `tableLoadFailed` default.
- `errorDescription: string = ''` (`error-description`) — failed-load supporting copy.
- `editable: boolean = false` (`editable`, reflected) — enables inline editing, paste, cut, clear and
  undo/redo of eligible cells.
- `editingCell: DataGridCellAddress | null` (read-only, JS-only) — the cell whose editor is open.
- `expandedRowKeys: readonly Array<string | number> = []` (JS-only).
  The mirrored `expandedKeys` spelling remains a compatibility alias for this same state.
- `filterDebounce: number = 250` (`filter-debounce`) — finite server search/filter delay.
- `filteredCount: number` (read-only, JS-only) — matching client rows before paging.
- `dataTruncated: boolean` (read-only, JS-only) — true when projection drops input over `maxRows` rows
  or 64 nesting levels; controlled `selectedRowKeys` remain because omitted keys may exist.
- `filterFromLeafRows: boolean = false` (`filter-from-leaf-rows`) — retains ancestors of matching
  tree descendants.
- `filters: readonly Array<{ readonly id: string; readonly value: unknown }> = []` (JS-only). An
  array or `Set` filter value is copied as a frozen array of at most its first 10,000 entries (an
  array without its own iterator is read by own data property, and holes stay holes so a range's
  `[start, end]` slots never shift).
- `groupBy: string | readonly string[] | null = null` (`group-by`) — a string accepts comma- or
  whitespace-separated column ids/fields.
- `label: string | null = null` (`label`).
- `loading: boolean = false` (`loading`, reflected).
- `maxMultiSort: number = 0` (`max-multi-sort`) — zero means unlimited; the oldest sort is dropped
  when a positive limit is reached.
- `page: number = 0` (`page`, reflected) — zero-based.
- `pageCount: number` (read-only, JS-only).
- `paginationFormat: 'standard' | 'compact' = 'standard'` (`pagination-format`) selects the numbered pager or page field. Set `paginationWithSummary` (`pagination-with-summary`) to show the item range in `page-summary`. Grouped client pages count top-level groups.
- `unknownTotal: boolean = false` (`unknown-total`) enables an open-ended server pager: previous/next around a page-number field, with no page count or summary. Set `hasNext` (`has-next`, defaults to true) to false at the final page.
- `pageSize: number = 20` (`page-size`).
- `pageSizeOptions: readonly number[] = [10, 20, 50, 100]` (JS-only). A finite current `pageSize`
  absent from this list is still inserted into the selector, keeping visible and IDL state aligned.
  The selector lists the finite positive integers only, de-duplicated and sorted ascending.
- `paginate: boolean = false` (`paginate`, reflected).
- `pinnable: boolean = false` (`pinnable`, reflected).
- `reorderable: boolean = false` (`reorderable`, reflected).
- `resizable: boolean = false` (`resizable`, reflected).
- `rowClass: ((row) => string | null | undefined) | null = null` (JS-only).
- `rowDetail: ((row) => string | TemplateResult | Node) | null = null` (JS-only).
- `rowKey: string | ((row: Row) => DataGridKey | null | undefined) | null = null` (`row-key`) — dot
  path/callback for stable identity. Selection/expansion keys accept iterables and read back frozen.
- `searchFn: ((value, term, row) => boolean) | null = null` (JS-only).
- `searchTerm: string = ''` (JS-only).
- `selectable: '' | 'single' | 'multiple' | 'none' = 'none'` (`selectable`, reflected) — a bare
  `selectable` attribute means `multiple`.
- `selectableRows: ((row) => boolean) | null = null` (JS-only).
- `selectedRowKeys: readonly Array<string | number> = []` (JS-only).
  The mirrored `selectedKeys` spelling remains a compatibility alias for this same state.
- `selectedRows: readonly Row[]` (writable, JS-only) — assigning rows that belong to the current source
  maps them to `selectedRowKeys`; detached rows are ignored and single-selection mode keeps the first.
  At most the first 100,000 own positions are read; a revoked proxy or throwing element keeps the
  rows read before it.
- `selectionMode: 'none' | 'single' | 'multiple'` (`selection-mode`) — `<lr-table>` spelling
  for `selectable`; both names read and write the same state, so they cannot drift. `selectable`
  remains canonical to mirror `wa-data-grid`; its bare `''` value reads as `'multiple'` here. A
  removed or unrecognized `selection-mode` value reads as `'none'`.
- `server: boolean = false` (`server`, reflected).
- `size: 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (`size`, reflected).
- `sort: readonly Array<{ readonly id: string; readonly desc: boolean }> = []` (JS-only). The first
  entry is the primary sort and the only header whose `aria-sort` is not `none`; later entries show
  their priority in `sort-number`. A Shift+click (or Shift+Enter) on a column already in the sort
  reverses or removes it in place, keeping its priority; a new column joins at the end.
- `sortDescFirst: boolean = false` (`sort-desc-first`). `null`, `undefined`, non-finite numbers
  and invalid `Date`s sort as missing values, placed by the column's `sortUndefined`.
- `striped: boolean = false` (`striped`, reflected).
- `total: number = -1` (`total`) — server total; `-1` derives from loaded/matching rows.
- `undoLimit: number = 100` (`undo-limit`) — undo history depth, 0–1,000; `0` disables history.
- `withColumnMenu: boolean = false` (`with-column-menu`, reflected).
- `withColumnsMenu: boolean = false` (`with-columns-menu`, reflected).
- `withoutSortRemoval: boolean = false` (`without-sort-removal`, reflected).
- `withSearch: boolean = false` (`with-search`, reflected).

`DataGridColumn<Row>` accepts `id`, dot-path `field`, `label`, `align`, numeric `width` /
`minWidth` / `maxWidth`, `flex`, `formatter(value, row)`, `cellTitle(row)`, computed `value(row)`,
`sortable`, `sortFn`, `comparator`, `sortDescFirst`, `sortUndefined`, `searchable`, `filterable`,
`filterType`, `filterFn`, `hidden`, `hideable`, `resizable`, `movable`, `pinnable`, `pinned`,
`footer`, `aggregation`, `aggregatedFormatter`, and the editing fields `editable`, `editor`,
`editorOptions`, `parseValue`, `valueSetter`, and `validate`. A column with neither `field` nor `value` is an
action column: its formatter receives `undefined`, and it is not sorted or searched by default.
An omitted or explicitly blank (or whitespace-only) `label` both render the same humanized
`field`/`id` fallback for the header cell — only a non-blank `label` overrides it.
`cellTitle(row) => string | undefined` mirrors `<lr-table>`'s `columns[].cellTitle`, setting the
native `title` for ellipsized text or a timestamp behind relative text. Returning `undefined` or
`''` omits `title`, preserving an ancestor's tooltip.

Built-in sort algorithms are `alphanumeric`, `alphanumericCaseSensitive`, `text`,
`textCaseSensitive`, `datetime`, and `basic`; `comparator` takes precedence. Built-in filter types
are `text`, `equals`, `number-range`, `date-range`, `set`, `includes-any`, and `includes-all`;
`filterFn` takes precedence in client mode. A `date-range` `[start, end]` includes the end day;
`YYYY-MM-DD` bounds/values use local midnight through day end, not UTC. Group aggregations are
`sum`, `min`, `max`, `mean`,
`median`, `count`, `unique`, `uniqueCount`, `extent`, or a callback.

**Editing, cell ranges and clipboard:** all opt-in; a grid without `editable` or `cell-selection`
keeps its read-only DOM and keys and never loads the editing code. Setting either property renders
the grid read-only at once and loads that module (and its stylesheet) on demand; `updateComplete`
resolves after it has loaded and the grid re-rendered, so after `await grid.updateComplete` every
editing method and key works. Before then — or while neither property is set — the methods are
inert: `startEditing()`, `undo()` and `redo()` return `false`, `pasteText()` and
`copySelectedCells()` return `0`, `stopEditing()` returns `true`, and `canUndo`/`canRedo`/
`editingCell` read `false`/`null`. A failed load emits `lr-error` (`detail: null`, no platform text)
once and leaves the grid read-only; clearing both properties and setting one again retries. A cell is editable when the grid sets `editable`, the row is a
root data row (nested tree rows, group, detail and footer rows stay read-only), the column has a
`field` or `valueSetter`, and `column.editable` is not `false` (or its `(row) => boolean` callback
returns `true`). With `editable`, other cells carry `aria-readonly="true"`.

- `editor: 'text' | 'number' | 'date' | 'select' | 'checkbox' = 'text'` picks the native control.
  `number` parses locale text with the grid's `effectiveLocale` (`1.234,5` under `de`; blank is
  `null`), also accepts exponent notation (`1e-7`, `1e21`, and `1,5e3` in comma-decimal locales) so an
  unmodified exponent value commits unchanged, and stores `-0` as `0`; `date` uses `YYYY-MM-DD` (a `Date` value stays a local-midnight `Date`; blank is `null`);
  `select` lists `editorOptions: readonly { value: string | number | boolean | null; label: string }[]`
  after an empty "no choice" option named by the localized `dataGridEditorNoValue` text ("No value";
  blank is `null`, never an unknown value). An option whose value is `''` or `null` replaces that
  generic choice (blank then commits that option's value); an option that only has an empty `label`
  does not. A current value missing from the options
  shows as a disabled, selected entry and commits unchanged, so "No value" stays a real choice. The
  column snapshot keeps at most 10,000 well-formed options, each copied and frozen. `checkbox` toggles on
  Enter, F2 or double-click without opening an editor and pastes `true/false/1/0/yes/no`.
- `parseValue(text, row)` replaces that conversion; `valueSetter(row, value) => Row` returns the
  replacement row (default: an immutable `field` dot-path write that copies each object on the path,
  keeps prototypes, and refuses `__proto__`/`constructor`/`prototype` segments).
- `validate(value, row)` returns `false` (rejects with the localized `valueInvalid` text), a string
  (rejects with that caller message), or anything else (valid). An invalid editor draft stays open
  with `aria-invalid="true"`, the message in `cell-editor-error` linked by `aria-describedby`, the
  `cell-invalid` part, and a polite announcement; `lr-cell-edit-invalid`
  (`{ source, rejected }`, each `{ rowKey, columnId, value, message }`) reports every rejection.
- Every change (`source`: `'editor' | 'paste' | 'cut' | 'clear' | 'undo' | 'redo'`) is proposed
  by cancelable `lr-cell-edit-request` (`{ source, changes }`, each
  `{ rowKey, columnId, row, previousValue, value }`) before it replaces the rows in `data`, then
  `lr-cell-edit` (`{ source, changes, data }`, each change also carrying `nextRow`). Veto to persist
  or own the data yourself (controlled hosts keep their own history); a listener that replaces
  `data`, disconnects the grid or turns `editable` off retires the proposal. Setters run only after
  the request is accepted, each on a shallow, prototype-preserving copy of the row (a setter that
  mutates its argument's own properties and returns nothing is fine; nested objects are shared, so
  return new nested objects rather than mutating them), so a veto never touches caller rows. The commit splices the
  replacement rows into a copy of the whole `data` source — rows past `maxRows` stay — and
  `lr-cell-edit`'s `data` is that whole array. Without `rowKey` a replacement row keeps its original
  identity, so selection, expansion and focus survive. Server mode edits the loaded page only;
  persist from `lr-cell-edit`.
- Undo/redo re-applies a step only to cells that still hold the value the step left; a cell that a
  `data` refresh or another change has since altered is skipped, and a step with no matching cell is
  dropped (`undo()` then returns `false`).
- `startEditing(rowKey, columnId): boolean`, `stopEditing({ cancel? }): boolean` (returns `false`
  and keeps the editor open when the draft is invalid), `undo(): boolean`, `redo(): boolean`,
  `clearEditHistory()`, `pasteText(text): number` (TSV at the range or active cell; returns committed
  cells) and `copySelectedCells(): number` (async clipboard write settling as `lr-copy` /
  `lr-copy-error`; returns the copied cell count).
- Keys on an editable cell: Enter or F2 (or double-click) opens the editor — Enter then no longer
  emits `lr-cell-click` — and a typed character (not Space) opens a text/number editor seeded with
  it. In the editor, Enter commits and moves down, Shift+Enter commits and moves up, Tab/Shift+Tab
  commit and move to the next/previous cell (at the row edge they commit and focus stays on the
  edited cell, from where the next Tab leaves the grid), Escape cancels (prevented, so an enclosing
  dialog stays open), and focus leaving the editor within the page commits (an invalid draft is
  then discarded and reported). An `lr-cell-edit-invalid` listener that ends editing (turns
  `editable` off, disconnects the grid, or opens another editor) keeps it closed, and an
  `lr-cell-edit` listener that moves focus elsewhere keeps that focus. The native `input` events of
  the editor and of the grid's own search, filter, selection, column-visibility and page-size
  controls stay inside the grid. Whenever editing ends while the editor holds focus — from a key,
  `stopEditing()`, or a data change that removes the cell — focus returns to the cell unless it was
  already moved elsewhere.
  Delete/Backspace clears the editable cells of the range; Ctrl/Cmd+Z undoes; Ctrl/Cmd+Y and
  Ctrl/Cmd+Shift+Z redo. Each is left to the page when there is nothing to clear, undo or redo.
- With `cell-selection`: Shift+Arrow (inline arrows mirror under RTL) and Shift+Home/End extend the
  range from its anchor while focus follows (Shift+ArrowUp/Down step over group rows); a `cellRange`
  whose anchor or focus no longer resolves (hidden column, filtered, collapsed or off-page row)
  selects nothing, and the next extension restarts from the active cell; Shift+click extends it; a primary-button mouse or pen
  drag from a data cell selects the cells it crosses (capturing the pointer only once it leaves the
  pressed cell, so plain clicks and double-clicks keep their cell; the click that ends a selecting
  drag is not a cell click and keeps the range, while the next click collapses it; auto-scrolling
  the body
  when held near or past its edge, and still extending to the cell nearest the edge of the
  scrollbar-free viewport, and focus moving to the last cell on release; `pointercancel` or
  lost capture ends it in place, and no drag starts while an editor is open). Touch is left to
  scroll the body: on touch, extend a range with Shift+Arrow, `cellRange` or the API; Ctrl/Cmd+A selects every cell of
  the rendered rows (instead of selecting rows); Escape or an unshifted move collapses it.
  `lr-cell-range-change` (`{ range }`) reports user changes only. Range cells render `aria-selected`
  and the `cell-selected` part, and the grid is `aria-multiselectable="true"` unless rows use single selection. Group and detail rows
  inside the rectangle are skipped. Header Shift+Arrow still reorders columns.
- Clipboard: with `cell-selection` or `editable`, Ctrl/Cmd+C/X on a data cell copies the range (or
  the active cell) as TSV through the asynchronous clipboard (`lr-copy`/`lr-copy-error`), unless
  rows are selected and there is no cell range, in which case Ctrl/Cmd+C keeps copying the selected
  rows; a cut clears the editable cells only after the clipboard write succeeds. Native copy/cut
  events (a menu, or an engine's own shortcut handling) write `text/plain` TSV and a `text/html`
  table. Engines aim a clipboard command on a focused, non-editable cell at the page body or the grid
  element, so while `editable` or `cell-selection` is on the grid also listens on its document and
  claims a command only while one of its own data cells has focus; a command meant for another grid
  or control is never taken. A string returned by the column formatter is copied as supplied. Otherwise
  finite numbers use ASCII digits and signs without grouping, with a decimal comma in comma-decimal
  locales and a point elsewhere. Dates in date columns use `YYYY-MM-DD`. Number editors also accept
  the copied spreadsheet notation on paste, including exponents. When another select choice already
  uses the comma-decimal spelling as its value or label, a numeric choice copies its original value
  spelling to preserve the choice on paste. Formula-leading text gets one
  leading apostrophe, which paste strips again. A formatter whose text does not parse back (currency,
  relative dates) needs a matching `parseValue`. Paste (Ctrl/Cmd+V, with `editable`) reads `text/plain` TSV,
  else the first `text/html` table (parsed inert, text only), at most 1,000,000 characters and
  100,000 cells; one value fills the whole range, a block pastes from the range's top-left and clips
  at the grid edge (no rows are added). Events inside an open editor stay native.
- The editing row scrolled out of the virtual window keeps its draft (the editor returns with it
  when scrolled back) and focus moves to the `body` viewport; a data, sort, filter or column change
  that removes the editing cell cancels the edit. With `cell-selection` and `selection-mode="single"`
  the grid keeps `aria-multiselectable="false"` for its single row selection.

**Methods:**

- `autoSizeColumn(columnId)` and `autoSizeColumns()` manage measured widths. `sizeColumnsToFit()`
  reserves visible effective zero-flex column widths and selection-control allocation before
  dividing the remaining width proportionally among flexible columns. Fixed widths are preserved;
  min/max clamps still apply, and an all-fixed grid is unchanged. Maximum clamps can leave unused
  space, while incompatible minimum widths can still overflow.
- `collapseAllRows()`, `collapseRow(key)`, `expandAllRows()`, and `expandRow(key)` update expansion
  without emitting the user-only row events.
- `copySelectedRows(options?: DataGridCopyOptions)` copies selected rows (or all processed rows
  when selection is empty) as TSV by default and returns the copied row count. Its options include
  `columnIds`, `includeHeaders`, `format: 'tsv' | 'csv'`, `escapeFormulas`, `delimiter`, and
  `decimal` (as for `getDataAsCsv`). A non-empty delimiter overrides the one selected by `format`. Clipboard settlement is
  asynchronous: `lr-copy` fires only after the owning context's write fulfills (including a
  successful legacy textarea fallback), while rejection emits `lr-error` plus `lr-copy-error` and
  announces the localized `copyFailed` string. Copy intent alone is never reported as success.
- `exportDataAsCsv(options?: DataGridExportOptions)` downloads formula-safe delimited data (CSV by
  default); `getDataAsCsv(options?: DataGridCsvOptions)` returns it without downloading. Options include `delimiter`,
  `decimal`, `includeHeaders`, `columnIds`, `escapeFormulas`, and `fileName`. The Lyra-only `columns` and
  `filename` aliases were **removed in 9.0.0** — rename them to `columnIds` and `fileName` (the
  spellings `wa-data-grid` uses); an unrenamed call silently falls back to every visible column and
  `data.csv`. An empty delimiter uses the default separator. Formula escaping applies to text
  cells and to header labels (or ids) by default; `escapeFormulas: false` turns both off. Finite numbers retain numeric text and are quoted if they include the separator.
  `delimiter: 'auto'` picks `;` when the grid's effective locale writes a decimal comma, else `,`.
  `decimal: '.' | ',' | 'auto'` sets the decimal mark of finite numeric cells (`'auto'`: the
  effective locale's); it defaults to `'auto'` with the auto delimiter, else `'.'`. Numbers are never
  digit-grouped; formatter-supplied text is written as given; a comma decimal under a comma
  delimiter is quoted.
- `focus(options?)` focuses the current roving header/cell stop.
- `getColumnFacets(columnId)` returns `{ uniqueValues: Map, minMax? }`, computed after every other
  filter but before the named column's own filter. Server mode returns an empty map. `minMax`, the
  numeric aggregations and `number-range` filters count only finite numbers and non-blank numeric
  strings: `null`, booleans, empty strings, arrays and other objects are not numbers (so an open
  `[min, null]` range restored from `getState()` stays open).
- `getColumnPin(columnId)`, `pinColumn(columnId, side: 'left' | 'right' | 'start' | 'end' | false)`, and
  `toggleColumn(columnId, visible)` read or change column state without emitting the corresponding
  user-only events. `left`/`start` mean logical inline-start and `right`/`end` mean logical
  inline-end, so both pairs mirror under RTL; pass `false` to unpin.
- `getProcessedRows()` returns a frozen readonly snapshot of matching sorted rows before paging;
  `getVisibleRows()` returns a frozen readonly snapshot of the current effective page.
- `getState()`, `setState(state)`, `resetState()`, and `resetColumns()` serialize or restore view
  state. `getState()` is detached, frozen, and JSON-safe (Set filter values become arrays). Unknown
  column ids are ignored. `setState()` ignores a field of the wrong shape (a non-array key list keeps
  the current selection or expansion) and reads `widths`/`visibility`/`pinning` only as own
  enumerable data properties named by known column ids. `resetState()` intentionally preserves
  selection, page, and page size.
- `handleColumnsChange()`, `handlePageChange()`, and `handleSearchTermChange()` are public handler
  seams used by the built-in controls.
- `reload()` forces the current server request.
- `scrollToIndex(index, options?: DataGridScrollOptions)` addresses a row of `getVisibleRows()` (the
  current page when `paginate` is set, otherwise every processed row), maps it through
  group/tree/detail display rows, and scrolls with `align: 'start' | 'center' | 'end'`. A row hidden
  in a collapsed branch is a no-op.

**Server mode:** `dataSource` receives `{ sort, filters, search, page, pageSize, signal }`. A new
query immediately aborts and supersedes the previous request, including while its replacement
waits for `filterDebounce`. Obsolete results and errors cannot update the grid even when a loader
ignores the signal. A rejected current request keeps prior rows and emits `lr-data-error`.
Request listeners can disconnect the grid, replace its source or query, or call `reload()`;
the superseded invocation stops before emitting further notifications or starting its loader.
Filter/search requests use `filterDebounce`; sorting and paging load immediately. A listener-driven
request still waiting for its debounce when the grid is moved or reattached is re-emitted on
reconnect.
For event-driven loading, set `server`, listen to the mirrored `request` event, and assign `data`,
`total`, and `loading` yourself. The redundant Lyra-only `lr-data-request` event was removed in
9.0.0; rename that listener to `request`. Each dispatch carries a fresh frozen detail that cannot
mutate the component or loader request.

**Keyboard:** headers/cells share one roving stop; scrollable `body` is focusable for panning.
Arrows traverse cells. At a row's first cell, ArrowRight expands a collapsed tree/detail/group row;
ArrowLeft collapses an expanded row or group, or focuses the parent row or group of a collapsed
nested tree row, grouped row or nested group. Otherwise they navigate. A `group-by` grid is a
`treegrid` whose group rows and grouped data rows carry `aria-level`. Row/group selection controls and group expand buttons are not Tab stops: Space on a row
cell toggles selection, and on group rows only in `multiple` mode. Header select-all, filter,
column-menu, and resize controls remain Tab stops. Selection controls are named by localized
"Select" plus the first visible cell; selection sets `aria-multiselectable`. Alt+Arrow/Cmd+Arrow
stay browser history. Separator ArrowLeft/ArrowRight resizes 10px (Shift: 50px); Home/End set min/
authored max; Enter fits the column to its content (as double-click does). Home/End reach a row's first/last cell; Ctrl+Home/End reach grid ends; PageUp/Down page; Enter
sorts/activates; Space selects (on a row that cannot be selected it stays the page's); Shift+Arrow
reorders headers, and focus stays on the moved header; Ctrl+A selects the current page; Ctrl+C
copies the selected rows (with no row selected, or with a live text selection, the native copy
runs); Ctrl+A/C with Shift or Alt are left to the page; Shift+F10 requests a cell context menu.
Inline arrows swap under RTL; formatter descendants that are interactive, including controls inside
their open shadow roots, keep their own keys, while a non-interactive `tabindex="-1"` descendant
does not block navigation. When the focused column or row disappears, focus moves to the nearest
surviving cell instead of the page. Events from a grid nested in a formatter or `rowDetail` belong to
that inner grid only.

**Events:** `lr-request` followed by `request` for a server-data request (each carries sort,
filters, search, page, page size, and an abort signal); `lr-cell-click` and cancelable `lr-cell-contextmenu` (canonical `rowKey`/
`columnId` plus row, column, value, and display index; vetoing the latter suppresses the native menu);
`lr-column-move`, `lr-column-pin`, `lr-column-visibility-change`; `lr-column-resize`
(`detail: { columnId, columnKey, width, finished }`; `columnKey` mirrors the table's name for the
same id; `finished` marks commit); cancelable `lr-column-resize-request`
(`{ columnId, columnKey, width }`)
proposes committed keyboard/drag-end widths; veto
keeps the previous width and discards preview. Only a primary-button drag resizes; a press or
double-click without movement emits neither event. `pointerup` commits; cancel/lost capture restores the
exact pre-gesture width, emits it with `finished: false` after live movement, never canceled
`finished: true`. `lr-data-error`, `lr-filter-change`, `lr-page-change`;
`lr-search-change` (`{ searchTerm }` after user edits/clears `with-search`, not programmatic
writes); `lr-row-collapse`, `lr-row-expand`, `lr-group-collapse`, and `lr-group-expand` (`{ key, columnId, value, rows }` group snapshots); `lr-row-select` (canonical
`{ selectedRowKeys, selectedRows }`, plus `selectedKeys`);
row expand/collapse details use canonical `rowKey` plus mirrored `key`. Cancelable
`lr-sort-request` (readonly `{ sort }`) precedes `lr-sort-change`; veto leaves sort unchanged
and suppresses `lr-sort-change`.
Cancelable `lr-row-select-request` proposes frozen `{ selectedRowKeys }` before `lr-row-select`; veto
keeps the selection and suppresses `lr-row-select`. Cancelable `lr-row-expand-request` proposes
`{ row, rowKey, key, expanded }` before `lr-row-expand` or `lr-row-collapse`; veto leaves the row
unchanged. Each user selection, sort or row expansion emits exactly one request and, when accepted,
one commit event; a user group expansion is not cancelable and emits only `lr-group-expand` or
`lr-group-collapse`.
`lr-before-page-change` proposes zero-based `{ page, pageSize, offset }` for page navigation and page-size changes; `offset` is `page * pageSize`, and `lr-page-change` and each `dataSource` request carry the same `offset`. An accepted pager activation also emits `lr-activate` with zero-based `{ value }`, including activation of the current page.
`lr-cell-edit-request` (cancelable `{ source, changes }`), `lr-cell-edit` (`{ source, changes, data }`),
`lr-cell-edit-invalid` (`{ source, rejected }`) and `lr-cell-range-change` (`{ range }`) carry the
editing and cell-range contract described under **Editing, cell ranges and clipboard**.
`lr-copy` (`{ ok: true, text }` on fulfillment); `lr-copy-error` (`{ ok: false, text, reason, error }` on failure); `lr-error` is a compatibility notice without raw
platform text. `lr-retry-request` (`detail: null`, cancelable) means the built-in retry
button was activated while `error` is set; its default clears `error`, and veto leaves it set.
All library events bubble and are composed. Cancelable events include `lr-before-page-change`, `lr-row-select-request`, `lr-row-expand-request`, `lr-cell-contextmenu`,
`lr-column-resize-request`, `lr-sort-request`, `lr-cell-edit-request`, and `lr-retry-request`. Details and owned collections
are frozen. Toolbar-search and column-filter inputs re-emit `focus`/`blur` once from the host as
bubbling, composed native `FocusEvent`s, preserving `relatedTarget`.

**Row context menus with `lr-context-menu`.** Wrap the grid in an `lr-context-menu` region and
leave `lr-cell-contextmenu` **un-prevented**: preventing it suppresses the native menu, and the
context menu ignores a native event that is already prevented (the opposite polarity from its own
`lr-show`, where preventing *allows* the platform menu). For a right-click and for Shift+F10 the
grid's `lr-cell-contextmenu` arrives **before** the context menu's `lr-show`, so store its `rowKey`
and read it in `lr-show`. For the ContextMenu key the grid only emits `lr-cell-contextmenu` from the
platform's follow-up `contextmenu`, which arrives **after** `lr-show` and not on every operating
system, so rows computed from it would be stale: update the rows again in `lr-cell-contextmenu`
when the menu is already open (rows changed while open are repaired by the menu), or fall back to
`selectedRowKeys`.

**Slots:** `empty`, `loading`, `no-results`, `error` (replaces the built-in failed-load state,
including its retry button, while `error` is set).

Grid search and column-filter inputs forward `spellcheck`, `autocapitalize`, and `autocorrect` (`autoCorrect`, WebKit). The default text search matches without case or accents and announces the filtered count. Selection and expansion inputs inspect at most 100,000 key entries per assignment.
The composed pager inherits the `--lr-pagination-*` tokens, including `--lr-pagination-current-bg`, `--lr-pagination-hover-bg` and `--lr-pagination-active-bg`. The grid exports its page field as `page-input`.

**CSS parts:** `body`, `cell`, `cell-selected`, `cell-editing` and `cell-invalid` (added to a data
cell's part list for the range, an open editor and an invalid draft), `cell-editor` (the native
`input`/`select`), `cell-editor-error`, `column-menu`, `column-menu-button`, `columns-menu`, `data-grid`,
`drag-ghost`, `ellipsis`, `empty`, `error-row` (the single full-width row that replaces the body
content while `error` is set), `error-cell`, `error` (the built-in `<lr-empty>` host), `error-base`,
`error-icon`, `error-heading`, `error-description`, `error-actions` (all four exported from the
built-in error `<lr-empty>`'s own parts), `retry-button` (the built-in retry control), `expand-button`
(the tree/detail/group disclosure, named `Toggle row {row}` in both states; the expanded state is
reported once, on the owning row in a tree grid and otherwise on the button),
`filter-button`, `filter-panel`,
`filter-panel-clear` (clears the active column filter editor, replacing the native search-cancel
glyph the component resets; rendered only while it has a value), `first-button`,
`first-icon`, `footer`, `footer-cell`, `footer-row`, `group-count`, `group-row`, `group-value`,
`header`, `header-cell`, `last-button`, `last-icon`, `live-region`, `loading-overlay`,
`next-button`, `next-icon`, `no-results`, `page`, `page-current`, `page-input`, `page-size`,
`page-summary`, `pager`,
`pager-button`, `pin-indicator`, `previous-button`, `previous-icon`,
`resize-handle`, `row`, `row-detail`, `search`, `search-wrapper` (the row wrapper around `search`
and `search-clear`), `search-clear` (clears the global row-search input, replacing the native
search-cancel glyph the component resets; rendered only while it has a value),
`select-all-checkbox`, `sort-indicator`,
`sort-number`, `table`, `toolbar`, `row-limit`, `tree-limit`.

The numbered pager marks the applied page with `page-current`, `aria-current="page"`, and a
solid brand fill that remains visible when focus moves elsewhere. Activating a numbered button
keeps focus with that page. If an endpoint action disables its focused button, focus moves to an
available pager control.

Each per-column disclosure opens an honestly named native-control `group`, not a false ARIA menu:
its buttons have localized pin-to-start, pin-to-end, and unpin names; its visibility toggle has one
native checkbox semantic owner; and, while it is open, `aria-controls` links trigger and group (the
column-filter trigger likewise names its open panel). The per-column group, column-filter panel, and
all-columns visibility menu (the composed `lr-dropdown` of `columns-menu`) are mutually exclusive and use the shared
topmost overlay router, so Escape closes only the active disclosure and returns focus to its own
trigger. A disclosure whose column is hidden or removed, whose filter is turned off, or whose
`with-column-menu` is cleared closes for good (showing the column again does not reopen it), and
focus inside it moves to the roving header cell. An open panel or an active resize keeps its column
mounted while a wide grid scrolls it out of view. The `columns-menu` dropdown uses
`positioning-strategy="fixed"`, so the grid frame never clips it. Clicks on non-button space inside
an open filter panel or column menu do not sort the column, and a drag that starts in a filter
input, menu or resize handle does not reorder columns. Clearing a filter returns focus to its input
only when focus has not moved elsewhere, and the search, filter and editor inputs' native `input`
events stay inside the grid (listen for `lr-search-change` and `lr-filter-change`). Resize separators are focusable and expose finite `aria-valuemin`, `aria-valuemax`, and
`aria-valuenow`; inverted bounds collapse to the minimum. Revoking resize/reorder capability during
a gesture rolls it back, and column drops require the current grid's owned drag token plus current
source/target capability.

The `first-icon`, `previous-icon`, `next-icon`, and `last-icon` parts contain RTL-mirroring
SVG chevrons, with two overlapping chevrons at each endpoint to match `lr-pagination`. Style
the buttons through `first-button`, `previous-button`, `next-button`, `last-button`, or the shared
`pager-button`.

`[part="live-region"]` is a visually hidden, `aria-hidden` mirror of the last polite announcement
for styling and inspection. Check delivery on the shared light-DOM region in `<body>`, marked
`data-lr-live-region="polite"`. Shadow-root live regions are unreliable in JAWS with Firefox.

Declarative `loading` is silent on mount. Each later `false` → `true` transition appends the
localized loading text to that shared polite sink, including repeated loading cycles. The visible
`loading-overlay` is ordinary non-live content, and the grid exposes the state with `aria-busy`.

**Themeable custom properties:** `--lr-data-grid-cell-range-bg` (range fill, layered over row state
and pinned cells; defaults to the accent's pressed tint), `--lr-data-grid-cell-invalid-color`
(default `var(--lr-color-danger)`), `--accent-color`, `--background-color`, `--border-color`,
`--border-radius`, `--border-width`, `--cell-padding`, `--focus-ring`, `--header-background`,
`--header-row-height`, `--header-text-color`, `--indent-size`, `--max-height`, `--row-height`,
`--row-hover-background`, `--selected-background`, `--stripe-background`, `--text-color`, and
`--transition-duration`. Defaults resolve through Lyra design tokens. The optional
`--lr-theme-table-row-height` supplies a minimum alongside the grid's existing size-specific
baseline. Density scales that baseline and minimum together; it never makes every size share one
fixed row height. `--row-height` and `--header-row-height` remain explicit component overrides,
subject to a 24px minimum and the active density's target floor. Virtual-row estimates read the
same resolved height as the CSS, and measured content may make individual rows taller.
`--lr-theme-border-radius-container` changes the outer frame while control corners keep their own
radius; `--border-radius` continues to override both. Set `--max-height: none` to
render every row instead of a virtual window. `--border-color` (default `var(--lr-color-border)`)
paints the control boundaries (search, buttons, page size) and, unless the separate grid-line hook
is set, the grid lines too. `--lr-data-grid-line-color` (default
`var(--border-color, var(--lr-color-border-subtle))`) paints only the decorative grid lines: the
outer edge, header, row, cell and footer separators, and the toolbar and pager rules. It defaults to
the subtle tier, so a theme such as the shadcn preset softens the grid while the controls keep a
3:1 boundary. Three grid-specific hooks reach formatter and row
detail content inside the shadow root: `--lr-data-grid-cell-color` (default `inherit`) controls
body-cell text, `--lr-data-grid-cell-link-color` (default `var(--lr-color-brand)`) controls nested
anchors, and `--lr-data-grid-cell-link-hover-color` (default
`var(--lr-data-grid-cell-link-color, var(--lr-color-brand))`) controls those anchors on hover,
focus-visible, and active interaction. Set the link color to `revert` to restore the user-agent
default. Six independent interaction-background hooks preserve those state boundaries:
`--lr-data-grid-control-hover-bg` and `--lr-data-grid-control-active-bg` theme
search, toolbar and resize controls; `--lr-data-grid-page-size-active-bg` themes
the page-size selector when pressed; `--lr-data-grid-row-active-bg` themes pressed data
rows; and `--lr-data-grid-sortable-header-hover-bg` and
`--lr-data-grid-sortable-header-active-bg` theme sortable header states. They default to
live `color-mix()` values of the effective grid accent and transparent, using the corresponding
`--lr-color-mix-hover` or `--lr-color-mix-active` token, so an accent override remains coherent while each surface can still be
overridden independently.

```html
<lr-data-grid
  label="Engineering roster"
  row-key="id"
  selectable
  with-search
  paginate
  page-size="20"
></lr-data-grid>
<script type="module">
  const grid = document.querySelector("lr-data-grid");
  grid.columns = [
    { field: "name", label: "Name", filterable: true },
    { field: "score", label: "Score", align: "end" },
  ];
  grid.data = [{ id: 1, name: "Ada", score: 97 }];
</script>
```

**Known gotchas:** selection and expansion are only stable across sort/filter/server page changes
when `rowKey` names a unique string/number field. CSV/copy uses a formatter only when it returns a
string; templates and Nodes fall back to the raw value. A `formatter` or `aggregatedFormatter` that
throws renders the raw value as text (and CSV/copy uses the raw value) instead of breaking the grid;
a throwing `footer(rows)`, `cellTitle`, `rowClass` or `rowDetail` likewise renders nothing for that
footer cell, title, class or detail panel.
Server export/copy includes currently loaded rows because the browser does not possess unloaded
pages.

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---

## `lr-table`

`--lr-table-header-cell-padding` controls header spacing and follows `--lr-table-cell-padding`
when unset. `--lr-table-header-white-space` accepts CSS white-space values. The default is
`nowrap` in the standard table and `normal` in stacked layout. Both hooks leave body and footer
cells at their own spacing and wrapping settings.

Sort/select-aware table with a bounded 100-row default page, filtering, pagination, and loading
states. Sort requests are cancelable; accepted client requests update `sortKey`/`sortDir` and order
rows, while server mode leaves that state controlled. `columns[].heatValue` opts into a shared heat
scale; `rowTotal`/`grandTotal` position caller-computed totals in a trailing column.

Numeric `lr-table` editors accept column options `editMin`, `editMax` and `editStep` (including `'any'`). Return a message from `editInvalid(row)` to mark the editor invalid (danger border) and associate the visible message, painted in the danger tone, with that field. Numeric editors display and accept the effective locale’s digits and decimal separator, and emit numeric values; a value that overflows to an infinity is refused like a malformed one, and the editor stays open. A localized persistent (`'always'`) numeric editor keeps a draft in progress across unrelated `rows` updates, commits once per Enter, and keeps its own request, validity and settle events inside the table.

The default entry registers `lr-pagination` and `lr-skeleton` the first time the table pages or
renders skeleton loading rows.

Locale changes recollate and filter the view without activating a row. Header and body have
separate roving tab stops. After a controlled update, each restores its focused key or uses
the nearest surviving index. Nested editors retain their own focus behavior. Moving focus
outside the table takes precedence.

**TypeScript:** In `LyraTable<T, K extends string | number = string | number>`, `K` types
the `rowKey` return, selected and expanded key sets, and event-detail keys.
For example, `LyraTable<Row, number>` exposes a numeric `event.detail.rowKey`.

**Properties:**

- `columns: readonly TableColumn<T>[] = []` (attribute: false; clone-owned frozen collection,
  bounded to the first 10,000 source positions; blank keys and later duplicates are omitted first-wins
  before header, cell, sort, focus, and event paths; reassign to update) — `{ key, label, ariaLabel?,
headerCell?, width?, minWidth?, maxWidth?,
resizable?, sortable?, rowHeader?: boolean, wrap?: 'wrap'|'nowrap', sortValue?, defaultSortDir?: 'asc'|'desc', align?: 'start'|'end',
priority?: 'medium'|'low',
sticky?: 'start'|'end', editTrigger?: 'double-click'|'always', editValue?, editLabel?: (row) => string,
editType?: 'text'|'number'|'select',
editOptions?: { value: string; label: string }[], reserveEditWidth?: boolean, footer?, cellStyle?, cellPart?, heatValue?, barValue?,
href?: (row) => string | undefined, target?: string, rel?: string,
cell: (row) => unknown }` — `cell` is required for every `editTrigger` except `'always'`, whose
  persistent editor renders unconditionally so the table's render path never falls back to it.
  **`cell()` renders in the table's shadow root.** Inherited properties and custom properties
  cross that boundary. Outer class rules cannot style cell templates. Use the table's
  `.lr-visually-hidden` class for screen-reader-only text, for example
  ``cell: () => html`<span aria-hidden="true">Acct.</span><span class="lr-visually-hidden">Account</span>``.
  Style cell content from outside with `::part()` instead —
  `cellPart(row) => string | undefined` wraps that column's resting content in a `display: block`
  `[part~='cell-content']` element that also carries every whitespace-separated name returned
  (non-string results are ignored; no wrapper renders when `cellPart` is omitted, and none inside
  an open inline editor), and a `part` attribute written inside a `cell()` template is equally a
  part of the table. Prefix those names (`cell-…`) so they never collide with the table's own parts.
  **Reserved part names:** names under Parts belong to the table. Reusing one still applies
  its `::part()` rules and warns once per colliding name in development. For text wrapping,
  clamping or overflow, use `cellPart` and `::part()` to style only the value. `cellStyle` styles
  the whole `<td>`, including its stacked `cell-label` caption:

  ```ts
  columns = [{ key: 'name', label: 'Name',
    cellPart: (row) => (row.archived ? 'cell-archived' : undefined),
    cell: (row) => html`${row.name}<span part="cell-secondary">${row.owner}</span>` }];
  // in the owner's stylesheet
  // lr-table::part(cell-archived) { opacity: 0.7; }
  // lr-table::part(cell-secondary) { display: block; color: var(--lr-color-text-quiet); }
  ```
  —
  `href(row) => string | undefined` makes that column's resting content a real link: a safe URL
  wraps it in `<a part="cell-link">`, so row navigation keeps middle-click, open-in-new-tab, the
  link context menu and a link announcement instead of a whole-row click target with no link
  semantics. Unsafe schemes, a non-string or empty result and a throwing callback render the plain
  content. `target` is forwarded and always adds `noopener noreferrer`; `rel` tokens merge with that
  guard and `opener` is dropped. Activating the link (click or Enter) navigates natively and does
  not emit `lr-row-activate`; clicks elsewhere in the row still do. The link takes the existing
  `--lr-table-cell-link-color`/`--lr-table-cell-link-hover-color` paint. For client-side routing,
  intercept only a plain primary click:

  ```ts
  table.addEventListener('click', (event) => {
    const link = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.part.contains('cell-link'));
    if (!(link instanceof HTMLAnchorElement) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.navigate(link.href);
  });
  ```
  —
  `ariaLabel` overrides that column header's accessible name (applied as the `<th>`'s `aria-label`
  whenever set) — e.g. an icon-only `headerCell` with no plain-text `label` to fall back on; when
  `label` is blank (or whitespace-only) and `ariaLabel` is also omitted, the header's accessible
  name falls back to `key` while the visible header itself stays blank, matching a deliberate
  icon-only column —
  `sortValue(row) => string | number | null | undefined` supplies the comparable value backing
  client-mode sorting for that column: a finite number sorts numerically, a string sorts through an
  `Intl.Collator` built from the component's effective locale with `numeric: true` (so `item2`
  precedes `item10`), and `null`/`undefined`/non-finite sorts **last in both directions** so
  flipping `sortDir` never floats a block of blanks to the top. Omit it and the column sorts by its
  stringified `cell()` output instead — meaningful only when `cell()` returns a string or number, so
  define `sortValue` whenever `cell()` returns a template or element. Ignored under
  `sortMode="server"` and on a column that is not `sortable`;
  `defaultSortDir` sets this column's own initial sort direction the first time header activation
  makes it the active `sortKey`, taking precedence over the element-level `defaultSortDir` (see
  below), which remains the fallback when this is omitted — useful for giving one column in an
  otherwise-ascending table (e.g. a "last updated" column) the opposite starting direction.
  Re-activating a column that is already `sortKey` still only toggles between `'asc'` and `'desc'`,
  exactly as the element-level `defaultSortDir` already does;
  `priority` hides a column when its `[part='base']` content overflows: `'low'` hides first,
  then `'medium'` if overflow remains. It uses the `ResizeObserver` check from
  `scroll-mode="auto"`, adapts to actual overflow rather than a fixed token threshold, and can be
  reversed with `[part='reveal-columns-button']`. Nothing is priority-hidden while the table is
  stacked, and replacing `columns` re-measures rather than reusing the old columns' widths; `sticky` pins headers/cells to the logical start
  or end while scrolling. Sticky columns stack in logical order using
  `--lr-table-sticky-offset` rather than overlap. Open overlays in a sticky cell stay on top. A sticky body cell's
  background always matches its own row's effective fill — striped, selected, hovered, or pressed —
  rather than painting a flat opaque surface over that state; a sticky header cell is unaffected
  (headers are never striped/selected) and keeps its plain surface fill, see
  `--lr-table-row-selected-bg`/`--lr-table-row-stripe-bg` below; `footer` renders a
  sticky-bottom footer cell for that column, computed from every currently-rendered row (post-sort,
  pre-pagination) — e.g. a column total — omit it for a column with no footer value, and a
  `[part='foot']` (`<tfoot>`) only renders at all when at least one column defines `footer` (a
  `sticky` column's footer and subtotal cells stay pinned with its header);
  `barValue(row) => number | null | undefined` adds a decorative `aria-hidden` inline data bar after the
  cell content, sized by the value's share of that column's own maximum across the matching rows (zero or
  negative draws an empty track; `null`/`undefined` draws no bar). The formatted text stays the cell's
  accessible value, sorting is unchanged, `align: 'end'` and RTL mirror it, and it composes with
  `heatValue`. Parts `bar-cell`, `bar-value`, `bar`, `bar-fill`; tokens `--lr-table-bar-color`,
  `--lr-table-bar-track-color`, `--lr-table-bar-thickness`, `--lr-table-bar-radius`,
  `--lr-table-bar-min-inline-size`; visible under forced colors;
  `heatValue(row) => number | null | undefined` opts a column into heat-tint mode: its presence on
  any column is the opt-in signal (no separate boolean), a `null`/`undefined` return excludes that
  cell from both the domain and the tint ("no data", not "zero"), and every `heatValue`-defining
  column shares one normalized `color-mix()` background scale (see `heatTintScale` below) painted
  via the retheme-able `--lr-table-heat-tint-lo`/`-hi` custom properties, matching `lr-heatmap`'s
  own ramp-token convention; `cellStyle` is applied directly to the generated `<td>` via `styleMap` — e.g. a computed heat-tint
  background a `cell()`-returned inner element can't paint into the cell's own padding — omit it for
  no per-cell style override (the default, unchanged output);
  `editTrigger: 'double-click'` opens a native editor on that cell's double-click, `F2`, or `Enter`
  (one cell at a time), while `'always'` renders a persistent editor in every body cell from first paint, for a
  settings/rate-style column meant to be typed straight into — while `editValue` supplies the editor
  value and `editType` selects `'text'`, `'number'`, or `'select'` (a native `<select>` populated
  from `editOptions: { value: string; label: string }[]`, one `<option>` per entry in order; a
  `'select'` column with no `editOptions` renders an empty, valueless `<select>` instead of
  throwing); `editLabel(row) => string`, read once per row exactly like `editValue`/`cellTitle`,
  overrides that editor's accessible name — omit it and each editor takes the localized
  `tableEditCellInRow` name (`Edit {column}, row {row}`) instead, or `tableEditCell` while only one
  row renders (see the accessibility note under `editTrigger` below)
  `rowHeader: true` renders that column's body cells as `<th scope="row" role="rowheader">` instead
  of `<td role="gridcell">`, so screen readers announce the cell as the row's name while moving
  across its other cells — usually the identifying column. The cell keeps `part="cell"`, gains
  `[data-row-header]`, and looks like its row (`--lr-table-row-header-font-weight`, default
  `inherit`, sets its weight); header clicks, sorting and header keyboard navigation never treat it
  as a column header;
  `wrap: 'wrap' | 'nowrap'` sets line wrapping for that column's body and footer cells (the header
  keeps its single line): `'nowrap'` keeps each value on one line and widens the column instead
  (ids, dates, amounts); `'wrap'` wraps and also breaks an unbroken token (a URL, a hash) inside a
  narrow or fixed-width column. Omitted, values wrap at spaces exactly as before. While stacked, a
  `'nowrap'` column wraps, since a card cannot scroll sideways. The cell carries `[data-wrap]`;
  unknown values are ignored;
  `cellTitle(row) => string | undefined` is the `title` analogue of `cellStyle`, applied directly to
  the generated `<td>` — e.g. the untruncated text behind an ellipsized cell, or a formatted
  timestamp behind a relative one;
  `resizable` adds a focusable separator `[part='resize-handle']` and emits `lr-column-resize` with
  the live width in CSS pixels. Drag it, or use logical ArrowLeft/ArrowRight for 10px steps (mirrored
  under RTL), Shift+Arrow for 50px steps, Home for the minimum, End for an explicit pixel
  `maxWidth`; explicit pixel `minWidth`/`maxWidth` values (a single `px` length, any letter case)
  bound both input paths, and any other value falls back to the themed minimum. Only a primary
  button press starts a drag. The separator
  exposes its current/minimum/bounded-maximum pixel width through ARIA value attributes, its current
  value always clamped into that range. Only the
  _commit_ is vetoable — see `lr-column-resize-request` under Events. A canceled or vetoed drag
  restores the separator's value with the width. Stacked tables hide the handle, since column
  widths do not apply to stacked cards.
- **`cellStyle` beats `heatValue`, always.** `styleMap` applies element-level declarations via CSSOM
  `style.setProperty()` on the client, and element-level styles outrank any stylesheet rule in the
  cascade regardless of specificity, while the heat tint is painted by a shadow-stylesheet rule. So
  a `cellStyle` returning `background`/`backgroundColor` on a column that also defines `heatValue`
  silently and completely erases that column's tint — no warning, and the cell still contributes to
  the shared domain, so the _other_ tinted columns' scale shifts around a cell that shows no tint at
  all. Define both on one column only when that override is the intent; to tint _and_ style, return
  only non-background declarations (`color`, `fontWeight`, `textAlign`, …) from `cellStyle`.
  A `cellStyle` that throws, returns a non-object or a record whose keys cannot be read styles that
  cell with nothing; camelCase vendor names (`webkitTextStroke`) gain their leading dash.
- `columns[].editTrigger: 'double-click' | 'always'` — `'double-click'` opens one transient editor:
  Enter commits/closes, Escape cancels/closes, and native `change` commits (including blur after
  a text edit). Closing returns focus to the cell only while the editor still held it, so a
  blur commit or an `lr-cell-edit` listener's own focus move keeps its destination. `'always'` renders
  persistent editors in every body cell of that column.
  - **Keyboard entry (`'double-click'`).** Resting editable cells carry `tabindex="-1"` and
    `[data-editable]`. From the focused row, ArrowRight enters the first editable cell and advances;
    ArrowLeft moves back, returning to the row from the first cell (directions reverse under RTL).
    These arrow-reachable cells add no page Tab stops. Without an `editTrigger` column, no editable
    cell `tabindex`/`[data-editable]` is rendered. `F2`/`Enter` on the cell or
    `editCell(rowKey, columnKey)` opens its editor; Enter on the row still activates the row.
    Commit/cancel restores focus to the opening cell.
  - **Focus (`'always'`).** Editors have no explicit `tabindex`: like row-expand toggles, they are
    ordinary Tab stops outside header/row/cell roving focus. Tab walks down the column; arrows
    navigate from the row stop but move the caret inside fields. Non-editable columns are unchanged.
  - **Value binding.** Persistent text/number editors bind the `value` content attribute, not
    `.value`, preserving native dirty-value semantics: new `rows` values update untouched editors
    but cannot replace a typed draft. Persistent selects have no equivalent protection;
    refreshed rows re-apply their selection even over an uncommitted choice. `lr-cell-edit` is
    the only mutation channel; the table never mutates `row`.
  - **Keys (`'always'`).** Enter emits `lr-cell-edit` and keeps field focus. `change` commits in
    both modes. Escape neither changes the persistent editor nor cancels
    the event, so ancestor dialogs/popovers can handle it.
  - **Re-sorts/pages.** Keyed rows move the existing input with its draft; focus is restored to the
    same logical cell after sorting. If filtering/pagination removes that row from the page, focus
    is lost rather than moved to an unrelated replacement row.
  - **Accessible names.** `editLabel(row)` overrides the default localized `tableEditCellInRow`
    (`Edit {column}, row {row}`), whose `{row}` is the `rowKey` value or else the row's 1-based
    rendered position; a single rendered row keeps `tableEditCell` (`Edit {column}`). Define
    `editLabel` when a row has a more meaningful name than its key or position.
- `hasHiddenPriorityColumns: boolean = false` (attribute `has-hidden-priority-columns`, reflected) —
  computed/read-only and true only while a priority column is actually hidden. It becomes false
  when `priorityColumnsVisible` reveals the columns. Measured via a `ResizeObserver` on
  `[part='base']` plus a post-render DOM check, so it settles one render cycle after a `columns`/
  `rows`/width change lands — poll for the settled value (e.g. `await el.updateComplete;` twice, or
  `waitUntil()`) rather than assuming a single `updateComplete` covers it. Setting it directly has no
  lasting effect; it is recomputed on the next render or resize. The toggle remains available while
  a narrow table is revealed, even though this property truthfully reports false
- `rows: readonly T[] = []` (attribute: false; clone-owned frozen collection bounded to the first
  `maxRows` rows, 10,000 by default; reassign a new array to update — rebinding the array `rows`, `columns`,
  `selectedRowKeys` or `expandedRowKeys` last received is a no-op). Records are retained
  here; one canonical `rowKey` projection omits blank and later-duplicate identities first-wins
  before filtering, counts, pagination, focus, actions, and events
- `maxRows: number = 10000` (attribute `max-rows`) — row and controlled-key admission limit,
  normalized to 1–100,000; non-finite values use the default. Configure it before assigning `rows`.
  After changing it, assign a new row collection to deterministically supply rows excluded by the
  previous cap. A cap change can also reread the original collection while the caller retains it;
  recovery does not depend on keeping that source alive. Column inspection remains bounded to
  10,000 source positions. Pagination still renders 100 rows by default and at most 500 per page.
  Lowering the cap also trims retained selected and expanded key sets without emitting selection
  or expansion events. Reassign controlled key collections after raising it to restore excluded keys.
  At the key cap, existing keys retain priority over a newly toggled key; selection and expansion
  events report the actual retained state.
- `stackLayout: 'lines'|'wrap' = 'lines'` (reflected as `stack-layout`) controls stacked cell flow.
  In `wrap`, cells share lines in column order. Set `stackSpan: 'full'` for a whole line.
  `'inline'` is the default. Set `stackLabel: false` to hide the caption and retain the header's
  accessible name. Name action controls separately.
- `stack: 'never'|'auto'|'always' = 'never'` (reflected) — responsive cards.
  `'always'` stacks every row. Cells display a `cell-label` caption before the value by default,
  hidden from assistive technology because the column header names the cell. `'auto'` stacks when
  `base` is narrower than `--lr-table-stack-breakpoint` (default `var(--lr-size-36rem)`, resolved
  live in `em`, `rem` or `px`). Grid roles, sorting, selection, activation, editing, expansion and
  cell links still work. Sticky columns stop pinning. `--lr-table-stack-label-inline-size`
  (default `40%`) sets caption width. The table caption spans the cards. Invalid values use `'never'`
  and preserve the grid markup.
- `stackHeader: 'visible'|'sortable'|'hidden' = 'visible'` (`stack-header`, reflected) controls the
  header strip above stacked cards. `'visible'` shows every header. `'sortable'` shows only sortable
  headers and omits the strip when there are none. `'hidden'` hides all headers. Hidden headers name
  cells and become visible on keyboard focus. Grid mode is unaffected. Invalid values use `'visible'`.

  ```html
  <lr-table caption="Accounts" stack="auto" stack-header="sortable"></lr-table>
  ```
- `withoutHeaderRow: boolean = false` (`without-header-row`, reflected) — omits the `<thead>`
  entirely, for a table whose columns need no headings (a key/value summary, ideally with a
  `rowHeader` column). Header sorting, column resizing and header keyboard navigation have nothing
  to act on; rows, selection, editing, expansion, sticky columns, priority hiding and the footer
  keep working. Name the grid with `caption` or a host `aria-label`. Same spelling as
  `lr-csv-viewer`'s `without-header-row`.
- `captionDisplay: 'visible' | 'hidden' = 'visible'` (`caption-display`, reflected) — whether the
  `caption` renders on screen, with the form controls' `label-display` values. `'hidden'` keeps the
  `<caption>` in the accessibility tree, still naming the grid, but takes it out of the layout: use it
  when a surrounding container already shows the same title, instead of dropping `caption`. Blank,
  unsupported and removed values read as `'visible'`; no effect without a `caption`.

  ```html
  <lr-widget label="Quarterly revenue">
    <lr-table caption="Quarterly revenue" caption-display="hidden"></lr-table>
  </lr-widget>
  ```
- `rowAttributes?: (row, index) => Record<string, string | number | boolean | null | undefined> | undefined`
  (property only) — extra attributes for each body `<tr part="row">`; `index` is the row's 0-based
  position among the rows currently rendered (after sorting, filtering and pagination). Only
  lowercase `data-*` names — except the table's own `data-row-key`/`data-stripe` and the
  `data-lr-*` namespace — plus `aria-label`, `aria-description`, `aria-current` and `aria-rowindex`
  are written. Event handlers (`on*`), `style`, `class`, `id`, `role`, `tabindex` and every other
  name are dropped with a development-build warning. A string or finite number is written as text,
  `true` as an empty attribute, `false`/`null`/`undefined` leave it off, and a name returned on one
  render but not the next is removed. A throwing callback writes nothing for that row. Applied in
  the browser, not in server-rendered markup.

  ```ts
  table.rowAttributes = (row) => ({ 'data-testid': `account-${row.id}`, 'data-overdue': row.overdue });
  // A delegated listener reads them from the composed path:
  table.addEventListener('click', (event) => {
    const tr = event.composedPath().find((n) => n instanceof HTMLElement && n.localName === 'tr');
    if (tr instanceof HTMLElement && tr.hasAttribute('data-overdue')) openReminder(tr.dataset.testid);
  });
  ```
  Only pseudo-classes may follow `::part()`, so `lr-table::part(row)[data-overdue]` is not valid
  CSS; style a row state through `cellPart` instead.
- `layout: 'auto'|'fixed' = 'auto'` (reflected) — a **floor** on the `<table>`'s `table-layout`, not
  an override. `'fixed'` forces the fixed algorithm even when no column declares a `width`, so every
  column shares the available width evenly and long cell content is clipped/wrapped instead of
  stretching its column. The default `'auto'` still _resolves_ to `fixed` whenever a column declares
  a `width`, a column has been drag-resized, or a resize gesture is in flight — column resizing does
  not work under `table-layout: auto`, so `'auto'` can never mean "never fixed". See the gotchas for
  the two consequences of the fixed algorithm worth knowing before opting in
- `sortKey: string = ''` (attribute `sort-key`)
- `sortDir: 'asc'|'desc' = 'asc'` (attribute `sort-dir`) — a removed or unsupported value reads
  as `'asc'`
- `sortIndicators: TableSortIndicators = 'active'` (attribute `sort-indicators`) — `'all'` adds a
  muted bidirectional indicator to each inactive sortable header, reserving the same space as the
  active chevron. The default retains only the active column's indicator. This presentation does
  not change keyboard interaction, client/server sorting, or `aria-sort="none"` on inactive columns.
- `sortMode: 'client'|'server' = 'client'` (attribute `sort-mode`, reflected) — mirrors
  `paginationMode`'s identical split. `'client'` (the default) orders `rows` in the browser from
  `sortKey`/`sortDir` and the active column's `sortValue`; `'server'` renders `rows` exactly as
  given, for a table whose ordering already happened server-side. Accepted header activation emits
  `lr-sort` under both modes, but only client mode mutates `sortKey`/`sortDir`. With no `sortKey` set
  (the default) `'client'` is a **no-op** — the
  input order is preserved verbatim — so a table that never sorts renders identically either way.
  Sorting applies to the whole filtered set _before_ client pagination slices the page, so page 1
  holds the globally-smallest rows rather than a re-sorted slice. Dates sort by time even when they
  come from another realm (an iframe). A removed or unsupported value reads as `'client'`
- `defaultSortDir: 'asc'|'desc' = 'asc'` (attribute `default-sort-dir`) — the direction applied
  whenever header activation switches sorting to a **different** column, including the first column
  ever sorted, for any column that does not declare its own `columns[].defaultSortDir` (that
  column-level value wins first when set — see `columns` above). Re-activating the column that is
  already `sortKey` toggles between `'asc'` and `'desc'` instead, so `defaultSortDir` never
  overrides a direction the user just chose for the column they are still on. Set `'desc'` for a
  most-recent-first or highest-first table. A removed or unsupported value, here or in a column's
  `defaultSortDir`, reads as `'asc'`
- `viewRows: readonly T[]` (readonly; computed, no attribute) — `rows` after filtering and
  (client-mode) sorting, ignoring pagination — the same set `columns[].footer(rows)`/
  `grandTotal(rows)`/the heat-tint domain already compute over. Read this instead of
  re-implementing filtering/sorting in a consumer that needs "what the grid currently shows" (e.g.
  to export it). The frozen projection retains its identity until row, sort or filter inputs change.
  Row objects retain their existing identity contract
- `pageRows: readonly T[]` (readonly; computed, no attribute) — `viewRows` sliced to the page
  currently rendered in `<tbody>`. This frozen projection retains its identity until its row,
  sort, filter or page inputs change
- `rowsTruncated: boolean` (readonly) — `true` when admission stopped at `maxRows` with at least
  one further row still to come (a source that throws part-way or misreports its `length` is
  judged by what admission actually read, and an array with its own iterator is asked for one value
  past the limit);
  excluded rows are not shown, counted, paged or exported. The localized `row-limit` part reports
  the number actually retained, and post-mount truncation changes are announced politely.
- `rowKey?: (row: T) => K` (attribute: false) — derives each row's stable identity for
  DOM-reconciliation and the delegated row click/keydown lookup; falls back to the row's array index
  when omitted, which is only safe while `rows` never reorders — set it whenever `rows` can be
  sorted/filtered/re-ordered across renders, or selection/click can silently attach to the wrong
  row. Empty string identities, non-finite numbers (`NaN`, `Infinity`) and later duplicates are
  omitted; the first valid occurrence wins. The element's second type parameter (`K`, default `string | number`) is this callback's return
  type
- `selectionMode: 'none'|'single'|'multiple' = 'none'` (attribute `selection-mode`, reflected) —
  opt-in self-managed row selection; the default remains presentational. A removed or unsupported
  value reads (and reflects) as `'none'`
- `maxSelected?: number` (attribute `max-selected`) — caps multiple selection at a nonnegative
  whole count. Adding a key at the cap replaces the oldest key. Bulk assignments keep the newest
  admitted keys in insertion order, including off-page keys. Zero allows no selection. Omission
  leaves the existing `maxRows` admission limit in place.
- `selectedRowKeys: ReadonlySet<string | number> = new Set()` (attribute: false) — the single selection
  store in every mode, bounded to `maxRows` keys. Single mode enforces at most one key; multiple mode
  toggles membership. Malformed and whitespace-only string keys are omitted, while valid
  unmatched/off-page keys remain controlled state for server pagination. Reading the assigned
  iterable stops after a bounded number of entries even when they are all duplicates or invalid,
  and an assignment made while it is being read (from its own iterator) wins. Reads return immutable detached `ReadonlySet`
  facades; reassign a new set to update
- `filterable: boolean = false` (attribute `filterable`, reflected) — renders a localized search
  field above the grid
- `filterText: string = ''` (attribute `filter-text`) — controlled filter text. Removing the
  attribute clears the effective filter safely while retaining native removal readback (and offers
  no clear control for it); a later supplied value filters normally. The field re-asserts this
  value on every render, so a listener that resets it during `lr-filter-change` is reflected.
- `filter?: (row: T, text: string) => boolean` (attribute: false) — typed predicate used by the
  filter field; when omitted, rows are matched against their JSON representation. Default search
  reuses locale-folded text for primitive and frozen scalar records. Mutable rows, nested containers,
  accessors and custom `toJSON` retain per-query reads; reassign collections after data changes to
  invalidate sorted and aggregate projections
- `filterLabel?: string` (attribute `filter-label`) and `filterPlaceholder?: string`
  (attribute `filter-placeholder`) — omission localizes `tableFilterLabel`/
  `tableFilterPlaceholder`; any supplied string, including the built-in English text or `''`, is
  an explicit verbatim override
- `spellcheck: boolean = true`, `autocapitalize: string = ''`, `autoCorrect: string = ''`
  (attribute `autocorrect`) — forwarded to the filter input and, for a `'text'` (the default)
  `editType`, the inline cell editor; no effect on a `'number'` or `'select'` cell editor. `spellcheck="false"`
  is parsed as `false` via a string-aware converter (Lit's default presence-based boolean
  converter would otherwise treat any attribute value, including the literal string `"false"`, as
  `true`).
- `loading: boolean = false` (attribute `loading`, reflected) and `loadingLabel?: string`
  (attribute `loading-label`) — controls the busy appearance while loading;
  omission localizes `tableLoading`, while a supplied string (including `''`) renders verbatim
- `loadingAppearance: 'spinner'|'skeleton'|'refresh' = 'spinner'` (attribute `loading-appearance`, reflected) —
  how `loading` renders (a removed or unsupported value reads as `'spinner'`). Skeleton placeholder
  rows take no hover, press or pointer cursor. `'refresh'` keeps visible rows dimmed and inert, marks the grid busy,
  and keeps the filter and header available. A refresh with no visible rows uses the spinner.
  `'spinner'` replaces the whole grid with an indeterminate spinner.
  `'skeleton'` instead renders the real table — the same `<colgroup>` (declared _and_ drag-resized
  widths included), the same `<thead>`, the filter field and the pagination footer — and fills
  `<tbody>` with placeholder rows, so a cold load sketches the grid's shape rather than collapsing to
  a spinner and reflowing when the rows land. Kept as a separate property rather than widening
  `loading` to a string union, so `?loading=${…}` bindings and `el.loading === true` checks keep
  working. Loading takes precedence over both empty branches. When `columns` is empty, a skeleton
  request temporarily falls back to the spinner because there is no schema to sketch; the table
  does not flash its no-columns empty state while `loading` remains true
- `skeletonRows: number = 0` (attribute `skeleton-rows`) — placeholder row count under
  `loadingAppearance="skeleton"`. `0` renders 3 placeholders for the ordinary bounded default, or
  derives a non-default explicit `pageSize` (capped at 20). Positive explicit values are also capped
  at 20. Ignored entirely under the default spinner appearance
- `pageSize: number = 100` (attribute `page-size`) — normalized to `1..500`; a bare table therefore
  never mounts an unbounded row-by-column projection
- `page: number = 1` (attribute `page`, reflected) — self-managed after accepted client pagination;
  controlled in server mode
- `totalItems: number = -1` (attribute `total-items`) — server-side total item count; `-1` derives
  the total from filtered rows
- `paginationMode: 'client'|'server' = 'client'` (attribute `pagination-mode`, reflected) — client
  mode slices rows and updates `page`; server mode leaves `page` controlled and bounds the supplied
  page to `pageSize`. A removed or unsupported value reads as `'client'`
- `unknownTotal: boolean = false` (attribute `unknown-total`, reflected) — server pagination with
  no total, only `hasNext`: the pager's indeterminate mode (previous/next around a page-number
  field; no numbered page list, `/ totalPages` readout or item-range summary). Ignored outside
  `paginationMode: 'server'`
- `hasNext: boolean = true` (attribute `has-next`, reflected) — whether another page exists;
  read only with `unknownTotal`
- `paginationWithSummary: boolean = false` (attribute `pagination-with-summary`, reflected) —
  pager item-range summary at the inline start, controls at the inline end
- `paginationFormat: 'standard'|'compact' = 'compact'` (attribute `pagination-format`) — pager
  `format`; invalid values resolve to `compact`
- `pageSizeOptions: readonly number[] = []` (JS property only) — opts in to the nested pager's
  page-size selector (`[part="pagination-page-size"]`). Values that are not finite positive integers
  or exceed the 500-row page bound are dropped, duplicates collapse, the list sorts ascending, and
  the applied `pageSize` is always offered. While non-empty, the footer stays mounted whenever a
  smaller listed size would page the rows, so a one-page size can be changed back. A choice is
  proposed through the cancelable `lr-before-page-change` and committed through `lr-page-change`,
  both with the chosen `pageSize` and the `page` that keeps the current first row in view; client
  mode applies both, server mode leaves `pageSize` and `page` controlled. Empty, the default,
  renders no selector
- Editable columns emit `lr-cell-edit` on commit and never mutate the supplied row object.
- `groupBy?: (row: T) => string | number` (attribute: false) — inserts a non-focusable full-width
  group row wherever this key changes between consecutive rendered rows (compared as `Map` keys
  are, so consecutive `NaN` keys stay one group). Supply `rows` with each
  group already contiguous; the table renders the groups in their first-appearance order in `rows`
  and never reorders them. A client-mode sort is applied **within** each group, so sorting a
  grouped table on a column unrelated to the group key reorders rows inside their groups and
  leaves the grouping intact. The one exception: when the sorted column's value is constant inside
  every group — the group column itself, most obviously — there is nothing to reorder within a
  group, so the **groups** are ordered by that value instead. To force another group order,
  pre-sort `rows` or use `sort-mode="server"`.
- `groupLabel?: (key: string | number, rows: readonly T[]) => unknown` (attribute: false) — custom group
  header content; without it, the group key is rendered as text. Unused while `groupHeaders` is `false`
- `groupHeaders: boolean = true` (`group-headers`; only the literal `"false"` turns it off) — whether
  `groupBy` inserts the header row before each group. `false` renders no header rows (and never calls
  `groupLabel`) while rows keep their group order, client sorting still applies within each group,
  and each `groupFooter` row still renders after its group, with the `<tfoot>` after the last group.
  Groups never collapse, so no control is lost. The table sets no `aria-rowcount`/`aria-rowindex`,
  so the grid's rows are exactly those rendered; subtotal rows stay out of `viewRows`, `pageRows`,
  selection, pagination and roving focus. With no header naming a group, name it in its subtotal
  cells. Ignored without `groupBy`.

  ```js
  table.groupBy = (day) => day.week;
  table.groupHeaders = false;
  table.groupFooter = (week, days) => ({ date: `Week ${week} subtotal`, pay: fmt.format(sum(days)) });
  ```
- `groupFooter?: boolean | ((groupKey: string | number, rows: readonly T[]) => Record<string, unknown> | null | undefined)`
  (attribute: false; type `TableGroupFooter<T>`) — per-group subtotal rows, only with `groupBy`.
  Unset (the default) renders none. `true` reuses each column's `footer(rows)` — and, with
  `rowTotal`, `grandTotal(rows)` — with one group's rows (nothing renders when no column defines
  `footer`); a callback returns that group's cells keyed by column key (missing key → empty cell,
  row-total column empty) or `null`/`undefined` for no row. Content renders as returned, like
  `footer(rows)`. `rows` is the group's contiguous run after filtering and client sorting,
  ignoring pagination, so a split group is summarized whole and its row renders once after the
  group's last row (and its expanded panel) on the page that holds it; sorting keeps it at the
  group end. The row (`group-footer` / `group-footer-cell`) is `role="row"` with the localized
  `tableRowTotal` role description, never selectable, focusable or counted, and — like the
  `<tfoot>` — not in `viewRows`/`pageRows`, so not exported. Groups do not collapse. Pair with
  `groupHeaders = false` for subtotal rows with no group header row.

  ```js
  table.groupBy = (r) => r.region;
  table.groupFooter = (region, rows) => ({ amount: fmt.format(rows.reduce((s, r) => s + r.amount, 0)) });
  ```
- `expandedContent?: (row: T) => unknown` (attribute: false) — enables a leading expand toggle and
  renders a full-width detail row beneath expanded records. The visually empty toggle-column
  header has the localized accessible name `details` (overridable through `.strings`). The returned content renders inside
  the table’s shadow root. Style the wrapper with `::part(expanded-cell)` and return styled
  elements for descendants. Use `expandedContentElement(rowKey)` to access the wrapper.

- `canExpand?: (row: T) => boolean` (attribute: false) — optional per-row gate for expansion
- `rowExpandLabel?: (row: T, expanded: boolean) => string | undefined` (property only) supplies the name for a row's disclosure. The default is the constant `dataGridToggleRow` name (`Toggle row {row}`) in both states, where `{row}` is the `rowKey` value or else the row's 1-based rendered position; `aria-expanded` carries the state, so a callback should not encode it either. Supply a callback for a more descriptive row name.
- `expansionMode: 'none'|'single'|'multiple' = 'none'` (attribute `expansion-mode`, reflected) —
  mirrors `selectionMode` member for member, for expansion. The default `'none'` keeps
  `expandedRowKeys` fully consumer-controlled: an activation only reports `lr-row-expand-toggle`.
  `'single'` and `'multiple'` self-manage the set behind the cancelable `lr-row-expand-request`, so
  an expandable table needs no host handler at all; `'single'` keeps at most one row open and
  coerces an already-larger `expandedRowKeys` down to its first key when this property becomes
  `'single'` (no event for that fix-up — read `expandedRowKeys` back). Closing a row to make room
  for another is an ordinary expansion change, so `'single'` reports the displaced row with its own
  `lr-row-expand-toggle` (`expanded: false`) immediately **before** the accepted one — the one
  exception being a displaced row that is filtered or paged out of view, which has no `row` object
  for the detail to carry and is reported through `expandedRowKeys` alone. An unrecognized attribute
  value reads (and reflects) as `'none'`, the controlled behaviour. A request listener that removes
  the table, switches `expansionMode` or replaces `expandedContent`, `rows`, `rowKey` or
  `canExpand` cancels that activation
- `expandedRowKeys: ReadonlySet<string | number> = new Set()` (attribute: false; `ReadonlySet<K>` on a
  parameterized element) — expanded state bounded to `maxRows` keys. Who writes it depends on
  `expansionMode`: under the default `'none'` the table never mutates it and consumers reassign it
  after `lr-row-expand-toggle`; under `'single'`/`'multiple'` the table writes it on each accepted
  activation, and a `preventDefault()` on `lr-row-expand-request` hands that one change back.
  Malformed and whitespace-only string keys are omitted while valid off-view keys remain controlled
  in every mode — filtering, sorting and pagination never clear them, so a row paged or filtered out
  of view comes back expanded and a key matching no current row simply renders nothing until one
  exists again (the same convention `selectedRowKeys` follows for server pagination). Reads return
  immutable detached `ReadonlySet` facades; reassign a new set to update
- `hasMore: boolean = false` (attribute `has-more`, reflected)
- `loadingMore: boolean = false` (attribute `loading-more`, reflected) — controlled busy state.
  With `hasMore`, retains rows and focusable `more-button`, sets `aria-busy`/`aria-disabled` true,
  and blocks pointer/keyboard requests. Set before awaiting data; clear when settled and reassign
  `rows`. It never fetches/appends. `hasMore` controls button presence; `loading` remains full-table.
- `loadingMoreLabel?: string` (attribute `loading-more-label`) — omission renders localized
  `tableLoadingMore` (`'Loading more rows'`); supplied strings including `''` are verbatim. After mount,
  transitions into loading announce through the shared polite light-DOM sink only while the
  continuation is visible and `loading` is false; initial busy state is silent.
- `moreLabel?: string` (attribute `more-label`) — omission renders localized `loadMore` (`'Load more'` in the built-in English catalog); a supplied string, including `''`, renders verbatim
- `error: boolean = false` (attribute `error`, reflected) — replaces `<tbody>`'s row content with
  a built-in failed-load state while keeping the surrounding `<thead>`, filter field, and
  pagination mounted — unlike either data-empty branch below, which this state overrides and which
  replace that chrome too. Precedence when more than one state could apply at once: `loading` beats
  `error` beats every empty branch, so a `loading` table never shows a stale `error`, and an
  `error` table never falls through to "no rows"/"no columns" copy underneath it.
- `errorHeading?: string` (attribute `error-heading`) — omission renders localized
  `tableLoadFailed` (`'Could not load data'` in the built-in English catalog); a supplied string,
  including `''`, renders verbatim. Has no effect once the `error` slot is filled.
- `errorDescription: string = ''` (attribute `error-description`) — never localized, the same
  contract as `emptyDescription`. Has no effect once the `error` slot is filled.
- `announce: boolean = false` (reflected) — opts the table into announcing a failed-load state it
  already carries when it first mounts, through the same shared assertive region and the same
  heading text the later `error` transition announces, so the two paths cannot drift. Leave unset
  for a table that is part of the page a user is arriving on: the built-in error state renders in
  document order and repeating it is noise. Set it when the table is created in response to a user
  action — a reload that rejects mounts a fresh `error` table whose failure would otherwise never
  be spoken. Read once, on the first update: a later reconnection or adoption stages the same
  state again rather than replaying the announcement, and later `error` transitions announce
  either way. Deliberately not forwarded to the composed `[part='error']` `<lr-empty>`, whose own
  `announce` stays unset so the failure is spoken once, not twice. Remove any host
  `role="status"`/`role="alert"` hand-added once it is set —
  otherwise the failure is announced a third time, through the native role as well.
- `emptyHeading?: string` (attribute `empty-heading`) — unset, localized `noData` (`'No data'`) when empty or `noMatches` (`'No matches'`) when filtering leaves none; supplied text including `''` is verbatim
- `emptyDescription: string = ''` (attribute `empty-description`)
- `emptyColumnsHeading?: string` (attribute `empty-columns-heading`) — heading of the built-in
  no-columns state; omission renders localized `noColumns` (`'No columns configured'` in the built-in English catalog); a supplied string,
  including `''`, renders verbatim.
- `emptyColumnsDescription: string = ''` (attribute `empty-columns-description`) — description of
  the built-in no-columns state.
- `emptySize?: LyraSize` (attribute `empty-size`) — size of the built-in `[part='empty']` state on
  the shared size ladder: `s` and the steps below it render it compact, `m` and above spacious.
  Leave it unset (the default) to keep each empty branch's own built-in default — the two
  shadow-root-level branches (no columns, no rows) render spacious, while the filtered-to-zero
  branch, which sits inside `[part='base']` alongside the filter field, renders compact. An
  unsupported value normalizes to unset. Has no effect once the `empty` slot is filled.
- `revealColumnsLabel` (`reveal-columns-label`) and `columnsHideLabel` (`columns-hide-label`) are the reveal button's action tooltip for showing or hiding additional columns (localizing `showAllColumns`/`showFewerColumns` when omitted; an explicit empty string omits the tooltip). The button's visible name is the constant `tableAdditionalColumns` string in both states; read `aria-expanded` for its state.

- `priorityColumnsVisible: boolean = false` (attribute `priority-columns-visible`, reflected) —
  forces responsive priority columns visible and is updated by the built-in reveal button.
  Priority-hidden columns hide their header, body, and footer cells together at the same measured
  overflow point in either direction; revealing columns restores all three bands.
- `storageKey?: string` (attribute `storage-key`) — when set, persists `priorityColumnsVisible` to
  `localStorage` (namespaced as `lr-table:${storageKey}`) and restores it on the next mount, without
  overwriting a `priorityColumnsVisible` the consumer declared on that same mount
  (`priority-columns-visible` present, or a `.priorityColumnsVisible=${…}` binding) — including a
  binding that pins it to `false`, its own default. Unset (the default) touches storage not at all.
  The same "explicit beats persisted" guarantee `lr-app-rail` gives each of its `persist`-selected
  fields and `lr-widget` gives `collapsed`; all three share one mechanism
- `priorityColumnsToggleAvailable: boolean` (readonly; computed, no attribute) — whether the
  reveal/hide control is currently offered at all, the public counterpart of the measurement
  `[part='reveal-columns-button']` itself renders from. True while at least one `priority` column is
  actually hidden at the current allocation, and it stays true once `priorityColumnsVisible` has
  revealed them (otherwise the control would remove itself the moment it was used). Always `false`
  with no `priority` column declared — the state the development-mode inert-configuration warning
  describes. Remeasured after every render and container resize, so read it after
  `await table.updateComplete`
- `heatTintScale?: { min?: number; max?: number }` (attribute: false) — overrides the auto-derived
  heat-tint domain (min/max of every `heatValue` result across every currently-rendered row —
  post-sort, pre-pagination, the same rows `footer(rows)` already sees). Unset (the default) computes
  the domain automatically from the data, spanning every `heatValue`-defining column together — a
  single shared scale across the whole grid, not one scale per column
- `rowTotal?: (row: T) => unknown` (attribute: false) — renders a trailing `<td>`
  (`[part='row-total-cell']`) on every body row holding this row's total. Same "consumer
  computes/renders, table only positions" contract as the existing per-column `footer(rows)` — does
  not assume addition, so a non-sum aggregate works identically. Omit for no trailing column at all
  (unchanged output). Its column header uses the localized `tableRowTotal` name.
- `grandTotal?: (rows: readonly T[]) => unknown` (attribute: false) — renders the bottom-right cell (row-total
  column × footer row). Only rendered when both `rowTotal` is set **and** at least one column defines
  `footer` — otherwise there is no footer row for it to occupy, and this renders nothing

Page Up and Page Down move focus by a page through available rows. When the rows become empty while focus is in the grid, focus moves to the empty state's heading (programmatically focusable, not a Tab stop); focus elsewhere on the page is left alone. The default text filter ignores case and accents and announces the filtered count. `--lr-table-row-hover-bg`, `--lr-table-row-active-bg`, `--lr-table-sortable-header-hover-bg` and `--lr-table-sortable-header-active-bg` control their respective pointer states. `--lr-table-control-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-table-control-active-bg` do the same for the filter field, editable cells and cell editor, row-expand toggle, more button and reveal-columns button.

**Methods:**

- `rowElement(rowKey)` — the rendered `<tr>` for one row key, or `null` when that row is not in the
  current render output (filtered out, paged away, never present)
- `cellElement(rowKey, columnKey)` — the rendered `<td>` at a row/column pair, on the same terms;
  `columnKey` is the column's own `key`
- `expandedContentElement(rowKey)` — the rendered `[part='expanded-cell']` holding that row's
  `expandedContent(row)` output, or `null` when the row is not currently rendered, is not expanded,
  or the table sets no `expandedContent`
- `editCell(rowKey, columnKey)` — opens the inline editor at that row/column pair, exactly as a
  double-click, `F2`, or `Enter` on the cell's own focus stop would (see `columns[].editTrigger`
  below) — the entry point for a consumer's own key binding or menu action. A no-op for an unknown
  row key, an unknown column key, or a column with no `editTrigger`. For an `editTrigger: 'always'`
  column (already open from first paint) it moves focus into that editor instead of opening
  anything.

Await `table.updateComplete` before measuring or scrolling a rendered cell. The expanded
panel is a sibling of the data row. Stable DOM attributes identify the column
(`data-col-key`, the column key), data row (`data-row-key`), and expansion panel
(`data-expanded-row-key`). Row keys include the type prefix, such as `string:a` or
`number:1`. Only the data row has `data-row-key`. The accessor methods handle arbitrary
keys without interpolating them into CSS selectors.

The table emits a cancelable `lr-before-page-change` before applying a pager change, including a page-size selector choice. Preventing it preserves the current page (and size) and suppresses `lr-page-change`. The nested pager's own `lr-before-page-change` stays inside the shadow root, so a document listener hears one event per page action, targeted at the table.

**Events:** `lr-sort-request` (cancelable frozen readonly
`detail: { phase: 'request', sortKey, sortDir }`) precedes `lr-sort` (frozen readonly
`detail: { phase: 'commit', sortKey, sortDir }`) only when accepted. Client mode also updates its
sort properties; server mode leaves them controlled. `lr-before-page-change` is cancelable and proposes
frozen readonly `detail: { page, pageSize, offset }` before `lr-page-change`: `page` is one-based like
`<lr-pagination>`, and `offset` is `(page - 1) * pageSize`. Other events are `lr-row-activate`
(a row was activated by pointer or Enter/Space, `detail: { row }`), `lr-load-more`,
`lr-priority-columns-visibility-change` (frozen readonly `detail: { visible }`), and the expansion
pair `lr-row-expand-request` (**cancelable**, frozen readonly `detail: { row, rowKey, expanded }`,
emitted only while `expansionMode` is `'single'` or `'multiple'`; `preventDefault()` skips the
built-in `expandedRowKeys` write and suppresses the following toggle) and `lr-row-expand-toggle`
(frozen readonly `detail: { row, rowKey, expanded }`, where `expanded` is the state the activation
resolves to; under the default `expansionMode: 'none'` the table does not mutate `expandedRowKeys`,
while under a self-managed mode the write has already landed when it fires, and `'single'` fires it
once more — with `expanded: false`, immediately ahead of the accepted one — for the row it closed to
make room, unless that row is out of view), and
`lr-selection-change` (frozen readonly `detail: { selectedRowKeys }`, not cancelable) when selection is
enabled — fired both from a row activation and from a `selectionMode` flip to `'single'` that coerces
an existing multi-row selection down to one key (skipped on the very first render, since an
already-inconsistent initial `selectionMode`/`selectedRowKeys` pairing is a starting state, not a
live transition), `lr-filter-change`
(frozen readonly `detail: { filterText }`), and `lr-page-change` (frozen readonly `detail: { page, pageSize, offset }`) from the
filter/pagination surfaces, and `lr-cell-edit` (`detail: { row, columnKey, value }`) for editable
columns, and `lr-column-resize` (`detail: { columnKey, width }`, `width` in CSS pixels) on every pointer or
keyboard resize step. These notifications are non-cancelable. A final pointer width or keyboard step
first proposes `lr-column-resize-request` with the same detail. Preventing the request preserves the
previous accepted width; a pointer drag's live preview is discarded. A request listener that applies
its own width keeps that value. Existing code that prevented `lr-column-resize` must move its veto
handler to `lr-column-resize-request`.
- `focus` is re-dispatched from the host as a bubbling, composed event when the internal filter
  input or a cell editor gains focus.
- `blur` is re-dispatched from the host as a bubbling, composed event when the internal filter
  input or a cell editor loses focus.
- `lr-retry-request` fires with `detail: null` when the built-in retry button is activated.
  The button is rendered while `error` is set. The event is cancelable. The default action
  clears `error`. Call `preventDefault()` to keep it set while managing the retry yourself.

Inline text, number, and select editors use `--lr-table-cell-editor-border-color` at rest (default
`var(--lr-color-border)`). On `:focus-visible` they use `--lr-table-cell-editor-focus-border-color`
(default `var(--lr-color-brand)`) alongside the table’s focus ring. `--lr-table-cell-editor-radius`
(default `var(--lr-radius-xs)`) rounds them. An editor never exceeds its cell (`max-inline-size: 100%`;
a select ellipsizes its selected label), so a narrow column cannot spill it onto the next cell.

In auto layout, `columns[].minWidth` is honoured through the header cell, and an `editType: 'select'`
column reserves room for its widest `editOptions` label through a hidden, inert sizer in the header
cell, so entering edit mode or a longer translation does not shift the layout. Set
`reserveEditWidth: false` to size from the resting text only. Fixed layout ignores both; declare `width`.

The internal filter input's composed native `input`/`change` events are contained; only
`lr-filter-change` crosses the host boundary. Cell-editor `input`/`change` events are likewise
contained while an accepted edit publishes `lr-cell-edit`.

A sort-request listener can replace the columns or set a different sort to retire the pending
proposal. When a row-activation listener replaces the row model or assigns selection, the table
keeps the new state and skips the activation's automatic selection.

**Slots:** `empty` — replaces the built-in empty state on the two _data_-empty branches (no rows at
all, and filtered/paginated down to zero). Left unfilled, the built-in `[part='empty']` `<lr-empty>`
renders as this slot's fallback content. The no-columns branch is deliberately **not**
slot-replaceable: it reports a configuration problem (`emptyColumnsHeading`), not "this query returned
nothing", and one slot covering all three would collapse that distinction. Everything else comes
from `columns`/`rows`. `error` — replaces the built-in failed-load state, including its retry
button, while `error` is set. Left unfilled, the built-in `[part='error']` `<lr-empty>` renders as
this slot's fallback content.

**CSS parts:** `base`, `table`, `caption`, `head`, `header-cell`, `row`, `bar-cell` (flex wrapper of a
`barValue` cell's content and bar), `bar-value` (the cell's own content), `bar` (the decorative
`aria-hidden` bar track), `bar-fill` (the filled portion, sized by the value's share of the column
maximum), `row-limit` (localized
notice when the assigned row collection exceeds admission capacity), `cell`, `more-button`, `sort-icon`
(each sort indicator), `sort-icon-active` (the active chevron, rotated per `sortDir`),
`sort-icon-inactive` (the muted bidirectional indicator under `sort-indicators="all"`), `reveal-columns-button`
(shown when priority columns are hidden or when a narrow allocation is currently force-visible),
`foot` (the `<tfoot>`, only rendered when at least one
column defines `footer`), `footer-row`, `footer-cell`, `row-total-cell` (each body row's trailing
`<td>` holding `rowTotal(row)`, rendered only when `rowTotal` is set — the corresponding footer-row
cell, holding `grandTotal`, is a `footer-cell` instead, matching every other footer cell),
`group-footer` and `group-footer-cell` (a group's subtotal row and its cells, only with `groupFooter`),
`expand-toggle-cell`, `row-expand-toggle`,
`row-expand-icon`, `expanded-row`, `expanded-cell`, `filter-label`, `filter`, `filter-clear`
(clears the filter field, replacing the native search-cancel glyph the component resets; rendered
only while it has a value), `loading` (visible spinner wrapper in spinner mode; visually hidden
`aria-hidden` announcement mirror in skeleton mode, with no live role in either mode),
`skeleton` (each `<lr-skeleton shape="rect">` placeholder; rows reuse the ordinary
`row`/`cell`/`row-total-cell` parts and geometry. Example: `::part(skeleton) { --lr-skeleton-h: 2em; }`),
`pagination` (the pager host; re-exported as `pagination-summary`,
`pagination-controls`, `pagination-pages`, `pagination-page`, `pagination-page-current`,
`pagination-page-field`, `pagination-page-input`, `pagination-page-count`, `pagination-button`,
`pagination-page-size` while `pageSizeOptions` is non-empty), `cell-editor`,
`cell-content` (the block wrapper around a body cell's resting content, rendered only for a column
defining `cellPart(row)`, which also carries every name that callback returns), `cell-link` (the
real anchor around a body cell's resting content while the column's `href(row)` returns a safe URL), `cell-label` (the
visible column caption before a stacked cell's value while `stack` stacks rows), `group-row`, `group-cell`, and `resize-handle` (the focusable column
separator with an explicit finite ARIA maximum even without a CSS `maxWidth`). The built-in
`empty` `<lr-empty>` host exports `empty-base`, `empty-icon`, `empty-heading`, `empty-description`,
and `empty-actions`. The no-columns and no-rows branches place it directly in the shadow root;
`::part(base)` applies only to the filtered-empty branch. Filling the `empty` slot removes those
parts. While `error` is set, the built-in failed-load `error` host exports `error-base`,
`error-icon`, `error-heading`, `error-description`, and `error-actions`, which contains the
`retry-button`. With columns present, `error-row` and `error-cell` are the full-width body
`<tr>` and its spanning `<td>`, and the header, filter, and pager stay mounted. Without columns,
the error host and its inner parts render standalone.

- `scrollMode: 'self' | 'page' | 'auto' = 'self'` (attribute `scroll-mode`, reflected) — which element
  scrolls when the table overflows (a removed or unsupported value reads as `'self'`). `'self'` makes `[part="base"]` the scroll container, which is
  what pairs with `--lr-table-max-height` and makes the sticky header pin inside the table's own
  viewport. `'page'` hands scrolling back to the document. Needed because a scroll container clips
  **both** axes — CSS offers no way to scroll one and not the other — so an *uncapped* table that is
  still `overflow: auto` becomes a sticky containing block that never scrolls, and its header
  scrolls away with the page. With `'page'` the header's nearest scrollport is the page, so it pins
  there; the cost is that a table wider than its host overflows the page instead of scrolling
  inside itself. The opt-in `'auto'` mode resolves between those two behaviors from the rendered
  allocation: while content fits it uses page flow, and only while content actually overflows
  horizontally does `[part="base"]` become the contained scrollport. It re-evaluates when either
  the allocated width or the rendered table's intrinsic width changes, so the same table can flow
  with a desktop page and contain itself in a 320px panel. The default remains `'self'`. Named
  `scrollMode` rather than `scroll` because a `scroll` property would shadow `Element.prototype.scroll()`

**Themeable custom properties:** `--lr-table-row-height` is an optional minimum for header, body
and footer rows. It wins over `--lr-theme-table-row-height`, whose value follows density; the
24px and active density target floors still apply. Both are unset by default, so content and padding
continue to determine row height. Cell content can always grow a row beyond the minimum.
`--lr-table-row-min-height` is the shared theme-supplied minimum used when
`--lr-table-row-height` is unset; an explicit table-level `--lr-table-row-height` takes precedence.
`--lr-table-cell-color` (default `inherit`),
`--lr-table-cell-link-color` (default `var(--lr-color-brand)`) and
`--lr-table-cell-link-hover-color` — an anchor returned from a column's `cell(row)` renders inside
the component's shadow root, where page CSS cannot reach it and `::part()` cannot select past the
first compound selector to reach it either, so without these it computes to the UA default link
blue; set `revert` for the UA default. `--lr-table-cell-link-font-weight` (default `inherit`) and
`--lr-table-cell-link-text-decoration` (default `revert`, the UA underline; `none` removes it) restyle
that anchor at rest, and `--lr-table-cell-link-hover-font-weight` /
`--lr-table-cell-link-hover-text-decoration` (each falling back to its resting twin) restyle it on hover,
`:focus-visible` and press. The built-in `filterable` field takes `--lr-table-filter-height` (default
`var(--lr-input-control-min-height, auto)`, so it lines up with `lr-input`) and
`--lr-table-filter-font-size` (default `inherit`); `--lr-table-filter-wrap: wrap` with a
`--lr-table-filter-basis` (for example `12rem`) stacks the field under its label text once the row is too
narrow for both. The `caption` takes `--lr-table-caption-font-size`, `--lr-table-caption-font-weight`, `--lr-table-caption-color`,
`--lr-table-caption-text-align` (default `revert`: the UA centring; `start` aligns with the first column) and `--lr-table-caption-padding`. Set `--lr-table-caption-text-transform` and `--lr-table-caption-letter-spacing` for caption typography. Both default to `inherit`.
`--lr-table-reveal-columns-min-size` (default `0`) sets the minimum inline and block size of the
reveal-columns button for a larger touch target. `--lr-table-header-bg` fills header cells (the sorted header's `--lr-table-header-sorted-bg` still wins),
`--lr-table-header-border-color` colours the rule under the header apart from the body rules
(default `--lr-table-cell-border-color`), `--lr-table-group-bg` fills group headers, and
`--lr-table-group-footer-bg` fills subtotal cells (default transparent; a `sticky` column's
subtotal cell falls back to `--lr-table-surface` so cells scrolled under it stay hidden).
`--lr-table-group-footer-padding` overrides their padding shorthand in both tabular and stacked
layouts. Unset, subtotals follow `--lr-table-cell-padding-compact` with a tighter block inset when stacked.

`--lr-table-more-button-bg` / `--lr-table-reveal-columns-bg` set the resting fill of those two buttons
(default none). `--lr-table-more-button-hover-bg` and `--lr-table-reveal-columns-hover-bg` set their
individual hover fills, falling back to `--lr-table-control-hover-bg`. The chosen hover fill also
serves as the basis for the pressed fill unless `--lr-table-control-active-bg` is set. Use
`--lr-table-more-button-border` and `--lr-table-reveal-columns-border` for their
block-start rules (default `var(--lr-border-width-thin) solid var(--lr-color-border)`). `--lr-table-expanded-cell-bg` sets the detail
cell fill (default table surface), and `--lr-table-pagination-padding` pads the pagination footer
(default `0`). `--lr-table-cell-padding` (default `var(--lr-space-s)`) sets
the padding of a header cell, a body cell, and the row-total cell; `--lr-table-cell-padding-compact`
(default `var(--lr-space-xs) var(--lr-space-s)`) is the same hook for the group-header cell and the
footer cell, which default to a tighter block/inline shorthand rather than sharing the first token
outright — two hooks instead of one preserve that distinction. `--lr-table-font-size` (default
`inherit`) sets the `<table>` element's font size; the rest of the font shorthand (family,
weight, etc.) keeps inheriting from the host regardless of this override. `--lr-table-surface` (default `var(--lr-color-surface)`) is the one surface the frame, resting/striped rows, sticky header and sticky columns, expanded rows and footer all paint, so recolouring a raised panel needs one declaration; `--lr-table-radius` (default `var(--lr-radius-container)`) is the frame radius, and the frame clips painted content to it (`overflow: clip` while `scroll-mode="auto"` content fits, so no scroll container appears and the sticky header still pins to the page; `page` mode clips the same way while content fits and falls back to `overflow: visible` only when the table is wider than its host, so it still overflows the page). `--lr-table-max-height` (default `none`; controls the scrollable
body's `max-block-size`). `--lr-table-heat-tint-lo` (default `var(--lr-color-brand-quiet)`) and
`--lr-table-heat-tint-hi` (default `var(--lr-color-brand)`) — the `color-mix()` ramp endpoints
for heat-tint mode's per-cell background. Each heat cell chooses black or white text from the
relative luminance of its mixed tint. An explicit `cellStyle` color takes precedence.

`--lr-table-resize-min-width` (default `var(--lr-size-3rem)`) and
`--lr-table-resize-handle-opacity` (default `0.12`) control resizable-column behavior.
`--lr-table-resize-handle-hover-bg` (default
`var(--lr-color-brand)`), `--lr-table-resize-handle-hover-opacity` (defaulting to that
opacity), `--lr-table-resize-handle-active-bg` (defaulting to the hover background), and
`--lr-table-resize-handle-active-opacity` (defaulting to twice the hover opacity) independently
retune the rendered interaction states. These heat-tint/resize hooks are not redeclared on the component host: set them on
`lr-table` or on a theme ancestor, and a table-level value wins through the normal cascade.
State-scoped hooks below use inline `var()` fallbacks, so values on `lr-table` or an ancestor remain
effective. Shadow Parts cannot select an attribute after `::part()`.
`--lr-table-row-selected-bg` (default `var(--lr-color-brand-quiet)`) paints a selected row and its
own `sticky` cell when `aria-selected="true"`.
`--lr-table-row-stripe-bg` (default `transparent`) — the background of alternating body rows,
including each row's own `sticky` column cell. The
component marks the alternating rows itself; this does not affect group, expanded, hover, or selected rows. A
row's hover and pressed fills reach its `sticky` column cell the same way, through an internal
custom property rather than a themeable token, since neither state has a public hook today.
`--lr-table-header-sorted-bg` (default `var(--lr-table-header-bg, var(--lr-table-surface, var(--lr-color-surface)))`) and `--lr-table-header-sorted-color` (default
`var(--lr-table-header-color, inherit)`) restyle the **currently-sorted** column's header cell (`[aria-sort]` other than `none`),
including a `sticky` column's own header cell. The opaque surface default prevents body rows from
showing through the sticky header while it scrolls.
Every header cell at rest reads `--lr-table-header-color` (default `inherit`),
`--lr-table-header-font-size` (default `inherit`) and `--lr-table-header-font-weight` (default
`var(--lr-font-weight-semibold)`). `--lr-table-cell-border-color` (default
`var(--lr-color-border-subtle)`) colors the rules between rows: the header cell's bottom rule, every
body, group, total, expansion and footer cell rule, and the seam beside a `sticky` column; the outer
frame keeps its own edge, drawn from `--lr-table-border` (a border shorthand, default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`; `none` drops the frame).
`--lr-table-cell-line-height` (default `inherit`) sets the line height of body cells only.
`--lr-table-header-text-transform` and `--lr-table-header-letter-spacing` control header casing and
tracking, both defaulting to `inherit`. `--lr-table-sort-icon-color` recolors both active and inactive
glyphs. Unset, the active glyph follows the header color and the inactive glyph is muted.
The `sort-icon` part styles only the indicator. Use `::part(sort-icon-inactive)` and
`::part(sort-icon-active)` to style the two indicator states without private selectors.
`--lr-table-sort-icon-vertical-align` (default `middle`) moves the icon against the label text, for
example `text-bottom` or `-0.125em`. Changing the icon's `display` (to `inline-flex`, say) does not
change its alignment; this token does.
`--lr-table-sticky-offset` (default `0`) is measured and written inline per column by the component
so multiple `sticky` columns stack instead of overlapping; it is a read-out, not a knob you set.
`--lr-table-sticky-header-offset` (default `0`) is the knob for the header row: the distance it pins
below the top edge of the page or outer scroller, such as an app shell's own sticky top bar
(`lr-table { --lr-table-sticky-header-offset: 53px; }` keeps the header clear of a 53px bar).
`--lr-table-sticky-footer-offset` (default `0`) is the same inset at the bottom edge for the sticky
`columns[].footer` row. Both apply under `scroll-mode="page"`, and under `"auto"` while the table
keeps page flow; a table that scrolls itself (`"self"`, or `"auto"` containing overflow) pins at its
own scrollport's edge, which nothing outside can cover, so both are ignored there.
The pinned header row and footer row stack above body content that scrolls underneath them, including
sticky columns and positioned cell content at `--lr-layer-content`, so neither paints over the header
nor takes its clicks. They stay in the content tier, below an `lr-page`'s sticky bars
(`--lr-layer-sticky`) and every overlay layer.
`--lr-table-heat-t` is likewise component-written (each `[data-heat]` cell's position on the ramp).
`[part="base"]`, the table's own scroll container, also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks (defaults `auto`/`auto`/`auto`) — set any of them on `:root` or any ancestor for one
declaration to retheme every internal scroll container in the library, including
`lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-code-block`, and `lr-code-editor`.

**Optional peer deps:** none.

```html
<lr-table
  id="t"
  sort-key="name"
  sort-dir="asc"
  aria-label="Items"
></lr-table>
<script type="module">
  const t = document.getElementById("t");
  t.columns = [
    { key: "name", label: "Name", sortable: true, cell: (r) => r.name },
    // sortValue keeps the numeric column comparing as numbers, not as strings.
    {
      key: "value",
      label: "Value",
      align: "end",
      sortable: true,
      sortValue: (r) => r.value,
      cell: (r) => r.value,
    },
  ];
  t.rows = [
    { name: "Alpha", value: 1 },
    { name: "Beta", value: 2 },
  ];
  t.rowKey = (r) => r.name;
  t.addEventListener("lr-sort-request", (e) => {
    console.log("sort proposed", e.detail.sortKey, e.detail.sortDir);
    // Call e.preventDefault() here to veto the transaction.
  });
  t.addEventListener("lr-sort", (e) =>
    console.log("sort committed", e.detail.sortKey, e.detail.sortDir)
  );
  t.addEventListener("lr-row-activate", (e) =>
    console.log("activated", e.detail.row)
  );
</script>
```

**Known gotchas:**

- Sorting toggles `asc`/`desc`; consumers own any third, unsorted state. Veto `lr-sort-request`
  to prevent state change and commit.
- `sortValue`/`cell` use column identity. In-place mutation (`t.columns[0].sortValue = …`)
  neither renders nor re-sorts; assign a new `columns` array.
- Single/multiple selection both use `selectedRowKeys`. No checkbox column is synthesized;
  implement bulk selection through `headerCell()`/`cell()`.
- Host `aria-label` (or native `ariaLabel`) names the internal `<table role="grid">`. An explicitly empty string suppresses the name. Whitespace-only values fall back to the caption. `caption: string = ''` supplies an
  optional `<caption>` (`caption` part), visible unless `caption-display="hidden"`; without a host
  label it also names the grid through `aria-labelledby`.
  Without either name, first render issues one development-only `console.warn`; production and
  unknown/unbundled runtimes stay silent.
- `revealColumnsLabel`/`columnsHideLabel` only label `[part='reveal-columns-button']`, which
  requires a `priority` column. Setting either without one is inert and issues the same one-time,
  development-only warning; production and unknown/unbundled runtimes stay silent.
- Headers and body rows each have one roving `tabindex="0"`. Left/Right/Home/End navigate headers;
  Up/Down/Home/End navigate rows. Down enters the body from a header; Up from the first row
  returns to the header. Enter/Space sort or activate. Priority-hidden columns are skipped.
- Set `row-activation` (`rowActivation: boolean = false`, reflected) when the application handles
  `lr-row-activate` to open or act on a record. Data rows gain a pointer cursor, advertise Enter
  and Space through `aria-keyshortcuts`, and keep their row semantics in the grid. Set
  `--lr-table-row-activation-bg` to theme the hover and keyboard-focus fill, which falls back
  to `--lr-table-row-hover-bg`. The option adds these affordances to the existing activation
  and selection behavior.
- `cell()` controls retain their actions. Delegated clicks/Enter/Space inspect the composed path
  for buttons, links, inputs, selects, textareas, summaries, media with controls, editable content,
  non-negative `tabindex`, or roles `button`, `checkbox`, `combobox`, `listbox`, `menu`, `menuitem`,
  `option`, `radio`, `separator`, `slider`, `spinbutton`, `switch`, `tab`, `textbox`.
  Open-shadow controls expose these semantics. Passive custom elements (formatters/badges) remain
  row activation surfaces; a hyphenated tag alone is not an exemption. Closed-shadow controls can
  opt out with `data-table-interactive` on their visible host.
- Fixed layout (explicit or resolved from `'auto'`) uses the first row, including headers, to
  determine widths when none are declared. Revealing priority columns through
  `[part='reveal-columns-button']` can therefore resize every column. Fixed layout ignores
  `columns[].minWidth`/`maxWidth` (auto layout honours `minWidth` via the header cell); declare `width` for a specific size.
- Skeletons cannot stabilize content-sized columns: default `table-layout: auto` placeholders
  lack intrinsic width, so arriving data re-measures columns as any data change can. Declare
  `columns[].width` or `layout="fixed"` for identical loading/loaded widths. Initial declarative
  loading is silent; each later transition into either loading appearance, including repeated
  cycles, appends localized loading text to the shared light-DOM polite sink. `base` exposes
  `aria-busy`; `loading` is an `aria-hidden` mirror, not a live region. Placeholders disable their
  own `<lr-skeleton>` announcements to avoid one announcement per row.
- `cellTitle` returning `''`/`undefined` omits `title`, preserving ancestor tooltips; inline editing
  also suppresses it. Some screen readers replace the cell's accessible name with `<td title>`
  rather than supplementing its content (also a caveat of `lr-stat`'s `exactValue`). Use it only
  to expand visible information, never as the sole source of information.
- To replace a persistent editor with an externally authoritative value, re-key its row (`rowKey`)
  or use transient `editTrigger: 'double-click'`. Otherwise text/number editors retain dirty
  drafts, while persistent selects re-apply refreshed selections (see `editTrigger`).

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---

## `lr-pagination`

Controlled page navigation for server-side or client-side data sets: a numbered page list with
elided runs, previous/next and optional first/last buttons, an opt-in localized item-range summary,
a compact layout that swaps the list for a validated numeric page jump, and a polite announcement
after the host applies a requested page. The component owns no data fetching and never mutates
`page`.

**Indeterminate mode (`total="-1"`):** for a server API that never returns a total — limit/offset and
cursor/keyset APIs typically don't — set `total="-1"` and use `hasNext` to report whether one more
page exists. The component then renders previous/next plus a page-number field only: no numbered
page list, no item-range summary, and no `/ totalPages` readout, regardless of `format`,
`withSummary`, or `withEdges`. Previous is disabled at page 1 exactly as in the known-total path;
next is disabled once `hasNext` is `false`. Events, focus management, and the applied-page
announcement all use the same contract as known-total pagination — `lr-before-page-change`/
`lr-page-change`/`lr-activate` fire the same way, and focus still follows the applied page — except
the announcement text has no total-pages figure (`"Page {page}"` instead of `"Page {page} of
{totalPages}"`). The native `input` and `change` events of the page field and the page-size selector
stay inside the pager; key events, including the Enter that commits a page, reach the host. Any negative `total` other than exactly `-1` still renders the ordinary empty
state.

**9.0.0 migration:** remove reads of `pageCount` and use the required mirrored `totalPages` getter.
There is no alias or compatibility shim; keeping both names made one derived total look like two
independent concepts.

**8.0.0 migration — these changes are breaking:**

- `total-items` is now `total` (property `totalItems` → `total`). The old attribute no longer binds
  to anything: a pager left on `total-items` keeps `total` at its `0` default and silently renders
  the empty state with every control disabled.
- `hide-summary` is now `with-summary`, which **inverts the default**. The summary used to render
  unless you opted out; it is now hidden unless you opt in. Drop `hide-summary` wherever it appears,
  and add `with-summary` to every pager that was relying on the old show-by-default behavior.
- `pageSize` now defaults to `10` instead of `20`, matching the mirrored pagination contract. Keep
  `page-size="20"` explicitly wherever the old twenty-item window is part of the data request.
- `lr-page-change.detail` now includes `pageSize` as well as `page`, and the new cancelable
  `lr-before-page-change` fires first. Existing readers of `detail.page` keep working; code that
  asserted the exact one-key detail object must accept `{ page, pageSize }`.

The pager revalidates the requested page after `lr-before-page-change` returns. A synchronous disable, disconnect, or total change that makes the destination unavailable cancels the commit. The compact field grows for longer page numbers, and unavailable link-mode controls keep their link role.

**Properties and getters:**

- `page: number = 1` (reflected) — the currently applied page. Runtime values are presented within
  the valid `1..totalPages` range, but the public property itself remains controlled and is not
  rewritten by the component
- `pageSize: number = 10` (attribute `page-size`) — items per page; finite values are truncated to
  a non-negative integer for the derived calculations, and zero produces no pages
- `offset?: number` (attribute `offset`) — for offset/limit back ends: while set to a finite
  non-negative number it derives `page` as `floor(offset / pageSize) + 1` whenever it changes, and
  again on a `pageSize` change (a non-multiple floors to the page that contains it); `page` wins when
  both are set in the same update, a `page` written on its own leaves the stale `offset` inert until
  `offset` is written again (even with the same value), and negative or non-finite values normalize to unset. Pair it
  with `detail.offset` on the change events and no call site converts page numbers by hand:

  ```js
  pager.addEventListener('lr-page-change', async ({ detail }) => {
    await load({ offset: detail.offset, limit: detail.pageSize });
    pager.offset = detail.offset;
  });
  ```

  **Migrating a page-first pager to offset-first.** `lr-page-change.detail` is `{ page, pageSize, offset }`
  on every path of `<lr-pagination>` (numbered buttons, previous/next/first/last, the compact page jump) and
  of `<lr-table>`'s built-in pager; `lr-page-size-change` carries the same triple for a size change. `page`
  is one-based and `offset = (page - 1) * pageSize`, so the conversion lives in the component:

  ```js
  // before: page-first, converting by hand
  pager.addEventListener('lr-page-change', ({ detail }) => load({ page: detail.page, size: pager.pageSize }));
  pager.page = state.page;
  // after: offset-first, nothing to convert
  pager.addEventListener('lr-page-change', ({ detail }) => load({ offset: detail.offset, limit: detail.pageSize }));
  pager.pageSize = state.limit;
  pager.offset = state.offset; // derives page = floor(offset / pageSize) + 1
  ```

  Drop the manual `(page - 1) * size` and `Math.floor(offset / size) + 1` conversions. `<lr-data-grid>` is
  already offset-first with a zero-based `page`.
- `total: number = 0` (attribute `total`) — total item count; finite values are truncated
  to a non-negative integer for display and page-count calculations, except for the exact sentinel
  `-1`, which enters indeterminate mode (see below) instead of clamping to the ordinary empty state.
  Any other negative value — including one arrived at by a miscalculation — still clamps to `0` and
  renders the empty state, unchanged
- `totalPages: number` (readonly getter) — `ceil(total / pageSize)` after the normalization above,
  or `0` when either normalized input is zero (always `0` in indeterminate mode too, since there is
  no total to derive a page count from)
- `hasNext: boolean = true` (attribute `has-next`, reflected) — whether at least one more page
  exists past the current one. Consulted only in indeterminate mode; previous availability is always
  derivable from `page` alone. Once it is `false` in indeterminate mode, typing a page past the
  current one marks the page field `aria-invalid="true"` and announces the correction, like an
  out-of-range page with a known total: the message names the current page as the maximum, the field
  carries it as `max`, and a draft still being typed is judged again when `hasNext` changes
- `disabled: boolean = false` (reflected) — not form-associated: like a native link it ignores an
  ancestor `<fieldset disabled>`; set it to disable the controls with a form
- `loading: boolean = false` (reflected) — disables all controls and sets `aria-busy="true"` on the
  internal navigation landmark
- `withSummary: boolean = false` (attribute `with-summary`, reflected) — renders the built-in range
  summary while retaining the controls. Opt-in since 8.0.0, when the old `hide-summary` attribute
  (shown-by-default) was renamed to `with-summary` (hidden-by-default) — the **8.0.0 migration**
  bullet above has the full inverted-default detail
- `size: '2xs'|'xs'|'s'|'m'|'l'|'xl' = 'm'` (reflected) — control footprint, on the library's shared
  six-step ladder: `--lr-pagination-control-size` and `--lr-pagination-font-size` read the same
  `--lr-form-control-height`/`--lr-form-control-font-size` knobs `lr-button`/`lr-input`/`lr-select`
  sit on, so a pager in a toolbar row lines up with its neighbours at every tier.
  `'small'`/`'medium'`/`'large'` are accepted as exact synonyms of `'s'`/`'m'`/`'l'` — no attribute
  rewrite when migrating from an upstream that spells them that way
- `format: 'standard'|'compact' = 'standard'` (reflected) — `standard` renders the numbered page
  list; `compact` replaces it with the single page-jump input and a `/ totalPages` readout, for a
  toolbar or card footer. Previous/next and the `with-edges` buttons render in both. Foreign
  runtime values normalize to `standard`
- `siblingCount: number = 2` (attribute `sibling-count`) — pages shown either side of the current
  page in the numbered list. Read as a non-negative integer clamped to `0..25`; non-finite input
  falls back to `2`
- `boundaryCount: number = 1` (attribute `boundary-count`) — pages always pinned at the start and
  the end of the numbered list. Same normalization, fallback `1`
- `withEdges: boolean = false` (attribute `with-edges`, reflected) — adds first-page and last-page
  buttons outside previous/next, each drawn with a doubled chevron
- `withoutNav: boolean = false` (attribute `without-nav`, reflected) — omits previous/next while
  retaining numbered pages and any `with-edges` first/last controls
- `hideSinglePage: boolean = false` (attribute `hide-single-page`, reflected) — renders nothing when
  the normalized data set has zero or one page
- `hrefTemplate: string | ((page: number) => string) = ''` (attribute `href-template`) — renders
  every navigation target outside the compact field as an `<a>` instead of a `<button>`, so the
  pager works before hydration and for crawlers. Standard layout includes numbered pages and
  interactive ellipses; compact layout retains link-mode previous/next and optional first/last
  controls around its controlled page field. A string uses `{page}` as the placeholder
  (`/products?page={page}`); a function receives the page number and returns the URL and can only be
  assigned from JavaScript
- `appearance: 'accent'|'filled'|'outlined'|'filled-outlined'|'plain' = 'outlined'` (reflected) —
  the resting fill and border of the first/previous/next/last buttons and the numbered pages (not the
  compact page-jump input), applied through the two custom properties below. The applied page stays a
  solid brand chip in all five, so the appearance never decides whether the current page is
  identifiable
- `itemLabel?: string` (attribute `item-label`) — custom item noun used in the summary, shown as
  written; omitted selects the CLDR plural form of the localized `items` message for the active
  locale, and an empty string shows no noun
- `accessibleLabel: string | null = null` (attribute `aria-label`) — host accessible-name override
  forwarded to the internal `<nav>` landmark; takes precedence over `label`
- `label?: string` — explicit fallback accessible name for the internal `<nav>` landmark, applied
  when no host `aria-label` is set; omitting it reads back `undefined` and localizes the
  `paginationLabel` message, while an explicit empty string renders no visible/accessible label
- `pageLabel?: string` (attribute `page-label`) — optional accessible-name override for the page-jump input; an empty or whitespace-only value is treated as unset (localized default), as for the four buttons below
- `previousLabel?: string` (attribute `previous-label`), `nextLabel?: string`
  (attribute `next-label`) — optional accessible-name overrides for the icon-only directional buttons
- `firstLabel?: string` (attribute `first-label`), `lastLabel?: string`
  (attribute `last-label`) —
  optional accessible-name overrides for the icon-only edge buttons rendered by
  `with-edges`
- `pageSizeOptions: readonly number[] = []` (JS property only) — opts in to a page-size selector,
  a native `<select>` (`[part="page-size"]`) after the navigation controls, rendered in `standard`
  and `compact` formats and in indeterminate mode. Values that are not finite positive integers are
  dropped, duplicates collapse, and the list sorts ascending; the applied `pageSize` is always
  offered even when absent from the list. Each option reads the localized `paginationPageSizeOption`
  message (`"{count} per page"`). Empty, the default, renders no selector and no extra DOM.
  `hide-single-page` hides the selector together with the rest of the pager
- `pageSizeLabel?: string` (attribute `page-size-label`) — accessible-name override for the
  page-size selector; omitted, empty or whitespace-only localizes the `paginationPageSize` message
  (`"Items per page"`)

Omitting any of those five control-label properties resolves the matching locale message. Any
non-blank supplied string is an explicit per-instance override and renders verbatim, including the
built-in English wording under a non-English `.strings` catalog. An empty or whitespace-only string
is treated as unset: these controls have no visible text, so they always keep an accessible name.

**Events:** `lr-before-page-change` (frozen readonly `detail: { page: number, pageSize: number, offset: number }`,
where `offset` is `(page - 1) * pageSize`, the zero-based index of the page's first item; bubbles and
composes, cancelable) fires first for any valid, different requested page. Preventing it suppresses
the request and restores the compact field to the controlled page. If accepted,
`lr-page-change` follows with the same frozen detail (bubbles and composes, non-cancelable), from a numbered
page, interactive ellipsis, previous/next, first/last, or the compact page-jump input. The host
applies `event.detail.page` back to `page` after routing, fetching, or any other policy decision.
When that requested value is applied, focus follows the new `[part="page-current"]` control; the
compact layout returns focus to its page field instead. This keeps keyboard orientation intact even
when a next/previous, edge, or ellipsis control is replaced by the newly rendered page window. If
the application applies the controlled page asynchronously and the user has moved focus outside
the pagination component in the meantime, it leaves that newer focus destination alone.
`lr-activate` (`detail: { value: number }`, bubbles and composes, non-cancelable) fires on **every**
accepted page request, whether or not the page actually moved; `value` is the requested page number.
`lr-before-page-change` remains the veto point, and a vetoed request emits no activation at all, so
`lr-activate` only ever reports a request the component accepted. Use it for the re-request of the
current page that `lr-page-change` deliberately stays silent for — "load that page again" is a real
intent, and it is otherwise unobservable, because the page buttons and the jump input live in this
shadow root, so a retargeted `click` names no page and pressing Enter on the jump field produces no
click at all. When a request _does_ move the page, `lr-before-page-change` and `lr-page-change` are
emitted first. Link-mode anchors navigate without emitting it.
`lr-before-page-size-change` (frozen `detail: { page: number, pageSize: number, offset: number }`, bubbles and
composes, cancelable) fires when the page-size selector picks a different size; `pageSize` is the
proposed size and `page` is `floor(((page - 1) * oldSize) / pageSize) + 1`, the page that keeps the
current first item in view, clamped to the new page count when the total is known. Preventing it,
or a listener that changes `page` or `pageSize` itself, suppresses the request and restores the
selector to the applied size. If accepted, `lr-page-size-change` follows with the same frozen detail
(non-cancelable). Like `page`, `pageSize` stays controlled: the selector keeps showing the applied
size until the host sets both `pageSize` and `page` from the detail. When the applied `pageSize`
changes while the selector is shown, the polite region announces it (`"{count} per page"`), followed
by the usual applied-page announcement when `page` changes too. Focus stays on the selector.
`focus` and `blur` are re-dispatched as exactly one bubbling, composed native `FocusEvent` from
whichever internal control the user reached — a page button or link, previous/next, first/last,
the page input, or the page-size selector. The shadow-origin event is stopped, and the host event preserves its native focus
payload, including `relatedTarget`. The page field's own editing events (`beforeinput`, `input`,
`change`, and the localized field's `lr-input`/`lr-change`/`lr-change-request`/`lr-invalid`) stay
inside the pager, so an ancestor can neither observe nor veto a typed draft; text the field cannot
parse marks it `aria-invalid="true"` while typed. A disabled or loading current page keeps its
resting paint under the pointer.

**Methods:** `focus(options?)`, `blur()` and `click()` resolve the primary control for the active
format at call time: the applied `[part="page-current"]` button/link in `standard`, or the
`[part="page-input"]` page-jump input in `compact`. `click()` additionally does nothing while the
controls are disabled.

**Slots:** `first-icon`, `previous-icon`, `next-icon`, and `last-icon` replace the corresponding
directional glyph while leaving its localized accessible name on the owning control.

**CSS parts:** `base` and `pagination` are aliases on the same navigation wrapper; `summary`,
`controls`, `pages`, `button`, `page`, `page-current`, `ellipsis`,
`first-button`, `first-icon`, `previous-button`, `previous-icon`, `page-field`, `label`, `page-input`,
`page-count`, `page-error`, `next-button`, `next-icon`, `last-button`, `last-icon`, `page-size`,
`live-region`. `page-size` exists only while `pageSizeOptions` is non-empty and takes the shared
control fill, border, radius, hover and pressed hooks.

`page-error` is the visible correction message (`paginationInvalidPage`, or
`paginationInvalidPageUnknownTotal` in indeterminate mode) rendered while the page-jump draft is
out of range or not a whole number; it describes the input, and committing that draft (Enter or
`change`) also announces it politely once.

`pages` is the `role="list"` wrapper, `page` one numbered control inside it (a `<button>`, or an
`<a>` under `href-template`), and `ellipsis` an accessible interactive control that jumps several
pages into its skipped run. `button` is shared by every page, ellipsis, and navigation control;
`label` aliases the compact `page-field` wrapper. The applied page's control carries a second part token, so
`::part(page-current)` selects it and `::part(page)` still selects every page including the current
one — the state lives in the part name because `::part(page)[aria-current='page']` is invalid CSS
and would silently never match. `first-button`/`first-icon` and `last-button`/`last-icon` exist only
while `with-edges` is set — and never in indeterminate mode, along with `pages`, `summary`, and
`page-count`, none of which have a total to render against (see indeterminate mode above).

`live-region` is a visually hidden, `aria-hidden` **mirror** of the applied-page announcement — a
styling and inspection surface, with no live-region role of its own. The announcement itself goes
to the library's shared **light-DOM** polite region, appended to the consumer's `<body>` and marked
`data-lr-live-region="polite"`, because a live region inside a shadow root is not reliably
announced (JAWS with Firefox ignores one outright). Assert against that document-level region
rather than `::part(live-region)`.

**CSS custom states:** `disabled` matches when the public `disabled` property is true. The state
does not match for the separate `loading` or empty-data conditions, even though those conditions
also make the rendered controls inert.

**Themeable custom properties:** `--lr-pagination-control-size` and
`--lr-pagination-font-size` (both default from `size`), `--lr-pagination-control-bg` (default
`var(--lr-color-surface)`) and `--lr-pagination-control-border-color` (default
`var(--lr-color-border)`) — the resting fill and border shared by the first/previous/next/last
buttons, interactive ellipses, numbered pages and the compact page-jump input, which is what `appearance` re-points: `filled` → `var(--lr-color-surface-raised)` + `transparent`,
`filled-outlined` → `var(--lr-color-surface-raised)` + `var(--lr-color-border)`, `plain` →
`transparent` + `transparent`, `accent` → `var(--lr-color-brand-quiet)` +
`var(--lr-color-brand)`; set either property yourself to theme past the five presets —
`--lr-pagination-control-radius` (default `var(--lr-radius)`) — border radius of the navigation
buttons, the numbered pages and the page input — `--lr-pagination-control-padding` (default
`var(--lr-space-xs)`) — inner padding of those same controls, deliberately uniform across every
`size` tier because the control's outer footprint is already fixed by
`--lr-pagination-control-size`, so this only adjusts the icon/digit inset. Layout spacing is split
across `--lr-pagination-base-gap` (default `var(--lr-space-m)`) between summary and controls,
`--lr-pagination-controls-gap` (default `var(--lr-space-xs)`) inside the navigation group, and
`--lr-pagination-pages-gap` (default `var(--lr-space-xs)`) between numbered pages, and
`--lr-pagination-page-field-gap` (default `var(--lr-space-2xs)`) between the compact
`[part="page-input"]` and its `[part="page-count"]`; each remains
active in standard, compact, and 320px container layouts —
`--lr-pagination-invalid-border-color` (default `var(--lr-color-danger)`) — border color of
`[part="page-input"]` while the typed page is out of range (`aria-invalid="true"`); a state hook
declared as an inline `var()` fallback, since `::part(page-input)[aria-invalid='true']` is invalid
CSS. `--lr-pagination-control-color` independently controls the resting foreground. The applied
page has `--lr-pagination-current-bg`, `--lr-pagination-current-border-color`, and
`--lr-pagination-current-color`. Ordinary controls use `--lr-pagination-hover-bg`,
`--lr-pagination-hover-border-color`, `--lr-pagination-active-bg`, and
`--lr-pagination-active-border-color`; the applied page has independent
`--lr-pagination-current-hover-bg`, `--lr-pagination-current-hover-border-color`,
`--lr-pagination-current-active-bg`, and `--lr-pagination-current-active-border-color` hooks. Each
defaults to the exact shared brand/quiet-brand/active-mix treatment used previously. Unset, the
applied page's hover and press start from its own `--lr-pagination-current-bg` and
`--lr-pagination-current-border-color`, so a themed current chip keeps its paint under the pointer. These state
hooks and the resting background/border hooks are consumed through inline fallbacks, so they work
when inherited from an ancestor as well as when set directly on one pager. Shared spacing,
disabled-opacity, and focus-ring tokens remain available as usual.

**Optional peer deps:** none.

```html
<lr-pagination
  total="237"
  page-size="20"
  with-summary
  with-edges
></lr-pagination>
<script>
  const pagination = document.querySelector("lr-pagination");
  pagination.addEventListener("lr-page-change", async (event) => {
    await loadPage(event.detail.page, event.detail.pageSize);
    pagination.page = event.detail.page;
  });
</script>

<!-- Link mode: real anchors, so the pager is crawlable and works before hydration. -->
<lr-pagination
  total="237"
  page-size="20"
  page="3"
  with-edges
  href-template="/products?page={page}"
></lr-pagination>
```

A function template builds the URL itself, which is where any dynamic segment gets encoded:

```js
const pagination = document.querySelector("lr-pagination");
const query = new URLSearchParams(location.search).get("q") ?? "";
pagination.hrefTemplate = (page) =>
  `/products?${new URLSearchParams({ q: query, page: String(page) })}`;
```

**Known gotchas:**

- user activation only emits an intent. Until the host applies a new `page`, the numeric input
  returns to the currently controlled value; assigning the page triggers the localized
  announcement in the shared light-DOM polite sink
- cancel `lr-before-page-change` for a policy veto; preventing `lr-page-change` has no effect because
  that second event is the accepted, non-cancelable controlled intent
- the jump input accepts only whole pages in `1..totalPages`; empty, fractional, and out-of-range
  drafts expose `aria-invalid="true"` and emit nothing
- zero items, zero page size, `disabled`, and `loading` all disable the navigation controls. The
  empty summary is still rendered via the localized `paginationEmptySummary` message
  (`'{total} {itemLabel}'`, producing `0 items` in the default locale) only when `with-summary` is set
- the summary and controls share a row when they fit, including in end-aligned grid cells and
  shrink-to-fit layouts. In a narrower allocation the controls move below the summary, and the
  page buttons wrap as needed. Previous/next and first/last icons mirror under RTL
- link mode moves navigation outside the compact page field out of your handler. Numbered pages and
  ellipses exist only in standard layout; previous/next and first/last exist in both layouts. Each
  is a plain anchor with no click handler: activating it navigates and emits neither pagination
  event. The compact field continues to emit the controlled request events
- `href-template` is interpolated, not encoded. `{page}` is replaced with `String(page)` — always a
  plain integer, never the localized digits shown in the label — and the rest of the template is
  placed in the `href` verbatim: it is neither URL-encoded nor otherwise escaped. The only check
  applied is a scheme allowlist on the resolved URL (`http:`, `https:`, `blob:`, `mailto:`, and
  relative URLs); a `javascript:`, `data:` or unparseable result fails closed to a `<button>` for
  that page instead of being rendered. Treat the template as trusted application input and encode
  any dynamic segment yourself before it reaches the template — a function template is the
  straightforward place to do that
- the current page never gets an `href`, but while enabled it carries `tabindex="0"` so the applied
  location remains a keyboard stop. While `disabled` or `loading`, every anchor loses both `href`
  and the current page's explicit tabindex and carries `aria-disabled="true"`, leaving the inert
  pager with no tab stops
- an `hrefTemplate` function runs only for active targets inside `1..totalPages`. Current, spent,
  disabled, loading, and empty-state controls stay rendered as configured anchors without `href`,
  but do not call the function with a destination the user cannot activate
- `format="compact"` removes only the numbered list. `href-template` still applies to active
  previous/next and optional first/last targets around the page-jump input; spent boundary controls
  remain anchors without `href` and expose `aria-disabled="true"`
- the numbered list keeps a constant slot count as the reader pages through, so the control does not
  jitter: `siblingCount`/`boundaryCount` fix the budget, every page renders when the page count fits
  inside it, and otherwise a side that turns out to need no gap hands its slot back as one more page
  number; a gap that would hide exactly one page shows that page instead. A gap is a named jump control, not decorative text; repeated activation advances through
  a large skipped run. Both counts are clamped to `25` and the render-every-page budget is capped at 101 slots, so
  however large you set them the list never renders more than 103 slots
- The compact page-jump input follows `appearance` and `--lr-pagination-control-bg` /
  `--lr-pagination-control-border-color` like the buttons; its hover, pressed and invalid states
  keep their own tokens

Its inner text inputs honour `--lr-form-control-touch-font-size-min` under touch density.

---

## `lr-gauge`

Dependency-free SVG radial, full-circle ring, or linear meter (no charting library).

Removing `label` omits the visible SVG label in radial, linear, and ring shapes and restores the
localized gauge name unless `aria-label` is authored. The property retains removal `null`;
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
- `showThresholds: boolean = false` (attribute `show-thresholds`) draws one tick at each distinct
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
uniform override touching the others: `--lr-gauge-neutral-fill` (default `var(--lr-color-neutral)`),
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
  show-thresholds target="17" target-kind="floor"></lr-gauge>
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

- SVG text cannot wrap. Long caller-supplied `label`/`valueText` strings are visibly abbreviated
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
shows a localized `limit` notice with the admitted and source counts.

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
shown when `stages` exceeds the 500-stage render ceiling or the 10,000-position admission bound)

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
- **A stage larger than its predecessor is legal** (funnel re-entry). Its share is reported
  truthfully above 100% in text, while the bar clamps to the track and gains the `bar-overflow` part
  token so you can style it. Drop-off for that stage reads as an increase.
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

## `lr-word-cloud`

Dependency-free SVG word/tag cloud. First-party invention (no Web Awesome equivalent). Lays words
out via an outward Archimedean-spiral search — heaviest word placed first, each word spiraling from
the center until it clears every word already placed. Unlike sibling `lr-sparkline` (one `role="img"`
glyph standing in for an aggregate value), the individual words here _are_ the meaningful
interactive content — but with up to `MAX_WORDS` (150) of them, making every single one
its own tab stop would be a poor keyboard experience. Instead, like `lr-heatmap`'s cells, the whole
`[part="svg"]` is **one tab stop with roving arrow-key focus**: `ArrowRight`/`ArrowDown` move the
focus cursor to the next word in **declaration order** (not weight/placement order),
`ArrowLeft`/`ArrowUp` to the previous, `Home`/`End` to the first/last, and `Enter`/`Space` fires
`lr-word-activate` for the currently-focused word (an auto-repeated Enter/Space is consumed so a
held key never scrolls the page, but it does not activate again). Tab focus announces the current word, starting with the first word on initial entry.
Enter/Space can activate it immediately. A
`[part="focus-ring"]` `<rect>` is drawn around the focused word, and a
shared light-DOM polite sink announces `"${text}, ${weight}"` on every focus move. Mount is silent,
and repeated edge movements append repeated announcements even when their text is identical.
`[part="live-region"]` mirrors the latest text for styling/inspection but is `aria-hidden` and has
no live-region role of its own. Pointer input resolves the word under the pointer (else the one
with the nearest edge) from the adequately-sized SVG surface; the potentially tiny text glyphs are
not independent hit targets.

The SVG scales to the space the parent provides, but only down to a legibility floor: once the
host is narrower than the natural layout, no word renders below `--lr-word-cloud-legible-font-size`
(or its own configured size when that is smaller), and `[part="base"]` scrolls horizontally instead
of shrinking the cloud further. The host itself stays shrinkable inside flex and grid tracks, and
the SVG's hover and keyboard focus outlines are drawn inside its box so that scrolling never clips
them. Set `--lr-word-cloud-legible-font-size: 0px` to restore unbounded shrink-to-fit.

Pinned opposite-sign finite endpoints such as `[-1e308, 1e308]` produce bounded finite scale
fractions and SVG geometry, including with reversed endpoints or square-root scaling. Word weights
remain nonnegative; placement budgets, font-size limits, and the omitted-word policy are unchanged.

**Properties:**

- `preparedWords: LyraPreparedWordCloud | null = null` (property only) — whole-catalog weighted
  summary, taking precedence over `words`. Invalid non-null input shows a localized `error`;
  setting it to `null` restores the current legacy word snapshot without changing the `words`
  getter. See the prepared-catalog contract below.
- `words: readonly WordCloudWord[] = []` (attribute: false) — readonly `{ text: string, weight:
number, color?: string, group?: string }` snapshots; malformed/hostile records are skipped while
  later valid records survive. `weight` is normalized once to a finite nonnegative value used by
  font sizing, announcements, and `lr-word-activate` detail. A valid CSS `color` overrides the
  palette for that word (invalid values,
  declaration-breaking input, and `url()` fall back to the palette), and `group` shares one palette
  color across every word with the same `group` value. The component scans at most 10,000 input
  records, bounds each string to 256 characters and all retained word strings to 16,384 characters,
  marking shortened strings with an ellipsis and disclosing omitted input through `[part="limit"]`.
  The returned sequence and records are frozen; assign a new array after changes (re-assigning the
  same array is ignored). An assignment made from inside a record getter while an outer array is
  being read wins over that outer array. A collection whose `length` is not a nonnegative safe
  integer (for example a proxy reporting a fractional or non-finite length, or one that throws) is
  treated as empty for `words` and `legend`, and leaves `palette` unset.
- `minFontSize: number = 12` (attribute `min-font-size`) — px, applied to the lowest-weight word;
  a finite value is clamped to `[1, 512]` (so `0`/a negative value floors at `1px`, and an oversized
  value caps at `512px`); a non-finite value (`NaN`/`Infinity`) falls back to the default `12px`
  rather than to the `1px` floor
- `maxFontSize: number = 48` (attribute `max-font-size`) — px, applied to the highest-weight word;
  clamped/defaulted the same way (a non-finite value falls back to `48px`, not to `1px`); a
  resulting reversed pair (`minFontSize` greater than `maxFontSize`) is swapped rather than
  inverting the weight-to-size mapping
- `domain?: [number, number]` (attribute: false) — pins the weight-to-font-size input domain so
  separate clouds can share one scale instead of each deriving it from its own lightest and
  heaviest words. Reversed endpoints are normalized; a degenerate or non-finite pair, or any value
  that is not an array (including a throwing proxy), falls back to the data-derived range
- `scale: 'linear'|'sqrt' = 'linear'` (reflected) — `sqrt` compresses the weight→font-size mapping so one heavy
  word doesn't dwarf the rest, matching `lr-heatmap`'s `scale` property
- `wordRotation: 'none'|'mixed' = 'none'` (attribute `word-rotation`, reflected) — `mixed` lets
  ~25% of words render rotated 90° for denser packing. An unsupported `scale` or `word-rotation`
  value resolves to the default and the attribute is rewritten to it
- `palette?: readonly string[]` (attribute: false) — clone-owned custom categorical colors (at
  most 64), cycled by word index (or by
  `group`); invalid CSS colors, declaration-breaking input, and `url()` entries are skipped, and an
  all-invalid palette defaults to the `--lr-word-cloud-color-1..8` tokens. The returned sequence is
  frozen; assign a new array after changes
- `legend: readonly WordCloudLegendItem[] = []` (attribute: false) — clone-owned, frozen named
  readonly `{ label, color }` entries for explaining explicit `words[].color`/group color
  overrides; when omitted, the component derives entries from grouped and explicitly colored
  words. Explicit legends retain at most 100 entries and 8,192 aggregate characters; malformed
  records are skipped, overlong strings end in an ellipsis, invalid colors render transparent, and
  `[part="legend-limit"]` displays the localized rendered/received count or the localized empty
  state when every row is rejected. The returned sequence and records are frozen. Assign a new
  array after changes.
- `withLegend: boolean = false` (attribute `with-legend`, reflected) — renders the supplied or
  derived legend below the cloud; the color key is an accessible list and does not change word
  activation or palette selection.

**Prepared weighted catalogs:** `LyraPreparedWordCloud` supplies `revision`, `counts`
(`sourceCount`, `validCount`, `invalidCount`), `totalWeight`, `retainedWeight`, and readonly
`words: readonly LyraWeightedWord[]`. Each `LyraWeightedWord` has readonly `id: string`,
`text: string` and `weight: number`. IDs represent already aggregated catalog entries and must be
globally unique; distinct IDs may have the same display text. This input is a weighted catalog,
not a sequence of raw tokens whose frequencies the component computes.

The component admits at most 150 selected words, with nonblank IDs/text limited to 256 UTF-16
units each and selected text totaling at most 16,384 units. Labels and IDs remain exact; they are
not clipped or admitted through the legacy prefix budget. Retained IDs must be unique. Counts
must be safe nonnegative integers conserving the complete source (`validCount + invalidCount =
sourceCount`); selected length cannot exceed `validCount`, and a nonempty valid catalog requires
a selection. Weights and their totals must be finite and nonnegative; `retainedWeight` must equal
the sum of selected weights in descriptor order. The full total must include each selected
weight; when every valid word is selected, full and retained totals must agree within bounded
floating-point accumulation error. Invalid positions do not enlarge that complete-sum allowance.
Sparse/accessor-backed descriptor arrays, malformed metadata, oversized selections and
inconsistent totals fail visibly instead of falling back to `words` or silently dropping values.
The bounded descriptor cannot independently certify global top-K membership or full-source totals.

`part="summary"` reports selected versus full valid word counts, invalid count, and retained versus
full weight through `wordCloudPreparedSummary`. It remains visible for empty/all-invalid input.
If placement cannot fit a selected word, the separate existing `limit` reports rendered versus
selected words; it does not relabel top-K omission or rejected source labels as a layout failure.
Invalid input uses `part="error"` and `wordCloudPreparedUnavailable`. Numeric values use the
effective locale; `.strings` overrides apply to visible messages and announcements. Mount,
reconnect and adoption are quiet; later changed summaries announce politely and invalid-input
transitions announce assertively through the shared light-DOM sink. A locale, `lang` or `.strings`
change that only rewords an unchanged summary is not announced again.

The component captures a bounded immutable snapshot of host-authored metadata. After changing a
mutable descriptor or its revision, assign `preparedWords` again (the same identity is accepted)
or call unnamed `requestUpdate()`; a coalesced named update does not suppress that refresh.
Presentation updates reuse the snapshot. Source storage and preparation remain host-owned; the
component neither reads an original catalog nor starts or cancels its preparation. Replacing or
clearing `preparedWords` therefore does not abort a helper call already running in application
code. Theme, pointer and keyboard interactions use the retained words without a full-source pass.

`prepareLyraWordCloud(input, options?)` from the granular utilities module performs one complete
chunked catalog scan and retains the global heaviest `maxWords` (default/max 150, minimum 1), with
equal weights favoring earlier original positions. `input` is a `LyraIndexedInput<LyraWeightedWord>`
with stable `revision`, safe `count`, and `read(start, count, { signal })` returning exactly that
range. Preparation reads at most 8,192 positions per chunk (default 2,048), yields between chunks
and checks revision/cancellation. All valid source weight contributes to `totalWeight`, including
omitted candidates. Blank/over-256-unit text or IDs and negative/nonfinite weights count as invalid
observations; the helper does not shorten them. Chosen labels exceeding 16,384 units reject the
call: lower `maxWords` rather than clipping selected words. Heavy late entries compete before any
text budget is applied. With bounded memory the helper detects duplicates only among retained
candidates; global ID uniqueness remains the caller's input contract. Exact frequency aggregation
of arbitrary raw tokens belongs to the caller's keyed catalog. The result is immutable.

**Methods:** `refreshTheme(): void` — forces a relayout so the `--lr-font` custom property is
re-read from computed style (font-family affects the canvas text measurement layout depends on).
The component's theme watcher calls it automatically when inherited theme typography changes, and
the component re-checks typography and palette tokens when it is moved to another parent or
adopted into another document (where the same font tokens can resolve to different faces); the
method remains available for a host theme system that needs an explicit synchronous refresh.

**Descriptions:** a host `aria-describedby` or `ariaDescribedByElements` (including a target
added after render) describes the focusable `[part="svg"]`, followed by the prepared `summary` and
the `limit` row when they render. Host IDREFs are resolved in the host's tree and never copied
verbatim into the shadow root.

**Events:** `lr-word-activate` fires from the single SVG pointer surface or Enter/Space on the
current word. Its frozen readonly detail is typed `{ text: string; weight: number; group?: string;
id?: string; revision?: LyraSourceRevision }`. With `preparedWords` active, `id` and `revision`
identify the exact original catalog entry and committed summary; duplicate text never substitutes
for identity. Actions on the old visible layout retain its revision while a replacement is
scheduled, and replaced/detached layout objects cannot activate new data. With `preparedWords =
null`, the existing `{ text, weight, group }` payload is unchanged and has no `id`/`revision` fields.
`LyraPreparedWordCloud` and `LyraWeightedWord` are type-only exports from the component entry and
from `@aceshooting/lyra-ui/utilities/data-preparation.js`.

**Slots:** none.

**CSS parts:** `base`, `svg`, `word` (each `<text>`), `focus-ring` (the rect around the roving-focus
cursor's word), `live-region` (visually-hidden, `aria-hidden` mirror of the latest announcement;
the actual announcement uses the shared light-DOM polite sink),
`legend`/`legend-item`/`legend-swatch`/`legend-label` (the optional static color key), and `empty`
(the no-data placeholder), `limit` (localized rendered/received word count; rendered/selected in
prepared mode), `legend-limit` (localized explicit-legend count or empty state),
`summary` (prepared full/retained counts and weights), and `error` (invalid prepared-input message)

**Themeable custom properties:** `--lr-word-cloud-color-1`, `--lr-word-cloud-color-2`,
`--lr-word-cloud-color-3`, `--lr-word-cloud-color-4`, `--lr-word-cloud-color-5`,
`--lr-word-cloud-color-6`, `--lr-word-cloud-color-7`, `--lr-word-cloud-color-8` (the default
categorical palette, cycled by word index or `group`; a data-driven literal exception like
`lr-heatmap`'s scale-ramp endpoints — exposed as retheme-able custom properties instead of
hardcoded). They inherit from theme ancestors, while a value set directly on the word cloud wins
through the normal cascade), `--lr-word-cloud-legible-font-size` (default `var(--lr-font-size-2xs)`, 0.625rem: when the host is
narrower than the natural layout, no word renders smaller than this size or its own configured size
if that is smaller, and the cloud scrolls horizontally instead of shrinking further; `0px` restores
unbounded shrink-to-fit), plus shared tokens (`--lr-font`,
`--lr-focus-ring-*`, `--lr-transition-fast`, `--lr-color-text-quiet`).

**Optional peer deps:** none.

```html
<lr-word-cloud id="cloud" style="height: 20rem"></lr-word-cloud>
<script type="module">
  document.getElementById("cloud").words = [
    { text: "JavaScript", weight: 90 },
    { text: "TypeScript", weight: 75 },
    { text: "Lit", weight: 60, group: "framework" },
  ];
  document
    .getElementById("cloud")
    .addEventListener("lr-word-activate", (e) => console.log(e.detail));
</script>
```

A complete unique weighted catalog can be prepared without constructing a million-element array.
The helper's one-time full pass is application work; rendering and interaction consume its bounded
result. Import the helper directly and cancel obsolete preparation before assigning a result:

```ts
import '@aceshooting/lyra-ui/components/lr-word-cloud.js';
import {
  prepareLyraWordCloud,
  type LyraIndexedInput,
  type LyraWeightedWord,
} from '@aceshooting/lyra-ui/utilities/data-preparation.js';

const cloud = document.querySelector('lr-word-cloud')!;
let pending: AbortController | undefined;

async function showCatalog(input: LyraIndexedInput<LyraWeightedWord>): Promise<void> {
  pending?.abort();
  const request = new AbortController();
  pending = request;
  try {
    const prepared = await prepareLyraWordCloud(input, {
      signal: request.signal, maxWords: 150, batchSize: 8192,
    });
    if (pending === request && !request.signal.aborted) cloud.preparedWords = prepared;
  } catch (error) {
    if (!request.signal.aborted) throw error;
  }
}

await showCatalog({
  revision: 'catalog-1',
  count: 1_000_000,
  read(start, count) {
    return Array.from({ length: count }, (_, offset) => {
      const index = start + offset;
      return {
        id: `topic-${index}`,
        text: `Topic ${index}`,
        weight: index === 999_999 ? 1_000_000 : 1,
      };
    });
  },
});
// On view disposal, call pending?.abort().
```

The final heavy entry participates in selection, and equal-weight entries retain original-position
ties. A changed catalog/revision needs a new preparation pass; ordinary view interactions do not.

The focusable SVG is the single semantic owner: `role="application"` plus an accessible name. An
authored host `aria-label` is forwarded to that SVG and wins by attribute presence; when it is
absent, the SVG uses an auto-computed localized name such as `"Word cloud of 12 words"` / `"Word
cloud of 1 word"`, counting only words actually rendered. An authored host `role` remains on the
host and does not replace the SVG's application role. When records are omitted, the SVG references
the visible localized `[part="limit"]` rendered/received summary. In prepared mode it also
references the full-catalog `summary`; host-authored description references remain composed with
these internal descriptions.

**Known gotchas:**

- capped at 150 words (`MAX_WORDS` in `word-cloud-layout.ts`, mirroring `lr-sparkline`'s
  `MAX_POINTS` input-sample guard) — a one-pass bounded top-K scan retains the **heaviest** 150 and
  counts the rest without cloning/sorting/spreading the full admitted legacy input. The legacy
  `words` boundary still inspects at most 10,000 positions and applies its text budgets; use
  `preparedWords` for a complete-catalog summary. A pathological input can exhaust the spiral
  search's radius bound and be omitted from either route. Legacy blank text is dropped during
  boundary normalization; malformed prepared input instead shows `error`. Omitted placement
  diagnostics retain at most 32 records, while a separate complete count drives one deduplicated
  `console.warn` and the rendered disclosure.
- each word's spiral search tests at most 4,096 candidate positions. Together with the 150-word and
  512px font-size caps, this bounds placement work even for dense or adversarial layouts; a word
  that exhausts the search budget is reported through the same skipped-word path.
- text width is measured via a detached `<canvas>` 2D context (`ctx.measureText`) using the live
  `--lr-font-weight-semibold` and `--lr-font` token values. A consumer-only `::part(word)` font
  override can still desynchronize measurement from the painted glyph.
- rotation (`word-rotation="mixed"`) is genuinely random per layout (`Math.random()`, not seeded), so
  which words render rotated changes on every re-layout (a prepared-input refresh or an effective
  `words`/`minFontSize`/`maxFontSize`/`scale`/`wordRotation` change) — don't rely on rotation being stable across renders.
- only one word is ever in the page's tab sequence at a time (the roving cursor on `[part="svg"]`) —
  there's no way to Tab directly to the Nth word; arrow-key/Home/End your way there, or click it.

---

## `lr-heatmap`

A Canvas-rendered heatmap with a DPR-aware, resize-aware redraw loop. One discriminated `data`
property selects `{ kind: "matrix", rowLabels, colLabels, values }` (the default) or
`{ kind: "calendar", days, ...calendarOptions }` (a GitHub-style weekday × week grid). Every cell
is independently addressable despite being
canvas-drawn (no per-cell DOM node by default): a `pointermove` hit-test over the canvas shows `[part="tooltip"]`
with that cell's label + value; the canvas is a named `role="application"`, `tabindex="0"` control
with arrow-key roving focus (Home/End jump to the first/last interactive cell of the focused row,
Ctrl/Meta+Home/End to the first/last of the grid; a stroked ring is redrawn over the focused cell on
every draw, and the cell text is appended to the document's shared light-DOM polite sink); and a click, or Enter/Space
on the focused cell, fires `lr-cell-activate`. The first render is silent, repeated identical focus
movements remain separate announcements, and `[part="live-region"]` is only an `aria-hidden` mirror.
Calendar day inputs use canonical Gregorian `YYYY-MM-DD` dates, such as `2026-01-08`.
Both modes deliberately retain physical LTR grid geometry under `dir="rtl"`: matrix column 0 and
calendar week 0 remain at the physical left, so ArrowLeft and ArrowRight retain their physical
previous/next movement instead of swapping for RTL.
Full canvas redraws pause while the host is outside the viewport. A deferred `fitToWidth` frame
stays within a smaller allocation when the current grid fits it; explicit cell floors, accessible
hit targets and custom column extents still retain intentional overflow. The next visible draw
restores the bitmap and cell geometry together. Data, locale, theme, resize, and
DPR invalidations remain pending and coalesce into one redraw when the heatmap intersects again;
environments without `IntersectionObserver` retain eager drawing. A theme signal (any ancestor
`style`/`class` write) repaints only when a theme token the canvas reads changed, or while `cellColor`
is set. A grid whose backing store would exceed the engine's canvas limits (16,384 px per side,
16,777,216 pixels) is painted at a lower resolution instead of blank, and `exportData('png')`
follows it.

Focus-only updates repaint a bounded neighborhood around the old and new cells, restoring all
intersected neighboring fills and overlays while preserving the focus-ring geometry. Calendar axis
pixels intersected by the repaint are restored too.

Changing `domain` or `midpoint` without replacing matrix data preserves absent and nullish cells as
no data in paint, accessible text, callbacks, and cell events. Missing values still use `-1` in
default unsigned mode and `NaN` in signed mode; supplied negative signed values remain data.

Invalid authored ramp colors retain the default endpoint fallback. The public `resolveRgb()` helper
likewise preserves its supplied fallback bytes. These authoring diagnostics are once-per-color
development warnings and remain silent in production; the separate missing-canvas runtime warning is
unchanged.

Set `accessibleCells: true` (`accessible-cells`) to opt into a semantic grid backed by a bounded
window of native buttons. It retains the complete `aria-rowcount`/`aria-colcount` and arrow-key
navigation model without mounting one node per cell. Buttons use localized `aria-label`s, explicit
`aria-selected="true"|"false"` from the controlled `selectedCell`, and roving tabindex; the grid
continues to emit `lr-cell-activate` and leaves selection state consumer-controlled.
When matrix/calendar data refreshes while one of those buttons owns focus, the semantic matrix
coordinate or calendar date remains the sole roving stop. If it disappears, focus clamps to the
nearest surviving interactive cell, or to the stable heatmap base when none remain; an unfocused
refresh never steals external focus.

Changing `accessibleCells` also preserves owned focus across the rendering-mode replacement:
turning the overlay off moves a focused cell button to the canvas application control; turning it on
moves a focused canvas to the matching remembered cell, the first interactive cell, or the stable
base when no cell exists. A newer external focus destination is never reclaimed.

Calendar mode can summarize a complete large event population through host-side daily aggregation.
Combine repeated events into one `{ date, value }` record per day before assigning
`data = { kind: 'calendar', days }`: duplicate day records use first-valid identity rather than
summation. A 365-day contribution view can therefore cover one million events while retaining
365 daily totals. Keep the full event count and aggregation provenance beside the visualization;
the heatmap's day count describes day records. A million distinct dates exceed the limits on day
count and date span below. Query another bounded date window when needed.

**Complete matrix source:** `matrixSource: LyraHeatmapMatrixSource | null = null`
(attribute: false) opts into provider-owned indexed storage and aggregation. It takes precedence
over legacy matrix arrays and requires `data.kind === 'matrix'`; a source with calendar data shows
a localized error. Set `matrixSource = null` to restore the current legacy input. The provider is
retained by identity. Reassign even the same object, or call a keyless `requestUpdate()`, after
revision/state changes. Named presentation changes reuse accepted tiles; locale/lifecycle changes
revoke obsolete effects. Providers should honor abort signals; ignored aborts occupy their physical
request permits until settlement.

```ts
import type {
  LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer,
  LyraHeatmapTile, LyraHeatmapMatrixRangeSelectDetail,
} from "@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js";
import type { LyraSourceRequest, LyraSourceValue, LyraNumericDomain } from
  "@aceshooting/lyra-ui/utilities/data-preparation.js";
```

The source supplies immutable `revision` (a nonempty string or finite number), safe nonnegative integer `rowCount`/`columnCount`
(with a safe integer product), and `domain: LyraNumericDomain | null`. This domain describes all
finite source values; `null` means none. A valid explicit `domain` property still overrides the
paint scale while the summary reports the provider's complete domain. Signed finite values are
valid; only `null` represents a missing exact value. Methods may return a value or PromiseLike:

- `query(request)` receives `{ signal, rowStart, rowEnd, columnStart, columnEnd, maxCells }` and
  returns readonly `LyraHeatmapTile[]`. The host must supply an aggregation index, pyramid or server;
  the component does not scan raw source cells to create tiles.
- `getCell(row, column, { signal })` returns `{ value: number | null, rowLabel: string,
  columnLabel: string }` for that exact absolute coordinate. Labels are each at most 1,024 UTF-16
  units; malformed or oversized replies fail visibly without truncation.

`matrixViewport: LyraHeatmapMatrixViewport | null = null` (attribute: false) is the zero-based,
half-open rectangle `{ rowStart, rowEnd, columnStart, columnEnd }`; `null` covers the full matrix.
Explicit axes must be nonempty, ordered safe integers contained in the source. Invalid new
rectangles fail visibly without clamping or fallback. On source shrink, an unchanged previously
accepted viewport keeps its span up to the new dimensions and clamps its origin; a newly assigned
rectangle is validated afresh. Empty dimensions render an empty state without provider reads.
`matrixReducer: LyraHeatmapMatrixReducer = 'mean'` (`matrix-reducer`) chooses `'mean' | 'min' | 'max'`
for tile color; unsupported values fail visibly. Reducer changes repaint accepted tiles.

Each tile supplies the viewport fields plus `{ count, validCount, min, max, sum }`. Tiles must
partition the requested rectangle exactly once, without gaps or overlaps. `count` equals rectangle
area, `validCount` is a safe integer from zero to `count`, and all statistics are finite and
consistent with the complete domain. An empty-valid tile has `min: null`, `max: null`, `sum: 0`;
otherwise extrema are ordered and `sum / validCount` lies within them, allowing a normalized
`32 * Number.EPSILON` floating tolerance. Admission checks a bounded partition and arithmetic
consistency; the provider owns the truth of aggregation over unseen records.

The square overview allocates from available inline size, with tile budget
`T = min(normalized maxCells, max(1, floor(plotWidth) ** 2))`; zero-width layouts defer requests.
The existing `maxCells` default 10,000 and hard ceiling 100,000 apply to tiles here. The component
retains bounded current/replacement tiles and O(T) partition-validation storage, without geometry
or occupancy arrays proportional to logical cell count. One physical tile query and only the
latest queued replacement are allowed. Exact reads share two physical permits, with current and
pending windows of at most 400 records each plus at most one separately selected record (801 total,
at most 1,640,448 retained exact-label units). A pending window replaces the old pane atomically;
obsolete pending buffers are released. Canvas limits remain 16,384 per side and 16,777,216 pixels.

`revealSourceCell(row: number, col: number): Promise<boolean>` resolves and focuses an exact source
coordinate without changing controlled selection or emitting activation. Invalid/out-of-range
coordinates make no provider call; absent, failed, noninteractive or revoked targets resolve
`false`. Revealing outside an explicit viewport silently pans a same-size clamped rectangle by
updating `matrixViewport`; a null/full viewport stays full. Focus restoration respects intervening
user movement. Arrow keys move exact coordinates using physical left/right even under RTL;
Home/End reach the nearest interactive cell from the row's endpoints, Ctrl+Home/Ctrl+End (or
Meta+Home/Meta+End) from the source's endpoints, and PageUp/PageDown move up to 20 rows. Each
action examines at most 32 excluded candidates. With `accessibleCells: true`,
`source-exact-window` is a separate at-most-20×20 exact grid below the overview, with full logical
ARIA counts and absolute one-based row/column indices; the overview canvas is hidden from assistive
technology. Without it, the named canvas owns the exact cursor.

**Events:** Exact Enter/Space and singleton-tile pointer activation resolve `getCell` and emit the existing
`lr-cell-activate` `{ row, col, value }` with absolute coordinates; missing `null` maps to `NaN`.
`cellText`, `cellInteractive` and `cellColor` receive exact values and absolute coordinates, never
aggregate means. Multi-cell tile pointer activation or Shift+Enter emits noncancelable
`lr-matrix-range-select` with frozen `LyraHeatmapMatrixRangeSelectDetail`:
`{ revision, rowStart, rowEnd, columnStart, columnEnd, count, validCount, min, max, sum }`.
It proposes an aggregate without expanding `selectedCells` or synthesizing exact activation.
`selectedCell`/bounded `selectedCells` stay controlled and programmatic assignments are silent;
with `multiple`, the overview rings every in-viewport `selectedCells` entry and the exact window
reports `aria-multiselectable="true"`. A failed or unchanged request keeps its state across
resizes and reveals, and a reconnected source reloads (busy until it settles);
row/column, drag and Shift-range expansion remain legacy-only. Source geometry is proportional:
`matrixGeometry` is `undefined` and source paints emit no `lr-matrix-geometry-change`.

Source `exportData('csv')` exports the complete current accepted viewport's aggregate tile snapshot,
with header `rowStart,rowEnd,columnStart,columnEnd,count,validCount,min,max,sum,reducer,value`.
Coordinates are half-open and zero-based; numbers are unlocalized and missing extrema/reducer
values are blank. It performs no provider reads and is not a raw-cell export. Loading, error or
obsolete snapshots export `''`. PNG follows the current bounded overview and existing canvas
readiness gates. Additional parts are `source-status`, `source-error`, `source-summary`, and
`source-exact-window`; existing `base`, `canvas`, `cell`, `tooltip` and legend parts apply where
rendered. The following dense matrix/calendar limits and geometry descriptions apply with
`matrixSource` unset.

**Exported matrix-source declarations:**

Inherited viewport/tile fields are repeated to show the complete effective contracts. `HeatmapSourceCell { readonly value: number | null; readonly rowLabel: string; readonly columnLabel: string }` is the exact-cell reply described above.

`LyraHeatmapMatrixViewport {
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapTile extends LyraHeatmapMatrixViewport {
  readonly count: number;
  readonly validCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly sum: number;
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapMatrixRangeSelectDetail extends LyraHeatmapTile {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly validCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly sum: number;
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}`

`LyraHeatmapMatrixSource {
  readonly revision: LyraSourceRevision;
  readonly rowCount: number;
  readonly columnCount: number;
  readonly domain: LyraNumericDomain | null;
  query(request: LyraSourceRequest & LyraHeatmapMatrixViewport & { readonly maxCells: number }): LyraSourceValue<readonly LyraHeatmapTile[]>;
  getCell(row: number, column: number, request: LyraSourceRequest): LyraSourceValue<HeatmapSourceCell>;
}`

**Properties:**

- `data: HeatmapData = { kind: 'matrix', rowLabels: [], colLabels: [], values: [] }` (attribute:
  false), where `HeatmapData` is the readonly discriminated union:
  - `HeatmapMatrixData { kind: 'matrix'; rowLabels: readonly string[]; colLabels: readonly
string[]; values: readonly (readonly number[])[] }`
  - `HeatmapCalendarData { kind: 'calendar'; days: readonly CalendarDay[]; firstDayOfWeek?:
number; columnX?: (index:number)=>number; rowY?: (weekday:number)=>number;
weekdayLabelWidth?: number|'auto'; weekdayLabelText?: (jsWeekday:number)=>string|undefined; monthLabelText?:
(jsMonth:number,year:number)=>string|undefined }`
    Matrix `-1` or non-finite values are no-data. Calendar identity is ISO date; invalid dates are
    omitted and duplicates use one deterministic **first-valid-wins** entry before count, scale,
    paint, selection, focus and event paths.
    Collections are snapshotted into a bounded canonical projection; reassign `data` after changing
    caller-owned input.
    `weekdayLabelWidth` controls the calendar weekday-label gutter: a nonnegative CSS-pixel number
    pins its width, while `'auto'` measures the widest rendered weekday label without shrinking
    below the built-in `28px` gutter or growing beyond 40% of the host. Unset preserves the original
    `28px` geometry; malformed values are ignored.
- `maxCells: number = 10000` (attribute `max-cells`) — projection budget, normalized to 1–100,000.
  Matrix projection keeps a rectangular prefix within that budget. Calendar input retains at most
  that many days and scales its sparse span proportionally from the default 530 weeks, up to 5,300
  weeks, with a minimum one-week span. The accessible cell overlay remains windowed to 400 buttons,
  and canvas backing-store limits still apply.
- `cellSize: number = 22` (attribute `cell-size` — default `22` in matrix mode, `11` in calendar
  mode when left unset; explicitly setting it now governs both modes' per-cell size alike, and it's
  ignored in either mode when `fitToWidth` is set). Write `null` or `undefined` to restore the
  mode's default. The getter always returns a number.
- `rowHeight?: number` (attribute `row-height`) — independent matrix vertical row pitch in CSS
  pixels, including its trailing `cellGapY` separator. Unset, removed, `null`, `undefined`, and
  non-finite values restore square rows from the effective `cellSize`; finite values
  clamp to the `1`–`4096` range. This bounds numeric outliers; a grid beyond the canvas limits
  paints at a lower resolution. `fitToWidth`, `minCellSize`, and `maxCellSize` continue to govern column pitch.
  Calendar mode ignores it and preserves its existing square geometry. With `accessibleCells`,
  width and height independently preserve the accessible target floor; dense columns can therefore
  overflow even when fitting is requested.
- `cellGapX: number = 1` / `cellGapY: number = 1` (attributes `cell-gap-x` / `cell-gap-y`) —
  trailing horizontal/vertical gaps in CSS pixels. In matrix mode they are subtracted from the
  horizontal `cellSize` / vertical `rowHeight ?? cellSize` pitch. Negative values clamp to zero, non-finite values use `1`, and oversized
  gaps leave at least one painted pixel. Custom geometry with `accessibleCells` grows the minimum
  pitch and caps gaps to preserve the `--lr-icon-button-size` target floor. In calendar mode they
  are opt-in: only an explicitly set property or attribute replaces the calendar's original `2px`
  spacing between week columns / weekday rows, adding to the pitch (painted cells stay `cellSize`
  square), clamped from zero to `cellSize - 1`; a non-finite value, or removing the attribute,
  restores the original spacing. With none set, calendar geometry is unchanged. Explicit gaps feed
  painting, hit-testing, `fitToWidth`, month/weekday label placement, state rings, and semantic
  cells; caller-supplied `data.columnX`/`data.rowY` origins still win.
- `cellRadius: number = 0` (attribute `cell-radius`) — painted corner radius in CSS pixels,
  clamped from zero to half the smaller painted side; non-finite values use zero. Custom cell
  fills, focus/selection/annotation rings, semantic overlays, and PNG canvas output share the same
  bounds, in both modes (calendar cells round only once it is explicitly set). Custom gaps are
  excluded from canvas pointer hits; rounded cells retain rectangular interaction bounds. The
  default one-pixel matrix separator retains its existing hit area.
- `colLabelInterval: number = 1` (attribute `col-label-interval`) — paint every Nth matrix column
  label starting at column zero, including frozen labels and rotated label measurement. Truncated
  to an integer of at least one; non-finite values use `1`. Every original `data.colLabels` value
  remains available to tooltips, keyboard announcements, semantic cells, and `cellText`.
- `fitToWidth: boolean = false` (attribute `fit-to-width` — derives `cellSize` from the host's
  measured `clientWidth` on every draw/resize instead of the fixed `cell-size`, so the grid actually
  fills the available width; now applies to calendar mode as well as matrix mode — see gotchas for
  the default, non-`fit-to-width` behavior)
- `rowLabelWidth?: number | 'auto'` (attribute `row-label-width`, reflected) — width, in CSS px, of
  the **matrix** row-label gutter, or `'auto'` to measure the widest label and size the gutter to
  fit (never below the built-in `60`, never above 40% of the host width, so one long label cannot
  squeeze out the cells it describes). Unset keeps the built-in `60`, so no existing chart reflows.
  Independently of this, a label too wide for the resolved gutter is truncated with an ellipsis
  rather than clipped mid-glyph — clipping read as a rendering fault, truncation reads as "there is
  more here". `cellText` still carries the full label to the tooltip and the keyboard announcement.
  A malformed value is ignored rather than collapsing the gutter. Calendar mode is unaffected; it
  sizes its weekday gutter through `data.weekdayLabelWidth`
- `colLabelHeight?: number | 'auto'` (attribute `col-label-height`, not reflected, `'auto'` new in
  11.0.0) — height, in CSS px, of the matrix column-label band, or `'auto'` to measure the labels
  and size the band to fit them. Under a non-zero `colLabelRotation` the measurement projects each
  label's width through the rotation, which is what makes a rotated axis usable without hand-tuning
  a magic number. Never below the built-in `20`, and bounded above by a sanity ceiling so a
  pathological label cannot produce an absurd canvas. Note this deliberately does **not** use
  `rowLabelWidth`'s "40% of the host" rule: the row gutter steals width from the cells and so must
  be bounded relative to them, whereas the canvas simply grows taller for this band and the cells
  keep their size. Unset keeps the built-in `20`, so no existing chart reflows. A malformed value is
  ignored
- `colLabelRotation?: number` (attribute `col-label-rotation`, new in 11.0.0) — rotation, in
  degrees, applied to matrix column labels. Unset or `0` paints them horizontally. A horizontal label
  is truncated with an ellipsis to its own column (to its `colLabelInterval` columns, at most to the
  canvas edge), so in a dense matrix labels shorten or drop rather than overprint their neighbours;
  `45` or `90` is the standard remedy. Each label rotates about an
  anchor at its own column's centre with the label's *end* at that anchor, so it leans back over the
  columns to its left and the last column's label cannot overflow the canvas. Values outside
  `[0, 90]` clamp into that range and non-finite values normalize to `0`. Pair with
  `colLabelHeight="auto"` to have the band size itself to the rotated extent. **Not mirrored under
  `dir="rtl"`** — both grid modes deliberately retain physical LTR geometry, so leaning one axis'
  labels the other way would be incoherent
- `stickyLabels: 'none' | 'rows' | 'cols' | 'both' = 'none'` (attribute `sticky-labels`, reflected)
  — freezes a **matrix** label band against the grid's own scrolling. `'rows'` pins the row-label
  gutter so it survives horizontal scrolling, `'cols'` pins the column-label band so it survives
  vertical scrolling, `'both'` pins both. Labels and cells otherwise share one bitmap, so neither
  band can be `position: sticky` on its own and a tall matrix scrolls its column header out of
  view; the only workaround was a light-DOM mirror row that had to hardcode the gutter width and
  cell size, which made it mutually exclusive with `row-label-width="auto"`. A frozen band is
  repainted into its own layer in the same draw pass, from the same resolved `matrixGeometry` the
  cells were painted with, so it tracks a `row-label-width`/`col-label-height` `"auto"`
  re-resolution, a resize, and a DPR change without drifting a pixel. Freezing needs something to
  scroll, so the frozen modes wrap the grid in a `[part="grid"]` scrollport: it is bounded inline by
  the host's own allocation — a matrix wider than a 320px host scrolls inside the component instead
  of overflowing it — and unbounded in block until you set `--lr-heatmap-grid-max-block-size`, which
  a frozen column band needs in order to have vertical scrolling to stay behind. The bands are
  `aria-hidden` duplicates of pixels the canvas already painted, so the accessible representation is
  unchanged, and the `accessibleCells` overlay moves inside the scrollport so the cell buttons
  scroll with the canvas they cover. The grid keeps this component's physical LTR geometry under
  `dir="rtl"`, so the frozen gutter stays on the same physical side as the labels the canvas paints.
  Matrix mode only, like `matrixGeometry`: the property is read in calendar mode but has no effect
  there, since a calendar's axes are a different geometry (the `data.weekdayLabelWidth` weekday
  gutter, month band, and the optional `columnX`/`rowY` overrides). Unset (`'none'`, the default) keeps the labels in the
  scrolling bitmap, and an unsupported value normalizes to it.
  The union is re-exported from the package root as `LyraHeatmapStickyLabels`, so a typed consumer
  can annotate a variable or a framework prop with it. Everything positioned in canvas coordinates
  moves into the scrollport with the cells: `[part="tooltip"]` renders inside it, so it stays on
  the cell it describes through a scroll instead of drifting by the scroll offset, and because
  `overflow: auto` clips whatever leaves the scrollport, the tooltip is kept inside the visible
  window too — clamped along the inline axis and flipped to below its cell when a frozen band
  leaves no room above it. Arrow-key navigation scrolls the focused cell into that window, clear of
  the frozen bands, which the frozen modes need in their own right: the canvas is the roving tab
  stop, its focus ring is painted into the bitmap rather than carried by a focusable element the
  browser would scroll to, and it calls `preventDefault()` on the arrows
- `maxCellSize?: number` (attribute `max-cell-size`) — ceiling, in CSS px, on the cell size
  `fitToWidth` derives from the host width, in **both** modes. Exists because `fitToWidth` divides
  the _whole_ host width across the grid, so a 5-week calendar or a 3-column matrix in a wide pane
  produces enormous blocks; capping them keeps a cell a cell
- `minCellSize?: number` (attribute `min-cell-size`) — the mirror floor, in CSS px, so a year-long
  calendar in a narrow pane keeps legible, hit-testable cells and overflows its host instead of
  collapsing to hairlines. It can only _raise_ the built-in `4`px floor, never lower it: a value
  below `4` normalizes to `4`. When both clamps are set and `maxCellSize < minCellSize`, the ceiling
  wins. For both: a non-finite value, or an empty attribute, means unset rather than `0`, and unset
  (the default) reproduces the unclamped fit-to-width behavior exactly
- `fitCalendarWindow: boolean = false` (attribute `fit-calendar-window`) — with `fitToWidth`, keeps
  the newest whole calendar weeks that fit at the effective minimum cell size. Set `minCellSize`
  to choose the floor. If the width is too small for one week, the newest week can overflow.
  The window grows and shrinks with the allocation. It applies to evenly spaced calendar columns.
- `valueLabel?: string` (attribute `value-label`) — absence uses the localized default. Every
  supplied string is literal, including `"value"` and `""`; unset the property/attribute to resume
  localization.
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — hides the colour
  legend, under the same name and the same polarity `lr-chart` has always used rather than a third
  spelling for one idea. The whole row leaves the DOM — the gradient bar or `legendStops` swatches,
  the `legend-lo`/`legend-hi` endpoint labels, the `valueLabel` caption, the labelled `annotations`
  entries and the `legend` slot go with it — so it contributes no layout box and assigns no slotted
  content, rather than being painted and then hidden. The legend's own preparation stops with it:
  `--lr-heatmap-color-steps-gradient`, which this component writes onto the host for the legend bar
  and for nothing else, is not written while the legend is hidden, and is removed again if it had
  been. Cells, tooltips, keyboard interaction, selection and the generated accessible summary are
  unaffected — the summary already names the value label independently of the legend.
- `withoutLegendCaption: boolean = false` (attribute `without-legend-caption`, reflected) — omits
  the visible value caption. The value label remains in the accessible summary.
- `legendPlacement: 'top' | 'bottom' = 'bottom'` (attribute `legend-placement`, reflected) — where
  the legend row renders. `'top'` puts it before the grid in DOM order (not just visually), so a
  tall or scrolling matrix keeps its key in view and reading order matches the layout; unsupported
  values normalize to `'bottom'`. These are the block-axis members of the placement vocabulary the
  chart and map legends share; side placements are not offered because the fitted matrix is
  measured against the full host width.
- `axisSelection: 'none' | 'rows' | 'cols' | 'both' = 'none'` (attribute `axis-selection`,
  reflected) — in matrix mode with `multiple` set, lays one native toggle `<button>` over each
  painted row label (`[part="row-label"]`) and/or column label (`[part="col-label"]`). Activating one
  proposes toggling that whole row or column through the existing `lr-selection-change` (source
  `'row'`/`'column'`), like `toggleRowSelection()`/`toggleColumnSelection()`, so day-by-hour pickers
  need no external header buttons. `aria-pressed` renders `"true"` while every interactive cell of
  the axis is selected (the button also gains `row-label-pressed`/`col-label-pressed` and a
  `--lr-heatmap-axis-pressed-color` edge) and `"false"` otherwise. Each axis is one tab stop;
  ArrowUp/ArrowDown (rows) or ArrowLeft/ArrowRight (columns, physical like the grid, also under
  `dir="rtl"`) and Home/End rove between labels. Buttons are named by the label text, falling back
  to the localized default row/column name; `--lr-heatmap-axis-hover-bg` sets their hover fill.
  The painted label band and the pitch between interactive labels both reserve the CSS-resolved
  `--lr-icon-button-size`. With row controls only, the column pitch still fits the available width.
  Column controls keep the entire matrix inside its own horizontal scrollport when their minimum
  widths exceed the allocation. For a compact 24px pitch on fine pointers set
  `--lr-icon-button-size-scope: 24px`; the shared coarse-pointer floor still applies.
  Frozen `stickyLabels` bands keep their buttons. `'none'`, calendar mode and single selection keep
  the canvas-only labels
- `fill: boolean = false` (reflected) — fills a parent with a definite block size (a dialog body,
  a sized flex column, an expand view). The host and `[part="base"]` take `block-size: 100%` and, in
  matrix mode, the grid renders inside the `[part="grid"]` scrollport even without `stickyLabels`;
  that scrollport takes the block size the legend leaves and becomes the single scroller, so frozen
  label bands keep working instead of an outer container scrolling the whole component. Percentage
  trap: without `fill`, `--lr-heatmap-grid-max-block-size: 100%` resolves to `none`, because the
  base is auto-height; and `fill` itself needs a definite parent height, like any percentage.
- `fitBlock: boolean = false` (attribute `fit-block`, reflected) — fits the heatmap within the
  host's own `max-block-size` with no definite parent height: the heatmap takes its content height
  up to that ceiling and, in matrix mode, the grid renders inside the `[part="grid"]` scrollport
  (as under `fill`), which takes the block size the legend leaves and becomes the single scroller.
  A short matrix stays as tall as its content; calendar mode is unchanged. Set the ceiling on the
  element itself; a percentage ceiling only resolves against a definite parent. Without a ceiling
  it changes nothing visible.

  ```html
  <lr-heatmap fit-block sticky-labels="cols" style="max-block-size: 24rem"></lr-heatmap>
  ```
- `scale: 'linear' | 'sqrt' = 'linear'` — governs both modes: in matrix mode, `'sqrt'` compresses the
  color ramp via `sqrtStep()` instead of mapping linearly; in calendar mode, the default `'linear'`
  still buckets by quartile (`quartileBucket()`, unchanged), while `'sqrt'` instead compresses via the
  same `sqrtStep()` magnitude compression as matrix mode, so one heavy day doesn't wash out the rest
- `domain?: [number, number]` (attribute: false) — pins the color ramp's input domain instead of
  deriving it from the data's own extremes, so two heatmaps of comparable data can share a scale
  rather than each normalizing to its own min/max. A reversed pair is normalized; a degenerate,
  non-finite or malformed one falls back to the derived range and does not opt into signed data
- `midpoint?: number` — anchors a diverging ramp's neutral color on this value rather than at the
  middle of the domain, scaling the two halves independently (`lo`→0, `midpoint`→0.5, `hi`→1). A
  midpoint outside the resolved domain degrades to plain normalization rather than distorting the
  ramp; a non-finite midpoint is ignored
- **Signed data.** Setting either `domain` or `midpoint` opts the component into signed data, where
  only a **non-finite** value is no-data. With neither set (the default), a negative value is
  no-data — matching the long-documented `-1` sentinel, since a matrix of counts has no meaningful
  negative. Declaring a domain or midpoint is what disambiguates "a real negative" from "the
  sentinel", so signed datasets render their negative half instead of dropping it. In signed mode a
  structurally absent matrix cell reads as `NaN` so it stays no-data while a real `-1` beside it
  renders on the ramp; in default mode an absent cell still resolves to `-1`, keeping `valueAt()`
  and the `lr-cell-activate` payload unchanged. `scale="sqrt"` rejects negatives in both modes — a
  square root of a negative has no meaning
- `bucketCount: number = 5` (attribute `bucket-count` — calendar mode only; non-finite values fall
  back to 5, while finite values are floored and clamped to 2–256 before the color-ramp allocation)
- `annotations: readonly HeatmapAnnotation[] = []` (attribute: false) — `HeatmapAnnotation { row?: number;
col?: number; date?: string; label?: string }`: matrix mode matches by `row`/`col`, calendar mode
  by `date` (whichever pair matches the active `mode`; the other fields are ignored). Draws a
  stroked ring over the matching cell; an annotation with a `label` also gets its own
  `[part="legend-annotation"]` entry in the legend. The collection is clone-owned, bounded, and
  frozen; reassign a new array after changes.
- `label: string | null = null` — accessible chart name, as on `lr-chart`: a host `aria-label` still
  wins, and a blank label falls back to the generated row/column (or day) and value-range summary.
  While a label names the chart, that summary moves to the `[part="description"]` accessible
  description. The selected-cell and projection-limit wording stay appended to the name.
- `description: string | null = null` — accessible chart description wired through
  `aria-describedby` to the canvas (or the `accessibleCells` grid, or the `matrixSource` canvas or
  exact window). A host `aria-describedby` (IDREFs or `ariaDescribedByElements`) is projected onto
  the same element alongside the internal descriptions, never replacing them.
  It REPLACES the generated summary as the description rather than adding to it; without a `label`
  the summary still names the chart. Blank text is ignored.
- `selectedCell: HeatmapSelectedCell | null = null` (attribute: false) — `HeatmapSelectedCell {
row?: number; col?: number; date?: string }`, matched the same way as `annotations`. Draws a
  persistent ring (independent of keyboard focus) over the matching cell, appends a "Selected: ..."
  description to the host's own `aria-label`, and adds localized selected wording to the keyboard
  announcement when the focused cell is the selection. Purely a controlled property — mirrors
  `<lr-lite-chart>`'s `selectedIndices`, this component never mutates it itself. Unset (the default,
  `null`) draws no selection state.
- `multiple: boolean = false` — opts into controlled multi-cell selection through `selectedCells`.
  The existing `selectedCell` is ignored while enabled and resumes when disabled. Single-cell
  behavior is unchanged when omitted.
- `selectedCells: readonly HeatmapSelectedCell[] = []` (attribute: false) — clone-owned selection
  input, inspected up to `MAX_HEATMAP_CELLS` (10,000) entries. Duplicates, non-object entries,
  non-integer/out-of-grid coordinates and non-interactive cells are ignored; a non-array value
  selects nothing. Matrix records use `{ row, col }`; calendar
  records use `{ date }`, including interactive calendar gaps. The component never assigns this
  property in response to user input. It draws selected rings and, with `accessibleCells`, exposes
  per-cell `aria-selected` plus grid `aria-multiselectable="true"`. The localized accessible summary
  reports the selected count through `heatmapSelectedCount`.

  `lr-selection-change` is a non-cancelable proposal: frozen `HeatmapSelectionChangeDetail {
  selectedCells: readonly Readonly<HeatmapSelectedCell>[]; source: HeatmapSelectionSource }`, with
  source `'pointer' | 'keyboard' | 'row' | 'column'`. Assign the event's array back to `selectedCells`
  to accept it; property assignments are silent. Output is deduplicated in row/column order. Click
  or Enter/Space toggles one cell and retains `lr-cell-activate`. Pointer dragging paints or erases
  according to the starting cell, previews transient selection, and proposes once on release;
  pointer cancellation, Escape, disconnect, data/mode changes discard the gesture. A drag does
  not emit a cell click. Shift+arrows (or Shift+Home/End) extends/contracts a rectangle from the anchor while retaining
  unrelated pre-range selection. Directions remain physical under RTL, matching the canvas.

  `toggleRowSelection(row: number): void` and `toggleColumnSelection(col: number): void` propose
  whole-axis toggles for application-owned controls: remove an entirely selected axis, otherwise
  add its interactive cells. Shift+Space and Ctrl/Meta+Space invoke those actions for the focused
  row/column. Calendar rows are weekday rows 0–6 and columns are zero-based weeks. Invalid indices
  and calls outside `multiple` mode are no-ops. For a narrow day/hour matrix, use `accessibleCells`
  and `stickyLabels="both"` to retain usable targets within the component's own scrollport.

  ```js
  import '@aceshooting/lyra-ui/components/lr-heatmap.js';
  const heatmap = document.querySelector('lr-heatmap');
  heatmap.multiple = true;
  heatmap.accessibleCells = true;
  heatmap.addEventListener('lr-selection-change', event => {
    heatmap.selectedCells = event.detail.selectedCells;
    // Derive filter state from the accepted row/column coordinates.
  });
  ```
- `accessibleCells: boolean = false` (attribute `accessible-cells`) — renders `[part="cells"]` with
  at most 400 `[part="cell"]` native buttons around the active cell. The semantic grid exposes the
  full row/column counts, buttons expose localized `aria-label`s and explicit `aria-selected`, and
  roving arrow and Home/End navigation still reaches every canonical cell. The canvas remains the visual and
  pointer surface but is hidden from the accessibility tree. Controlled refresh focus follows the
  preservation/clamping behavior above.
- `cellText?: (pos: MatrixCellPos | CalendarCellPos, value: number) => string` (attribute: false) —
  formats the per-cell hover tooltip and keyboard announcement text; receives the cell
  position (`MatrixCellPos { row, col }` in matrix mode, `CalendarCellPos { week, weekday, date }` in
  calendar mode) and its value. `CalendarCellPos.date` is a **required** ISO `yyyy-mm-dd` string,
  present for every grid position — including a sparse gap position with no matching entry in `days`
  at all, which still sits on a real calendar day (that case simply reports the `-1` "no data" value
  alongside it, or `NaN` once `domain` or `midpoint` opts into signed data). It lets a callback key off the date without re-deriving the grid's own
  anchor-week arithmetic; `MatrixCellPos` is unchanged, and so is `lr-cell-activate`'s detail.
  Unset (the default) falls back to localized matrix row/column/value or calendar date/value
  templates. The default English catalog renders "Row X, Col Y: value" (matrix) / "Jan 15: value"
  — short month + day, **not** a weekday abbreviation (calendar). Matrix row/column placeholders,
  no-data wording, template order, calendar wording/date formatting, and numeric values all follow
  `locale` plus `registerLyraLocale()`/`.strings`; use `cellText` for application-specific wording.
- `valueFormatter?: (value: number) => string` (attribute: false) — formats every number the
  heatmap prints itself: the gradient legend's `legend-lo`/`legend-hi` endpoints, a `legendStops`
  entry without its own `label`, the value range in the generated accessible summary, and the
  value inside the default cell tooltip/announcement (`cellText` still replaces that whole
  string). A throwing formatter or a `null`/`undefined` result falls back to the locale-aware
  default; any other result is converted to text. Unset, the locale-aware default applies; CSV
  export keeps raw numbers either way.
- `cellInteractive?: (pos: MatrixCellPos | CalendarCellPos, value: number) => boolean` (attribute:
  false) — opts individual cells out of the interaction model; receives the cell position and its
  value, return `false` to make that cell present-but-non-interactive (no hover tooltip, click, or
  keyboard roving-focus stop) without losing the layout/color-ramp machinery. Unset (the default)
  keeps every cell interactive, unchanged.
- `data.columnX?: (index: number) => number` (calendar branch only) — overrides the
  internal week-column x-coordinate formula (`CAL_PAD_LEFT + week * (CAL_CELL + CAL_GAP)`) used
  consistently across drawing, hit-testing, the focus ring, and month-label positioning, so a
  consumer can pixel-align this calendar's week columns with a sibling `<lr-lite-chart>`'s bars
  (see that component's own `barX`) by supplying the same coordinate function to both. Unset (the
  default) is the original formula, unchanged.
- `data.rowY?: (weekday: number) => number` (calendar branch only) — the vertical
  analogue of `columnX`: overrides the internal weekday-row y-coordinate formula (`CAL_LABEL_H +
weekday * (cellSize + CAL_GAP)`), consulted consistently by drawing, hit-testing, and the focus
  ring (also consulted at `weekday = 7` to size the canvas height, mirroring `columnX` at
  `week = weekCount`). Unset (the default) is the original formula, unchanged. Ignored in matrix
  mode.
- `cellColor?: (pos: MatrixCellPos | CalendarCellPos, value: number) => string | undefined`
  (attribute: false) — overrides a cell's computed ramp/no-data color entirely for an exact value;
  return a CSS color string to force that cell to it, or `undefined` to fall back to the normal ramp
  math unchanged. Lets a consumer designate a value as categorically outside the ramp (e.g. a real
  zero-count day rendered as a neutral hairline, distinct from both "no data" and the ramp's own
  lightest step) without a synthetic ramp color, which can't safely reserve an exact value on a
  skewed dataset. A `var()`, `color-mix()` or `currentColor` result resolves in the heatmap's own
  theme scope; one that does not resolve paints the no-data fill. Unset (the default) reproduces the
  exact ramp/no-data behavior for every cell.
- `data.weekdayLabelText?: (jsWeekday: number) => string | undefined` (calendar branch only) —
  overrides the weekday-axis label text; receives the real JS weekday index (`0` Sunday ..
  `6` Saturday) for a row that would otherwise render a label and, when it returns a string, uses it
  instead of the built-in `Intl.DateTimeFormat`-derived short weekday name. Unset (the default)
  uses the locale-derived name. A callback that throws or returns a non-string keeps the built-in
  label (the same holds for `monthLabelText`), and an empty calendar still labels Mon/Wed/Fri.
- `data.monthLabelText?: (jsMonth: number, year: number) => string | undefined` (calendar branch
  only) — the month-axis analogue of `weekdayLabelText`: receives the real JS month
  index (`0` January .. `11` December) and full year for a month boundary that would otherwise
  render a label, and, when it returns a string, uses it instead of the built-in
  `Intl.DateTimeFormat`-derived short month name. Unset (the default) uses the locale-derived name. Lets month labels track the same locale signal (e.g. an app's own i18n
  store) as `weekdayLabelText` and the component's other localizable strings, instead of always
  following the browser/OS-language default.
  Month labels are measured before painting: overlapping labels yield to the month occupying
  more week columns, boundary labels shift inside the canvas, and labels wider than the entire
  calendar are ellipsized. The calendar keeps its physical left-to-right axes under RTL.
- `colorSteps?: readonly string[]` (attribute: false) — a clone-owned, bounded, frozen discrete array (≥2 entries) of CSS colors used as
  exact ramp steps instead of linearly interpolating between `--lr-heatmap-scale-lo`/`-hi`;
  governs both `mode`s and both `scale` values, discretizing whichever scale would otherwise
  interpolate continuously into `colorSteps.length` buckets instead. Unset (the default, or fewer
  than 2 entries) keeps the 2-endpoint interpolation. Scope-dependent colors (`currentColor`,
  `inherit`, `var()`, `light-dark()`), here and in the `--lr-heatmap-*` color tokens, resolve in
  the heatmap's own theme scope and repaint when it changes. Invalid colors use the canvas
  fallback color and prevent the custom legend gradient from being assigned.
- `legendStops?: readonly HeatmapLegendStop[]` (attribute: false) — clone-owned, bounded, frozen `HeatmapLegendStop { value: number;
color?: string; label?: string; partOfRamp?: boolean }` (a nullish entry, or one with neither a
  finite `value` nor a string `label`, is skipped rather than printed as `NaN`): a discrete legend key rendered **instead of** the
  `--lr-heatmap-scale-lo`/`-hi` gradient bar and its `[part="legend-lo"]`/`[part="legend-hi"]`
  endpoint labels — one `[part="legend-stop"]` per entry, in array order, each a
  `[part="legend-swatch"]` filled with that entry's `color` plus a `[part="legend-stop-label"]`.
  `color` is optional: omit it, pass an empty string, or pass an invalid CSS color for a
  **caption-only** stop, which renders its `[part="legend-stop-label"]` alone with no
  `[part="legend-swatch"]` element in the DOM at all — so a leading "0" or trailing "more" caption
  around a run of colored stops doesn't leave an empty swatch box in the row.
  A stop's label defaults to the component's own locale-aware numeric formatting of `value`, so an
  explicit `label` can replace the number ("none", "≥ 90%"). With a valid `color`, `label: ''`
  renders only the swatch without a caption gap and uses the formatted value as its accessible
  name. Exists
  for the consumer who supplies `cellColor`: because that callback overrides a cell's color
  entirely, the built-in two-endpoint bar can end up describing a ramp the grid no longer uses —
  supplying the same colors here keeps the legend honest instead of hiding `::part(legend)` and
  re-implementing swatches, labels and annotation entries by hand. Strictly presentation: the stops
  are never consulted by the color ramp, the bucket math, the tooltip, or the generated accessible
  name, so adding them changes nothing a cell renders. Labeled `annotations` still render their
  `[part="legend-annotation"]` entries after the stops. Unset (the default) or an empty array
  reproduces the exact gradient legend, unchanged. Reassigning stops whose `value`/`color`/`label`/
  `partOfRamp` fields are unchanged does not schedule a canvas redraw. The assignment still takes
  a fresh frozen ownership snapshot, so mutating and reassigning the same caller array is detected
  while mutation without reassignment remains isolated. A dev-mode-only warning fires when a stop's
  `color` doesn't match the corresponding `colorSteps` entry — set `partOfRamp: false` on a stop
  that is a real, distinctly-colored swatch deliberately outside the sequential ramp (e.g. a fixed
  "no data" color next to an N-step ramp) to exclude just that stop from the comparison; defaults to
  `true`. A caption-only stop (no `color`) is already excluded regardless of this flag.

**Getters/methods:** `exportData('csv'|'png', options?: LyraCsvTextOptions)` returns a spreadsheet-safe CSV snapshot of the
underlying matrix/calendar values (`options.delimiter` defaults to `,`, `'auto'` picking `;` for a decimal-comma effective locale; `options.decimal` (`'.'`, `','` or `'auto'`) defaults to `'auto'` with the auto delimiter, else `'.'`; `options.lineEnding` defaults to CRLF; PNG ignores them) or a PNG data URL for the most recently completed canvas paint.
The CSV form reads `data` directly (not any bounded render cache) and omits no-data cells — one
`row,column,value` row per real matrix cell, or `date,value` per real calendar day, where the first
numeric record for a date owns it and a later duplicate is not exported again. Malformed records
(a `null` day, a non-array row) are skipped rather than failing the export, and the work is bounded
by the populated entries, so a sparse array or an oversized `length` adds no rows or time. Finite numeric
values retain their precision without display rounding or locale formatting; text cells remain
guarded against spreadsheet formulas. The PNG form
includes the painted axes, cells, focus/selection/annotation overlays, and frozen
label bands while `stickyLabels` is enabled; the DOM legend, tooltip, and accessible-cell buttons
are deliberately excluded. It returns `''` before a completed paint, while rendering is deferred or
zero-sized, after disconnect, or when the browser cannot encode the snapshot. `refreshTheme()` —
redraws canvas content after an upstream design-token or color-scheme change; called automatically
on theme changes, exposed for a consumer that needs to force a redraw manually. `matrixGeometry: Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined` — the gutter/cell geometry the last matrix-mode draw actually painted with,
in CSS pixels; `undefined` in calendar mode. Lets a light-DOM consumer line up with the canvas
without hardcoding the same numbers `row-label-width`/`col-label-height`'s `"auto"` resolution would
otherwise keep private. For the case that motivated it — a frozen header or gutter on a tall or wide
matrix — prefer `stickyLabels`, which freezes the band inside the component and needs no mirror at
all; the getter remains the way to align a *separate* element (a sibling chart, a custom overlay)
with the grid. `LyraHeatmapMatrixGeometryChangeDetail` contains `padLeft`, `padTop`, and `cellSize`
(the horizontal pitch), plus optional `rowHeight` when vertical pitch differs and optional
`cellWidth`, `cellHeight`, and `cellRadius` for custom matrix
presentation. When those optional fields are absent, painted width/height are `cellSize - 1` and
radius is zero. The getter and geometry-change event always share one frozen snapshot, including
changes to the resolved row pitch, gaps, and radius. Use `rowHeight ?? cellSize` to position rows.

`calendarGeometry: Readonly<LyraHeatmapCalendarGeometry> | undefined` (read-only; assignment is
ignored) is the calendar-mode counterpart: the frozen snapshot of the last calendar draw with
`padLeft` (weekday gutter), `padTop` (month band), `cellSize`, `cellWidth`, `cellHeight`,
`cellGapX`, `cellGapY`, `cellRadius`, `weekCount`, and `firstDayOfWeek`. `undefined` outside
calendar mode and before the first calendar draw; the same object is returned until the painted
geometry changes, at which point `lr-calendar-geometry-change` fires with that same frozen object as
its `detail`, mirroring `matrixGeometry`/`lr-matrix-geometry-change`. With `data.columnX`/`data.rowY`,
those callbacks position individual columns/rows instead of `padLeft`/`padTop` plus the gaps.
With an active, nonempty fitted window, `visibleStart` and `visibleEnd` give the inclusive ISO
dates at the edges of the painted weeks, including any leading and trailing no-data days.

For a GitHub-style contribution graph with rounded, visibly spaced cells, stay in calendar mode and
set `cell-gap-x="3" cell-gap-y="3" cell-radius="2"` — week columns, weekday/month labels, date
selection, `lr-cell-activate`, and `cellText` keep working with no matrix rebuild.

For a fluid day/hour matrix, keep all 24 hour strings in `data.colLabels` and use
`fit-to-width cell-gap-x="1" cell-gap-y="2" cell-radius="2" col-label-interval="3"`.
For a dense matrix with 144 time columns and 20 rows, use `fit-to-width row-height="28"` to fit
columns while keeping readable rows. Row height includes the trailing separator and stays `28px`
when the host resizes. The existing `minCellSize` floor and accessible target sizes can require
horizontal overflow in a narrow allocation; choose `sticky-labels` when you want a scrollport.
For a single fluid square cell, use `fit-to-width` with equal horizontal and vertical gaps.

**Events:** `lr-selection-change` (not cancelable; frozen readonly `HeatmapSelectionChangeDetail { selectedCells, source }` proposal in multiple mode, with `source: 'pointer' | 'keyboard' | 'row' | 'column'`; accept it by assigning `selectedCells`). `lr-cell-activate` (fired on click, or Enter/Space on the keyboard-focused cell —
`detail: { row, col, value }` in matrix mode, `detail: { date, value }` in calendar mode),
`lr-matrix-geometry-change` (fired after a matrix-mode draw whose resolved `matrixGeometry` differs
from the previous draw — e.g. after `row-label-width="auto"`/`col-label-height="auto"` resolves
against new content or a resize; `detail` is the same object `matrixGeometry` returns; never fired
in calendar mode), `lr-calendar-geometry-change` (the calendar-mode counterpart — fired after a
calendar-mode draw whose resolved `calendarGeometry` differs from the previous draw, e.g. after
`cellGapX`/`cellGapY`/`cellRadius` changes or a `fitToWidth` resize; `detail` is the same object
`calendarGeometry` returns; never fired in matrix mode)

**Slots:** `legend` — custom content rendered inside the built-in `[part="legend"]` row, after the
gradient/`legendStops` swatches, the trailing `valueLabel` caption, and any labeled `annotations`
entries. Presentation-only, like `legendStops`: slotted content is never consulted by the color
ramp, the bucket math, the tooltip, or the generated accessible name. Nothing is rendered, and the
slot itself is absent from the shadow root, while `withoutLegend` is set. Available since 13.0.0;
this doc previously said "Slots: none" for several releases after that, which was a documentation
gap rather than a behavior change — the slot has worked, unannounced, the whole time.

**CSS parts:** `base`, `canvas`, `grid` (the matrix scrollport for axis controls, frozen labels,
`fill` or `fitBlock`), `row-labels`/`col-labels` (the frozen label bands,
rendered only for the axis `stickyLabels` names), `cells` (opt-in per-cell overlay), `cell` (one opt-in native cell
button), `tooltip` (hover tooltip, positioned over the hovered cell and scrolling with the
content whenever `[part="grid"]` is present),
`live-region` (visually-hidden, `aria-hidden` mirror of the keyboard-focused cell; the actual
announcement uses the shared light-DOM polite sink), `projection-limit` (localized assistive
disclosure when bounded canonicalization truncates input), `legend`, `legend-lo`, `legend-hi` (both omitted, along with the gradient
bar between them, while `legendStops` is supplied), `legend-stop` (one per `legendStops` entry),
`legend-swatch` (that stop's color chip, not rendered at all for a caption-only stop),
`legend-stop-label` (that stop's text), `legend-value-label` (the trailing `valueLabel` caption that
closes the legend row, present in both the gradient and the `legendStops` branch),
`legend-annotation` (one per labeled `annotations` entry), `row-label` and `col-label` (the
`axisSelection` toggle buttons, also carrying `row-label-pressed`/`col-label-pressed` while their whole
axis is selected), and `description` (the screen-reader-only
chart description: `description`, or the generated summary while `label` names the chart; absent
when neither applies)

With `matrixSource` set, additional CSS parts are `source-summary` (complete matrix and displayed viewport summary),
`source-status` (loading text), `source-error` (localized failure), and `source-exact-window`
(the bounded exact grid rendered when `accessibleCells` is true).

**Themeable custom properties:** `--lr-heatmap-scale-lo` (default `var(--lr-color-brand-quiet)`),
`--lr-heatmap-scale-hi` (default `var(--lr-color-brand)`) — the sequential color-ramp endpoints
(matrix mode) or quartile-bucket ramp endpoints (calendar mode), resolved via `getComputedStyle` each
draw (any valid CSS color syntax — hex/rgb/hsl/oklch/named — works, resolved through a scratch
canvas). Private defaults follow the theme (including dark mode), while inherited or direct public
values remain authoritative; the hard-coded `#cde2fb`/`#0969da` pair in the source is
only a last-resort constant for the case where the custom property resolves to an empty string (no
stylesheet applied at all), not the shipped default.
`--lr-heatmap-no-data-fill` (default `var(--lr-color-no-data)` — the no-data cell fill, same
resolve-via-`getComputedStyle` pattern), `--lr-heatmap-label-font` (default
`var(--lr-size-10px) var(--lr-font)` — the canvas-drawn axis/month/weekday label font),
`--lr-heatmap-focus-ring-color` (default
`var(--lr-focus-ring-color)` — the canvas-drawn ring stroked around the keyboard-focused cell;
also reused by `[part="canvas"]`'s own `:focus-visible` outline so the two stay visually in sync),
`--lr-heatmap-hover-ring-color` (defaults to the effective `--lr-heatmap-focus-ring-color`) —
the pointer-hover outline on the canvas and accessible cells. Set it to `transparent` to omit
that outline while retaining keyboard-focus and pressed feedback. Leaving it unset preserves
existing hover styling; native forced-color adjustment remains enabled.
`--lr-heatmap-axis-hover-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 12%, transparent)`) fills a hovered `axisSelection` row
or column label, and `--lr-heatmap-axis-pressed-color` (default `var(--lr-color-brand)`) draws the
edge marking a fully selected one.

`--lr-heatmap-color-steps-gradient` (default
`linear-gradient(to right, var(--lr-heatmap-scale-lo), var(--lr-heatmap-scale-hi))` — the gradient
painted on the continuous legend bar; the component writes it onto the host itself while
`colorSteps` is supplied and the legend is rendered, and removes it again when either stops being
true — `withoutLegend` takes the legend row, this property's only reader, out of the DOM — so it is
a read-out rather than a knob you set). `--lr-heatmap-annotation-color` (default `var(--lr-color-danger)` — the canvas-drawn ring
stroked around an annotated cell, deliberately not one of the sequential ramp colors so it stays
visible regardless of what it's drawn over). `--lr-heatmap-selected-color` (default
`var(--lr-color-success)` — the canvas-drawn ring stroked around the persistent `selectedCell`, a
dedicated token distinct from both the focus ring and the annotation ring so a host can retheme it
independently). `--lr-heatmap-tooltip-bg` (default
`var(--lr-color-surface)`) and `--lr-heatmap-tooltip-color` (default `var(--lr-color-text)`) —
unlike the canvas-drawn tokens above, `[part="tooltip"]` is a real DOM element and consumes these
directly, no `getComputedStyle` bridging needed. `--lr-heatmap-sticky-label-bg` (default
`var(--lr-color-surface)` — the backdrop painted under a frozen `stickyLabels` band, resolved via
`getComputedStyle` like the other canvas-drawn tokens; it must stay **opaque**, since it covers the
same labels the scrolling canvas painted underneath it) and `--lr-heatmap-grid-max-block-size`
(default `none` — the block-size ceiling of the `[part="grid"]` scrollport, consumed directly by
that real DOM element; set it to give a frozen column band vertical scrolling to stay behind).
The legend row reads `--lr-heatmap-legend-font-size` (default `var(--lr-font-size-xs)`),
`--lr-heatmap-legend-color` (default `var(--lr-color-text-quiet)`), `--lr-heatmap-legend-gap`
(default `var(--lr-space-xs)`), `--lr-heatmap-legend-padding` (default `0`),
`--lr-heatmap-legend-bg` (default `transparent`), `--lr-heatmap-legend-radius` (default `0`),
`--lr-heatmap-legend-font-family` (default `inherit`), `--lr-heatmap-legend-divider` (border
shorthand, default `none`; drawn on the legend edge facing the grid: its block start under the
default bottom placement, its block end under `legendPlacement = 'top'`) and
`--lr-heatmap-legend-swatch-size` (default `var(--lr-size-0-6rem)`, stop swatches and annotation
rings), `--lr-heatmap-legend-swatch-radius` (default `var(--lr-radius-xs)`, a `legendStops` swatch's
corners), `--lr-heatmap-legend-justify` (default `normal`, the row's `justify-content`),
`--lr-heatmap-grid-justify` (`start` default, `center` or `end`: where the whole surface sits
inside the host once `fit-to-width` is capped by `max-cell-size`, logical so it follows the writing
direction; the legend stays within the surface's width) and
`--lr-heatmap-legend-offset` (default `var(--lr-space-xs)`, the distance between the grid and the
legend on whichever edge `legend-placement` puts it); the continuous ramp reads `--lr-heatmap-legend-ramp-inline-size` (default
`var(--lr-size-6rem)`), `--lr-heatmap-legend-ramp-block-size` (default `var(--lr-size-0-5rem)`)
and `--lr-heatmap-legend-ramp-radius` (default `var(--lr-size-2px)`). The suffixes match the chart
and map legend tokens. Also consumes `--lr-color-text-quiet` (axis label
color), `--lr-space-xs`, `--lr-radius`/`--lr-shadow-m` (tooltip box), and `--lr-focus-ring-width`/
`--lr-focus-ring-offset` (the real `[part="canvas"]:focus-visible` DOM outline, stroked in the
same color as `--lr-heatmap-focus-ring-color`).

Escape dismisses the hover tooltip while preserving focus.

**Optional peer deps:** none.

```html
<lr-heatmap value-label="requests"></lr-heatmap>
<script>
  const hm = document.querySelector("lr-heatmap");
  hm.data = {
    kind: "matrix",
    rowLabels: ["Mon", "Tue", "Wed"],
    colLabels: ["00h", "06h", "12h", "18h"],
    values: [
      [3, 8, 12, 4],
      [1, 2, 9, 5],
      [0, 4, 6, 2],
    ],
  };
</script>
```

```html
<!-- Calendar mode: a GitHub-contributions-style day grid -->
<lr-heatmap value-label="commits"></lr-heatmap>
<script>
  document.querySelector("lr-heatmap").data = {
    kind: "calendar",
    days: [
      { date: "2026-01-01", value: 3 },
      { date: "2026-01-02", value: 0 },
    ],
    firstDayOfWeek: 1,
  };
</script>
```

**9.0 migration:** replace the independent `mode`, `rowLabels`, `colLabels`, `values`, `days`,
`firstDayOfWeek`, `columnX`, `rowY`, `weekdayLabelText`, and `monthLabelText` members with one
`data` assignment as shown above. There are no runtime aliases: this removes stale cross-mode state
and gives every scale/count/paint/selection/event path the same bounded projection. Replace the old
magic `value-label="value"` localization sentinel by removing the attribute; a supplied `"value"`
is now literal.

**Known gotchas:**

- Matrix and calendar projections use `maxCells` (10,000 by default); calendar span scales from
  the default 530 weeks with that budget. Color-step/legend-stop/annotation projections each display
  at most 256 entries. Their owned snapshots and `selectedCells` retain at most 10,000 entries and
  50,000 cloned values; deeply nested records can reach the value budget first.
  `[part="projection-limit"]` and the generated accessible summary disclose visual projection and
  input loss; changed notices are announced politely. The semantic grid mounts at most 400 cell
  buttons while preserving full navigation.
- Calendar duplicates use a first-valid-wins ISO-date identity. Invalid dates are dropped. `data.columnX`
  and `data.rowY` results must be finite, nonnegative, monotonic and non-overlapping; an invalid,
  throwing or hostile result safely falls back to the normal coordinate for that position.
- Annotation, controlled selection and keyboard focus use independent concentric canvas rings;
  selection/focus also use distinct dash patterns so forced-color rendering does not collapse the
  three public states into one overwritten outline.
- The legend is a wrapping flex row. Long unbroken stop labels, the trailing `valueLabel`, and
  annotation labels wrap within the host instead of forcing the heatmap wider than its allocation.
- `legendStops` _replaces_ the lo/hi gradient bar rather than adding to it: supplying it removes
  `[part="legend-lo"]`, `[part="legend-hi"]` and the bar from the DOM, so a stylesheet targeting
  those parts silently stops applying. It is also presentation-only — it never feeds back into the
  cell colors, so the stops and a `cellColor` callback have to be kept in agreement by the consumer
  (the point of the property is that they _can_ be, from one shared function).
- the `ResizeObserver` only actually resizes the drawn grid **when `fit-to-width` is set**, in either
  mode. Without it (the default), `draw()` sizes the canvas as `PAD_LEFT + cols * cellSize` (matrix
  mode) or `CAL_PAD_LEFT + weekCount * cellSize` (calendar mode), never from the host's measured
  width, so a container-resize redraw is a geometric no-op; the stylesheet's
  `canvas { inline-size: 100% }` is also dead code in that case, since `draw()` unconditionally sets
  an inline `canvas.style.width/height` that wins over it.
- `maxCellSize`/`minCellSize` are no-ops without `fit-to-width` — an explicit `cellSize` is an exact
  request and is never clamped. And the canvas is sized _from the clamped_ cell size, so a capped
  grid deliberately leaves the host's remaining width unfilled: the canvas simply ends early rather
  than stretching to fill. `fit-to-width` derives that cell size from the host's own measured
  `clientWidth`, so do **not** make the host itself shrink-to-fit (`display: inline-block`,
  `inline-size: fit-content`, floating it, ...) to chase the capped canvas — that makes the host's
  width a function of its own rendered content while the content's width is derived from the host's
  width, a circular sizing dependency the browser cannot resolve stably. Keep the host at its normal
  block-level, fully-sized width and position the canvas within it instead:
  `::part(canvas) { margin-inline: auto }` centers it, `::part(canvas) { margin-inline-start: auto }`
  end-aligns it. Reach for `::part(canvas)`, not `::part(base)`: `[part="base"]` is a flex column, so
  `::part(base) { align-items: center }` also centers the canvas, but shrink-wraps every other base
  child along with it — the legend row included, which loses its full-width wrap layout and
  collapses to the canvas's own (possibly capped) inline size.
- the host is `role="group"` (not `role="img"`) with a dimensions+range summary `aria-label`
  (calendar mode: a day-count + range summary instead). In default canvas mode,
  `[part="canvas"]` is itself a named `role="application"`, focusable, keyboard-operable,
  per-cell-interactive control (roving arrow-key focus, shared light-DOM announcements,
  `lr-cell-activate`). `role="img"` would flatten that interactive subtree for some assistive tech.
  With `accessibleCells`, the canvas becomes `aria-hidden` and the native cell-button overlay owns
  the interactive semantics instead.
- `NaN`/non-finite cell values in matrix mode are correctly treated as no-data now (alongside `-1`),
  and repeated DPR crossings (moving the window across displays with different pixel ratios) no
  longer leak a `MediaQueryList` listener per crossing — both previously-known issues are fixed.
- calendar mode's date labels (used by the default `cellText` template and the tooltip/announcement
  text) now format via `effectiveLocale` (`toLocaleString(effectiveLocale, ...)`) instead of a hardcoded
  `'en'` — fixed. The canvas-drawn axis chrome is now locale-aware too: month labels use
  `toLocaleString(effectiveLocale, ...)` (previously hardcoded `'en'`) and weekday labels are derived via
  `Intl.DateTimeFormat(effectiveLocale, { weekday: 'short' })` (previously a literal English `['', 'Mon',
'', 'Wed', '', 'Fri', '']` array) — same sparse every-other-day spacing, just locale-correct text.
- this component's legend can show more than a label (a value caption, `legendStops` swatches,
  annotation entries, a custom slot) and can now be turned off outright with `withoutLegend`.
  `lr-sequence-strip`'s `withLegend` key is swatch+label only, the same "legend needs more than a
  label" shape `lr-context-meter`'s `legendDisplay` addresses for that component; unaddressed here,
  since fixing it belongs with whichever component actually has the gap.

---

## `lr-sequence-strip`

A compact, one-thin-cell-per-item (or per item range) strip visualizing a sequence of categorical
states, with an
optional secondary per-cell marker. Pure CSS/flex — no chart.js, no SVG, no canvas — sized/named
consistently with the sparkline/heatmap family, and read as a glanceable aggregate. `[part="base"]`
is a labeled `role="list"` and each cell a named `role="listitem"` (`aria-label`, `aria-posinset`,
`aria-setsize`), so the sequence is walkable item by item rather than collapsed into one summary
string. Exactly one cell is tabbable at a time (roving `tabindex`); ArrowLeft/ArrowRight and
Home/End move the stop — direction-aware, so the arrows swap under RTL — and keyboard focus on a
cell shows the same `[part="tooltip"]` detail that mouse or pen hover does (a click-focused cell keeps no
tooltip once the pointer leaves; a touch contact opens no hover tooltip). That tooltip is positioned from the
active cell and stays inside the strip. Escape dismisses it while preserving focus. Enabled cells
provide the `sequenceStripCellKeyboardHelp` keyboard activation hint. The tooltip is visual only and is not
wired through `aria-describedby`, because the cell's own `aria-label` already exposes the identical
text and describing it again would duplicate the announcement. Cells are actionable: clicking a
cell, or pressing Enter/Space on the roving cell, emits `lr-item-activate`. Selection is controlled,
so the consumer updates `selectedIndex` when it accepts that activation. Setting `withLegend`
additionally renders a static `[part="legend"]` key below the strip, so the color-to-category
mapping is readable without visiting each cell.
After a data refresh disables the focused item, focus moves to the nearest enabled cell.

A standard host `aria-label` names the internal list and wins by presence, including empty. With
no host label, a nonblank `label` names it, and otherwise the generated category-count summary does. When an
`items` refresh occurs while a cell owns focus, its `id` remains the sole roving stop; removal
clamps focus to the nearest survivor, or to the stable list base when no cells remain. Unfocused
refreshes do not move focus. A queued Arrow/Home/End focus is bound to the current item-array
identity and connection generation, so a same-turn replacement or disconnect/reconnect cannot
focus an unrelated cell that merely inherited the old numeric index.

With `source` unset, high-cardinality strips retain at most the first 10,000 assigned items and categories as detached,
frozen canonical snapshots; reassign either collection after changing it. Each record field is read
once, and an assignment made from inside a record accessor while an earlier assignment is still
being read wins over it. At most 200 cells are
rendered. **At or below that cap each cell is one item. Past it the strip becomes a span-preserving
overview rather than a window:** the retained items are distributed over exactly 200 contiguous
ranges, each cell painted by its range's dominant category (a tie goes to the category appearing
earliest in the range) and carrying `[part="marker"]` when any item inside it sets `marker`. The 200
cells tile the sequence exactly once, so the strip always covers the full span at full width and
never needs horizontal scrolling. Roving focus, `aria-posinset`/`aria-setsize`, `aria-current` and
activation all address cells rather than items: ArrowLeft/ArrowRight and Home/End step one range at
a time, and each cell exposes `data-range-start` / `data-range-end` (zero-based, inclusive item
indices) alongside its `data-index` range position. `[part="bucket-summary"]` visibly discloses the
item total and range count, and the same localized text is appended as a trailing clause to the
generated `aria-label` so assistive technology learns the cells are ranges. The optional legend
likewise mounts at most 200 categories and exposes `[part="legend-limit"]` as a rendered/total
numeric disclosure.

**Complete indexed source:** `source: LyraSequenceSource<SequenceStripItem> | null = null`
(attribute: false) takes precedence over `items`, preserving the provider's identity. `null` or
`undefined` restores the current legacy items; other invalid defined values fail visibly.
Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named theme, strings and legend paints reuse accepted data; locale, disconnect/reconnect and
adoption revoke obsolete requests/effects. Providers should honor abort signals; ignored aborts
keep physical request permits occupied until settlement.

```ts
import type { LyraSequenceSource, LyraSequenceRangeSummary, SequenceStripItem } from
  "@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js";
import type { LyraSourceRequest, LyraSourceValue } from
  "@aceshooting/lyra-ui/utilities/data-preparation.js";
```

`LyraSequenceSource<T>` supplies immutable `revision` (a nonempty string or finite number), safe
nonnegative integer `length`, and
`getItem(index, { signal }): LyraSourceValue<T | null>`,
`findIndex(id, { signal }): LyraSourceValue<number | null>`, and
`summarize({ signal, startIndex, endIndex, maxRanges }): LyraSourceValue<readonly
LyraSequenceRangeSummary[]>`. The summary request spans `[0, length)` and asks for at most
`min(length, 200)` ranges; an empty source needs no provider read. Each summary has
`{ startIndex, endIndex, categoryCounts, markerCount, enabledCount }`: ascending, nonempty,
half-open ranges must partition the complete logical sequence without gaps or overlap.
`categoryCounts` is an own-data string-to-positive-safe-integer dictionary whose counts sum to
the range length; marker/enabled counts are safe integers from zero to that length. The provider
owns immutable snapshots, indexing and the truth of complete-source totals; admission verifies
bounded shape and arithmetic consistency.

At most 200 ranges, 200 distinct global category IDs and 40,000 category-count pairs are admitted.
Summary category IDs are nonblank and at most 1,024 UTF-16 units. Exact `SequenceStripItem` records
have own-data `id`, `categoryId`, optional `label`, optional boolean `marker`/`disabled`; the aggregate
length of `id`/`categoryId`/`label` is at most 65,536 UTF-16 units. Malformed, accessor-backed or
oversized records fail without clipped labels or compacted indices. The component retains bounded
current/pending summaries and one exact record, with one physical summary request and one physical
exact request; only the latest queued intent survives. String lookup and its subsequent exact read
are sequential. There is no raw-item scan or complete source array in the component.

Overview range widths are proportional to their actual lengths. Global category and marker counts
include every range, and `selectedIndex` highlights its containing range. Source dominant-category
ties use configured `categories` order, then lexical category ID; the legacy route retains its
earliest-occurrence rule. A source range is disabled only when `enabledCount === 0`; mixed ranges
report their enabled count. Overview activation still resolves the range's first exact item and
emits the unchanged `lr-item-activate` `{ index, id, item }` with its original zero-based index and
ID; a disabled or unavailable first item emits nothing. Hover and overview focus use the summary,
including bounds, dominant category, marker count and enabled/total counts, without exact reads.
`data-range-end` remains inclusive in rendered range attributes; provider bounds are half-open.

`revealSourceItem(target: number | string): Promise<boolean>` resolves an original index or stable
ID, updates the separate exact inspection cursor and focuses its control while focus ownership is
still current. ID lookup uses `findIndex` then verifies the returned `getItem` ID. It does not
change `selectedIndex` or emit activation. Disabled exact items remain inspectable and resolve
`true`; absent, invalid, unavailable or revoked targets resolve `false`. The `source-exact` native
button supports RTL-aware Left/Right and Home/End over the complete original index range, including
missing/disabled positions; it does not scan for enabled items. Its localized key help
(`sequenceStripSourceKeyboardHelp`) is its accessible description, a pointer `title`, and shown below
the button while it has keyboard focus. Enter/Space or click activates only
the current admitted enabled exact item. Pending/unavailable detail keeps a focusable localized
inspector fallback. Controlled `selectedIndex` changes resolve exact detail silently; selecting the
already-inspected item (an `lr-item-activate` listener writing back the index it received) keeps
that detail without fetching it again. An unavailable or disabled `source-exact` shows no hover or
press feedback. Source-only
parts are `source-status`, `source-retry` and `source-exact`; `base`, `cell`, `marker`, `tooltip`,
`bucket-summary`, `empty` and existing legend parts remain applicable. Initial errors are quiet;
later status transitions use localized light-DOM announcements. No completion event is added.

The following item-array limits and per-item disabled/tie rules apply with `source` unset.

**Exported sequence-source declarations:**

These declarations use the request/value types and granular class import shown above.

`LyraSequenceSource<T> {
  readonly revision: LyraSourceRevision;
  readonly length: number;
  getItem(index: number, request: LyraSourceRequest): LyraSourceValue<T | null>;
  findIndex(id: string, request: LyraSourceRequest): LyraSourceValue<number | null>;
  summarize(request: LyraSourceRequest & {
    readonly startIndex: number;
    readonly endIndex: number;
    readonly maxRanges: number;
  }): LyraSourceValue<readonly LyraSequenceRangeSummary[]>;
}`

`LyraSequenceRangeSummary {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly categoryCounts: Readonly<Record<string, number>>;
  readonly markerCount: number;
  readonly enabledCount: number;
}`

**Properties:**

- `items: readonly SequenceStripItem[] = []` (attribute: false) — `{ readonly id, readonly
categoryId, readonly marker?, readonly label?, readonly disabled? }`;
  `marker` renders a small bottom marker on that cell independent of the category color (e.g. a
  subagent-dispatched turn); `label` is per-item hover/focus tooltip text _and_ that cell's own
  `role="listitem"` accessible name, falling back to the matching category's own nonblank `label`,
  then localized `sequenceStripUnnamedCategory` (`"Unnamed category"` in the built-in English
  catalog) when unset — it is not read by `[part="base"]`'s auto-generated `aria-label`, which
  summarizes by category/count only. `disabled` marks the item non-actionable:
  `aria-disabled="true"` replaces the selected/active affordances of the cell that represents it,
  activating it (click or Enter/Space) emits nothing, and roving Left/Right/Home/End navigation —
  including the default resting tab stop — steps past it. Above the 200-cell cap, a range cell's
  disabled state follows its own activated item, the range's first. Omitted or `false` renders the
  item normally
- `categories: readonly SequenceStripCategory[] = []` (attribute: false) — `{ readonly id,
readonly color, readonly label? }`; `color`
  is the cell background for every item whose `categoryId` matches `id`; invalid CSS colors,
  declaration-breaking input, `url()`, and unmatched categories render `transparent`. `label` is
  used in the auto-generated `aria-label` summary and as the hover-tooltip fallback text, falling
  back to localized `sequenceStripUnnamedCategory` when omitted or blank rather than exposing the
  internal `id`. Both collection properties are cloned and frozen at assignment,
  bounded to the first 10,000 source entries, and require reassignment after changes; empty/blank
  ids are omitted and duplicates use the first valid entry, so identity is deterministic
- `label?: string` (attribute `label`) — accessible name of the internal list. A host `aria-label`
  wins; unset or blank keeps the generated category-count summary as the name
- `withLegend: boolean = false` (attribute `with-legend`, reflected) — renders a static
  `[part="legend"]` key below the strip, one swatch + label row per `categories` entry, in array
  order. The key describes the _scheme_, not the current data: a category with no matching item
  still gets a row, and an item whose `categoryId` matches no entry adds none. Deliberately
  non-interactive — it toggles nothing and emits nothing (`lr-graph-legend` is the interactive,
  filtering legend). Because it only repeats the category names `[part="base"]`'s own `aria-label`
  summary already announces, the legend is `aria-hidden` — visible on screen, announced exactly
  once — and it wraps onto further rows in a narrow allocation rather than overflowing.
- `markerLabel?: string` (attribute `marker-label`) — names what an item's `marker` _means_ (e.g.
  `"Subagent"`). Setting it does two things: with `withLegend` on it adds one trailing
  `[part="legend-item"]`, whose `[part="legend-marker-swatch"]` reproduces the cell's own marker
  treatment, and it adds the marker to the auto-generated `aria-label` summary, which is otherwise
  per-category only. The marker count is reported as its own clause rather than folded into any
  category's count. Unset (the default) changes nothing: no extra legend row, no extra summary clause

- `selectedIndex: number = -1` (attribute `selected-index`) — the currently selected item, or `-1`
  for none. **Controlled:** activating a cell emits `lr-item-activate` and does *not* move the
  selection itself, so the consumer stays the single source of truth and the strip cannot drift from
  a playback index it does not own (its natural companion is `lr-sequence-playback`). Mirrors the
  shape `lr-lite-chart`'s `selectedIndices` and `lr-heatmap`'s `selectedCell` already establish. An
  out-of-range or non-integer value selects nothing. The selected cell carries `aria-current="true"`
  and `data-selected`; the selection is drawn as a ring rather than a background change, because a
  cell's background is data (its category colour) and tinting it would misreport the category. Past
  the 200-cell cap the whole range that contains `selectedIndex` reads as selected, since that range
  is the only thing the strip draws for it

The single-member `orientation: 'horizontal'` property was **removed in 9.0.0**: nothing read it and
the stylesheet never mentioned it, so the reflected attribute styled nothing. Delete the attribute;
the strip has always laid out horizontally.

**Events:** `lr-item-activate` — `detail: { index: number; id: string; item: SequenceStripItem }`,
fired when a cell is clicked or activated with Enter/Space on the roving-tabindex focus. Past the
200-cell cap a cell stands for a range, and the event reports that range's **first** item — a real
sequence index a playback consumer can scrub from, not a synthesized midpoint. The `detail` shape is
unchanged. Not
cancelable: nothing in the component branches on `defaultPrevented`. Bubbles and composed, like every
library event.

**Slots:** none.

**CSS parts:** `base` (the root strip, `role="list"`), `cell` (each item's `role="listitem"` cell,
background-colored by its category, carrying the roving `tabindex`, and activatable by click or
Enter/Space — it has a pointer cursor, a thin quiet hover outline distinct from the focus ring, a
press treatment, and `[data-selected]` when
it is `selectedIndex`), `marker` (the small bottom
marker on a cell whose item sets `marker: true`), `tooltip` (the detail tooltip showing the active
item's label, hidden until a cell is hovered or keyboard-focused), `empty` (visible localized "No
items" text, rendered only while `items` is empty),
`legend` (the static category key rendered below the strip when `withLegend` is set — `aria-hidden`,
as it repeats the strip's own `aria-label`), `legend-item` (one swatch + label pair, one per
`categories` entry, plus one trailing marker row when `markerLabel` is set), `legend-swatch` (the
color chip, matching that category's cell color), `legend-marker-swatch` (the marker row's chip
instead: a neutral chip carrying the same bottom bar a `marker: true` cell paints, in the same
`--lr-sequence-strip-marker-color`), `legend-label` (the category's nonblank `label`, or localized
`sequenceStripUnnamedCategory`), `bucket-summary` (the item-total/range-count disclosure, rendered
only while the strip is past its 200-cell cap; it replaced 15.x's `window-range`, which disclosed a
projection window this component no longer has), and `legend-limit`
(bounded legend/total).

With `source` set, additional CSS parts are `source-status` (loading or failure text), `source-retry` (retry the current
source failure), and `source-exact` (the exact-item inspection and activation button).

**Themeable custom properties:** `--lr-sequence-strip-height` (default `1.5rem` — the strip's
block-size), `--lr-sequence-strip-marker-color` (default `var(--lr-color-text)` — the
`[part="marker"]` fill, and of the marker legend row's bar), `--lr-sequence-strip-legend-swatch-size`
(default `0.625rem` — a legend swatch's inline- and block-size, category and marker rows alike), and
`--lr-sequence-strip-legend-marker-bg` (default `var(--lr-color-surface-raised)` — the neutral chip
background behind the marker legend row's bar; it stands in for "any cell", so it deliberately
matches no category color), `--lr-sequence-strip-disabled-opacity` (default `var(--lr-opacity-disabled)` — opacity of
a cell whose activated item sets `disabled`), `--lr-sequence-strip-selected-color` (default
`var(--lr-color-text)` — colour of the persistent selection ring on a cell whose index is in
`selectedIndex`), and `--lr-sequence-strip-selected-focus-color` (default
`var(--lr-focus-ring-color)` — colour of that same ring while the cell also has keyboard focus); the
tooltip also consumes shared tokens
`--lr-color-surface`, `--lr-color-text`, `--lr-font-size-xs`, `--lr-radius`, and `--lr-shadow-m`, and
the legend consumes `--lr-space-2xs`, `--lr-space-xs`, `--lr-space-s`, `--lr-font-size-xs`,
`--lr-color-text-quiet`, and `--lr-radius-xs`.

**Optional peer deps:** none.

```html
<lr-sequence-strip></lr-sequence-strip>
<script>
  const strip = document.querySelector("lr-sequence-strip");
  strip.categories = [
    { id: "text", color: "#4f46e5", label: "Text" },
    { id: "tool", color: "#16a34a", label: "Tool" },
  ];
  strip.items = [
    { id: "1", categoryId: "text", label: "Turn 1: text" },
    { id: "2", categoryId: "tool", marker: true, label: "Turn 2: tool call" },
    { id: "3", categoryId: "text", label: "Turn 3: text" },
  ];
</script>
```

**Known gotchas:**

- the activation event is `lr-item-activate`, not `lr-cell-activate`. Click and Enter/Space emit the
  activated item's `index`/`id`, but do not mutate the controlled `selectedIndex`; listen for the
  event and update that property when the application accepts the activation.
- an `items` entry whose `categoryId` has no matching `categories` entry still contributes to the
  strip (its cell's background is `transparent`) rather than being dropped, so a strip renders one
  cell per item — or, above the 200-cell cap, one cell per range — regardless of `categories`
  coverage.
- **16.0 migration:** above 200 items the strip renders item RANGES, not a 200-item window. Rename
  any `::part(window-range)` selector to `::part(bucket-summary)`. Code that read a cell's
  `data-index` as an item index must read `data-range-start` / `data-range-end` instead — above the
  cap `data-index` is the range's position in the strip, not an item's position in the sequence. Two
  localization keys are new: `sequenceStripBucketLabel` (`"{label}, items {start} to {end}"`) and
  `sequenceStripBucketSummary` (`"{items} items in {ranges} ranges"`).
- **9.0 migration:** rename category `{ key }` to `{ id }` and item `{ category }` to
  `{ categoryId }`. Reassign after changes; caller mutation no longer changes the installed
  snapshot. Category clauses use effective-locale `Intl.ListFormat` punctuation.

---

## `lr-tree` / `lr-tree-item`

An expand/collapse hierarchy (document/graph navigation tree). Mirrors `wa-tree`/`wa-tree-item` and
`sl-tree`/`sl-tree-item`.

An otherwise unnamed data row receives its stable `id` as a semantic name. Usable `accessibleLabel`,
visible label, description, badge content and explicit host naming retain precedence; the fallback
changes neither visible content nor installed data. Blank visible labels remain supported.
Declarative items receive no automatic ID fallback.

**Renamed in 8.0.0 — breaking:** the child element is `<lr-tree-item>` (class `LyraTreeItem`), not
`<lr-tree-node>`/`LyraTreeNode`. It was the only child element in the library whose tag diverged
from both upstreams, so `wa-tree-item`/`sl-tree-item` markup had nothing to rename to. The shared
data types moved to `tree-types.ts` to free the name and are still re-exported from `components/lr-tree.js`. A
leftover `<lr-tree-node>` is an unregistered tag: it never
upgrades, `<lr-tree>` does not count it as an item at all, and the tree renders its empty state
with the stale markup sitting inert in the light DOM — no error anywhere.

**9.0 type/API cleanup:** rename the structured-data type `TreeItem` to `LyraTreeNodeData`, use
`LyraVariant` for `TreeBadge.tone` instead of `TreeBadgeTone`, and replace a singular `badge` value
with `badges: [{ text: String(value) }]`. The former item-controller fields (`activeId`, `ancestry`,
`depth`, `setSize`, `posInSet`) and context setters were never consumer state; they are now private
owner context maintained by `<lr-tree>`.

**Provider hierarchy:** `treeSource: TreeSource | undefined` (attribute: false) is an
identity-owned full-source route. `TreeSource` is
`LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>` from
`@aceshooting/lyra-ui/data-sources.js`. A defined source takes precedence over `data` and authored
items; invalid defined input shows a localized source error instead of restoring legacy rows.
Setting `undefined` restores the current authored-over-data precedence below. Source descriptors
are never assigned to `data`, and author-written items are retained without being rendered in
source mode. Reassign the source, including the same object, or call a keyless `requestUpdate()`
after revision or provider-state changes. Locale changes and reconnect/adoption refresh the
projection; unrelated named display updates do not.

The provider's `project(request)` handles `reset`, `toggle`, `reveal` and `select` actions and returns
an immutable `{ state, total, rows, focusIndex? }` projection. Requests include revision, locale,
abort signal, previous opaque `state` (initially `null`), and the fixed query
`{ search: '', hiddenKinds: [] }`. `total` counts all logical nodes, including collapsed nodes;
`rows.count` counts the complete currently visible preorder. Both are nonnegative safe integers,
with `rows.count <= total`. The summary reports those logical counts, not mounted rows. A million
nodes can remain in host-owned storage without a library-wide flattening or ancestor index.

`rows` is a `LyraHierarchyView<LyraHierarchyRow<LyraTreeNodeData>>`: either indexed
`itemAt`/`keyAt`/`indexOfKey`, or asynchronous `read` plus required `indexOfKey`. There is no scan
fallback for key lookup. Each row supplies its global unique `key`, matching `value.id`, plus
`parentKey`, one-based `level`/`position`, exact sibling `setSize`, `childCount`, `expanded`,
`selected`, and optional
`disabled`/`selectionState`. Hierarchy metadata owns those states; nested `value.children` is never
read. Keys must be nonblank strings of at most 65,536 UTF-16 units and are preserved verbatim.
The opaque state token must be a nonempty string of at most 65,536 units. Display values use own
data properties, at most 100 badges and 65,536 aggregate display-text units per row; malformed or
oversized rows fail visibly without compacting logical indices. The provider owns global key
uniqueness and immutable snapshot consistency; validation covers the bounded admitted window.

Source row names combine the visible label, description and badge names (a badge's `label` when
usable, otherwise its `text`). An explicit `accessibleLabel` overrides that default. Rows with
only blank display content use their stable `id`, while badge-only rows retain their badge name.

The source view mounts at most 301 rows, retaining four 100-row pages plus at most one focused
ready row (401 total). Range requests contain at most 100 rows, with at most two physically pending
reads. One projection call runs at a time with only the latest replacement queued. Loading/error
rows are not selectable records; localized retry preserves their logical position. Empty is a
separate valid state. Providers should honor abort signals; revoked results cannot commit, but an
ignored abort does not release a physical request until it settles.

Source keyboard navigation uses the full visible count for Home/End, direct provider lookup for
parents/reveal, and RTL-aware branch arrows. Disabled-row navigation examines at most 32 candidates
and keeps current focus if none can be resolved. Logical ARIA depth/sibling positions remain exact
while visual indentation clamps at 32 levels. A bounded roving row or root entry stop remains
available as rows scroll; an off-window focused row is retained within the same mount bound.
The provider owns selection/cascade/partial state: `single` selects an item, `leaf` permits only
leaves, `multiple` toggles an item or a branch's `subtree`, and `leaf-multiple` toggles leaves only.
These adapters expose exploration and selection, with no component source search/copy controls.
`maxNodes` governs the legacy data model, not the source total or its fixed window bounds.

**With `treeSource` undefined, two legacy child models are accepted and never interleave.**

- **Declarative** (mirrors the upstream markup, so a tag rename is the whole migration): write
  nested `<lr-tree-item>` elements as light-DOM children, each carrying its own
  `label`/`expanded`/`disabled`/`selected` attributes. `<lr-tree-item>` moves its nested children
  onto an internal `children` slot itself, so you never write `slot=`.
- **Data**: leave `<lr-tree>` empty and assign `data`, a `LyraTreeNodeData[]` of plain objects. This is this
  library's own original shape and is where per-row icons, secondary descriptions and badges live —
  the declarative model has none of those. `<lr-tree>` creates and reconciles the
  `<lr-tree-item>` children by `id`, and each item renders its own subtree into its own shadow root.
  Every reachable `LyraTreeNodeData.id` must be nonblank and globally unique. Malformed rows and
  later duplicates are omitted before rendering, so they never receive focus, selection, expansion,
  or reorder requests; the first valid depth-first occurrence wins. Supplying unique refreshed
  data renders every row again.

A tree containing any author-written `<lr-tree-item>` child is read purely as the declarative model
and `data` is ignored. The empty state renders only when neither model has any items.
Author-written light-DOM items have no total-node cap; traversal still stops at 64 descendant levels.

Both child models use the same selection, roving-focus, checkbox-cascade, icon, and lazy-loading
engine. The upstream lifecycle names are normalized to the library-wide `lr-` prefix;
`lr-node-toggle` and `lr-node-select` remain as additive Lyra notifications. In multiple modes the
tree role explicitly exposes `aria-multiselectable="true"` (and explicit `"false"` otherwise),
while each treeitem host is the sole selected/checked/mixed semantic owner; checkbox-shaped chrome
is decorative and cannot duplicate the row's accessible name.

### `lr-tree`

Implements the full WAI-ARIA treeitem keyboard pattern: a single owner-controlled roving `tabindex`
across every reachable `<lr-tree-item>` and
ArrowUp/Down/Right/Left/Home/End/Enter/Space handled by one delegated `keydown` listener (native
`KeyboardEvent`s are `composed: true` and bubble across shadow-DOM boundaries, so a press inside a
deeply-nested node's own shadow root still reaches it).

**Properties:**

- `data: readonly LyraTreeNodeData[] = []` (attribute: false) — the object child model; ignored
  while any author-written `<lr-tree-item>` child is present. Assignment installs a detached,
  recursively frozen snapshot: mutate caller data only before assignment, then reassign a new array
  after changes (rebinding the same array is a no-op). A refresh is diffed by id: a node whose
  fields (including an icon template from the same literal with equal values) and children are
  unchanged keeps its previous object, so its row neither re-renders nor re-seeds element state.
  Normalization accepts at most `maxNodes` valid nodes (default 1,000) and 64 descendant levels, and lazily
  inspects at most 10,000 root/child array positions globally in depth-first order. It never
  invokes caller accessors and exposes `dataTruncated = true` when malformed or over-budget input
  was omitted or the inspected-position ceiling was reached. An `icon` that cannot be inspected
  without running caller code (a revoked proxy, or an accessor-backed template marker) is omitted
  the same way; the row itself still renders. When more than `maxNodes` valid nodes are
  supplied, the localized `limit` part reports the retained-node cap; malformed input alone does
  not show that cap notice. Collapsed branches do not instantiate descendants; disclosure projects only normalized
  children while `aria-setsize` preserves the declared sibling count. `LyraTreeNodeData` is
  `{ readonly id: string; readonly label: string; readonly children?: readonly LyraTreeNodeData[];
readonly selected?: boolean; readonly expanded?: boolean; readonly disabled?: boolean; readonly lazy?: boolean; readonly
badges?: readonly TreeBadge[]; readonly icon?: unknown; readonly description?: string; readonly
accessibleLabel?: string }`. `TreeBadge` is `{ readonly text: string; readonly tone?:
LyraVariant; readonly label?: string }`. `badges` renders tone-mapped chips in order. A nonempty
  `label` makes that chip a named `img`; when the override is omitted or empty, no generic role or
  redundant `aria-label` is added and the visible `text` contributes to the treeitem name naturally.
  `icon` renders as a decorative leading visual, `description` as secondary visible row text, and
  `accessibleLabel` names the `role="treeitem"` host without changing its visible label. An
  author-supplied host `aria-label` takes precedence by presence and is never overwritten or
  removed by later object refreshes; removing the author attribute restores the current data name.
  `id` is the event, roving-focus, reconciliation, and reorder identity and must be unique across
  the complete reachable hierarchy; malformed rows, blank IDs and later duplicates are omitted as described above

An enabled data branch can supply `expanded: true` or `expanded: false` to seed its disclosure.
The tree remembers user toggles and direct writes to a generated branch row's `expanded` by stable
ID, including when an ancestor folds or the branch moves. A new explicit boolean overrides the
remembered state only when the authored value changes. Omitting it preserves the remembered
state. Removing an ID forgets its state. A visible lazy branch seeded open requests children
through `lr-lazy-load` and opens when those children arrive. Use both `item` and `generation`
from that event to correlate a response with the current request.

- `maxNodes: number = 1000` (attribute `max-nodes`) — the object-data node budget, normalized to
  `1..10000`; unset or non-finite values restore 1,000. Set it before assigning `data`. Raising it
  does not recover excluded input automatically: reassign the original source after raising the cap.
- `selection: 'single'|'multiple'|'leaf'|'leaf-multiple' = 'single'` — self-managed selection for
  both child models. `single` selects one item; `leaf` selects one loaded leaf; `multiple` displays
  checkboxes and cascades through enabled descendants; `leaf-multiple` applies that cascade only
  to leaves. Partially-selected branches expose `indeterminate`
- `label: string = ''` — accessible-name fallback for the tree; `role="tree"` lives on an internal
  `[part="base"]` element. A host `aria-label` takes precedence by attribute presence, including an
  explicit empty string. Removing it restores the `label` fallback. A whitespace-only name uses
  the localized tree name when no other name is available. External `aria-labelledby`
  idrefs are not forwarded across the shadow boundary. A host `aria-describedby` (or
  `ariaDescribedByElements`) is carried onto the internal `role="tree"` element in every mode, and
  the `limit` notice joins that description while it is shown.
- `size: LyraSize | undefined` — optional row density for object data and declarative items.
  Accepts `2xs`, `xs`, `s`, `m`, `l`, `xl` and the `small`, `medium`, `large` aliases.
  `size="s"` gives a 32px single-line row with the standard tokens and a 16px root font.
  Unset and unsupported values use the original density. Provider rows keep their measured layout.
- `pointerReorderable: boolean = false` (attribute `pointer-reorderable`) enables pointer reorder
  requests for data and declarative rows. Drag the row with a mouse or pen. On touchscreens, drag
  the grip or scroll from the label. Escape cancels a drag once it has started; before the pointer
  crosses the drag threshold, Escape stays with the page (an enclosing dialog, for example). The
  click a finished drag produces is suppressed only within the same task, so a drag released where
  no click follows never swallows a later click.
- `allowCrossParentReorder: boolean = false` (attribute `allow-cross-parent-reorder`) permits a
  pointer drop beside a visible row under another parent. The destination remains at that row's depth.
- `canDrop?: (request: LyraTreePointerReorderDetail) => boolean` supplies a synchronous predicate
  by property. It receives the proposed move during targeting and again on release. Return `true`
  to accept it. A disabled or inert row, a node's own subtree and a move to its current index are
  ineligible. Provider mode owns its ordering.
- `reorderable: boolean = false` (reflected) — opts into keyboard reordering. Unset, no `lr-reorder`
  is ever emitted, Ctrl/Cmd+Arrow behaves exactly like a plain Arrow press, and the internal live
  region is rendered only when a reorder mode is enabled.

**Read-only getters:** `selectedItems: readonly LyraTreeItem[]` returns a new frozen snapshot of
selected item elements in document order, including derived fully-selected parents in either
multiple mode. It returns an empty frozen array in source mode; it never enumerates unmounted
provider selection. `dataTruncated: boolean` reports legacy bounded/malformed normalization as
described above.

**Keyboard:** ArrowDown/ArrowUp move the roving focus to the next/previous _visible_ node.
ArrowRight expands a collapsed node (focus stays put; a second ArrowRight then steps into the first
child) or moves into an already-expanded node's first child. ArrowLeft collapses an expanded node, or
moves focus to its parent. Home/End jump to the first/last visible node. Alt-modified keys are left
to the browser (Alt+Arrow is back/forward on Windows and Linux). Enter/Space activate
`select()` on the focused node. Interactive content inside an item's label (a button, a link, a
nested control) keeps its own keys and clicks: they neither navigate nor select the row. A
`<lr-tree>` nested inside a row's label owns every key pressed inside it, including keys it leaves
unhandled, so they never drive the outer tree. The roving
stop follows real focus, including focus a host moves by
script; a programmatic `expand()`/`expandAll()` leaves it in place, and a collapse that hides it moves
it to the collapsed row. While `reorderable`, **Ctrl/Cmd**+ArrowUp/ArrowDown moves the focused
node within its own parent's child list instead of navigating. Ctrl/Cmd rather than Alt: Alt+Arrow is
browser back/forward on Windows and Linux. ArrowUp/ArrowDown are not direction-sensitive, so this
binding is deliberately **not** RTL-swapped — "down" always means later in the sibling list.
If a same-id data refresh disables an expanded branch, that reused branch collapses immediately;
enabled descendants are never left visibly stranded outside this navigation walk. A refresh that
moves the roving row under a collapsed branch (or otherwise stops rendering it) hands the stop to
the first enabled top-level row, so the tree always keeps a tab stop. Focus tracking matches rows
by element, never by id alone, so two trees rendering the same ids never move focus between them.

**`inert`, `hidden` and `aria-hidden="true"` exclude an item and its whole subtree from that walk,
exactly as `disabled` does.** `role="treeitem"` and the roving `tabindex` both live on the
`<lr-tree-item>` host itself, so an inert or hidden item literally refuses `focus()` — stepping the
roving index onto one would leave focus behind on `<body>` and kill every later arrow press — and
an `aria-hidden` one would take focus that assistive technology cannot follow. Marking the focused
item excluded therefore moves the roving stop (and real focus) to the next reachable row instead of
stranding it, and the state is observed live (`attributeFilter: ['selected', 'disabled', 'inert',
'hidden', 'aria-hidden', 'lazy']`). Two deliberate limits:

- **Only exclusion _inside_ the tree counts** — the item's own attribute, or that of any element
  between it and the `<lr-tree>` in the composed tree, including the internal shadow DOM of a data
  row's ancestors. An inert ancestor _outside_ the tree (the page behind an open
  modal) inerts every item uniformly, and excluding them all would empty the walk, null out
  `activeId`, and leave the tree with no `tabindex="0"` stop for anything to restore once the dialog
  closes. That case needs no handling: focus cannot be inside the tree at all.
- **Selection ignores it.** An excluded subtree is temporarily non-interactive, not deselected, so
  `selectedItems` and the multiple-mode cascade are unchanged and a modal that inerts the page can
  never silently wipe a tree's selection.

**Methods:** `revealSourceKey(key: string): Promise<boolean>` asks the source to reveal a global
key and focuses its current visible row; it resolves `false` for absent, invalid, obsolete or
unset-source requests. Source `reveal` responses need a valid `focusIndex` to resolve successfully.
`expandAll(): Promise<void>`, `collapseAll(): Promise<void>` (both iterative, bounded
by hierarchy depth, and resolved only after the affected rendered item cascade settles). Items at
each depth expand together, preserving their individual lifecycle events, motion durations and lazy
loading behavior.

Bulk collapse cancels pending lazy expansion and clears the stored disclosure of unmounted
data branches. A bulk operation that changes disclosure emits one bubbling, composed
`lr-bulk-toggle` with frozen `detail: { expanded: boolean; nodeIds: readonly string[] }`.
The list contains each changed ID once, including changes to unmounted data branches. Mounted
items still emit their lifecycle and toggle events. A lazy request enters the summary only
if its expansion committed during the operation. Later responses use the regular row events.

Both bulk methods are no-ops in source mode, and `reorderable` has no source-mode effect. Expansion
and selection use provider projection actions rather than legacy item/lazy lifecycle events.

**Events:** `lr-source-selection-change`, `lr-selection-change`, `lr-reorder`,
`lr-bulk-toggle` (bulk disclosure summary), and `lr-pointer-reorder` (pointer move request).
Source mode emits `lr-source-selection-change` only after a current user selection
projection commits: frozen readonly `detail: { key: string; selected: boolean;
scope: 'item' | 'subtree'; state: string }`. It reports the accepted global-key intent and new
opaque state, without constructing a DOM selection array. The following events are legacy-only:
`lr-selection-change` (`detail: { selection }`, where both the detail and selection
snapshot are frozen; fired for user selection and when a `data` refresh removes or re-seeds selected
rows) and `lr-reorder` (`detail: { nodeId, parentNodeId, fromIndex, toIndex }`, only while `reorderable`).
`lr-reorder` is a **request**: `data` is host-owned and is never mutated by this
component, so nothing moves until the host reassigns a reordered `data` — focus then follows the
moved node. The live region likewise announces a completed move only after the rendered sibling
order confirms the exact requested swap. Ignored or rejected requests stay silent, and unrelated
updates do not prematurely discard an asynchronously persisted request. `parentNodeId` is `null` for a
top-level item, and `fromIndex`/`toIndex` are **sibling-scoped
indices**, not positions in the flattened visible list. The move is constrained to one sibling list
and never fires at a subtree boundary, so a reorder can never become a reparent: Ctrl+ArrowDown on
the last child of a subtree is ambiguous (the visually next row is a top-level uncle, so "move down"
could mean either "swap with the next sibling" — there is none — or "reparent up a level"), and
reparenting is a structural edit with no keyboard affordance distinguishing the two. Such a request
is simply not made: no event, no announcement, focus stays put. Item events listed below bubble
through the tree as well.

**Pointer reorder event.** `lr-pointer-reorder` carries `{ nodeId, fromParentNodeId, fromIndex,
toParentNodeId, toIndex, targetNodeId, position }`. A root parent is `null`. To apply the request,
remove the source from its sibling list, then insert it at `toIndex` in the destination list.
The anchor's `position` is `'before'` or `'after'`. The tree keeps its data and DOM order until
the host applies the request.

For keyboard access to the same outline, enable `reorderable` and apply `lr-reorder` through the
same data update as pointer moves. For moves between parents, provide labeled controls to choose
the section, a reference section and whether to move before or after it. Apply the same validation
and data update, keep focus on the form control, and announce a confirmed move.

Set `--lr-tree-row-height` to a CSS length for the minimum row height and `--lr-tree-toggle-size`
for the disclosure button, leaf placeholder and selection checkbox size. Both inherit from the
tree and can be overridden on a tree item. The row grows to fit taller labels, descriptions or
slotted controls. Disclosure and checkbox targets stay at least 24 CSS px in each dimension and
retain the shared icon-button minimum when hover is unavailable or the pointer is coarse. Slotted
icon buttons use their own sizing. These properties apply to object data and declarative items.

**Slots:** default — top-level `<lr-tree-item>` elements, each nesting its own children (the
declarative model). Leave it empty and assign `data` for the object model; the same slot then holds
the items `<lr-tree>` generates. `expand-icon` and `collapse-icon` provide tree-wide disclosure
icons; an item-level slot with the same name takes precedence.

**CSS parts:** `base` and `tree` are aliases on the same `role="tree"` root; `empty` is the
empty-state message shown when neither child model has any items; `limit` is the localized
retained-node cap notice when valid object-data nodes exceed `maxNodes`. The `drop-indicator`
part marks the insertion position at an accepted pointer target. Set `--lr-tree-drop-indicator-color`
to change the line color.
Source mode adds `source-list`, `source-row`, `source-toggle` (branch and retry buttons),
`source-label`, `source-status`, and `source-error`, retaining the `base`/`tree` aliases. Its tree
root owns the accessible name, busy state and multiselectability; flat source rows own their
treeitem metadata. Source rows are not `<lr-tree-item>` instances and do not use its item slots.

**Themeable custom properties:** shared tokens `--lr-space-xs`/`-s`, `--lr-color-brand-quiet`,
`--lr-color-text-quiet`, `--lr-color-border`, `--lr-color-border-subtle`, `--lr-color-text`,
`--lr-radius`, `--lr-focus-ring-*` (row `:focus-visible` ring, driven by `:host(:focus-visible)`
since the host itself is the focusable `role="treeitem"`), plus `--indent-size`, `--indent-guide-color`,
`--indent-guide-offset`, `--indent-guide-style`, and `--indent-guide-width`.

**Optional peer deps:** none.

### `lr-tree-item`

One row of the tree, in either legacy child model; provider source mode renders its own bounded
flat rows instead. `role="treeitem"` (plus
`aria-expanded`/`aria-level`/`aria-setsize`/`aria-posinset`/`aria-selected` and the roving
`tabindex`, driven by `<lr-tree>`) live on the _host_ element itself, not an internal row `<div>` —
so this node's own nested children (whether rendered in its own shadow root or projected from the
light DOM, as further `role="group"` content) are genuine DOM descendants of the treeitem, matching
the WAI-ARIA treeitem pattern's containment expectation.

**Properties — declarative model** (write these as attributes; `item` data seeds the matching state
when assigned):

- `label: string = ''` — the row's label, used only when nothing is slotted into the default slot
- `disabled: boolean = false` (reflected) — removes the item from roving focus and blocks
  select/toggle activation
- `selected: boolean = false` (reflected) — renders the selected state and is exposed as
  `aria-selected`
- `lazy: boolean = false` (reflected) — defers expansion, renders the spinner, and emits
  `lr-lazy-load` until children arrive or `lazy` is cleared. A lazy item that already has loaded
  child items (in either model) expands directly without another request

**Properties — data model:**

- `item?: LyraTreeNodeData` (attribute: false) — the whole subtree as one object, normally assigned by
  `<lr-tree>` from its `data`. An assigned `item` **wins** for label/disabled/children and seeds
  `selected`/`lazy`; a refreshed object identity re-seeds `lazy`, and re-seeds `selected` only when
  it sets `selected` explicitly or carries a different `id` — a same-id refresh that omits
  `selected` (the lazy-load reply, a badge update) keeps the tree-managed selection. Light-DOM children are
  ignored while `item` is assigned. Outside an owning tree, an omitted `item.selected` leaves
  `aria-selected` off the host; an owning tree always publishes explicit true/false state. Assign
  `undefined` to return safely to the declarative model and reset data-seeded selected/lazy state

**Properties — shared:**

- `expanded: boolean = false` (reflected). A direct write (property or attribute) is a state
  change, not a toggle: it emits no `lr-expand`/`lr-collapse`, and it ends any expand or collapse
  motion still in progress, whose pending `lr-after-expand`/`lr-after-collapse` is then not emitted
- `loading: boolean` (read-only) — a lazy expansion is waiting for children
- `indeterminate: boolean` (read-only) — an enabled branch has some but not all selectable
  descendants selected

**Read-only getters** — each answers for whichever child model is in use, which is what lets
`<lr-tree>` drive both with one implementation:

- `nodeId: string` — this item's identity: `item.id` in the data model, or a generated per-element
  id in the declarative one (where the markup carries no id of its own). It is the `nodeId` every
  `lr-node-toggle` / `lr-node-select` / `lr-reorder` detail carries, and what the tree tracks its
  roving tabindex by
- `isDisabled: boolean` — `item.disabled` in the data model, the `disabled` property in the
  declarative one
- `nodeLabel: string` — this item's spoken name, used for the tree's reorder announcements: a host
  `aria-label` is authoritative in both models
  (including the component-owned stable-ID fallback for otherwise unnamed data rows); otherwise `item.accessibleLabel || item.label` in
  the data model, or flattened accessibility-visible slotted label text (nested items excluded)
  followed by the `label` fallback in the declarative one. Direct and forwarding-slot
  text/ARIA/visibility mutations update the name
- `hasChildren: boolean` — whether this node has at least one child in whichever model is in use.
  Leaf nodes never expose `aria-expanded` and cannot expand or collapse. It also reports `false`
  past the owner controller's 64-level bound, which stops runaway recursion; cyclic object graphs
  are detected by private ancestry identity

**Methods:** `expand()`, `collapse()` (each a no-op if already in that state, disabled, loading, or a leaf),
`select()` (fires `lr-node-select`; a no-op while disabled), and host `click()` (forwards exactly
once to the same selection path and is likewise disabled-gated). `childItems(): LyraTreeItem[]` returns
this node's **direct** child `<lr-tree-item>` elements — from its own shadow root in the data model,
from its own light-DOM children in the declarative one. A grandchild is not included; it lives under
its own parent. `getChildrenItems({ includeDisabled = true } = {})` is the upstream-compatible
public spelling over the same direct-child list.

**Events:** `lr-node-toggle` (`detail: { nodeId, expanded }`, fired by `expand()`/`collapse()` — via
the toggle button or ArrowRight/ArrowLeft), `lr-node-select` (`detail: { nodeId }`, fired by `select()`
— via clicking anywhere in the row or Enter/Space) — dispatched from `lr-tree-item`,
bubble/compose up through `lr-tree`'s light DOM. `lr-expand`/`lr-collapse` fire when a transition
begins; `lr-after-expand`/`lr-after-collapse` fire after the matching themeable duration. Rapid
opposite transitions and disconnects invalidate stale after-events. Collapse keeps the subtree
mounted through its real opacity animation and removes it only when the animation completes;
reduced motion settles immediately, and duration parsing is finite/nonnegative/timer-capped.
`lr-lazy-load` requests data
with `detail: { item, generation }`; `lr-lazy-change` reports `detail: { item, loading }` when the
pending state starts or ends. Disabling or disconnecting an item invalidates the pending generation.

**Slots:** default — the row's label content in the declarative model. `children` — where nested
`<lr-tree-item>` children are projected; **assigned by the component**, so write the nested items in
the default slot and never set `slot="children"` yourself. `expand-icon` and `collapse-icon`
override the owning tree's corresponding icon for one item. The label/children slots are unused in
the data model.

Visual slot selection is separate from `nodeLabel` extraction: flattened element-only and visible
`aria-hidden` content still chooses the authored slot instead of the `label` fallback, while hidden
content is omitted from the spoken name. Host `aria-label` remains authoritative by presence.

**CSS parts:** `base` and `tree-item` are aliases on the same outer wrapper around the row and child
group; `row`, `toggle`, `icon`, `content`, `label`, `description`, `badge`, `group`, `item`,
`item--disabled`, `item--expanded`, `item--indeterminate`, `item--selected`, `indentation`,
`expand-button`, `spinner`, `spinner__base`, `spinner__spinner` (same node as `spinner__base`), `children`, `checkbox`,
`checkbox__base`, `checkbox__checkbox` (same node as `checkbox__base`),
`checkbox__control`, `checkbox__control--checked`, `checkbox__control--indeterminate`,
`checkbox__checked-icon`, `checkbox__indeterminate-icon`, and `checkbox__label`. `badge`
is applied to every `item.badges` chip. The `reorder-handle` part is the touch drag grip shown
when pointer reordering is enabled. Badge chips carry
`data-tone="neutral|brand|success|warning|danger"`. `icon` is `aria-hidden="true"`; `content`
groups the primary label and optional wrapping secondary description while preserving one
interactive treeitem per row. `icon`, `description` and `badge` render only in the data model —
the declarative model has no icon/description/badge inputs, so a row written as markup renders
`row`/`toggle`/`content`/`label` (and `group` while expanded) and nothing else.
`item` and its four state aliases are real painted row containers: consumer background, border,
padding, and opacity rules reach the visible row rather than a boxless wrapper.
The enabled disclosure `toggle` has its own pointer-hover feedback in addition to the row's hover
treatment; disabled toggles remain visually inert. Only a primary-button press paints the toggle's
pressed state or moves focus to the row; a secondary (context-menu) press does neither. Row hover
and pressed fills and text tints apply to enabled rows only, so a disabled row keeps its resting
paint under the pointer. In forced colors, a selected row's description, icon, disclosure glyph and
reorder grip use `HighlightText`, and its keyboard focus ring switches to `HighlightText` so it
stays visible on the `Highlight` fill.
In the data model, every recursively rendered child forwards this complete part list under the
same names, so one selector on the outer item, such as `lr-tree-item::part(row)`, reaches matching
parts at every rendered depth. Declarative children remain light-DOM hosts and can be matched
directly as `<lr-tree-item>` elements.

**Themeable custom properties:** `--indent-size` (default `var(--lr-space-l)`, applied once per
nesting depth), `--indent-guide-color` (default `var(--lr-color-border-subtle)`),
`--indent-guide-offset` (default `0`, the guide's block-axis inset at both ends),
`--indent-guide-style` (default `solid`), and `--indent-guide-width` (default `0`); these mirrored
properties are consumed directly by every `<lr-tree-item>` and may be set on an item or inherited
from `<lr-tree>`. `--lr-tree-depth` is internal and set inline per row for indentation;
`--show-duration`/`--hide-duration` both default through `--lr-duration-base`;
`--lr-tree-selected-color` and `--lr-tree-selected-bg` for the selected row.
`--lr-tree-hover-bg` styles hovered unselected rows and defaults to a hover mix from
`--lr-color-brand-quiet`. `--lr-tree-selected-hover-bg` styles hovered selected rows and defaults
to a hover mix from the selected fill. The tree also exposes paired
`--lr-tree-checkbox-checked-border-color`, `--lr-tree-checkbox-checked-bg`,
`--lr-tree-checkbox-checked-color`, `--lr-tree-checkbox-indeterminate-border-color`,
`--lr-tree-checkbox-indeterminate-bg`, and `--lr-tree-checkbox-indeterminate-color` independently
theme the two multiple-selection checkbox states (brand border/background and on-brand glyph
fallbacks). For unchecked boxes, `--lr-tree-checkbox-hover-border-color` and
`--lr-tree-checkbox-active-border-color` set the hover and pressed borders. Selected rows use
brand text at rest and on-quiet text while hovered or pressed;
`--lr-tree-selected-color` overrides all three states. Pressed rows mix from the selected fill
when selected and from `--lr-color-brand-quiet` otherwise. Each
checkbox border token also paints that state's border under the pointer; and paired
`--lr-tree-badge-{neutral|brand|success|warning|danger}-color` /
`--lr-tree-badge-{neutral|brand|success|warning|danger}-bg` properties for each badge tone. Each
badge property falls back to its corresponding shared semantic token. The expanded names are
`--lr-tree-badge-neutral-color`, `--lr-tree-badge-neutral-bg`, `--lr-tree-badge-brand-color`,
`--lr-tree-badge-brand-bg`, `--lr-tree-badge-success-color`, `--lr-tree-badge-success-bg`,
`--lr-tree-badge-warning-color`, `--lr-tree-badge-warning-bg`, `--lr-tree-badge-danger-color`,
and `--lr-tree-badge-danger-bg`.

**Optional peer deps:** none.

The data model — icons, descriptions and badges live here:

```html
<lr-tree></lr-tree>
<script>
  document.querySelector("lr-tree").data = [
    {
      id: "1",
      label: "Root",
      description: "Two child documents",
      accessibleLabel: "Root, two child documents",
      icon: document.createTextNode("◇"),
      children: [
        { id: "1a", label: "Child A" },
        { id: "1b", label: "Child B", badges: [{ text: "3" }] },
      ],
    },
  ];
</script>
```

The declarative model — the same shape a renamed `wa-tree`/`sl-tree` subtree lands in, with no
`slot=` anywhere and no `data` assignment:

```html
<lr-tree label="Documents">
  <lr-tree-item label="Root" expanded>
    <lr-tree-item label="Child A"></lr-tree-item>
    <lr-tree-item label="Child B" disabled></lr-tree-item>
  </lr-tree-item>
</lr-tree>
```

**Known gotchas:**

- all four previously-known ARIA gaps in this pair are fixed: the treeitem row is now genuinely
  keyboard-operable with a roving tabindex and full arrow-key navigation (not just the expand/collapse
  button); the expanded-children `role="group"` is now a real DOM descendant of its `role="treeitem"`
  host rather than a shadow-DOM sibling; by-id reconciliation (preserving `expanded` state across
  data reassignment) now applies at every depth via a keyed `repeat()`, not just depth 0; and
  `role="tree"` now has an accessible name via the new `label` property.
- `lr-tree`'s `getUpdateComplete()` cascades through owner-controlled descendants
  `<lr-tree-item>`'s own `updateComplete` (see `update-cascade.ts`) so that code awaiting the
  tree's `updateComplete` does not run before a reachable nested node has finished rendering its
  roving `tabIndex`. Context, selection and disclosure walks retain the 64-level depth guard;
  object data also retains its configured node cap. Moving focus patches the previous and next
  item without rebuilding the hierarchy.
- row enrichment is intentionally structured rather than an unrestricted renderer: use `icon`,
  `label`, `description`, `badges`, and `accessibleLabel`. This keeps the host as the single
  `role="treeitem"` interaction target and preserves the APG keyboard model.
- `lr-file-tree` does **not** forward `reorderable`, and deliberately so: its `LyraTreeNodeData[]` is
  derived from `nodes` and keyed by filesystem path, an order it does not own.
- `lr-file-tree.revealPath(path)` resolves `false` without focusing an obsolete row when its
  listing or source mode changes, it disconnects, or its document changes during expansion.
  Cancellation settles without waiting for detached descendants to render. Concurrent reveals
  remain valid while their shared listing and owner remain current.
- in the declarative model, appending a child while the parent is collapsed still registers: a
  `childList` MutationObserver assigns the `children` slot and requests an update, because
  `slotchange` alone cannot see a child added to a slot that is not currently rendered. Editing a
  label in place is picked up the same way.
- a declarative row whose default slot holds only whitespace around its nested items still shows the
  `label` attribute — indentation does not count as slotted label content, which is what makes the
  common `<lr-tree-item label="…">` + nested-children shape render its label.

---

## `lr-flow-canvas`

Calls to `fit()` and `focusNode()` before layout or while hidden use the next measurable viewport. Edge captions use an ellipsis when the space between their cards is too narrow. The edge keeps its full accessible name.

A pannable/zoomable DAG workflow canvas: positions HTML node cards, draws SVG edges between their
handles, runs a shared layered auto-layout for unpositioned nodes, and owns all selection/drag/
connect interaction. Editor gestures are opt-in with `nodes-draggable`,
`connectable`, and `droppable`. The component snapshots model inputs instead of retaining mutable
caller aliases, and reports edit intent for the host to apply.

With `graphSource` unset, node cards and edges outside the visible viewport are culled. Active and selected nodes, active
and selected edge endpoints, connection targets and their incident edges remain available.
Keyboard navigation retains the complete model order and pans to reveal its destination. Panning
queries retained geometry indexes; companion snapshots contain the complete admitted model.
Viewport culling preserves existing collection-admission limits and controlled model semantics.
Without a measurable viewport, including during SSR, the complete model is rendered.

For legacy array inputs, input/output handle IDs are reserved only after their complete handle record is admitted; unreadable
optional labels cannot suppress a later valid handle with the same ID.

Legacy node metadata uses a shared 50,000-position inspection budget per node assignment, at most
10,000 own keys per record and 16 descendant levels. Cloned JSON references and cycles are shared
across node data roots and frozen; non-plain leaves remain opaque. The `input-limit` part reports
node/edge or metadata admission loss separately from `layout-limit`. JavaScript key enumeration
itself can still scale with an individual object's key count.

Anchored Lyra overlays in a node's slotted content (a node menu, a tooltip) resolve the `fixed`
strategy by default, because a node is translated inside a scaled, clipped world where an
`absolute` overlay could never extend past the canvas; a trapped `fixed` overlay opens in the
browser top layer where the native Popover API exists. An authored `positioning-strategy`, an
ancestor `--lr-positioning-strategy`, or `lr-flow-canvas::part(node) { --lr-positioning-strategy:
absolute }` still wins. Wheel and pointer gestures that start inside an open node overlay stay its
own: scrolling a long menu scrolls it instead of zooming the canvas, and pressing its chrome does
not drag the node.

Horizontal RTL reflects the coordinate plane while authored cards, generated `lr-flow-node` cards,
native portable fallback cards and SVG edge labels retain readable content. Explicit physical model
coordinates remain unchanged.

Flow records and companion payloads are readonly public contracts. Consumers that need the types
without registering a component can import them from the side-effect-free module:

```ts
import type {
  FlowEdge,
  FlowHandle,
  FlowLayoutChangeDetail,
  FlowNode,
  FlowRunDecoration,
  FlowRunDecorations,
  FlowStructureSnapshot,
} from "@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js";
```

**Complete workflow source:** `graphSource: FlowCanvasSource | undefined`
(attribute: false) takes precedence over `nodes`/`edges`. Only `undefined` restores the latest
legacy inputs; invalid defined providers fail visibly without falling back to those arrays.
Provider identity/revision is caller-owned; the canvas admits bounded records and scenes.

```ts
import "@aceshooting/lyra-ui/components/lr-flow-canvas.js";
import type { FlowCanvasSource } from
  "@aceshooting/lyra-ui/components/data/flow-canvas/flow-canvas.class.js";
import type { FlowNode, FlowEdge, FlowStructureSnapshot } from
  "@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js";
import type { LyraGraphSource, LyraGraphSourceQuery, LyraGraphSourceSummary,
  LyraGraphOverview, LyraSourceBounds } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`FlowCanvasSource = LyraGraphSource<FlowNode, FlowEdge>`; the exact generic protocols are in
[shared source contracts](shared/events-and-types.md). It provides `revision`, `records`,
`scene(request)` and optional `overview(request)`. Source and records revisions must agree and
be a nonempty string or finite number. `records` supplies `query`, `lookup` and `locate` for the
complete logical workflow, separately from the bounded positioned scene.

**Global record navigation:** `sourcePage: number = 0` (`source-page`) is zero-based;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500. Readonly
`sourceTotal: number | null` is the accepted current record-query total, or null while unavailable
or without a source. Size/query changes reset page zero; an out-of-range page receives at most
one corrective last-page request and publishes the accepted corrected page. The navigator offers
nodes or edges, full-source search, incident-edge scope with in/out/both direction, endpoint
links, page entry/previous/next and global Home/End/Up/Down record navigation.

The navigator sends `LyraGraphSourceQuery`, initially
`{ kind: 'nodes', search: '', centerKey: null, direction: 'both', nodeTypes: [] }`.
Search is bounded to 65,536 UTF-16 units; these controls query the whole source rather than
filtering a loaded scene/page. `records.query({ revision, locale, signal, page, pageSize, query })`
returns `{ rows, total, summary: { nodes, edges } }`. Each row is `{ key, order, value }`, where
`value` is `{ kind: 'node', value: FlowNode }` or `{ kind: 'edge', value: FlowEdge }` and its key is
exactly `node:<id>` or `edge:<id>` with a nonblank original ID. Safe nonnegative canonical `order`
and keys are unique within a page; rows exactly fill the requested in-bounds page. The required
summary gives complete global node/edge counts; unfiltered total equals the matching summary
count, filtered/incident total cannot exceed it, and accepted scenes must agree with those counts.
Totals and summary counts are safe nonnegative integers.
Groups/tags are not accepted on this route. Invalid/duplicate/oversized responses fail atomically,
without local filtering, sorting or silent trimming. Record pages copy only bounded display fields
and edge endpoints; they do not materialize complete node metadata.

`revealSourceKey(key: string): Promise<boolean>` accepts canonical `node:<id>`/`edge:<id>`, clears
search/incident scope for that kind, uses global `locate`, loads the matching page and attempts to
focus its navigator row. It resolves false for unset/invalid/missing, failed or superseded work. This is
separate from synchronous `focusNode(id, options)`, which moves camera/focus only for a node
already known in the current scene and does not fetch globally. Reveal does not promise a camera
move or a new scene. Reveal, controlled paging/selection and rebind emit no activation or selection
event; actual row activation retains `lr-node-activate`/`lr-edge-activate` and selection payloads
with original IDs. Scene absence does not prove global record absence.

**Bounded scene and source geometry:** `scene` receives viewport bounds, at most 32 selected/focus
reservation keys, `nodeLimit: 500` and `edgeLimit: 1000`. It returns at most those exact node/edge
entries, global `total`, explicit `coverage: 'complete' | 'neighborhood' | 'aggregate'` and non-null
`worldBounds`. Requests include revision/locale/signal, `mode: 'viewport'`, `centerKey: null`,
`bounds` and `includeKeys`. Nodes require finite explicit entry positions inside authoritative world
bounds; an optional value position must agree. Position/world rectangle endpoints stay within ±1,000,000,
with nonnegative world dimensions and finite endpoints. Scene edge keys/endpoints must match
value IDs and resolve to nodes in that scene. Missing positions never trigger local auto-layout.
The record navigator announces changes to loading, errors and query results. A search or incident-edge scope shows the matching record count.
Endpoint actions identify the edge, the node and whether it is the source or target.
The same revision must keep world bounds and global totals consistent. `source-coverage` reports
shown versus global counts, rather than suggesting every record is drawn.

Source scenes preserve FlowNode type, accessible label, disabled state, input/output handles and
data, plus FlowEdge handles, label and tone. They read own data descriptors; accessors reject.
`data` accepts plain records/arrays of strings, finite numbers, booleans and null, with shared
references/cycles preserved in detached frozen copies. Opaque leaves such as functions or Dates
reject. Each container/handle collection allows at most 10,000 entries, descendant container depth
is at most 16, and metadata/handle inspection shares a 50,000-field scene budget. Each admitted
text/key is at most 65,536 UTF-16 units, with a 2,000,000-unit cumulative text ceiling per scene
or record-page response. Overflow fails the complete response without clipping. JavaScript's
eager own-key enumeration can still allocate/work in proportion to one input object's key count
before that object's entry limit is rejected; these bounds do not make provider work constant.

Provider-derived retained data covers the current record page (at most 500 rows), current scene
(at most 500 nodes/1,000 edges) and bounded geometry/overview. Controlled selection keeps its existing first-10,000
candidate-ID bound and preserves offscene IDs instead of pruning them by scene membership;
scene reservations are at most 32 keys. This route does not materialize the full provider workflow
or cache historic pages.
Page/locate work, scene and overview each keep their fixed request lanes, with one physical call
per lane and only the latest queued intent. Ignored aborts keep physical permits until settlement;
providers should settle promptly. Paging does not reset the camera or refetch an unchanged scene;
pan/zoom/resize changes the viewport scene without restarting the record query. Accepted overview
is reused across viewport changes.

Source mode disables model editing: drag/nudge/connect/drop/delete and full-array layout/model
mutations, including gestures started before the source was assigned. It does not force public
`readonly`; pan/zoom/navigation and minimap controls remain usable when unlocked. Public
`readonly` still locks viewport interaction and makes viewport-mutating methods inert. Source
mode emits no model-edit/layout event presenting a bounded scene as the complete workflow.
`fit()` frames accepted global world bounds; legacy `fit()` frames admitted node geometry.

Companion snapshots add optional
`source: Readonly<{ coverage: 'complete' | 'neighborhood' | 'aggregate'; total: LyraGraphSourceSummary;
worldBounds: LyraSourceBounds; overview: LyraGraphOverview | null }>` when accepted source bounds
are available. Their node/edge arrays remain bounded exact scene geometry. `locked` still means
public `readonly`. Optional `overview({ revision, locale, signal, limit: 1024 })` must describe
those exact world bounds with at most 1,024 finite contained nonoverlapping bins whose counts sum
to the global node total. Null/unavailable/rejected overview is distinct from accepted empty
bins; the minimap never invents a global overview from scene nodes. The frozen accepted overview
identity is shared across viewport notifications.

Reassign even the same source or call a keyless `requestUpdate()` after revision/state changes.
Named local presentation paints reuse accepted provider data unless source revision/effective
locale changed. Replacement, unset, disconnect and adoption revoke old provider callbacks, gestures
and effects; superseding query/reveal revokes obsolete record controls. Reconnect captures current
input. Source navigator/status parts are `source-navigator`, `source-controls`, `source-status`, `source-coverage`,
`source-records` and `source-record`. Loading, successful empty, missing record, record failure
and scene failure remain distinct localized states with current guarded retry controls. When a
record has focus, Up and Down move to the previous and next enabled records. Home and End move
to the first and last enabled records, including across pages. If a focused paging button
becomes disabled during a page change, the navigator keeps focus on an available page control.

The following array admission, legacy auto-layout and complete-model snapshot rules apply with
`graphSource` unset; source behavior is described above.

**Properties:**

- `nodes: readonly FlowNode[] = []` (attribute: false) — each record has readonly `id`, optional
  `type`, `position`, `data`, `accessibleLabel`, `inputs`, `outputs`, and `disabled`. A missing
  `position` opts into layered layout. String `data.label` and `data.description` feed the
  declarative fallback card. Assignment takes a detached, deeply frozen snapshot of plain
  arrays/records, omitting blank ids and later duplicates first-wins before layout, focus,
  selection, gestures, companion snapshots, and events. At most the first 10,000 source nodes are
  retained, with finite nested depth/entry budgets; reassign `nodes` after changes. Replacing the
  model cancels node-drag and connect gestures whose ids belonged to the old model and silently
  prunes selected ids that no longer exist. `disabled` marks a node non-actionable: it keeps its
  position and card content but cannot be selected/activated by click or keyboard, roving-tabindex
  navigation (arrow keys, Home/End) steps past it, it cannot be dragged even while
  `nodes-draggable`, and it is excluded from starting or receiving a new connection while
  `connectable` (an edge already touching it is left alone). Omitted or `false` renders the node
  normally.
- `edges: readonly FlowEdge[] = []` (attribute: false) — readonly `id`, `source`, `target`, optional
  handle ids, optional drawn `label`, and optional `tone: LyraVariant`. The canonical brand value is
  `brand`; the former `accent` value and `FlowEdgeTone` alias are not part of this contract. Blank
  ids and later duplicates are omitted first-wins before render, focus, selection, gestures,
  companion snapshots, and events. At most the first 10,000 source edges are retained, with finite
  nested depth/entry budgets; reassign `edges` after changes. Dangling endpoint references remain
  visible through the component's documented fail-closed edge-list/stub paths.
- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — downstream layout/handle axis
- `nodesDraggable: boolean = false` (attribute `nodes-draggable`)
- `connectable: boolean = false`
- `droppable: boolean = false` — accepts drops carrying the `FLOW_PALETTE_MIME_TYPE` payload a
  `lr-node-palette` drag sets, emitting `lr-node-add`. The decoded payload must be a plain record
  with a non-empty string `type`; text fields and total payload size are bounded.
- `readonly: boolean = false` (reflected) — freezes pan/zoom/drag/connect without touching the other
  gesture flags. Enabling it during a pan, node drag, pointer/keyboard connection, or palette drop
  cancels the active preview, rolls pan/node geometry back, clears transient state, and retires the
  window pointer listeners so a later release cannot commit. The legacy one-shot initial framing
  still applies to a `readonly` canvas, and waits until the canvas has a rendered size (a hidden tab or
  closed dialog is framed when it is first shown).
- `selectedNodeIds: readonly string[] = []`, `selectedEdgeIds: readonly string[] = []` (attribute:
  false) — seed or replace selection. Each assignment snapshots at most the first 10,000 ids,
  omits blank/later duplicates first-wins, and, with `graphSource` unset, prunes identities absent
  from the current canonical node/edge model. Reassign after changes. Activation and clear-selection gestures update frozen
  arrays before emitting `lr-selection-change`; model shrinkage prunes stale ids without claiming
  a user selection gesture occurred.
- `minZoom: number = 0.25` (attribute `min-zoom`), `maxZoom: number = 2` (attribute `max-zoom`)
- `grid: number = 8` — snap step in content px for drags/nudges/drop positions (`0` disables
  snapping); also the dotted background's base spacing
- `layerGap: number = 64` (attribute `layer-gap`), `nodeGap: number = 24` (attribute `node-gap`) —
  auto-layout layer/sibling spacing. The canvas measures rendered cards in layout space before its
  first pass; live changes to orientation, gaps, or card size trigger a new pass.
- `decorations: FlowRunDecorations | null = null` (attribute: false) —
  `Record<nodeOrEdgeId, FlowRunDecoration>`, where `FlowRunDecoration` has `status` plus optional
  `progress`, `durationMs`, and `detail`; assignment is detached, deeply frozen, bounded to 10,000
  keys plus finite nested depth/entry budgets, and invalid statuses and records with unreadable `status`, `progress`, `durationMs` or `detail` fields are omitted independently, retaining valid neighbors. Reassign the
  record after changes. Usually supplied by `lr-flow-run-status`.
- `accessibleLabel: string | null = null` (attribute `aria-label`)
- `viewport` (readonly getter) — a frozen `{ x, y, zoom }` snapshot

**Methods:** `setViewport({ x, y, zoom })`, `zoomIn()`, `zoomOut()`, `resetZoom()`,
`fit(options?: { padding?: number })` (frames legacy admitted nodes or source global world bounds),
`focusNode(id, options?: { zoom? })` (pans/zooms to one currently known node and moves roving focus
onto it), `toContentPoint(clientX, clientY)` (maps a
pointer position to content coordinates, RTL-aware), `registerCompanion(cb: (snapshot:
FlowStructureSnapshot) => void): () => void` — the subscription `lr-flow-minimap` uses to read
live node/edge/viewport geometry without this canvas ever importing the minimap.
`revealSourceKey(key: string): Promise<boolean>` provides the global record navigation described above.
All viewport-mutating methods, including `focusNode()`, are inert while `readonly`; coordinate mapping
and companion subscription remain available because neither mutates viewport or edit state.
Each companion observer receives its own deeply frozen `FlowStructureSnapshot`: readonly node and
edge geometry/status arrays (shared between observers and reused, by identity, across
viewport-only frames until the structure changes), viewport `{ x, y, zoom, width, height, minZoom, maxZoom }`, and the
effective `readonly` state (as the snapshot's `locked` key), `orientation`, `layerGap`, and `nodeGap`. Zoom bounds are finite, positive, and
sorted even when public inputs are invalid or reversed. Source snapshots additionally carry the
accepted `source` descriptor above; their scene arrays do not imply full-source coverage.

**Events:** `lr-node-activate` (`detail: { nodeId }`), `lr-edge-activate` (`detail: { edgeId,
sourceNodeId, targetNodeId }`),
`lr-selection-change` (`detail: { selectedNodeIds, selectedEdgeIds }`; only when the selection changes, so re-activating the sole selected item emits just its activate event), `lr-node-move` (`detail: { nodeId,
position, previous }`), `lr-connect` (`detail: { source, target, sourceHandle, targetHandle }`),
`lr-node-add` (`detail: { type, position }`, from a palette drop), `lr-selection-delete`
(`detail: { nodeIds, edgeIds }`; Delete/Backspace on an editable, non-`readonly` canvas only), `lr-viewport-change` (`detail: { x, y, zoom }`),
`lr-layout-change` (`detail: { positions, truncated }`, fired after an auto-layout pass places
previously unpositioned nodes). Every detail and nested coordinate/array is readonly and frozen.

**Slots:** default (consumer-authored cards matched by `node-id` and assigned to generated
`node-{id}` slots), `top-start`, `top-end`, `bottom-start`, `bottom-end`. Each rendered node has a
declarative shadow-DOM fallback card, so SSR and hydration do not depend on imperative light-DOM
card creation. An authored card replaces only its matching fallback; unmatched cards are unslotted
with a warning. Opposite-side companion slots share wrapping rails in narrow allocations. With
`graphSource` set, the rails sit over the viewport and never cover the source navigator, and
authored cards receive the same pushed node, selection and decoration state as in array mode.

**CSS parts:** `base`, `viewport`, `background`, `edges`, `edge`, `edge-label`, `edge-hit-area`,
`arrowhead`, `stub`
(a dangling-edge stub line), `connection-line` (in-progress connect gesture), `node`, `empty`,
`node-control` (the native per-node roving/activation control), `live-region`, `edge-list` (a
visually hidden list only for dangling/unrenderable edges), `layout-limit` (a visible notice whose
announcement uses the shared light-DOM polite sink), `input-limit` (node/edge or metadata
admission notice), `overlay-rail`, and the
fallback-card parts `node-card`, `node-card-base`, `node-card-surface`, `node-card-header`,
`node-card-heading`, `node-card-status`, `node-card-progress`, `node-card-body`, `node-card-toolbar`,
`node-card-handle`, `node-card-handle-input`, and `node-card-handle-output`. A node whose `type`
normalizes to a safe part token also exposes `node-type-{value}`. A selected node wrapper carries
`data-selected`; its hidden `node-control` exposes the state as `aria-pressed`.

With `graphSource` set, additional CSS parts are `source-navigator` (complete-source record navigation), `source-controls`
(query and page controls), `source-records` (the bounded current page), `source-record` (one record
with incident-edge or endpoint actions), `source-status` (record/scene loading, failure and count
text), and `source-coverage` (accepted scene coverage relative to complete node/edge totals).

`live-region` is a visually hidden, `aria-hidden` mirror of the latest item/gesture message. The
actual messages are flushed to the document's shared light-DOM polite sink; mount is silent, and
identical repeated messages are appended as separate announcements.

**Themeable custom properties:** `--lr-canvas-reserved-height` (default
`var(--lr-size-24rem)`) controls the host's default block size and matches the pre-upgrade
reservation stylesheet; an explicit outer `block-size` still wins. `--lr-flow-canvas-grid-size`
(default: the finite `grid` property, or `8px`; dotted background spacing) can be set on the canvas
or a theme ancestor to override that property-derived fallback. Each edge tone colors its stroke
and the arrowhead marker it references:
`--lr-flow-canvas-edge-neutral-color` (default `var(--lr-color-border)`),
`--lr-flow-canvas-edge-brand-color` (default `var(--lr-color-brand)`),
`--lr-flow-canvas-edge-success-color` (default `var(--lr-color-success)`),
`--lr-flow-canvas-edge-warning-color` (default `var(--lr-color-warning)`), and
`--lr-flow-canvas-edge-danger-color` (default `var(--lr-color-danger)`).
`--lr-flow-canvas-connection-line-color` (default `var(--lr-color-brand)`) colors
`[part="connection-line"]`, the in-progress ghost path drawn while dragging a new connection from a
node's output handle, independent of a finished edge's own `-edge-*-color` tone above.
`--lr-flow-canvas-march-duration` (default
`var(--lr-duration-ambient)`, running-edge march animation duration; this is a time-only value, not
the `--lr-transition-ambient` duration/easing shorthand, because the animation supplies its own
`linear` timing function), and
`--lr-flow-canvas-node-selected-outline-color` (default `var(--lr-color-brand)`) controls the
selected-node outline. It is an inherited inline fallback, so it can be set on the canvas or a theme
ancestor without retinting the library-wide brand token. The same pattern applies to:
`--lr-flow-canvas-node-connect-invalid-outline-color` (default `var(--lr-color-danger)`) — outline of
a node that is an invalid connect-gesture drop target; `--lr-flow-canvas-node-connect-target-outline-color`
(default `var(--lr-color-brand)`) — outline of a node that is a valid connect-gesture drop target; and
`--lr-flow-canvas-drop-active-outline-color` (default `var(--lr-color-brand)`) — outline of the
viewport itself while a palette item is dragged over it (`droppable`). A fifth,
`--lr-flow-canvas-node-hover-outline-color` (default `var(--lr-color-border-strong)`) — the
mouse-hover preview of a node's own `:focus-visible` ring — exists for a different reason than the
four above. Set it to `transparent` to opt out of the hover treatment.

**Optional peer deps:** none.

```html
<lr-flow-canvas
  id="canvas"
  nodes-draggable
  connectable
  droppable
  style="height:480px"
>
  <lr-flow-controls slot="bottom-start" for="canvas"></lr-flow-controls>
  <lr-flow-minimap slot="bottom-end" for="canvas"></lr-flow-minimap>
  <lr-flow-run-status slot="top-start" for="canvas"></lr-flow-run-status>
</lr-flow-canvas>
<script>
  const canvas = document.getElementById("canvas");
  canvas.nodes = [
    { id: "a", data: { label: "Fetch" } },
    { id: "b", data: { label: "Transform" } },
  ];
  canvas.edges = [{ id: "a-b", source: "a", target: "b" }];
  canvas.addEventListener("lr-node-move", (e) => {
    canvas.nodes = canvas.nodes.map((n) =>
      n.id === e.detail.nodeId ? { ...n, position: e.detail.position } : n
    );
  });
</script>
```

**Known gotchas:**

- `nodes` and `edges` are controlled inputs: move, connect, add, and delete events are requests the
  host applies back. Selection is hybrid state: `selectedNodeIds`/`selectedEdgeIds` accept external
  replacement, while node/edge activation and clear-selection gestures update them internally and
  emit `lr-selection-change`.
- Re-assigning the identical array or record to `nodes`, `edges`, `selectedNodeIds`,
  `selectedEdgeIds` or `decorations` is a no-op, so a parent re-render never cancels a drag or
  connection, re-runs layout, or resets selection. Assign a new array/record to change it.
- Auto-layout (via the dependency-free `layeredLayout()` util) only ever positions nodes that are
  missing an explicit `position`; a node the host has already positioned is left exactly where it is
  and, when its resolved center is nonnegative and within the safe-integer range, is used as a fixed
  anchor for the rest of the layout pass. Negative and larger finite coordinates remain rendered
  and caller-controlled but are omitted from the bounded utility's fixed-anchor input. The utility
  bounds virtual ordering work. If that ceiling is reached, the canvas renders a localized `layout-limit` status and sets
  `lr-layout-change.detail.truncated` to `true`; positions remain usable. Call the public utility
  directly with `maxVirtualWaypoints` when an application needs a different work ceiling.
- `droppable` only accepts drags carrying the exact `FLOW_PALETTE_MIME_TYPE` MIME type a
  `lr-node-palette` drag sets — the two components can never disagree on the payload shape because
  they share one exported constant.
- Pan/drag/zoom track the pointer's physical direction; under an RTL ancestor the pan and node-drag
  deltas are mirrored so content still visually follows the cursor, matching every other
  RTL-mirrored surface in this library. Node cards sit in the same physical coordinate plane as
  edges, `fit()`, drop points and `toContentPoint()` in both directions and orientations.
- Only a primary-button press (and only the first touch) starts a pan, node drag or connection;
  the click a browser synthesizes after a moved node drag is not an activation. An unreleased
  connection ends on Escape (wherever focus is; the key is then handled, so the selection and an
  enclosing overlay stay as they are) or when the window loses focus, which also abandons a pan or
  node drag whose pointer could not be captured. On a canvas that is both
  `nodes-draggable` and `connectable`, a press on an output handle starts a connection.
- The dotted `background` part always covers the viewport, whatever the pan and zoom; it follows
  them by background offset and size rather than being a fixed-size layer inside the world.
- `toContentPoint()` and emitted positions are always finite and never `-0`. Unpositioned node ids
  such as `__proto__` appear as own keys in `lr-layout-change` positions, and decorations are read
  only from the record's own keys.
- A whitespace-only `data.label` names a node by its id; a whitespace-only edge `label` draws no
  caption. A host `aria-describedby` reaches the focusable viewport, and `strings` overrides reach
  the default node cards.
- Focus on a node, edge or navigator control that an update removes or disables moves to the
  next available item (or the viewport) instead of the document. Keyboard connect mode ends when
  focus leaves the source node's control, and Ctrl/Cmd+Arrow does not move nodes while
  it is active. Escape inside a node's card content returns focus to that node.
- A drag passing over a node keeps the drop highlight; under forced colors the focused drop
  target keeps a system-colored focus indicator.

**Additional API surface:**

- `part="edge-hit-area"` — The transparent wide pointer target behind an edge.
- `part="node-control"` — The visually hidden, roving selection button for a node.
- `--lr-flow-canvas-node-selected-outline-color` — Outline color of a selected node. Default: `var(--lr-color-brand)`.
- `--lr-flow-canvas-node-disabled-opacity` — Opacity of a node whose `FlowNode` entry sets
  `disabled`. Default: `var(--lr-opacity-disabled)`.
- `--lr-flow-canvas-node-fallback-inline-size` / `--lr-flow-canvas-node-fallback-block-size` — card
  size assumed for layout and fitting before a node is measured. Defaults:
  `calc(var(--lr-size-10rem) + var(--lr-size-1rem))` / `var(--lr-size-4rem)`.

---

## `lr-flow-node`

The card a workflow node renders as: header/body/toolbar chrome, tool-lifecycle status tones, and
the named connection-handle elements edges anchor to. Used as `lr-flow-canvas`'s default card and
as a slotted override; also renders standalone (palette previews, docs). Purely presentational —
activation, selection, movement, and connection are all `lr-flow-canvas` events; this component
owns none of that.

**Properties:**

- `nodeId: string = ''` (attribute `node-id`, reflected) — identity used to match an authored card
  to a canvas node; the empty default leaves the attribute absent
- `flowType: string = ''` (attribute `data-node-type`, reflected) — consumer taxonomy forwarded by
  the canvas; use this stable hook or the canvas's normalized `node-type-*` part for type-specific
  presentation
- `heading: string = ''`
- `headingLevel: LyraHeadingLevel = 'none'` (attribute `heading-level`) — semantic level of the
  visible `heading`. `'none'` (the default) keeps it plain text, as cards inside a canvas usually
  are; `'1'`–`'6'` expose `[part="heading"]` as `role="heading"` at that `aria-level`, for a
  standalone card in a document outline. Invalid untyped values resolve to the default `'none'`; nothing is exposed
  while `heading` is empty or whitespace-only
- `status: 'pending' | 'running' | 'success' | 'error' | 'denied' | null = null` (reflected)
- `progress: number | null = null` — renders a determinate `[part="progress"]` bar when set. A
  nonblank node heading is included in its localized accessible name.
- `statusDetail: string = ''` (attribute `status-detail`) — appended to the status line
- `durationMs: number | null = null` (attribute `duration-ms`) — formatted into the status line
- `statusVariant: string = ''` (attribute `status-variant`) — a host-defined state refining
  `status` (for example `skipped`, `waiting`, `uncertain`), painted from
  `--lr-flow-status-<variant>-color` with the `status` color as fallback. Only a lowercase key of
  1–64 characters (`a-z`, `0-9`, `-`, starting with a letter) applies, and only while `status` is
  set
- `statusLabel: string = ''` (attribute `status-label`) — localized name replacing the built-in
  status name in the chip; whitespace-only text keeps the built-in name
- `selected: boolean = false` (reflected)
- `size?: LyraSize` (reflected, unset by default) — density on the library's one size ladder,
  `'2xs'|'xs'|'s'|'m'|'l'|'xl'` or `'small'|'medium'|'large'`. `s` and the steps below it select the
  compact density: tighter card padding, row gap, and header icon-to-heading gap for dense canvases
  and palette previews; the border, background, shadow and the `selected`/`status="running"`
  treatments all stay. `m` and above keep the full padding, and leaving it unset keeps that default. An unsupported value normalizes to unset and removes the attribute.
- `inputs: readonly FlowHandle[] = [{ id: 'in' }]`, `outputs: readonly FlowHandle[] = [{ id: 'out'
}]` (attribute: false) — detached, frozen snapshots of at most the first 10,000 readonly
  `{ id, label? }` handles; blank ids and later duplicates are omitted first-valid/first-wins
  (a record rejected for an unreadable optional label does not reserve its ID);
  reassign a collection after changes. An empty collection removes its handle gutter.
- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — which physical edge handles
  render on; mirrors the adopting canvas's own `orientation`

**Events:** none — purely presentational, activation/drag/connect all live on `lr-flow-canvas`.

**Slots:** default (body content), `start` (leading header glyph), `header` (replaces the built-in
heading row entirely), `toolbar` (action row at the block-end edge; revealed by hover/focus on
hover-capable devices and always visible with a coarse pointer or no hover; it also stays revealed
while an `lr-dropdown`, `lr-popover`, `lr-context-menu` or picker (`lr-select`, `lr-combobox`,
`lr-color-picker`, `lr-date-input`, `lr-time-input`, `lr-export-button`) opened from it is open,
because that overlay sits in the browser top layer, where Chromium and WebKit stop matching
`:hover`/`:focus-within` on the node).

**CSS parts:** `base` (the row wrapping the input handles, the card and the output handles — it
carries no card chrome of its own), `card` (the bordered, filled node card), `header`, `icon`,
`heading`, `status` (never color-only — always paired with text), `progress`, `body`, `toolbar`,
`handle` (every handle dot), `handle-input`, `handle-output`.

**Themeable custom properties:** `--lr-flow-node-min-inline-size` (default `11rem`),
`--lr-flow-node-compact-padding` (default `var(--lr-space-xs)`) and `--lr-flow-node-compact-gap`
(default `var(--lr-space-2xs)`) — `[part="card"]`'s padding and row gap at the compact density
(`size="s"` and below); `--lr-flow-node-compact-header-gap` (default `var(--lr-space-2xs)`) —
`[part="header"]`'s own icon-to-heading gap at the compact density — and
`--lr-flow-node-selected-outline-color` (default `var(--lr-color-brand)`) — the card's outline color
while `selected`. Like the other state-scoped custom properties here, it is an inline `var()`
fallback at its point of use rather than a `:host` declaration, so it can be set on the element _or any
ancestor_; overriding the selection color otherwise means
hijacking the library-wide `--lr-color-brand` token and repainting everything else that reads it.
Inside `lr-flow-canvas` this card ring is off: the canvas draws the one selection ring, colored by
`--lr-flow-canvas-node-selected-outline-color`.
`--lr-flow-node-running-border` (default `var(--lr-color-brand)`) — the card's border color while
`status="running"`, independent of `--lr-flow-node-selected-outline-color` so a consumer can retint
just one of the two states without the other following along — and `--lr-flow-node-running-glow` (default
`var(--lr-color-brand-quiet)`) — the box-shadow color of the running-state ring around the card, and
the pulse keyframes' peak color. The status dot uses the shared
`--lr-flow-status-{pending|running|success|error|denied}-color` hooks, defaulting respectively
to border-strong, brand, success, danger, and warning; `--lr-flow-status-color` is the no-status
fallback. The explicit status hooks are `--lr-flow-status-pending-color`,
`--lr-flow-status-running-color`, `--lr-flow-status-success-color`,
`--lr-flow-status-error-color`, and `--lr-flow-status-denied-color`.
`--lr-flow-node-progress-track-color` (default
`var(--lr-color-border)`) and `--lr-flow-node-progress-fill-color` (default
`var(--lr-color-brand)`) independently retint the determinate progress track and fill. All of
these hooks inherit, so one canvas-level override can retint every descendant node without
changing a library-wide semantic token.

**Optional peer deps:** none.

```html
<lr-flow-node
  node-id="a"
  heading="Fetch"
  status="running"
  progress="40"
></lr-flow-node>
```

**Known gotchas:**

- A running node's card pulses (`?data-pulse`) unless `prefers-reduced-motion` is set — the same
  reduced-motion exception every animated surface in this library follows.
- `status` drives a status chip with a localized label plus `statusDetail`/`durationMs`, never a
  color-only indicator.
- All card chrome lives on `[part="card"]`, not `[part="base"]` — `base` is only the flex row that
  holds the input handles, the card and the output handles. Style the box through `::part(card)`.
- Empty `header`, body, and toolbar rows are removed from layout and update when slot contents are
  added or removed. A populated toolbar remains visible on coarse-pointer/no-hover devices rather
  than depending on an unavailable hover gesture. Invalid status/orientation inputs normalize to
  the documented canonical values.
- Selection uses an outline, while the running lifecycle uses its own border and glow; the two
  remain simultaneously visible.
- `--lr-flow-node-min-inline-size` was previously overridden by a duplicate declaration and had no
  effect. It now sets the card's minimum inline size again, so a node that was relying on the card
  collapsing below `11rem` will render wider than it used to.

---

## `lr-flow-minimap`

A corner overview map of a `lr-flow-canvas`: scaled node rectangles plus a draggable viewport
rectangle, for orientation and fast navigation on canvases larger than the screen. Draws no edges
(nodes only, matching the React Flow/n8n minimap convention) and never reads `nodes` itself —
geometry always comes from the canvas's `registerCompanion()` snapshots, so the two can never
disagree.

For legacy snapshots, the minimap retains every admitted node. Its node overview and moving viewport use
separate SVG layers, so panning keeps the overview tree unchanged. Existing `node`, `viewport`
and `viewport-hit-area` parts remain available.

**Source companion:** when `FlowStructureSnapshot.source` is present, the minimap frames its
accepted global `worldBounds`, including negative origins and positive fractional extents; it
never infers source extent from the bounded scene-node array. Every positive axis keeps its exact
source dimension without legacy padding or a one-unit minimum. Only an exactly zero-width or
zero-height axis receives a centered one-unit SVG display extent; source coordinates are unchanged.

Only accepted `source.overview.bins` render, under `aggregate-bin`, at most 1,024 rectangles.
They describe the complete node population within the authoritative world bounds; scene-node
rectangles are not painted as a substitute global overview. The canvas owns overview validation
and freezing, and the minimap adds no provider query or second normalization. A missing/rejected
`overview: null` shows localized `source-unavailable` (default “Workflow overview unavailable”)
while world framing and unlocked viewport controls remain usable. Accepted empty bins are a
successful empty overview and do not show the unavailable state.

The minimap mirrors both SVG layers when its target canvas is horizontal and right-to-left, including when connected by `for`.
The immutable overview layer is reused by identity across viewport-only snapshots. Map clicks,
viewport drag, wheel zoom and physical arrow keys use the same exact source-world inverse
mapping, including RTL and zero-axis display fallback. A change in world coordinate values
cancels an active drag; cloned equal bounds do not. Old subscriptions/detached controls cannot
move a later canvas binding. `locked` continues to reflect public canvas `readonly`; the source
editing gate alone does not disable minimap navigation. Removing the provider restores the
legacy node-geometry overview.

**Properties:**

- `for: string = ''` — id of the target `lr-flow-canvas`; when empty, the nearest ancestor canvas
  is used (the slotted-into-a-corner-slot case, the primary wiring)
- `label: string = ''` — accessible name for the map region. A host `aria-label` takes precedence,
  followed by `label`, then the localized default
- `frame: 'card' | 'plain' = 'card'` (reflected) — container treatment, on the library-wide `frame`
  vocabulary. `'plain'` removes `[part="base"]`'s border, background and corner radius, for a
  minimap placed in a host panel or toolbar that already draws its own surface, so the frame isn't
  doubled. The map's own hover/click affordances and the viewport rect stay either way — only the
  outer `base` decoration goes. Mirrors `lr-flow-controls`'/`lr-flow-run-status`'s identical `frame`.

**Events:** none.

**Slots:** none.

**CSS parts:** `base` (the root wrapper; drops its border, background and corner radius under
`frame="plain"`), `map` (the scaled SVG), `node` (one rect per legacy node),
`aggregate-bin` (one accepted source overview rectangle), `source-unavailable` (missing source
overview message), `viewport` (the
exact visible view rectangle), `viewport-hit-area` (the transparent draggable/focusable target),
`instructions` (visually hidden keyboard help), and `live-region` (the `aria-hidden` mirror of the
latest viewport-change text).

**Themeable custom properties:** `--lr-flow-minimap-inline-size` (default `12rem`),
`--lr-flow-minimap-block-size` (default `8rem`), `--lr-flow-minimap-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-flow-minimap-active-bg` (pressed fill, mixed from the hover
fill by default), plus the shared
`--lr-flow-status-color` and the explicit palette hooks
`--lr-flow-status-pending-color`, `--lr-flow-status-running-color`,
`--lr-flow-status-success-color`, `--lr-flow-status-error-color`, and
`--lr-flow-status-denied-color`.
`--lr-flow-minimap-viewport-color` (default `var(--lr-color-brand)`) colors `[part="viewport"]`'s
fill (mixed 15% into transparent) and stroke, independent of every per-status node fill above.
`--lr-flow-minimap-viewport-min-size` (default `var(--lr-icon-button-size)`, normally 36px) floors
only the transparent `viewport-hit-area` along each axis. The visible `viewport` remains the exact
viewport-to-content ratio. The token inherits from ancestors; set it to `0` to opt out.

**Optional peer deps:** none.

```html
<lr-flow-canvas id="canvas" style="height:480px">
  <lr-flow-minimap slot="bottom-end" for="canvas"></lr-flow-minimap>
</lr-flow-canvas>
```

**Known gotchas:**

- Never resolves `nodes`/`edges` on its own — it subscribes to `registerCompanion()` and repaints
  from the complete admitted legacy geometry or the accepted source overview/world bounds the
  canvas last pushed. Source scenes remain bounded and never substitute for a global overview.
- A readonly canvas snapshot makes the hit area unfocusable and inert: no pointer, click, wheel, or keyboard
  shortcut can mutate the canvas.
- Dragging the viewport rectangle calls the canvas's `setViewport()` directly; there's no separate
  event to wire up. A completed drag consumes only the browser-synthesized click following its
  `pointerup`; a canceled or lost-capture drag leaves the next genuine map click available for
  click-to-center navigation.
- On a canvas whose node bounds dwarf the visible viewport — the case the minimap exists for — the
  raw viewport rectangle can collapse to a couple of pixels. The separate transparent hit area is
  floored and grown symmetrically around the exact visible rectangle; keyboard and drag math still
  read the canvas viewport directly. The floor is recomputed when the minimap is resized or
  revealed from `display: none`.
- Only a primary-button press drags the viewport rectangle. Its focus ring is drawn inside the
  rectangle so the map's clipping never hides it. A host `aria-describedby` is projected onto the
  map region and follows a description element that mounts later. A `for` written before the
  first update is still resolved. Nodes with a `statusVariant` paint from
  `--lr-flow-status-<variant>-color`.

**Additional API surface:**

- `part="instructions"` — Visually hidden keyboard instructions for the viewport.
- `part="live-region"` — Visually hidden, `aria-hidden` mirror of the latest viewport-change text.
  The initial companion snapshot is silent. Keyboard, map-click, and wheel viewport changes append
  their next rAF-coalesced snapshot to the document's shared light-DOM polite sink; a completed
  viewport drag appends its final position once, while canceled/lost-capture drags remain silent.
  Repeated identical snapshots are still separate additions.

---

## `lr-flow-controls`

The canvas's button cluster: zoom in/out, fit, and interaction lock, so every flow surface ships the
same affordances without hosts rebuilding them. Manipulates only view state, never `nodes`/`edges` —
no editing commands live here. Zoom-in/out disabled state reads the canvas snapshot's effective
finite, sorted bounds, so invalid or reversed raw `minZoom`/`maxZoom` values cannot disable an
otherwise available direction. When a focused zoom button reaches its limit, focus moves to
the opposite zoom button or to Fit if both directions are disabled.

**Properties:**

- `for: string = ''` — id of the target `lr-flow-canvas`; empty resolves to the nearest ancestor
- `label: string = ''` — accessible name of the control group. A host `aria-label` takes precedence.
- `orientation: 'vertical' | 'horizontal' = 'vertical'` (reflected) — button-cluster layout axis
- `withoutLock: boolean = false` (attribute `without-lock`) — omits the lock/unlock toggle button.

- `frame: 'card' | 'plain' = 'card'` (reflected) — container treatment, on the library-wide `frame`
  vocabulary. `'plain'` drops `[part="base"]`'s border, background, padding, corner radius and its
  floating-surface `box-shadow`, for a cluster placed in a host toolbar or panel that already draws
  its own surface. There is deliberately no `compact`: the padding is already the smallest spacing
  step and the only remaining room is the buttons' `--lr-icon-button-size` hit-area floor. The
  canonical type is `LyraFrame`; the former component-local appearance alias is removed.

**Events:** `lr-readonly-change` (`detail: { readonly }`) after the lock button toggles the canvas's
`readonly`; it bubbles through a canvas the cluster is slotted into, so a host that binds
`.readonly` can keep its own state in sync. The zoom/fit buttons call the canvas's own `zoomIn()`/
`zoomOut()`/`fit()`.

**Slots:** default — extra host buttons appended to the cluster, styled by the same group. A slotted
`<button>` is matched by a `::slotted(button)` rule that gives it the built-in controls' treatment:
the shared `--lr-icon-button-size` hit-area floor, the chrome-less transparent box, and the same
hover/press/disabled/focus-visible affordances. Only the slotted element itself is styled — markup
the consumer nests inside it is left alone — so an icon or label child keeps whatever the host
page gives it.

**CSS parts:** `base` (the `role="group"` wrapper; drops its floating-surface chrome under
`frame="plain"`), `zoom-in`, `zoom-out`, `fit`, `lock` (omitted while `without-lock` is set).

**Themeable custom properties:** `--lr-flow-controls-lock-active-color` (default
`var(--lr-color-brand)`, pressed lock-button foreground; a resting `--lr-icon-button-color` never
replaces it, while the hover and pressed color overrides still apply). `--lr-flow-controls-hover-bg` and
`--lr-flow-controls-active-bg` set the hover and pressed fills of enabled toolbar and slotted
buttons. The buttons accept the shared
`--lr-icon-button-bg` (default `transparent`), `--lr-icon-button-border` (default `0`),
`--lr-icon-button-color` (default `var(--lr-color-text)`), and `--lr-icon-button-radius` (default
`var(--lr-radius)`), and the hover and pressed overrides `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`
on the built-in controls; plus shared tokens —
`--lr-icon-button-size` (each button's minimum hit area, unchanged by `frame`), `--lr-shadow-m`,
`--lr-color-surface`, `--lr-color-border-subtle`, `--lr-radius`, `--lr-space-2xs`,
`--lr-focus-ring-width`/`-color`/`-offset`.

**Optional peer deps:** none.

```html
<lr-flow-canvas id="canvas" style="height:480px">
  <lr-flow-controls slot="bottom-start" for="canvas"></lr-flow-controls>
</lr-flow-canvas>
```

**Known gotchas:**

- `for` resolution is identical across all three companions: a non-empty `for` is strict and never
  falls back; only an empty `for` chooses the nearest ancestor. Id changes, target replacement, and
  a canvas that upgrades after the companion are observed in the companion's own document/root.
  Wrong-tag or wrong-capability targets fail closed.
- `frame="plain"` drops the `box-shadow` along with the border and background — unlike most
  `plain` escapes in this library, which only reset the border/background/padding/radius. A lift
  shadow with no surface under it reads as a stray smudge, so the whole floating-surface treatment
  goes together (same as `lr-flow-run-status`'s `plain`).
- Under a narrow allocation the group wraps without overflowing, while each button retains the
  shared hit-area floor.
- A `for` written before the first update is still resolved. Zoom and fit buttons re-check the
  canvas lock when pressed, so a canvas made `readonly` before its next snapshot is never moved. A
  host `aria-describedby` reaches the button group.

---

## `lr-flow-run-status`

Execution-state presentation for a `lr-flow-canvas`: pushes a `FlowRunDecorations` map into the
resolved canvas (the canvas itself renders the node/edge paint) and renders a compact run-summary
strip. Summary/count text and slotted host chrome wrap within narrow allocations. Does not execute,
poll, or time anything — pure pushed state; `durationMs` is host-computed.

**Properties:**

- `for: string = ''` — id of the target `lr-flow-canvas`; empty resolves to the nearest ancestor
- `decorations: FlowRunDecorations = {}` (attribute: false) — a detached, deeply frozen readonly
  record bounded to 10,000 keys plus finite nested depth/entry budgets and pushed onto the resolved
  canvas; invalid statuses and records with unreadable `status`, `progress`, `durationMs` or `detail` fields are omitted independently, retaining valid neighbors, and consumers reassign the record after changes.
  Each `FlowRunDecoration` may also carry `statusVariant` (a host-defined state key, same rules as
  `lr-flow-node`'s `status-variant`) and `statusLabel` (its localized name); an invalid key or a
  blank label is dropped while the entry is kept
- `withoutSummary: boolean = false` (attribute `without-summary`) — omits the "{done} of {total}
  steps complete" strip, keeping only the decoration push. With nothing slotted either, the empty
  `base` drops its card chrome instead of painting an empty bordered strip.
- `label: string = ''` — accessible name for the summary strip
- `frame: 'card'|'plain' = 'card'` (reflected) — container treatment, on the library-wide `frame`
  vocabulary. `'plain'` removes the border, background, shadow, padding and radius, so a summary
  strip dropped straight into a host toolbar that already draws its own frame does not double it.
  `'card'` is the standalone floating-strip presentation. The canonical type is `LyraFrame`; there
  is no component-local appearance alias.

**Events:** none dispatched directly.

**Slots:** default — extra host chrome appended to the strip (e.g. a cancel button or a usage
badge).

**CSS parts:** `base`, `summary` (the "{done} of {total} steps complete" line), `count` (one per
status present, text + tone dot, never color-only; a decoration with a `statusVariant` counts under
its own chip after the built-in ones, named by its first `statusLabel`), `live-region` (a
visually-hidden, `aria-hidden` mirror of the last step-transition announcement).

`live-region` carries no live-region role of its own — it is a styling and inspection surface. The
announcement itself goes to the library's shared **light-DOM** polite region, appended to the
consumer's `<body>` and marked `data-lr-live-region="polite"`, because a live region inside a
shadow root is not reliably announced (JAWS with Firefox ignores one outright). Assert against that
document-level region rather than `::part(live-region)`. Each step is named like the canvas names
it (a non-blank `accessibleLabel`, then a non-blank `data.label`, then the id); more than five
simultaneous step changes are announced as the run summary instead of a list. A disconnected
element announces nothing, so the mirror keeps the last text actually announced.

**Themeable custom properties:** shared `--lr-flow-status-color` and the explicit
`--lr-flow-status-pending-color`, `--lr-flow-status-running-color`,
`--lr-flow-status-success-color`, `--lr-flow-status-error-color`, and
`--lr-flow-status-denied-color` hooks, also consumed by `lr-flow-node` and `lr-flow-minimap`.
Set the palette on a canvas/theme ancestor to keep all three presentations in sync. A
`statusVariant` paints from `--lr-flow-status-<variant>-color` (for example
`--lr-flow-status-skipped-color`) on all three, falling back to its `status` color while unset.
Under forced colors the count dots use `CanvasText`, beside their always-present text.

**Optional peer deps:** none.

```html
<lr-flow-canvas id="canvas" style="height:480px">
  <lr-flow-run-status slot="top-start" for="canvas"></lr-flow-run-status>
</lr-flow-canvas>
<script>
  document.querySelector("lr-flow-run-status").decorations = {
    a: { status: "success", durationMs: 820 },
    b: { status: "running", progress: 40 },
  };
</script>
```

**Known gotchas:**

- Purely a pushed-state conduit: it never starts, stops, or times a run itself — the host recomputes
  `decorations` (including `durationMs`) on whatever cadence its own execution engine ticks at.
- `for` resolution matches `lr-flow-minimap`/`lr-flow-controls`. A `for` written before the first
  update (a pre-upgrade property or a write right after `append()`) is still resolved and watched.
- Done-ness, the edge tone and the node's base paint always follow the built-in `status`; a
  variant only refines the name and color. Steps are announced by their `statusLabel` when they
  have one, and a variant or label change under an unchanged status is announced too. A host
  `aria-describedby` reaches the summary group.

```js
run.decorations = {
  fetch: { status: "success", statusVariant: "skipped", statusLabel: "Skipped" },
  approve: { status: "pending", statusVariant: "waiting", statusLabel: "Waiting for approval" },
};
// CSS: lr-flow-canvas { --lr-flow-status-skipped-color: var(--lr-color-neutral-fill-loud); }
```
- The public identity is `lr-flow-run-status` / `LyraFlowRunStatus`. The former overlay name is
  removed rather than retained as a second runtime tag or public type.

---

## `lr-context-meter`

A segmented bar or ring that shows fixed capacity usage or each category's share of the observed
total. Supply absolute quantities and the component calculates their shares.

**Properties:**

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
(default `var(--lr-space-2xs) var(--lr-space-s)`). `--lr-context-meter-legend-font-size` (default
`var(--lr-font-size-xs)`) and `--lr-context-meter-legend-color` (default `var(--lr-color-text-quiet)`)
style legend text. `--lr-context-meter-legend-swatch-radius` (default `var(--lr-radius-xs)`) rounds
the swatches, and `--lr-context-meter-legend-value-font-weight` (default `inherit`) styles the
absolute counts. `--lr-context-meter-legend-swatch-size` (default `var(--lr-size-0-625rem)`)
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

## `lr-calendar`

Responsive calendar with month, agenda and year views.

Early ISO dates such as `0001`, `0099`, and `0100` retain their authored local year in the month
grid and month navigation. Navigation stays within ISO years `0000` through `9999`; slots outside
that range are blank and unavailable. Month headings, day labels, and agenda dates use the
Gregorian calendar with the active locale's formatting. Valid colored agenda actions preserve their foreground/background pairing
through hover and press, with the existing state tokens remaining overridable.

Event text color: an event's `textColor` wins; otherwise an event with a `color` gets a foreground
derived from its resolved fill in the live theme (`--lr-color-on-brand` or `--lr-color-text` when
either reaches 4.5:1, else white or black, whichever contrasts more; a translucent fill is judged over
`--lr-color-surface`). Theme attribute and color-scheme changes re-derive it automatically; call
`refreshTheme()` after changing tokens another way. Events with neither field keep the month-view
`--lr-calendar-event-bg`/`--lr-calendar-event-color` pairing.

**Properties:**

- `events: CalendarEvent[] = []` (attribute: false) — `{ readonly id?, readonly date, readonly
title, readonly color?, readonly textColor?, readonly data? }`; `date` accepts an ISO `YYYY-MM-DD` string, an ISO
  date-time string (`YYYY-MM-DDTHH:mm[:ss]`, local wall time, or with `Z`/an offset), finite epoch
  milliseconds, or a valid `Date`, then normalizes to the displayed local ISO day. Invalid date/title rows
  are omitted; `lr-event-select.detail.event` remains the original admitted object. `color` is
  sanitized before use as the marker background; `textColor` is sanitized before use as its text
  color. `lr-scheduler` records (with `end`/`allDay`) are accepted unchanged; the calendar shows
  each on its `date` only, so use one event per displayed date. Input retains the first 10,000 events
  while preserving event identity. A localized `limit` part discloses omitted input in all views; provide a smaller date range to include other events. Changed loss notices are
  announced politely after mount. Assign a new array to update; mutating an array and assigning it again does not.
- `value: string = ''` — the selected ISO date
- `viewDate: string` (attribute `view-date`, defaults to the 1st of the current month) — the visible
  month in month and agenda views, and the displayed Gregorian year in year view. An unparseable
  value falls back to the current month. When it is unset, server-rendered markup hydrates on the
  server's month, then switches to the browser's clock.
- `year: number = new Date().getFullYear()` — reads the Gregorian year of `viewDate`, which
  starts in the current local year. Set `year` or the `year` attribute to an integer from 0 to
  9999 to change `viewDate` to January 1 of that year. Blank and invalid assignments are ignored.
- `withoutNavigation: boolean = false` (reflected as `without-navigation`) removes the previous and
  next buttons and centers the title. Set `view-date` from an external navigation control.
  Month-grid keyboard navigation can emit `lr-month-change` to synchronize that control.
- `withoutHeader: boolean = false` (reflected as `without-header`) removes the whole header: the
  navigation buttons and the month or year title. Use it when the application renders its own
  heading and navigation, so the period is not shown twice. The calendar section keeps its
  accessible name and each grid keeps its month name. Focus inside the removed header moves to the
  roving day.
- `view: CalendarView = 'month'`, where `CalendarView = 'month' | 'agenda' | 'year'` (reflected) —
  agenda lists the visible month's events, date-sorted. Year displays all twelve months with a
  responsive layout. Foreign tokens normalize and reflect to `month`.
- `firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto'` (attribute `first-day-of-week`) — which
  weekday the grid starts on. **Breaking in 10.0.0:** the default was a hardcoded `1` (Monday)
  regardless of locale; it now derives from the effective locale through the same
  `resolveFirstDayOfWeek()` contract `<lr-date-picker>`/`<lr-date-input>` already use, so an unset
  `<lr-calendar>` renders Sunday-first under `en-US` and Monday-first under `fr-FR` instead of
  disagreeing with a date picker on the same page. **Also breaking in 10.0.0:** the bare `0`–`6`
  integer form is gone; the value is now one of the shared weekday-name tokens (`'auto'`, then
  `'sun'` through `'sat'`), which pins the week start independent of locale. Pass `'mon'` to keep
  the pre-10.0.0 rendering.
- `showWeekNumbers: boolean = false` (attribute `show-week-numbers`) — adds a leading row-header
  button to each complete week in month view. Week one contains January 4. A Monday start uses ISO
  week numbers, and other starts apply the same four-day rule to the displayed rows. Click or
  activate the `week-number` button with Enter or Space to emit `lr-week-select`. Its detail
  contains the inclusive ISO dates `{ start, end }`. The selected day stays unchanged.
- `accessibleLabel?: string` (attribute `aria-label`) — names the nested calendar section; an explicit
  empty string leaves it unnamed, whether authored as the host attribute or set programmatically;
  unset or whitespace-only, the section keeps the localized purpose name
- `dayContent?: LyraCalendarDayContent` (JS only, default unset) —
  `(date: Date, context: LyraCalendarDayContext) => unknown`, where `context` is
  `{ date (ISO), outside, today, selected, events }` (`events` holds every caller event on that
  day). The result renders in a `day-content` part under each month- or year-view day number; `null`,
  `undefined`, `''` or a throwing renderer renders nothing for that day. The content joins the
  cell's accessible name after the day number and full date. Clicking the
  content selects the day unless the click lands on an interactive descendant or calls
  `preventDefault()`; keep the content non-interactive, since arrow keys move between cells. Agenda
  view has no day cells and ignores it. Mirrors the `dayContent` name of `lr-date-picker`, whose
  renderer replaces the day number instead of adding under it.
- `dayParts?: (date: Date, context: LyraCalendarDayContext) => readonly string[] | null | undefined`
  (JS only, default unset) — adds styling tokens to each valid month- or year-view gridcell's built-in
  `day` part. The callback receives a copy of the local `Date` and the same context as
  `dayContent`. Use `context.date` as the ISO `YYYY-MM-DD` key, including on adjacent-month cells.
  The calendar inspects the first eight array entries. Tokens start with an ASCII letter or
  underscore and contain at most 64 ASCII letters, digits, underscores or hyphens. Invalid and
  duplicate tokens are ignored. Returning nothing, returning an unreadable array, or throwing
  leaves the base part in place. Agenda view does not call the callback. Use application-specific
  names such as `day-rest` to avoid collisions with built-in parts. Pair visual states that convey
  information with a readable label through `dayContent`.
- `monthContent?: LyraCalendarMonthContent` (JS only, default unset) —
  `(month: Date, context: LyraCalendarMonthContext) => unknown`, where `month` is a copy of the
  month's first local day and `context` is `{ date (ISO first day), today, selected, events }`
  (`events` holds every caller event in that month, in input order). Year view renders the result
  in a `month-content` part under each mini-month heading, for example a per-month summary line;
  `null`, `undefined`, `''` or a throwing renderer renders nothing for that month. The block is the
  accessible description (`aria-describedby`) of the month's heading button, so assistive
  technology reads the summary with the month name. Keep it short, textual and non-interactive.
  Month and agenda views do not call it.

In year view, the month headings are buttons that open the corresponding month grid and emit
`lr-month-select` with its first local ISO day as `detail.viewDate`. A changed visible month also
uses the existing `lr-month-change` event. Year navigation emits `lr-year-change` with
`{ year, viewDate }`. Selecting a date still emits `lr-date-select`. Focus stays on one date across
all twelve grids. Left and Right move by one day, mirrored in RTL. Up and Down move by one week.
Home and End move to the first and last day of the current month. Page Up and Page Down move by
one month, clamping to the last day when needed. Date movement stops at the year boundaries.
Each month heading is independently reachable with Tab. Adjacent-month positions are blank so
every date appears exactly once. Year view summarizes events with a localized count and leaves
individual event buttons to the month or agenda view.

Use the `legend` slot for a shared key below the mini-months. Year-specific CSS parts are
`year`, `year-month`, `month-select`, `month-content`, `year-blank`, `year-event-count`, and `legend`. The mini-months
share the usual `grid`, `week`, `weekday`, `day`, `date` and `day-content` parts.

**Methods:** `refreshTheme()` re-derives colored events' text colors from the live theme.

At most 4 events render as `event` buttons inside a single month-view day cell, and at most 500
events render as `agenda-event` buttons in agenda view; either ceiling past that count renders a
localized `event-limit`/`agenda-limit` "+N more" notice rather than mounting an unbounded number of
buttons.

For a large event archive, let the host query the displayed month and replace `events` with a
bounded result. Listen for `lr-month-change.detail.viewDate` from the previous/next buttons and
out-of-grid keyboard moves. Assigning `viewDate` programmatically does not emit that event, so the
host must also call its loader for a programmatic jump. The host owns request cancellation and
obsolete-result checks: abort superseded month/page fetches and ignore results whose date window
or request generation is no longer current.

Keep each assigned window within the 10,000-event input bound and treat the four-per-day or
500-entry agenda as previews when the selected period is dense. Show an explicit host total and
preview count for server-omitted events; native calendar overflow counts only admitted events.
For complete dense-event traversal, compose a configured `lr-table` with
`paginationMode = 'server'`, `pageSize`, `totalItems`, controlled one-based `page`, and the current
page's `rows`. Set `totalItems` to the full event count for the selected month or date. Handle
`lr-page-change.detail.page` by querying that page, then assigning `page` and `rows`; use stable
`rowKey` identities across pages.
`lr-row-activate.detail.row` identifies an event reached through the table, while
`lr-event-select.detail.event` identifies a calendar preview action. Complete traversal comes
from the paged table; the calendar remains a bounded month/day preview.

**Keyboard:** the month grid has six rows of seven dates (including adjacent-month days)
with one roving day tab stop — the first of `focusedDate`, `value` and today inside the rendered
grid, else the first day of the displayed month.
Arrows move by 1 day (Left/Right swapped under RTL) or 7, PageUp/PageDown by one month (clamping
the day), Home/End to the month's first/last day; stepping past the rendered grid rolls
`viewDate` to the target's month and emits `lr-month-change`. Enter/Space select.

**Events:** `lr-date-select` (`detail: { date }`), `lr-event-select` (`detail: { event }`),
`lr-week-select` (`detail: { start, end }`, from an enabled week-number button),
`lr-month-change` (`detail: { viewDate }`, from the prev/next buttons and out-of-grid arrow moves),
`lr-month-select` (the selected month's first local day in `detail.viewDate`), and
`lr-year-change` (`detail: { year, viewDate }` when navigating years). A month-view event's
`click` bubbles to host and ancestor listeners; it emits `lr-event-select` and does not select the
day. Changing `view` or `viewDate` while a day holds focus moves focus to the new view's tab stop.

For example, set `calendar.dayParts = (_date, { date }) => restDates.has(date) ? ['day-rest'] : []`.
Use a visible shape or border style to distinguish the state when system colors are active:

```css
lr-calendar::part(day-rest) {
  border-inline-end-style: dashed;
}
@media (forced-colors: active) {
  lr-calendar::part(day-rest) {
    border-inline-end-color: CanvasText;
  }
}
```

**Slots:** `legend` displays a shared key below the year grids.

**CSS parts:** `header` and `navigation` are aliases on the header wrapper; `nav` is shared by both
month-navigation buttons; `previous-button` and `next-button` identify each direct button;
`nav-glyph` is the chevron (`scaleX(-1)`-mirrored under RTL); `title`, `weekdays`, `weekday`,
`grid`, `week` (`display: contents`), `week-number` (the optional row-header button), `day`, `date`, `day-content` (`dayContent` output under the
day number), `event` (a month-view marker), `event-limit`
(localized "+N more" notice shown in a day cell whose events exceed the 4-event per-cell render
ceiling), `agenda`, `agenda-event`, `agenda-limit` (localized "+N more" notice shown in agenda
view when the visible month's events exceed the 500-event render ceiling), `limit` (input-admission
notice), and `empty` (the agenda
view's localized "no events" message). Year view exposes `year`, `year-month`, `month-select`,
`month-content`, `year-blank`, `year-event-count` and `legend`.

**Themeable custom properties:** `--lr-calendar-event-bg` (default `var(--lr-color-brand)`) and
`--lr-calendar-event-color` (default `var(--lr-color-on-brand)`) paint month-view events without a
`color` (and without a `textColor`, for the text). `--lr-calendar-event-hover-tint` overlays a month-view event fill on hover.
`--lr-calendar-day-min-block-size` (default `var(--lr-size-6rem)`)
and `--lr-calendar-day-min-block-size-narrow` (default `var(--lr-size-4rem)`, applied at container inline-size
≤ 28rem); `--lr-calendar-day-selected-bg` (default `var(--lr-color-brand-quiet)`) for a selected
day's background; `--lr-calendar-day-outside-color` (default `var(--lr-color-text-quiet)`) and
`--lr-calendar-day-outside-bg` (default `var(--lr-color-surface)`) for adjacent-month days; and
`--lr-calendar-day-today-outline-color` (default `var(--lr-color-brand)`) for today's outline.
`--lr-calendar-nav-hover-bg`, `--lr-calendar-nav-active-bg`, `--lr-calendar-day-hover-bg`,
`--lr-calendar-day-active-bg`, `--lr-calendar-agenda-event-hover-bg`, and
`--lr-calendar-agenda-event-active-bg` independently theme navigation, day, and agenda-event
hover/pressed states through inheritable inline fallbacks.
These state hooks use inline fallbacks at their paint rules, so an application theme can set them
on an ancestor. They keep persistent selection, outside-month chrome, and today's outline
independent from shared tokens that also drive unrelated component states.

Month-view `[part='event']` markers are real keyboard-focusable buttons inside a non-interactive
`role="gridcell"` day container; Enter/Space activates the same `lr-event-select` path as a pointer.
Each day cell is named from its content rather than an `aria-label`: the visible day number, a
visually hidden full date, then any `dayContent`, event titles and "+N more" notice (for example
"1 Thursday, October 1, 2026 Standup Review"), so the visible text stays in the accessible name
(WCAG 2.5.3) and speech-input users can target a day by what it shows.
Their target stays at least 24×24 CSS px even in the narrow month layout. Agenda view likewise
renders each event as a `<button part="agenda-event">`.

## `lr-timeline` and `lr-timeline-item`

Read-only chronological sequence by default. `lr-timeline` is a `role="list"` flex container; each
`lr-timeline-item` is a light-DOM child that sets `role="listitem"` on itself and renders its own
marker plus the trailing rail segment reaching toward the next item's marker. The last item's rail is
suppressed purely in CSS (`::slotted([role='listitem']:last-child)`) — no JS coordination anywhere.
Items have no keyboard navigation or selection model: a passive record display, by design (an
item's `title`/`description` routinely hold focusable content, so wrapping the row in `role="button"`
would trip `nested-interactive`). The opt-in clustered time scale adds only native count-marker
buttons; it does not make the individual rows interactive.

**`wa-timeline` / `wa-timeline-item` parity.** `lr-timeline` accepts Web Awesome's
`orientation="auto"` (see the properties below; an unrecognized value keeps `vertical`). It accepts
`marker-placement: 'start' | 'end' | 'alternate' = 'start'` (`alternate` swaps
sides on every other item around a central rail and falls back to `start` under 30em; sides follow the
inline direction, so RTL mirrors), `marker-alignment: 'start' | 'center' = 'start'` (`center` centers the
marker on the item's height with the rail running above and below it), and `label` (accessible name; a
host `aria-label` wins, then `label`, then the localized default). `[part='base']` also carries the
`timeline` part. `lr-timeline-item` adds the `opposite` slot and part (a fixed share beside the rail,
`--lr-timeline-opposite-size`, default `30%`; above the marker when horizontal; the far column when
alternating), `with-opposite`, the `icon` slot (alias of `marker-icon`) and `with-icon` (server-render
hints that also force the column or icon marker), and the `connector` and `timeline-item` part aliases of
`rail` and `base`. Custom properties: `--lr-timeline-icon-marker-size` (default `2em`),
`--lr-timeline-connector-color` / `--lr-timeline-connector-width` (aliases that win over the
`--lr-timeline-rail-*` pair) and `--lr-timeline-connector-gap` (default `0.35em`).
Defaults match Web Awesome: marker `1em`, icon marker `2em`, connector gap `0.35em`. `lr-timeline` sets `:state(stacked)` while its
items run as a column (`vertical`, or `auto` while too narrow for a row).
Migration: `wa-timeline`'s `--gap`, `--marker-size`, `--icon-marker-size`, `--connector-color`,
`--connector-width` and `--connector-gap` become the `--lr-timeline-*` names above.

A non-neutral `variant` adds a localized, visually hidden state to the item title. In forced colours, the marker and rail use system colours.

Every assigned item remains mounted; the timeline does not window large collections. Flow mode
leaves untouched items' positioning styles alone. Time mode reuses item geometry between targeted
resize notifications; allocation, timestamp placement, structural and orientation changes can
remeasure the complete mounted list.

Horizontal time layouts using `collision="overlap"` or `collision="stack"` allocate their block size
from the actual item content and lane offsets. The height follows content growth, shrinkage, and
changes in lane count. `--lr-timeline-time-extent` still controls only the main-axis distance, and
horizontal scrolling retains clipping on the cross axis. Cluster mode keeps its existing sizing
behavior. Vertical time layouts keep the `--lr-timeline-time-extent` axis and reserve room after it
for the latest item, which sits at the axis end, so it never overlaps the content that follows.

**`lr-timeline` properties:** `orientation: 'vertical' | 'horizontal' | 'auto' = 'vertical'` (type
`LyraTimelineOrientation`) — note the opposite default from `lr-stepper`; `horizontal` makes
`[part='base']` a horizontally scrollable row. `auto` measures the timeline's own inline size with a
`ResizeObserver` and runs it as a row while every item gets about 10em (in the timeline's computed
font size), as a column otherwise, so a 320px phone or a narrow pane stacks with no breakpoint to
author; it renders as a column until measured (server-rendered markup included). A client-rendered
first update measures the same untransformed content-box inline size the observer reports, so an
ancestor `transform: scale()` or host padding and borders never flip the axis after first paint. Read-only
`effectiveOrientation: 'vertical' | 'horizontal'` reports the axis in effect, and while `auto` the
host carries a matching `data-effective-orientation` attribute. RTL mirrors the row like
`horizontal`.
`accessibleLabel: string | null = null` (attribute `aria-label`) overrides the localized `"Timeline"`
name — omitting it reads back `null` and falls back to `label`, then that default, while an
explicitly empty `aria-label` attribute stays empty; a whitespace-only `aria-label` or `label` is
ignored rather than becoming the list's name
(the `role="list"` element is in the shadow root and never inherits a host attribute).
`label: string = ''` (attribute `label`) is the accessible name used when no host `aria-label` is
set. Read-only
`itemCount: number` is the live count of default-slot `<lr-timeline-item>` assignments (including
flattened forwarding slots); unrelated slotted elements and text nodes are ignored.
`scale: 'flow' | 'time' = 'flow'` (attribute `scale`, type `LyraTimelineScale`) chooses how items
are distributed along the main axis. `'flow'` is the default even sequence, where `timestamp` is
rendered as text but carries no positional meaning. `'time'` positions each item at its true
proportion of the range, so a gap of weeks and a gap of decades stop looking identical. `'time'`
needs a definite extent to distribute along — `--lr-timeline-time-extent` (default
`var(--lr-size-20rem)`), applied as `block-size` when vertical and `inline-size` when horizontal —
because items are absolutely positioned and a percentage against an auto-sized track resolves to
zero. `collision: 'overlap' | 'stack' | 'cluster' = 'overlap'` (attribute `collision`, type
`LyraTimelineCollision`) chooses what `scale="time"` does with items landing on nearly the same
position: `'overlap'` leaves them stacked on one another, `'stack'` steps each colliding item one
lane along the **cross** axis (indent per lane: `--lr-timeline-collision-offset`, default
`var(--lr-space-l)`), and `'cluster'` replaces every group of at least two colliding items with one
count marker. The group's first member in author order becomes its representative and renders the
button in that item's existing list/Tab position; the remaining members are hidden, so visual,
semantic, and keyboard order do not diverge merely because clustering is enabled. Stack mode and
the cluster floor treat items within 1.5% of the axis as colliding.
Cluster mode widens that floor to the rendered count action's footprint on the currently allocated
axis, then reclusters when the allocation or rendered action size changes, so interactive marker
hit areas do not overlap.
Cluster windows are bounded from their first sorted position rather than transitively chaining every
dense neighbour, so a large history becomes a useful sequence of markers rather than one axis-wide
cluster. An isolated item remains an ordinary timeline item. Activating a count marker is a
notification only; it never expands or selects items internally.
`ordered: boolean = false` (reflected) presents the items as an ordered sequence of steps:
`[part='base']` becomes a native `<ol>` (with an explicit `role="list"`, which WebKit otherwise
drops from an unstyled list), and each item's marker shows its step number as real, readable text
in `[part='marker-number']` — formatted for the item's effective locale and exposed to assistive
technology — instead of the decorative dot, so titles need not repeat "Step 1". The marker becomes
a ring (`--lr-timeline-marker-color` border, transparent fill, `--lr-timeline-marker-number-color`
text, default size `var(--lr-size-1-5rem)` that widens for a long number) and replaces the
`marker-icon` slot. Numbering follows document order, renumbers when items are added, removed or
reordered, clears a removed item's number, and works with every orientation and scale.
`start: number = 1` sets the first step number, like a native `<ol start>`; a non-finite value
numbers from 1 and fractions truncate. Ignored unless `ordered`.

```html
<lr-timeline ordered aria-label="Permit application">
  <lr-timeline-item>Submit the form<span slot="timestamp">by 3 March</span></lr-timeline-item>
  <lr-timeline-item>Pay the fee<span slot="description">Within ten working days.</span></lr-timeline-item>
  <lr-timeline-item>Collect the permit</lr-timeline-item>
</lr-timeline>
```

**Before upgrade:** with `@aceshooting/lyra-ui/reservations.css` (or the adoptable
`reservationStyles`) loaded, a server-rendered vertical flow timeline already has its upgraded
layout before any script runs: each item reserves the marker column, paints its marker and trailing
rail from the timeline's own tokens (the one place that stylesheet paints color), floats a slotted
`timestamp` to the inline end of the title line and places a slotted `description` beneath it. An
`ordered` timeline numbers its markers with a CSS counter from 1; for another `start`, also set
`style="counter-reset: lr-timeline-step N"` where N is `start - 1`. Write the title text first, then
the slotted elements. The step numbers become real text, and the list semantics apply, once the
definitions load, including items a wrapper component forwards into its timeline through a slot.
Horizontal and `scale="time"` timelines are not reserved.
`rangeStart` / `rangeEnd` (`Date | string | number`, attribute: false) pin the axis instead of
deriving it from the earliest/latest item; a reversed or non-finite pair falls back to the derived
range. Only a `Date`, a string or a number is read as an instant; other objects (whose conversion
hooks never run) and a throwing `timestamp` getter count as unparseable, and finite numbers spanning
the whole number range still produce finite positions. An item with no parseable `timestamp`
(including one supplied only through the `timestamp`
slot, which carries no machine-readable instant) keeps document order and is spread evenly, so a
partially-timestamped list degrades rather than stacking at the origin. Reassigning an item's
`timestamp` reclusters without requiring a slot mutation. Positions are written to
each child as a private `--_lr-timeline-item-offset` custom property and removed again on a switch
back to `'flow'` or on disconnect. When an item moves to another timeline, only the timeline that
currently presents it clears its number, position, visibility marker or count action. Cluster mode adds and removes a private visibility marker on non-representative
members and temporarily changes only the representative item's shadow presentation; switching
mode, shrinking the data, or disconnecting restores every ordinary row. If regrouping would remove
the focused row content or count action (including focus inside the shadow root of a slotted
control such as `<lr-button>`), focus moves to the replacement cluster action, the first
surviving item action, or the timeline list as a programmatic fallback.

**`lr-timeline-item` properties:** `timestamp?: Date | string | number` (attribute: false — `Date`
isn't attribute-serializable; invalid input normalizes to unset and renders no timestamp UI),
`sync: boolean = false` (forwarded to the internal `<lr-relative-time>`; no effect when the
`timestamp` slot is filled), `variant: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' =
'neutral'` (marker tone), `active: boolean = false` (reflected — a static marker ring plus an
optional pulse disabled under `prefers-reduced-motion: reduce`, with explicit `aria-current="true"`
or `"false"` on the host).

**Events:** `lr-timeline` emits `lr-cluster-activate` when a `collision="cluster"` marker is
activated by pointer, Enter, or Space. Its non-cancelable, bubbling, composed
`detail: LyraTimelineClusterActivateDetail` is `{ items: readonly LyraTimelineItem[] }`: a fresh
frozen snapshot of the cluster members in document order, preserving each element's identity.
`LyraTimelineClusterActivateDetail {
  items: readonly LyraTimelineItem[];
}`
Use it to open a consumer-owned popover, dialog, or detail view. `lr-timeline-item` emits no events.
Read the reactive `itemCount` property after changing assigned items; the internal slot's
non-composed `slotchange` event is not a host-level public signal.

**Slots:** `lr-timeline`'s default slot holds the items, in display order. On an item the **default
slot is the title** (there is no `title` slot), plus `marker-icon` (marker glyph override; an empty
slot falls back to a color-coded dot), `icon` (alias of `marker-icon`; both render, in that order),
`opposite` (content on the far side of the rail, usually a date; hidden while empty unless
`with-opposite` is set), `timestamp` (wins outright over the
`timestamp` property whenever it has assigned content), and `description` (its part is hidden
entirely when empty).

**CSS parts:** timeline `base` — the `role="list"` flex container (no separate `list` part; an
`<ol>` while `ordered`). Item:
`cluster` — the native count button rendered while that item represents a cluster, with a 40px
minimum action surface; `cluster-count` — its painted count pill; `base`, `opposite` (wrapper
around the `opposite` slot, sized by `--lr-timeline-opposite-size`, default `30%`), `track`
(marker + rail spine, always the opposite axis from `base`), `marker`
(`aria-hidden="true"`, decorative — except inside an `ordered` timeline, where it is the exposed
ring around the number), `marker-number` (the step number text, only inside an `ordered`
timeline), `rail` (the connecting segment; `visibility: hidden` rather than
removed on the last item, so marker alignment stays consistent), `content`, `header` (flex row
wrapping `title` and `timestamp`; wraps at narrow widths rather than truncating), `title`,
`timestamp` (hidden when there's nothing to show), `description`.

Further CSS parts: `connector`: Alias of `rail`. `timeline-item`: Alias of `base`.

**Themeable custom properties:** `--lr-timeline-gap` (default `var(--lr-space-l)`) — declared on
`lr-timeline` but consumed inside each item via inheritance across the slot boundary; it is both the
inter-item spacing and the length each rail bridges. `--lr-timeline-cluster-size` (default
`var(--lr-size-2rem)`) sizes the painted count pill, `--lr-timeline-cluster-bg` (default
`var(--lr-color-brand)`) sets its background, and `--lr-timeline-cluster-color` (default
`var(--lr-color-on-brand)`) sets its foreground. `--lr-scroll-fade-size` (default `2rem`) controls
each horizontal-overflow edge fade; forced-colors mode removes the masks while retaining native
scrolling. On the item: `--lr-timeline-marker-size`
(default `1em`, both dimensions so the dot stays circular),
`--lr-timeline-ordered-marker-size` (falls back to `--lr-timeline-marker-size`, then
`var(--lr-size-1-5rem)`),
`--lr-timeline-title-font-weight` (default `var(--lr-font-weight-semibold)`, the item title),
`--lr-timeline-rail-width` (default `var(--lr-border-width-medium)`), `--lr-timeline-rail-color`
(default `var(--lr-color-border-subtle)`), `--lr-timeline-marker-color` (default
`var(--lr-color-text-quiet)` for neutral markers), `--lr-timeline-marker-neutral-color`,
`--lr-timeline-marker-brand-color`, `--lr-timeline-marker-success-color`,
`--lr-timeline-marker-warning-color`, and `--lr-timeline-marker-danger-color` (variant colors
used when `--lr-timeline-marker-color` is unset),
`--lr-timeline-marker-number-color` (default `var(--lr-color-text)`, the step number inside an
`ordered` timeline's marker ring), and
`--lr-timeline-active-ring-color`
(defaults to the effective marker color). Item hooks inherit from theme
ancestors; setting one directly on an item wins over both the inherited value and variant default.

Timeline orientation/rail coordination now uses private implementation-prefixed cross-shadow
properties. The only supported spacing input remains `--lr-timeline-gap`; stop overriding the five
former `--lr-timeline-item-*` plumbing names.

More properties: `markerAlignment` (attribute `marker-alignment`, default `'start'`): Where the
marker sits along its item while the timeline runs as a column. `'start'` (the default) pins it to
the item's first line; `'center'` centers it on the item's full height and runs the rail through it
as one line, which suits cards. Ignored while the timeline runs as a row. `markerPlacement`
(attribute `marker-placement`, default `'start'`): Which side of its content each item's marker sits
on while the timeline runs as a column. `'start'` (the default) puts the marker before the content,
`'end'` after it, and `'alternate'` switches sides on every other item so the rail runs down the
middle, with an item's `opposite` content on the far side. Sides follow the inline direction, so
they mirror under RTL. An alternating timeline narrower than 30em lays every item out like `start`.
Ignored while the timeline runs as a row.

More properties: `withIcon` (attribute `with-icon`, default `false`): Server-render hint: set it
when `icon`/`marker-icon` content is slotted so the marker renders as an icon marker before the
element hydrates. Also forces the icon marker presentation. `withOpposite` (attribute
`with-opposite`, default `false`): Server-render hint: set it when `opposite` content is slotted so
the opposite column renders before the element hydrates. Also keeps the column even when the slot is
empty.

## `lr-file-tree`

A file-explorer preset over `<lr-tree>` + `<lr-file-icon>`: path-keyed nodes with
git-status/diff-count badges, lazy directory loading, and select/open events.

`size` (`2xs`, `xs`, `s`, `m`, `l`, `xl`, and the `small`, `medium`, `large` aliases) sets row density on the composed `<lr-tree>` in array mode. The file tree handles the inner tree's `lr-bulk-toggle` internally.

**Provider hierarchy:** `treeSource: FileTreeSource | undefined` (attribute: false)
uses `LyraHierarchySource<FileTreeNode, LyraHierarchyQuery>` from
`@aceshooting/lyra-ui/data-sources.js`. A defined source takes precedence over `nodes`, preserving
its identity; invalid defined input shows a localized source error. Setting `undefined` restores
the current legacy `nodes` input. Reassign even the same source, or call a keyless
`requestUpdate()`, after revision/provider-state changes. Locale, reconnect and adoption refresh
the source; unrelated named display updates do not.

The provider projects the complete visible preorder using the same `project` actions, fixed empty
query and required direct key lookup described for `lr-tree` above. `total` includes collapsed
nodes and `rows.count` counts all visible logical rows. Those counts can describe a million-node
host hierarchy while at most 301 rows mount and at most 401 rows are retained (four 100-row pages
and one focused row). Each range read requests at most 100 rows, with at most two physically
pending reads. No full path/ancestor index or nested subtree copy is built. The provider owns
storage, global uniqueness, selection/expansion snapshots and cancellation; source replacement
and obsolete replies cannot commit old rows or focus.

Global row keys must exactly equal `value.path`: nonblank strings of at most 65,536 UTF-16 units,
preserved verbatim without filesystem resolution. Paths are identities, not permission to read or
open a file; the host authorizes any resulting operation. Displayed `name`/`mimeType` use at most
65,536 aggregate text units per row; oversized or accessor-backed fields fail visibly. Source
events contain only bounded frozen displayed metadata, with no `children`. The provider's
`childCount` identifies branches even when `kind` is omitted; branches never emit file-open.
Nested `value.children` is ignored. Logical depth, sibling positions, bounded keyboard navigation,
localized loading/empty/error states and retry follow the source tree contract above. The legacy
snapshot limits below remain separate from this route; `maxNodes` does not raise its source window.

**Controlled source selection:** an accepted user selection updates `selectedPath` and emits
`lr-file-select`. Activating an already-selected leaf file also emits `lr-file-open`, provided the
same source/projection is still current after the selection listener returns. The provider owns
the authoritative selected flags. External `selectedPath` changes submit an item selection after
the initial projection, without synthetic user events or moving focus; clearing it deselects the
previously controlled key. The default `null` does not request a global clear. A current valid path
is reconciled again after source replacement, rebind or refresh. Invalid empty/blank/oversized
controlled paths are not forwarded. This adapter has no source search/copy controls.

Source rows display the file name, diff summary and Git status when supplied. The accessible name
includes those same details; a blank `name` displays the path, and each status letter is an image
named by its localized status.

With `treeSource` undefined, the following snapshot and lazy-directory route applies.

An unreadable optional field rejects only that file record; it cannot reserve the path against a
later valid occurrence. Valid siblings retain their source order within the existing depth and
inspected-position budgets.

**Properties:** `nodes: readonly FileTreeNode[] = []` (attribute: false; clone-owned/frozen,
cycle-safe snapshot omitting empty/blank paths and retaining the first successfully admitted occurrence of each path, bounded to
the first 10,000 inspected source positions across 64 descendant levels; reassign after changes;
rebinding the same array is a no-op). `maxNodes: number = 1000` (attribute `max-nodes`) sets the
composed tree's row budget, normalized to `1..10000`; unset or non-finite values restore 1,000.
The source budget remains 10,000 inspected positions. The composed `<lr-tree>` holds at most
`maxNodes` rows: when the
whole listing is larger, each collapsed directory is projected as a single lazy row whose children
load from the snapshot when it expands, so every top-level entry stays reachable;
`selectedPath: string | null = null` (attribute `selected-path`), and `label?: string` — an
accessible-name override for the internal `<lr-tree>`, where omission reads back `undefined` and falls
back to the localized default while an explicitly empty string renders as an empty label.
`additions`/`deletions` are normalized once to finite nonnegative integers before localized visible
and accessible diff summaries. A host `aria-label` wins by presence when naming the internal tree,
including an explicit empty string; removing it restores `label` or the localized fallback.
Derived rows are reused until their data, locale or limit changes; selecting a different path
updates only the affected ancestor paths. An explicit `requestUpdate()` refreshes derived content.

**Read-only getters:** `dataTruncated: boolean` — `true` when normalization omitted a malformed,
duplicate, cyclic, over-depth or over-budget entry, or when the directories currently expanded hold
more rows than the composed tree's configured row budget. Entries `setChildren()` omits count too,
and earlier omissions stay reported until `nodes` is reassigned.
When source normalization reaches its 10,000-node cap, the host shows a localized `limit` part;
the composed tree shows its own notice when its configured valid-node cap is reached.

**Lazy directories:** a directory with `hasChildren: true` and no `children` uses `<lr-tree>`'s own
lazy lifecycle: expanding it shows the row's busy spinner (`aria-busy`), emits `lr-load-children`
once per expansion attempt, and expands when `setChildren()` (or a reassigned `nodes`) supplies its
children; an empty result ends the busy state without expanding. No placeholder row is rendered.

**Methods:** `setChildren(path, children)` supplies a lazily-loaded directory's children.
`revealPath(path)` expands every ancestor directory and scrolls the target row into view, resolving
`true` once found in legacy mode. In source mode it delegates to
`revealSourceKey(key: string): Promise<boolean>`, which requests a provider reveal and focuses its
current visible row; missing/invalid/obsolete requests resolve `false`. The provider must return a
valid `focusIndex` for successful reveal. `expandAll()` and `collapseAll()` forward to the underlying
`<lr-tree>` only in legacy mode and are no-ops in source mode; `collapseAll()` also collapses
directories beyond the row budget and supersedes a pending `expandAll()`; replacing `nodes` or
`treeSource`, disconnecting, or moving to another document also abandons it. `setChildren()` updates the legacy
`nodes` input; it does not mutate the provider. Malformed or over-budget `children` set
`dataTruncated`. Source branch toggles use `project(toggle)` rather
than `lr-load-children`.

**Events:** `lr-file-select` (frozen readonly `detail: { filePath, node }`, a row was activated),
`lr-file-open` (frozen readonly `detail: { filePath, node }`, Enter/click on an already-selected file
row), and `lr-load-children` (frozen readonly `detail: { filePath }`, a lazy unloaded directory
expanded, legacy mode only). Source select/open keep the same `{ filePath, node }` shape, with
`node` limited to the displayed record rather than a complete subtree. The composed tree's own
`lr-expand`, `lr-collapse`, `lr-after-*`, `lr-lazy-*` and
`lr-selection-change` events stay inside the component.

**CSS parts:** `base` — the root wrapper; `limit` — localized notice when the source listing
exceeds its 10,000-item snapshot.
Source mode retains `base` and adds `tree` on the semantic root, plus `source-list`, `source-row`,
`source-toggle` (branch and retry buttons), `source-label`, `source-status`, and `source-error`.
The root owns the accessible name/busy state, and each flat source row owns logical treeitem ARIA.

## `lr-env-list`

A masked key/value list for environment variables and secrets, with per-row reveal and copy.
Masking is presentational, not a security boundary: the real value sits in a DOM property
regardless of mask state. Names, revealed values, and localized action text wrap within narrow
allocations; the name track uses at most 40% of the available inline size.

**Properties:** `entries: readonly EnvEntry[] = []` (attribute: false; clone-owned/frozen snapshots
of at most the first 10,000 source entries; malformed records, blank names, and later duplicate
names are skipped first-wins before render, reveal state, copy actions, and events; the first 500
render as rows and the localized `[part="limit"]` note counts every entry not shown; reassign after
changes), `withoutReveal: boolean = false` (attribute `without-reveal`, reflected; omits every
secret entry's reveal toggle and re-masks any revealed entry), `withoutCopyButton: boolean = false`
(attribute `without-copy-button`, reflected; omits every entry's copy button), and
`label?: string`. An omitted label uses localized `envListLabel`; an explicit empty string remains
empty. A host `aria-label` wins by attribute presence, including when empty.

An entry's `secret` defaults to `true` and is honored only as a boolean: a missing or non-boolean value (`null`, `0`, `''`, `NaN`) keeps the entry masked; only `secret: false` shows the value. Reveal and copy act only on a current entry of a connected list: a reveal is ignored while `withoutReveal` is set or once the row stops being secret, and a copy is ignored, or abandoned before the clipboard write starts, while `withoutCopyButton` is set or once that name/value pair is gone; turning `withoutCopyButton` on clears copy feedback. A reentrant `entries` write made while an assignment is being read wins over the outer one.

Names and values are bidi-isolated (`dir="auto"`). A whitespace-only `label` falls back to the localized default. Entries or `withoutReveal` changes that re-mask a revealed row emit `lr-reveal-change` with `revealed: false` for it. After a copy the button shows the localized copied or failed text for a moment (`data-copy-state`). The text buttons keep the minimum 24px target.

**Events:** `lr-reveal-change` (frozen readonly `detail: { envName, revealed }`); `lr-copy` (frozen
readonly `detail: { ok: true, text }`, emitted only after clipboard fulfillment, with `text` equal
to the real unmasked value); `lr-copy-error` (frozen readonly
`detail: { ok: false, text, reason, error }`); and `lr-error` (compatibility failure notification
without raw platform error text). Failure is announced through the localized `copyFailed` string
in the owning document's shared polite live region; copy intent is never announced as success.

**CSS parts:** `base` (the `<dl>` root), `name` (the `<dt>` text), `value-cell` (the `<dd>` wrapping
an entry's value text and buttons), `value` (carries `data-masked`), `reveal-button`,
`copy-button`, and `limit` (a localized note shown when more entries exist than the first 500
rendered rows, counting both retained entries past that render cap and input beyond the
10,000-entry ceiling).

**Themeable custom properties:** `--lr-env-list-button-hover-bg` (default `var(--lr-color-brand-quiet)`)
and `--lr-env-list-button-active-bg` (reveal/copy button hover and pressed fills; when set they also
apply to a revealed entry's reveal button),
`--lr-env-list-reveal-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-env-list-reveal-active-border-color` (default
`var(--lr-color-brand)`) — the background and border color of a revealed entry's reveal button. The background is also the
base its hover/press mixes from. The button is named by its action ("Reveal {name}" / "Hide {name}")
and carries no `aria-pressed`, so its name never contradicts a pressed state.
Both are inline `var()` fallbacks at their point of use rather than `:host` declarations, so either
can be set on the element _or any ancestor_. They exist because Shadow Parts forbids an attribute
selector after `::part()`, so restyling the revealed state otherwise required overriding the
library-wide brand tokens.

## `lr-description-list`

A semantic `dl` for label/value facts in a detail panel. Use property-only
`items: readonly LyraDescriptionListItem[] = []` with
`LyraDescriptionListItem { readonly label: string; readonly value: string | number; readonly align?: 'start' | 'end'; readonly icon?: string; readonly swatch?: string; readonly hint?: string }`. Number
values use the effective locale (negative zero renders as `0`), align at the logical end by default and use tabular figures.
Use `align: 'end'` for strings that already contain formatted numbers or amounts.
Items are read from own data fields when assigned (reassign a new array to change them; an item
whose fields are getters is skipped), and at most the first 10,000 render. An `items` write made
while an assignment is being read wins over the outer one.
An item `icon` (an `<lr-icon>` name, from the optional `icon-library` attribute, property `iconLibrary`) or `swatch` (any CSS
color; an invalid one, or one that could load a resource such as `url()` or `image-set()`, is
ignored) adds a decorative `aria-hidden` lead before the label, which
follows the writing direction; `swatch` wins when both are set. In slotted markup, put your own
`<lr-icon aria-hidden="true">` or colored element inside the `dt`.
An item `hint` is supplementary text for the value, for example the exact figure behind a rounded
one. It becomes the value's native `title` and its accessible description (a hidden element the
`dd` references with `aria-describedby`), so it is not hover-only. It is caller data and is not
localized; a blank or non-string hint is ignored, and an item without one renders unchanged.

`columns: LyraDescriptionListColumns = 'auto'` (reflected) switches from two columns to
stacked pairs below a 20rem inline allocation. Set `columns="1"` to stack pairs at any width
or `columns="2"` to keep terms and descriptions side by side. `size: LyraSize = 'm'`
(reflected) adjusts the row spacing.

**Slots:** Supply alternating native `dt` and `dd` elements in the default slot to replace
the generated items. For a slotted `dd`, use `data-align="end"` to align at the logical
end and use tabular figures.

**CSS parts:** `base` (the `dl`), `label` (generated terms), `value` (generated descriptions), `lead` (the generated icon or swatch) and `swatch` (the color chip).

**Themeable custom properties:** `--lr-description-list-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-description-list-label-font-weight` (default
`var(--lr-font-weight-medium)`), `--lr-description-list-value-color`, `--lr-description-list-value-font-weight` and
`--lr-description-list-value-font-family` (each default `inherit`, for generated and slotted
descriptions), `--lr-description-list-font-size` (default
`var(--lr-font-size-sm)`), `--lr-description-list-lead-gap` (default `var(--lr-space-xs)`),
`--lr-description-list-swatch-size` (default `0.75em`), `--lr-description-list-column-gap` (default
`var(--lr-space-m)`) and `--lr-description-list-row-gap` (defaults to the density tier's spacing).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-description-list.js';
</script>
<lr-description-list>
  <dt>Status</dt>
  <dd>Available</dd>
  <dt>Capacity</dt>
  <dd data-align="end">120</dd>
</lr-description-list>
```

## `lr-document-library`

Controlled searchable and filterable document inventory with versions, tags, owners, freshness,
sorting, and bulk selection. It composes the table's bounded 100-row default, so a large document
collection stays reachable through pagination without mounting an unbounded grid. The default
entry registers the tag facet's `<lr-combobox>` the first time a document carries a tag;
`updateComplete` waits for that registration.

With both `dataSource` and `cursorSource` unset, the tag facet displays the first 500 locale-sorted distinct tags. A localized `[part="limit"]`
note reports the omitted count. Search and a controlled `tagFilter` continue to match all admitted
document tags, including tags outside the facet window. Matching rows, sorting, and folded search
fields are reused when their inputs are unchanged; loading and selection updates reuse the current
row projection. A custom `filter` that depends on mutable closure state can be refreshed with a
keyless `requestUpdate()`. Publish document edits with a new outer array as described below.

Own `tags: undefined` is treated like omitted tags; malformed tag arrays and entries remain invalid.
Removing `search-term` clears search filtering without rewriting its `null` property readback; an
explicitly empty query also clears filtering and a later query applies normally.

**9.0 migration:** `lr-filter-change.detail.text` is now `searchTerm`, backed by the public
`searchTerm`/`search-term` axis. Replace `sortDirection: 'ascending'|'descending'` with
`sortDir: 'asc'|'desc'`; document sorting now uses the same cancelable `lr-sort-request` followed
by accepted `lr-sort` transaction and `{ phase, sortKey, sortDir }` vocabulary as `lr-table`.

**Properties:** clone-owned frozen `documents: readonly LibraryDocument[] = []` (at most the first
10,000 source positions by default and 10,000 tags per document are retained; document records, nested tags,
and dates are snapshotted on assignment; malformed records (including missing/non-string names or
non-string tag entries), blank ids, and later duplicate ids are omitted first-wins before filters,
counts, selection, rows, and events; reads return one stable detached snapshot per assignment, so
`Date` mutators cannot reach retained state; reassign a new array after changes; re-assigning the same
array, as a re-rendering parent does, is no change), `filter`, `label`, `loading`,
clone-owned frozen `selectedDocumentIds: readonly string[] = []` (at most 10,000 unique ids; reassign after
changes), public controlled `searchTerm: string = ''`
(`search-term`), `sortKey: LibraryDocumentSortKey = 'name'` (`sort-key`), canonical
`sortDir: 'asc'|'desc' = 'asc'` (`sort-dir`), and clone-owned frozen
`tagFilter: readonly string[] = []` (at most 10,000 unique tags; reassign after changes).
`selectedDocumentIds` and `tagFilter` read an assigned array through its own data entries only
(accessor entries, holes and iterators are skipped, never invoked), and a write made while an
assignment is being read wins over the outer one. The search field, the selection checkboxes and
the tag picker stay in sync with these properties when a listener reverts or rejects an edit; the
search field's `lr-change-request` stays inside the library, so an ancestor cannot veto it.
`size?: LyraSize` (reflected) — opt-in density tier forwarded to BOTH composed toolbar controls, the
search `lr-input` and the tag-filter `lr-combobox`, on the library's one six-step ladder
(`2xs`/`xs`/`s`/`m`/`l`/`xl`, or `small`/`medium`/`large`). Forwarding is the only way to reach them:
each resolves its tier inside its own shadow root, so no custom property on this component would get
there. The two always stay on the same tier as each other, so the toolbar row never goes ragged.
With no `size` both keep their own `m` default; an unsupported value normalizes to the omitted state
and removes the attribute.
`error: boolean = false` (reflected) — reports a failed document-list load. Forwarded to the nested
`lr-table`, whose own built-in failed-load state (with retry button) replaces the document rows
while it's set; `error` beats the empty state, matching `lr-table`'s own precedence.
`errorHeading?: string` (`error-heading`) — failed-load heading override, forwarded to the nested
table. Omitted localizes the table's own `tableLoadFailed` default.
`errorDescription: string = ''` (`error-description`) — failed-load supporting copy, forwarded to
the nested table.

The provider query type is `DocumentLibrarySourceQuery { readonly searchTerm: string;
readonly tagFilter: readonly string[]; readonly sortKey: LibraryDocumentSortKey;
readonly sortDir: 'asc' | 'desc';
readonly filter: ((document: LibraryDocument, query: string) => boolean) | undefined }`.
The component's `filter` property uses this same callback contract.

Set `maxDocuments` (`max-documents`, default 10,000, range 0–100,000) to bound the local inventory. Read `documentsTruncated` for the count of omitted source positions, including invalid or duplicate records. A `limit` note displays that count. Changing the cap re-admits the assigned collection.
The default local filter ignores case and accents. Local sorts treat a missing owner or version as empty text, a missing or invalid date as the Unix epoch, and missing freshness as the rank after stale. Ties retain input order. Provider row tags use the active locale's list formatting.

**Full-source paging:** Set property-only `dataSource: DocumentLibrarySource | undefined`
(default `undefined`) to browse a host-owned logical collection. `DocumentLibrarySource` is
`LyraPageSource<LibraryDocument, DocumentLibrarySourceQuery>`; both types are exported by the
component entry and package root. The query contains `searchTerm`, readonly `tagFilter`,
`sortKey`, `sortDir`, and the current `filter` callback. The provider applies AND-tag filtering
and ordering to the complete collection. A custom `filter` replaces the default text predicate;
they are not applied cumulatively. The query forwards `searchTerm` verbatim (null becomes empty).
The provider supplies the callback's trimmed, request-locale-folded text argument and owns any
remote translation of that callback. It must not filter only the returned page. Source-mode
`tagFilter` accepts at most 500 keys; its legacy 10,000-key allowance applies only without a source.

`sourcePage: number = 0` (`source-page`) is zero-based; `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the exact
accepted query total, or `null` before a current authoritative result. The nested table converts
to its one-based page convention, shows unknown-total/loading/error states, and delegates sorting
to the source. Query or page-size changes reset to source page zero. An out-of-range page receives
one corrective last-page request. No complete array, row index or full-source search corpus is
built by the component.

The provider implements the shared `query`, global `lookup` and `locate` contract from
`@aceshooting/lyra-ui/data-sources.js`. Each accepted page must include `tags`, even when its
catalogue is empty: bounded `{ values, total, unavailableSelected }` facets describe the global
catalogue and supplied labels. Missing rows on the current page never prove a filter is absent;
only `unavailableSelected` removes a controlled tag. Facet values are bounded to 500 and source
rows to 500 tags and 65,536 display-text UTF-16 units each. Source-row tags render as complete text
lists rather than one chip per tag. Malformed or oversized replies show a localized error.

Bulk selection still contains up to 10,000 global IDs. The provider resolves them in sequential
batches of at most 500; only authoritative global lookup absence removes an ID. The header
checkbox selects or clears the loaded page while preserving off-page selections. Selection
changes wait for lookup to complete; failures expose `selection-status` and `selection-retry`.
User `lr-selection-change` carries the complete accepted ID list, and programmatic assignments
remain silent. Page/query changes and page retry reuse the independent selected-record cache.
`lr-filter-change.matchCount` reports the accepted global query total.

A defined `dataSource` takes display precedence over `documents`; it never overwrites that legacy
getter. Invalid defined sources fail visibly. Setting `dataSource = undefined` restores the
current legacy documents and their existing limits when `cursorSource` is also unset. The source remains host-owned by identity;
after changing its contents or revision, reassign it (including the same object) or call unnamed
`requestUpdate()`. Replacement, explicit refresh, locale change, disconnect and adoption revoke
obsolete work. Named presentation updates reuse accepted data. Both source and legacy routes
forward instance `strings` to the composed table.

**Unknown-total cursor batches:** property-only `cursorSource: DocumentLibraryCursorSource | undefined`
(default `undefined`) accepts
`LyraCursorSource<LibraryDocument, DocumentLibrarySourceQuery>`. This is a separate route from
counted `dataSource`: setting both fails visibly without invoking either provider or falling back
to `documents`. With both unset, the legacy array route keeps its existing behavior.
`DocumentLibraryCursorSource = LyraCursorSource<LibraryDocument, DocumentLibrarySourceQuery>` and
`DocumentLibraryQueryChangeDetail { readonly searchTerm: string;
readonly tags: readonly string[]; }` are exported by the component class entry. The generic cursor types
come from `@aceshooting/lyra-ui/data-sources.js`; see the [provider guide](shared/events-and-types.md#large-collection-sources).

The provider supplies a nonempty identity `scope`, a `revision`, and
`query({ scope, revision, locale, signal, query, cursor, limit })`, returning
`{ rows: [{ key, value }], nextCursor }`. Each key must exactly equal its document's nonblank ID.
There is no required total, numeric order, lookup or locate. `cursor: null` starts the query;
`nextCursor: null` is the only end marker. Nonempty tokens are opaque: preserve them unchanged,
without parsing, displaying or persisting them. An empty or short batch can still have a next
token. The provider applies the complete search, AND tag filtering, optional custom filter and
sort **before** paging, with the same query/callback semantics as the counted route. It must
reject a query it cannot implement instead of silently ignoring it or filtering only loaded rows.

The nested table renders only the current batch. `sourcePageSize` supplies the request limit
(default 100, normalized to 1–500); `sourcePage` is inactive, and assigning it does not refetch.
`sourceTotal` remains `null`, including at the end. No match count, facet catalogue or total is
inferred from visited batches. The built-in tag picker and omitted-facet count are absent;
document tags still render, and a host may bind `tagFilter` from an external control. Partial
batches never prune that filter. Clearing `cursorSource` prunes the selection and tag filter
against the local documents again and clears a rejected cursor selection or tag filter, and
reassigning a previously accepted array recovers from a rejected one. The cursor navigation region
shows the focus ring when it receives keyboard focus.

Readonly frozen `cursorNavigation: LyraCursorNavigationState` contains `status` (`'idle' |
'loading' | 'ready' | 'error'`), `canGoBack`, `canGoForward`, `atEnd`, and `historyTruncated` only:
no rows, tokens, absolute positions or counts. End is reported only for a ready terminal result,
never for a failure. `nextCursorPage(): Promise<boolean>`, `previousCursorPage(): Promise<boolean>`
and `restartCursorSource(): Promise<boolean>` resolve `true` only for their own accepted commits;
unavailable, externally blocked, failed or superseded actions resolve `false`.

Previous refetches a visited request cursor, retaining at most 32 visited cursors including the
current one. It discards the old forward branch; Next follows that newly accepted continuation.
Earlier history can be evicted, which sets `historyTruncated`; Start over discards history and
requests `null`. No previous batch rows or prefetch queue are retained. Retry repeats the exact
failed cursor request; Start over is the explicit way to discard an expired token. Known cycles
within retained history are rejected; global cycle detection across evicted history is not
promised. Empty continuation batches stay navigable without automatic fetch/skip loops.

Cursor selection is bounded **unverified selected-ID intent**, not proof of global membership.
Selecting the page preserves off-page IDs; hosts validate membership before mutations. IDs
survive query, revision, refresh, reconnect and same-scope provider replacement. A different
scope clears the old selection immediately, including after temporary source removal. Reusing
a scope asserts compatible document identity. When restoring selection for a new namespace,
assign the new source first, then the IDs:

```ts
import '@aceshooting/lyra-ui/components/lr-document-library.js';
import type { DocumentLibraryCursorSource } from '@aceshooting/lyra-ui/components/data/document-library/document-library.class.js';

declare const source: DocumentLibraryCursorSource; // Host-owned query implementation.
declare const restoredIds: readonly string[];
const library = document.querySelector('lr-document-library')!;
library.cursorSource = source;
library.selectedDocumentIds = restoredIds;
```

Cursor `tagFilter` and selected-ID assignments inspect at most 10,000 raw entries, deduplicate
stably, then admit at most 500 unique tags or 10,000 unique selected IDs. Each nonblank ID is at
most 65,536 UTF-16 units; owned unique text is at most 2,000,000 units per input. Query search is
at most 65,536 units and shares the query text allowance with tag IDs. Malformed, sparse or
oversized inputs fail atomically rather than truncating. Scope, nonnull token and string revision
are nonempty and at most 8,192 units each. Replies contain at most the requested number of rows;
duplicate/invalid keys or documents reject the whole batch. Documents retain the provider-row
500-tag/65,536-display-unit limit, and combined keys plus display text are bounded to 2,000,000
units per batch. None of these cursor admission rules changes the legacy array/counting limits.

Source reassignment (including the same object), keyless `requestUpdate()`, query/locale/limit
changes, explicit restart or reconnect starts at `null` and revokes old results. Named visual
updates reuse accepted data; observe revision changes by reassigning or explicitly refreshing.
Navigation/selection closures from an obsolete batch cannot act on a new same-ID row. A callback
must settle promptly on `signal` abort: ignoring cancellation holds the physical page permit, so
newer requests wait instead of overlapping it. The host owns callback cost and backend work.

**Events:**

- `lr-filter-change` — array/counted routes only; non-cancelable, with fresh frozen readonly
  `{ searchTerm, tags, matchCount }` and the exact admitted/global match count.
- `lr-query-change` — cursor route only; non-cancelable, with fresh frozen readonly
  `{ searchTerm, tags }` after a user search edit. It is an immediate input notification, not a
  result/total notification; programmatic assignments are silent and no `matchCount` is fabricated.
- `lr-sort-request` — cancelable; proposes frozen readonly `{ phase: 'request', sortKey, sortDir }`.
- `lr-sort` — non-cancelable; an accepted sort commits the same fields with `phase: 'commit'`.
- `lr-selection-change` — non-cancelable; fresh frozen readonly `{ documentIds, selectedRowKeys }`, with both keys referencing the same array.
- `lr-open` — non-cancelable; frozen readonly `{ documentId }`.
- `lr-retry-request` — cancelable, `detail: null`; the nested table's built-in retry button was
  activated while a host or provider load error is shown. The library contains the child's request, then
  emits its own canonical request. Preventing it leaves both library and table errors set; otherwise
  the default clears the host error and retries the current provider page when a source is set.

**Slots:** `error` — replaces the nested table's built-in failed-load state, including its retry
button, while a host or provider load error is shown.

**CSS parts:** `base`, `toolbar`, `search`, `tag-filter`, `selection-bar`, `selection-count`,
`clear-selection`, `table`, `row`, `cell`, `header-cell`, `document-name`, `error-row`, `error-cell`,
`error` (the nested table's built-in `lr-empty` host), `error-base`, `error-icon`, `error-heading`,
`error-description`, `error-actions`, `retry-button`, `limit` (a note counting what was left out:
the local documents omitted past `maxDocuments`, or the distinct tags omitted from the facet; each
renders as its own note), `selection-status` (counted-source selection loading/error), `selection-retry`,
`cursor-navigation` (the named navigation region), `cursor-previous`, `cursor-next`,
`cursor-restart`, and `cursor-status` (end/history-boundary text; each message is its own child
element).

`selection-bar` is visible ordinary content, not a shadow live region. `selectedDocumentIds`
assignments stay silent; each selection change the user makes (row or select-all checkbox, "Clear
selection") appends the localized selected count to the document's shared light-DOM polite sink.
Internal search, tag-filter, and checkbox native `input`/`change` plus prefixed `lr-input`/
`lr-change` aliases, the checkboxes' `lr-checkbox-toggle-request` proposals, the tag combobox's
lifecycle/filter/clear/invalid events, table pagination and priority-column visibility events, and
the table's click-anywhere selection event stop at the component's translation boundary. The table is still in multiple-selection semantics so
`selectedDocumentIds` reaches row `aria-selected`; document selection itself remains checkbox-owned, while
row activation opens the document. Listen for the document-library events above; one interaction
emits one documented host contract without also leaking a composed child event.

## `lr-graph-query-builder`

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Use `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color` to theme field labels.

Form-associated editor for a typed graph relationship/path query, including entity anchors,
relationship and node-type filters, hop limits, validation, and saved queries.

`headingLevel` (attribute `heading-level`, default `3`) sets the level of the saved-queries heading; `none` renders plain text.

When the DOM cannot provide `activeElement`, the builder skips focus restoration while chip removal
and saved-query updates continue normally. Each edit updates the query once and emits
`input`/`lr-input` and `change`/`lr-change` on commits, with the complete
`{ value: GraphQuery }` snapshot on the prefixed events. Native value events, prefixed value
aliases and listbox show/hide lifecycle events from every child control are contained; events from
slotted content pass through. Programmatic query assignments remain silent.

The normalized `value` present at the first update is the form reset default. Later property writes
and user edits change only the live query; `form.reset()` restores that initial model, clears
interaction/touched state and the save-name draft, resets the nested fields' own user-invalid
state, and retains a caller-set custom validity message like a native control. Validation messages
follow later `locale`, `.strings` and catalog changes. Controlled fields always show the builder's
model, even when a listener reverts `value` or a save name is cut to 256 characters.
While disabled (directly or through a fieldset, including the moment before `formDisabledCallback()`
runs) the builder reports `aria-invalid="false"`, `errors` is empty, its fields show no inline
error, blurs are not interaction, and edits including the save-name draft are ignored. Committing either hop select reveals an invalid hop range on
`max-hops`.

Removing a focused relationship/node filter chip moves focus to the adjacent chip, or to that
filter's add picker when no chips remain. `savedQueries` is controlled: when the host removes the
saved query whose Load or delete action holds focus (for example after an accepted
`lr-query-delete`), focus follows the same action of the adjacent saved query, or the stable
save-name input when the list becomes empty. Updates that did not remove the focused control never
move external focus. A saved query with a blank `name` is labelled by its `id`.

**Properties and getters:** clone-owned frozen `value: GraphQuery`; `customError` (`custom-error`),
`label`, `labels`, `name`, `disabled`, `effectiveDisabled`; clone-owned frozen
`nodeTypeOptions: readonly GraphQueryTypeOption[]`, `relationshipTypeOptions: readonly
GraphQueryTypeOption[]`, and `savedQueries: readonly GraphQuerySavedItem[]`; `hopLimit`, frozen
`errors`, `form`, `validity`, `validationMessage`, and `willValidate`. Type-option values and saved
query ids are nonblank unique first-wins identities; only own data properties are read (no accessors,
proxy `get` traps or species constructors), whitespace-only type entries are dropped, malformed/hostile records are skipped, nested queries
are normalized snapshots, collections are capped at 500 options / 200 saved queries, and strings
at 256 characters. `value.relationshipTypes` and `value.nodeTypes` are each capped at 500 entries.
Create and reassign a new value, options array, or saved-query array after changes; mutating a
previous caller-owned object cannot change the builder's assigned snapshots.

**Methods and form callbacks:** `getForm()`, `focus(options?)`, `blur()`, `click()`,
`checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, `formDisabledCallback(disabled)`,
`formResetCallback()`, and `formStateRestoreCallback(state, mode?)`.

`setCustomValidity(message)` (new in 8.0.0) is the standard channel for a server-side rejection
("no graph is loaded for that tenant") that neither of the control's own constraints can express. A
non-empty `message` raises `customError` and becomes `validationMessage`, so the builder fails
`checkValidity()`, blocks submission and matches `:state(invalid)`; `''` clears it. The builder
matches `:state(disabled)` while disabled, also by a fieldset. Clearing
restores the control's own computed validity rather than forcing it valid — a query with no
`startId` stays `valueMissing` — and the custom error survives both intrinsic recomputation (every
field edit) and `form.reset()`, exactly like a native control, where only another
`setCustomValidity('')` clears it. The message is caller-supplied and is used verbatim, never
localized, and it is whole-control state exposed as `errors.base`; intrinsic errors remain keyed
by their field csspart. The start-ID `lr-input` is natively required, matching
the aggregate `valueMissing` constraint. `focus(options?)` and `click()` target the first rendered
field (start/end/hop-limit/direction/save-name, in that order), `blur()` releases whichever nested
owner contains deep focus, and all entry actions are inert while directly or fieldset disabled.

The group is named by a host `aria-label` when present. Otherwise an authored `label` property or
slot names it through `aria-labelledby` on the visible label element; without one, the group carries
the localized default as a plain `aria-label`, so an associated external `<label for>` names it
instead of being shadowed by the fallback.

**Events:** all query/model details are readonly frozen snapshots. `lr-validity-change` publishes
effective native validity, including custom errors and own/fieldset validation barring.
`lr-invalid` is a cancelable bubbling/composed alias; vetoing it suppresses the native invalid
default. Run, save, load, and delete share one two-phase contract: cancelable
`lr-query-run-request`, `lr-query-save-request`, `lr-query-load-request`, and
`lr-query-delete-request` requests precede any local effect; non-cancelable `lr-query-run`,
`lr-query-save`, `lr-query-load`, and `lr-query-delete` notifications follow only when accepted.
The matching request/accepted pair reuses one frozen payload: `{ query }` for run,
`{ name, query }` for save, `{ queryId, query }` for load, and `{ queryId }` for delete.
Run validates before its request. Save veto preserves the draft name. Load requests frozen
`{ queryId, query }` before changing `value`, so veto preserves the current query; its accepted event
fires after the new value is applied. Delete remains controlled, so the host removes the accepted
id from `savedQueries`. The full set is native `input`/`change`, `lr-input`/`lr-change`, `lr-validity-change`, `lr-invalid`, and the
eight phased action events (four requests and four accepted notifications).

Migration note: veto save in `lr-query-save-request`, not `lr-query-save`; the existing
`lr-query-*` action events are accepted, non-cancelable notifications. **Slots:** `actions`,
`label`, `hint`, `error`. **CSS
parts:** `base`, `form-control-label` (`label` remains as a compatibility alias on the same node),
`hint`, `error` (the three form-control chrome parts every
form-associated control in this library exposes — see `lr-select`), `path-fields`, `start-input`,
`end-input`, `relationship-picker`, `relationship-chips`, `node-type-picker`, `node-type-chips`,
`direction`, `filter-group`, `min-hops`, `max-hops`, `footer`, `run-button`, `save-button`,
`save-row`, `save-name-input`, `saved-queries`, `saved-queries-label`, `saved-list`, `saved-item`,
`saved-load-button`, `saved-delete-button`, `saved-empty`.

**Themeable custom properties:** the Run button exposes `--lr-graph-query-builder-run-bg`,
`--lr-graph-query-builder-run-border-color`, and `--lr-graph-query-builder-run-color` for its
resting longhands plus `--lr-graph-query-builder-run-hover-bg` and
`--lr-graph-query-builder-run-active-bg`; the Save button exposes
`--lr-graph-query-builder-save-bg`, `--lr-graph-query-builder-save-border-color`,
`--lr-graph-query-builder-save-color`, `--lr-graph-query-builder-save-hover-bg`, and
`--lr-graph-query-builder-save-active-bg`. Saved-query actions use
`--lr-graph-query-builder-saved-load-color`, `--lr-graph-query-builder-saved-load-active-bg`,
`--lr-graph-query-builder-saved-delete-color`,
`--lr-graph-query-builder-saved-delete-hover-color`,
`--lr-graph-query-builder-saved-delete-active-color`, and
`--lr-graph-query-builder-saved-delete-active-bg`. The saved-query delete button also accepts the
shared `--lr-icon-button-bg` (default `transparent`), `--lr-icon-button-border` (default `0`),
`--lr-icon-button-color` (default
`var(--lr-graph-query-builder-saved-delete-color, var(--lr-color-text-quiet))`), and
`--lr-icon-button-radius` (default `var(--lr-radius-xs)`), and the hover and pressed overrides
`--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`. Unset hooks preserve the current shared
surface/text/brand/danger colors and hover/active mixes. They are inline `var()` fallbacks at the
longhand that consumes them, so an override on a parent themes every descendant builder without
being shadowed by a declaration on the component host. An unset
`--lr-graph-query-builder-save-active-bg` mixes the pressed Save fill from the Save hover fill.

**Additional API surface:**

- `errorText` — Caller-supplied outer error text. Field-level validation remains on the affected controls. Type: `string`.
- `hint` — Supporting text rendered below the outer label. Type: `string`.
- `error-text` attribute — Caller-supplied outer error text. Field-level validation remains on the affected controls.
- `hint` attribute — Supporting text rendered below the outer label.

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-condition-builder`

Set `fixedCombinator` (attribute `fixed-combinator`) to `"and"` or `"or"` to omit the combinator control and apply that combinator to every value. Set `maxConditions` (attribute `max-conditions`) to a nonnegative row limit up to 200. Controlled writes keep the leading conditions, and Add becomes disabled when the limit is reached. While the limit is reached a quiet `limit` note (`role="note"`) shows the localized row count; reaching it after mount is announced politely once, and activating Add for the last allowed row moves focus into the new row. Removing a row makes room for another. Changing either attribute forgets the remembered `value` source, so reassigning the same record afterwards is normalized again under the new limit or combinator. With both attributes omitted the combinator is editable and the standard 200-row bound applies.

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Composable flat condition builder for tabular or dashboard data: condition rows combined with an
AND/OR combinator, distinct by name and model from `lr-graph-query-builder`.

`components/data/condition-builder/condition-builder-register.js` registers the controls used by
ordinary string, number, boolean and single-value enum rows. Import `lr-date-input.js` for date
fields and `lr-combobox.js` for multi-value enum operators when using that entry. The default
entry loads text, number, date, and multi-value enum editors for the first row that uses them.
Import an editor's tag-shaped entry to use that editor independently.

Each edit updates the builder once and emits one `lr-input` carrying the complete
`{ value: ConditionBuilderValue }` snapshot. Child native `input`/`change`, prefixed value aliases
and listbox show/hide lifecycle events from every row control and the combinator stay inside the
builder; events from slotted consumer content pass through. The owned pickers' `lr-change-request`,
`lr-create`, `lr-retry-request`, `lr-source-error`, `lr-chip-change` and `lr-overflow-toggle` stay
inside as well. Programmatic `value` assignments remain silent. Each row control's accessible name
carries its row number (`Field, condition 2`), adding or removing a condition is announced politely,
and a row's validation issue is shown as the error text of the control that owns it. Row controls
wrap below about 8rem each instead of shrinking further. Both builders use the same bounded, own-data option normalization, retaining each
builder's public option type and first-value-wins behavior.

**9.0 migration:** `lr-query-builder` / `LyraQueryBuilder` / `QueryBuilder*` were renamed without
aliases to `lr-condition-builder` / `LyraConditionBuilder` / `ConditionBuilder*`. Update the tag,
granular import path, class/type imports, selectors, and framework bindings together.

**Properties:** clone-owned readonly `fields`, clone-owned readonly `value`, `disabled`,
`fixedCombinator` and `maxConditions` (both described above).
Structured inputs are bounded (200 fields and conditions, 500 options per field, 256 characters
per string), malformed records and blank field names/option values/condition ids are skipped,
duplicates use the first valid record, and unknown closed-vocabulary values normalize to their
documented fallback. A retained, known operator and its value payload are not rewritten merely
because they disagree with the current field metadata. That preservation also applies when fields
arrive after `value` or their operator/type definition later changes.
Returned arrays and records are frozen snapshots, so mutate-and-reuse does not bypass Lit's
assignment boundary. Create and reassign a new `fields` array or `value` record after changes.
Arrays are read through their own data entries up to the bound: accessor entries, holes, an
overridden `slice`/`Symbol.species` and proxy traps cannot run caller code past the bound or widen
it, and an array whose length cannot be read is treated as absent. A `fields` or `value` write made while an assignment
is being read wins over the outer one. Every row control keeps its displayed value in sync with the
model, including after a listener reverts an edit synchronously. When a programmatic change removes
or disables the focused control (a row removed, a lowered `maxConditions`, a unary operator that
unmounts the value editor), keyboard focus moves to the same row's operator or field control, else
the last row's field control, else the enabled Add button.

`validationIssues` is a live frozen list of `{ conditionId, code }` rows, where `code` is
`field-unavailable`, `operator-not-allowed`, `operator-arity`, or `value-type`.
`invalidConditionIds` projects their ids in model order, `checkValidity()` tests the current model,
and `reportValidity()` additionally focuses the first affected field/operator/value control. The
root group renders explicit `aria-invalid="true"|"false"`; within a row, the control that owns the
issue carries the invalid state and its error text (an `operator-arity` issue on a row with no
value control shows on the operator control), since a `listitem` row cannot. A non-finite
controlled number is therefore preserved and reported as `value-type`, with its number control left
blank rather than showing `NaN` or `Infinity`; numeric text entered through
the UI still becomes unset when parsing overflows. Check validity before sending restored data to a
backend, particularly because JSON serializes non-finite numbers as `null`.

`ConditionBuilderField.min`/`max` accept finite numbers for `type: 'number'` and bounded strings for
`type: 'date'`; `step` accepts a positive finite number for numeric fields. These constraints are
forwarded to the composed `lr-number-input`/`lr-date-input`. They are omitted for other field types, and
leaving all three unset preserves the previous unconstrained controls.

**Methods:** `addCondition()` appends a condition using the first available field and emits a frozen
`lr-add-condition`; it is a no-op while disabled, when there are no fields, or once `maxConditions`
(at most 200) rows exist. `checkValidity()` and
`reportValidity()` validate without changing `value`.
`removeCondition(id)` removes the matching condition and emits `lr-remove-condition`
(`detail: { conditionId }`); it is a
no-op while disabled or when the id is absent.

Use `lr-input` for edits shared by both builders. The condition builder emits it for each edit.
The form-associated graph query builder also emits `lr-change` for a committed query.

**Events:** `lr-input`, `lr-add-condition`, `lr-remove-condition`; all details and nested model
snapshots are readonly and frozen. **CSS parts:** `base`, `conditions`,
`condition`, `field-select`, `operator-select`, `value`, `combinator`, `add-button`,
`remove-button`, `limit`, `empty`.

`conditions` is a semantic list and every `condition` is a list item, so repeated Field/Operator/
Value labels retain a row relationship in the accessibility tree. The localized, indexed remove
name continues to identify each row's destructive action.

At allocations of 320px or less, each condition stacks its composed field/operator/value controls
into one column. Long field labels and localized operator text remain contained and ellipsize inside
the nested `lr-select` triggers in both LTR and RTL; they do not widen the host or document.

## Consumer integration notes

- **Data grid:** variable-height rows use `[part="body"]` as the only vertical and horizontal scroll
  viewport; header and footer mirror its logical inline position. Resize `aria-valuenow` stays in
  CSS pixels while `aria-valuetext` is localized with the effective locale. Row/group measurement is
  cached by stable identity: after width, columns, locale, or display structure changes, a pending
  `scrollToIndex()` target realigns after measurement unless a user scroll supersedes the correction.
  `--lr-data-grid-control-hover-bg`, `--lr-data-grid-control-active-bg`,
  `--lr-data-grid-page-size-active-bg`, `--lr-data-grid-row-active-bg`,
  `--lr-data-grid-sortable-header-hover-bg`, and
  `--lr-data-grid-sortable-header-active-bg` theme those independent state surfaces.
- **Table:** resize-handle numeric ARIA ranges remain CSS pixels, with localized current-pixel
  `aria-valuetext`. Adjacent row-expand controls inherit table typography and use a `1em` glyph.
- **Flow canvas:** only direct child cards participate. A matching `node-id` receives the managed
  `node-{id}` slot. When the canvas stops managing a card, it restores that card's original `slot`
  only if it has not changed in the meantime; a later author-set `slot` is left intact. Unmatched
  direct cards do not render because there is no catch-all slot. The first completed connected
  layout is silent even if truncated; it still shows the limit and emits `lr-layout-change`, while
  only a later false-to-true truncation transition announces.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-data-calendar-calendar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/calendar/calendar.class.js`.
  `CalendarEvent {
    readonly id?: string;
    readonly date: string | number | Date;
    readonly title: string;
    readonly color?: string;
    readonly textColor?: string;
    readonly data?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/calendar/calendar.class.js`.
  `LyraCalendarDayContext {
    readonly date: string;
    readonly outside: boolean;
    readonly today: boolean;
    readonly selected: boolean;
    readonly events: readonly CalendarEvent[];
  }`
  Import: `@aceshooting/lyra-ui/components/lr-calendar.js`.
  `LyraCalendarMonthContext {
    readonly date: string;
    readonly today: boolean;
    readonly selected: boolean;
    readonly events: readonly CalendarEvent[];
  }`

- **`components-data-condition-builder-condition-builder-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderCondition {
    readonly id: string;
    readonly field: string;
    readonly operator: ConditionBuilderOperator | '';
    readonly value?: string | number | boolean | readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderField {
    readonly name: string;
    readonly label?: string;
    readonly type: ConditionBuilderFieldType;
    readonly options?: readonly ConditionBuilderFieldOption[];
    readonly operators?: readonly ConditionBuilderOperator[];
    readonly placeholder?: string;
    readonly min?: number | string;
    readonly max?: number | string;
    readonly step?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderFieldOption {
    readonly value: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderValidationIssue {
    readonly conditionId: string;
    readonly code: ConditionBuilderValidationIssueCode;
  }`
  Import: `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`.
  `ConditionBuilderValue {
    readonly combinator: ConditionBuilderCombinator;
    readonly conditions: readonly ConditionBuilderCondition[];
  }`

- **`components-data-context-meter-context-meter-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`.
  `ContextMeterSegment {
    label: string;
    value: number;
    tone?: ContextMeterTone;
    color?: string;
    disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/context-meter/context-meter.class.js`.
  `LyraContextMeterSegmentActivateDetail {
    readonly index: number;
    readonly label: string;
    readonly value: number;
  }`

- **`components-data-data-grid-data-grid-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellAddress {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellChange<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly row: Row;
    readonly previousValue: unknown;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellContextMenuDetail<Row = Record<string, unknown>> extends DataGridCellDetail<Row> {
    readonly originalEvent: MouseEvent | KeyboardEvent;
    // Inherited from DataGridCellDetail<Row>.
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly column: DataGridColumn<Row>;
    readonly value: unknown;
    readonly row: Row;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellDetail<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly column: DataGridColumn<Row>;
    readonly value: unknown;
    readonly row: Row;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditDetail<Row = Record<string, unknown>> {
    readonly source: DataGridEditSource;
    readonly changes: readonly DataGridCommittedCellChange<Row>[];
    readonly data: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditInvalidDetail {
    readonly source: DataGridEditSource;
    readonly rejected: readonly DataGridRejectedCellValue[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellEditRequestDetail<Row = Record<string, unknown>> {
    readonly source: DataGridEditSource;
    readonly changes: readonly DataGridCellChange<Row>[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCellRange {
    readonly anchor: DataGridCellAddress;
    readonly focus: DataGridCellAddress;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumn<Row = Record<string, unknown>> {
    readonly id?: string;
    readonly field?: string;
    readonly label?: string;
    readonly align?: 'left' | 'center' | 'right' | 'start' | 'end';
    readonly width?: number;
    readonly minWidth?: number;
    readonly maxWidth?: number;
    readonly flex?: number;
    readonly formatter?: (value: unknown, row: Row) => string | TemplateResult | Node | unknown;
    readonly cellTitle?: (row: Row) => string | undefined;
    readonly value?: (row: Row) => unknown;
    readonly sortable?: boolean;
    readonly sortFn?: DataGridSortAlgorithm;
    readonly comparator?: (left: unknown, right: unknown, leftRow: Row, rightRow: Row) => number;
    readonly sortDescFirst?: boolean;
    readonly sortUndefined?: 'first' | 'last' | 1 | -1;
    readonly searchable?: boolean;
    readonly filterable?: boolean;
    readonly filterType?: DataGridFilterType;
    readonly filterFn?: (value: unknown, filter: unknown, row: Row) => boolean;
    readonly hidden?: boolean;
    readonly hideable?: boolean;
    readonly resizable?: boolean;
    readonly movable?: boolean;
    readonly pinnable?: boolean;
    readonly pinned?: DataGridPinSide;
    readonly footer?: string | ((rows: readonly Row[]) => unknown);
    readonly aggregation?: DataGridAggregation<Row>;
    readonly aggregatedFormatter?: (value: unknown, rows: readonly Row[]) => string | TemplateResult | Node | unknown;
    readonly editable?: boolean | ((row: Row) => boolean);
    readonly editor?: DataGridEditorType;
    readonly editorOptions?: readonly DataGridEditorOption[];
    readonly parseValue?: (text: string, row: Row) => unknown;
    readonly valueSetter?: (row: Row, value: unknown) => Row;
    readonly validate?: (value: unknown, row: Row) => boolean | string | null | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnMoveDetail {
    readonly columnOrder: readonly string[];
    readonly columnId: string;
    readonly finished: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnPinDetail {
    readonly columnId: string;
    readonly side: DataGridPinSide;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnResizeDetail {
    readonly columnId: string;
    readonly columnKey: string;
    readonly width: number;
    readonly finished: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnState {
    readonly order?: readonly string[];
    readonly widths?: Readonly<Record<string, number>>;
    readonly visibility?: Readonly<Record<string, boolean>>;
    readonly pinning?: Readonly<Record<string, DataGridPinSide>>;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridColumnVisibilityDetail {
    readonly columnId: string;
    readonly visible: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCommittedCellChange<Row = Record<string, unknown>> extends DataGridCellChange<Row> {
    readonly nextRow: Row;
    // Inherited from DataGridCellChange<Row>.
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly row: Row;
    readonly previousValue: unknown;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCopyOptions {
    readonly columnIds?: readonly string[];
    readonly includeHeaders?: boolean;
    readonly format?: 'tsv' | 'csv';
    readonly escapeFormulas?: boolean;
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridCsvOptions {
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly includeHeaders?: boolean;
    readonly columnIds?: readonly string[];
    readonly escapeFormulas?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridDataErrorDetail {
    readonly error: unknown;
    readonly request: DataGridRequest;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridEditorOption {
    readonly value: string | number | boolean | null;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridExportOptions extends DataGridCsvOptions {
    readonly fileName?: string;
    // Inherited from DataGridCsvOptions.
    readonly delimiter?: string;
    readonly decimal?: LyraCsvDecimalOption;
    readonly includeHeaders?: boolean;
    readonly columnIds?: readonly string[];
    readonly escapeFormulas?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridFacets {
    readonly uniqueValues: ReadonlyMap<unknown, number>;
    readonly minMax?: readonly [number, number];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridFilter {
    readonly id: string;
    readonly value: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridGroupDetail<Row = Record<string, unknown>> {
    readonly key: string;
    readonly columnId: string;
    readonly value: unknown;
    readonly rows: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridPageDetail {
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRejectedCellValue {
    readonly rowKey: DataGridKey;
    readonly columnId: string;
    readonly value: unknown;
    readonly message: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRequest {
    readonly sort: DataGridSortingState;
    readonly filters: readonly DataGridFilter[];
    readonly search: string;
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
    readonly signal: AbortSignal | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridResponse<Row = Record<string, unknown>> {
    readonly rows: readonly Row[];
    readonly total: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridRowDetail<Row = Record<string, unknown>> {
    readonly rowKey: DataGridKey;
    readonly key: DataGridKey;
    readonly row: Row;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridScrollOptions {
    readonly align?: 'start' | 'center' | 'end';
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridSelectionDetail<Row = Record<string, unknown>> {
    readonly selectedRowKeys: readonly DataGridKey[];
    readonly selectedKeys: readonly DataGridKey[];
    readonly selectedRows: readonly Row[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridSort {
    readonly id: string;
    readonly desc: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridStateFilter {
    readonly id: string;
    readonly value: DataGridJsonValue;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-grid/data-grid.class.js`.
  `DataGridState extends DataGridColumnState {
    readonly sort?: DataGridSortingState;
    readonly filters?: readonly DataGridStateFilter[];
    readonly search?: string;
    readonly selectedRowKeys?: readonly DataGridKey[];
    readonly expandedRowKeys?: readonly DataGridKey[];
    readonly selectedKeys?: readonly DataGridKey[];
    readonly expandedKeys?: readonly DataGridKey[];
    readonly page?: number;
    readonly pageSize?: number;
    // Inherited from DataGridColumnState.
    readonly order?: readonly string[];
    readonly widths?: Readonly<Record<string, number>>;
    readonly visibility?: Readonly<Record<string, boolean>>;
    readonly pinning?: Readonly<Record<string, DataGridPinSide>>;
  }`

- **`components-data-document-library-document-library-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibraryFilterChangeDetail {
    readonly searchTerm: string;
    readonly tags: readonly string[];
    readonly matchCount: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibraryOpenDetail {
    readonly documentId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySelectionChangeDetail {
    readonly selectedRowKeys?: readonly string[];
    readonly documentIds: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySortCommitDetail {
    readonly phase: 'commit';
    readonly sortKey: LibraryDocumentSortKey;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `DocumentLibrarySortRequestDetail {
    readonly phase: 'request';
    readonly sortKey: LibraryDocumentSortKey;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/document-library/document-library.class.js`.
  `LibraryDocument extends DocumentRef {
    tags?: readonly string[];
    owner?: string;
    updatedAt?: Date | string;
    freshness?: LibraryDocumentFreshness;
    // Inherited from DocumentRef.
    id: string;
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`

- **`components-data-env-list-env-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/env-list/env-list.class.js`.
  `EnvEntry {
    readonly name: string;
    readonly value: string;
    readonly secret?: boolean;
  }`

- **`components-data-file-tree-file-tree-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/file-tree/file-tree.class.js`.
  `FileTreeNode {
    readonly path: string;
    readonly name?: string;
    readonly kind?: 'file' | 'directory';
    readonly mimeType?: string;
    readonly gitStatus?: GitStatus;
    readonly additions?: number;
    readonly deletions?: number;
    readonly children?: readonly FileTreeNode[];
    readonly hasChildren?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/file-tree/file-tree.class.js`.
  `type FileTreeSource = LyraHierarchySource<FileTreeNode, LyraHierarchyQuery>`

- **`components-data-flow-canvas-flow-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowEdge {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly sourceHandle?: string;
    readonly targetHandle?: string;
    readonly label?: string;
    readonly tone?: LyraVariant;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowHandle {
    readonly id: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowLayoutChangeDetail {
    readonly positions: Readonly<Record<string, Readonly<{
      x: number;
      y: number;
    }>>>;
    readonly truncated: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowNode {
    readonly id: string;
    readonly type?: string;
    readonly position?: Readonly<{
      x: number;
      y: number;
    }>;
    readonly data?: Readonly<Record<string, unknown>>;
    readonly accessibleLabel?: string;
    readonly inputs?: readonly FlowHandle[];
    readonly outputs?: readonly FlowHandle[];
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowRunDecoration {
    readonly status: LyraToolStatus;
    readonly progress?: number;
    readonly durationMs?: number;
    readonly detail?: string;
    readonly statusVariant?: string;
    readonly statusLabel?: string;
  }`
  `statusVariant` is an optional host-defined key refining `status` (lowercase, 1-64 characters of
  `a-z`, `0-9` and `-`, starting with a letter; an invalid key is dropped) painted from
  `--lr-flow-status-<variant>-color` with the `status` color as fallback; `statusLabel` is a
  caller-supplied localized name replacing the built-in status name (whitespace-only text is
  dropped).
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureEdgeSnapshot {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly status?: LyraToolStatus;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureNodeSnapshot {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly status?: LyraToolStatus;
    readonly statusVariant?: string;
  }`
  `statusVariant` mirrors the node decoration's host-defined variant, when it has one.
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowStructureSnapshot {
    readonly source?: Readonly<{
      coverage: 'complete' | 'neighborhood' | 'aggregate';
      total: LyraGraphSourceSummary;
      worldBounds: LyraSourceBounds;
      overview: LyraGraphOverview | null;
    }>;
    readonly nodes: readonly FlowStructureNodeSnapshot[];
    readonly edges: readonly FlowStructureEdgeSnapshot[];
    readonly viewport: FlowViewportSnapshot;
    readonly locked: boolean;
    readonly orientation: LyraOrientation;
    readonly layerGap: number;
    readonly nodeGap: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js`.
  `FlowViewportSnapshot {
    readonly x: number;
    readonly y: number;
    readonly zoom: number;
    readonly width: number;
    readonly height: number;
    readonly minZoom: number;
    readonly maxZoom: number;
  }`

- **`components-data-data-view-data-view-contracts`** — The previous and proposed selections carried by data view events.
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewChangeDetail {
    readonly view: LyraDataViewKind;
    readonly previousView: LyraDataViewKind;
  }`
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewColumnChangeDetail {
    readonly column: string;
    readonly previousColumn: string;
  }`

- **`components-data-data-view-data-view-model-contracts`** — Column identity, display formatting and chart applicability.
  Import: `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`.
  `LyraDataViewColumn {
    readonly id: string;
    readonly label?: string | undefined;
    readonly type?: LyraDataViewColumnType | undefined;
    readonly additive?: boolean | undefined;
    readonly format?: ((value: unknown) => string) | undefined;
  }`

- **`components-data-funnel-funnel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/funnel/funnel.class.js`.
  `LyraFunnelStage {
    readonly label: string;
    readonly value: number;
    readonly color?: string;
  }`

- **`components-data-graph-query-builder-graph-query-builder-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryDeleteDetail {
    readonly queryId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuery {
    readonly startId: string;
    readonly endId: string;
    readonly relationshipTypes: readonly string[];
    readonly nodeTypes: readonly string[];
    readonly direction: GraphQueryDirection;
    readonly minHops: number;
    readonly maxHops: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryLoadDetail {
    readonly queryId: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryRunDetail {
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuerySaveDetail {
    readonly name: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQuerySavedItem {
    readonly id: string;
    readonly name: string;
    readonly query: GraphQuery;
  }`
  Import: `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`.
  `GraphQueryTypeOption {
    readonly value: string;
    readonly label?: string;
  }`

- **`components-data-heatmap-calendar-grid-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `CalendarDay {
    date: string;
    value: number;
  }`

- **`components-data-heatmap-heatmap-scale-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `linearAlpha(value: number, lo: number, hi: number): number`
  Import: `@aceshooting/lyra-ui`.
  `sqrtStep(count: number, max: number, steps: number): number`

- **`components-data-heatmap-heatmap-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `CalendarCellPos {
    week: number;
    weekday: number;
    date: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapAnnotation {
    row?: number;
    col?: number;
    date?: string;
    label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapCalendarData {
    readonly kind: 'calendar';
    readonly days: readonly CalendarDay[];
    readonly firstDayOfWeek?: number;
    readonly columnX?: (index: number) => number;
    readonly rowY?: (weekday: number) => number;
    readonly weekdayLabelWidth?: number | 'auto';
    readonly weekdayLabelText?: (jsWeekday: number) => string | undefined;
    readonly monthLabelText?: (jsMonth: number, year: number) => string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapLegendStop {
    value: number;
    color?: string;
    label?: string;
    partOfRamp?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapMatrixData {
    readonly kind: 'matrix';
    readonly rowLabels: readonly string[];
    readonly colLabels: readonly string[];
    readonly values: readonly (readonly number[])[];
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapSelectedCell {
    row?: number;
    col?: number;
    date?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `HeatmapSelectionChangeDetail {
    readonly selectedCells: readonly Readonly<HeatmapSelectedCell>[];
    readonly source: HeatmapSelectionSource;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `hexToRgb(hex: string): [number, number, number, number] | null`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `MatrixCellPos {
    row: number;
    col: number;
  }`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `normalizeBucketCount(bucketCount: number): number`
  Import: `@aceshooting/lyra-ui/components/data/heatmap/heatmap.class.js`.
  `resolveRgb(color: string, fallbackHex: string, ownerDocument?: Document): [number, number, number, number]`

- **`components-data-pagination-pagination-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pagination/pagination.class.js`.
  `LyraPaginationChangeDetail {
    readonly page: number;
    readonly pageSize: number;
    readonly offset: number;
  }`

- **`components-data-pivot-table-pivot-table-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotConfigDetail {
    readonly rows: readonly string[];
    readonly columns: readonly string[];
    readonly measures: readonly LyraPivotMeasure[];
    readonly field: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotSortDetail {
    readonly sort: LyraPivotSort | null;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotToggleDetail {
    readonly key: string;
    readonly path: readonly unknown[];
    readonly expanded: boolean;
  }`

- **`components-data-pivot-table-pivot-table-model-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotField<R = any> {
    readonly id: string;
    readonly label?: string;
    readonly type?: LyraPivotFieldType;
    readonly timeZone?: string;
    readonly accessor?: (record: R) => unknown;
    readonly format?: (value: unknown) => string;
    readonly order?: LyraPivotMemberOrder;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotMeasure {
    readonly id: string;
    readonly aggregation: LyraPivotAggregation;
    readonly field?: string;
    readonly label?: string;
    readonly format?: Intl.NumberFormatOptions;
  }`
  Import: `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`.
  `LyraPivotSort {
    readonly measure: string;
    readonly direction: LyraPivotSortDirection;
  }`

- **`components-data-sequence-strip-sequence-strip-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `LyraSequenceStripActivateDetail {
    readonly index: number;
    readonly id: string;
    readonly item: SequenceStripItem;
  }`
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `SequenceStripCategory {
    readonly id: string;
    readonly color: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`.
  `SequenceStripItem {
    readonly id: string;
    readonly categoryId: string;
    readonly marker?: boolean;
    readonly label?: string;
    readonly disabled?: boolean;
  }`

- **`components-data-stat-stat-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/stat/stat.class.js`.
  `StatRow {
    readonly label: string;
    readonly value: string;
    readonly exactValue?: string;
  }`

- **`components-data-table-table-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableColumn<T> {
    key: string;
    label: string;
    headerCell?: (column: TableColumn<T>) => unknown;
    width?: string;
    minWidth?: string;
    maxWidth?: string;
    resizable?: boolean;
    sortable?: boolean;
    sortValue?: (row: T) => string | number | null | undefined;
    defaultSortDir?: TableSortDirection;
    align?: TableEdgeAlign;
    priority?: 'medium' | 'low';
    sticky?: TableEdgeAlign;
    footer?(rows: readonly T[]): unknown;
    cellStyle?(row: T): Record<string, string> | undefined;
    cellTitle?(row: T): string | undefined;
    cellPart?(row: T): string | undefined;
    href?(row: T): string | undefined;
    target?: string;
    rel?: string;
    heatValue?(row: T): number | null | undefined;
    barValue?(row: T): number | null | undefined;
    editTrigger?: TableColumnEditTrigger;
    editValue?: (row: T) => string | number;
    editLabel?: (row: T) => string;
    editType?: 'text' | 'number' | 'select';
    editOptions?: TableColumnEditOption[];
    cell: (row: T) => unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableColumnEditOption {
    value: string;
    label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableSortCommitDetail {
    readonly phase: 'commit';
    readonly sortKey: string;
    readonly sortDir: TableSortDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/data/table/table.class.js`.
  `TableSortRequestDetail {
    readonly phase: 'request';
    readonly sortKey: string;
    readonly sortDir: TableSortDirection;
  }`

- **`components-data-tree-tree-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `LyraTreeNodeData {
    readonly id: string;
    readonly label: string;
    readonly selected?: boolean;
    readonly expanded?: boolean;
    readonly disabled?: boolean;
    readonly lazy?: boolean;
    readonly children?: readonly LyraTreeNodeData[];
    readonly badges?: readonly TreeBadge[];
    readonly icon?: unknown;
    readonly description?: string;
    readonly accessibleLabel?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `LyraTreePointerReorderDetail {
    readonly nodeId: string;
    readonly fromParentNodeId: string | null;
    readonly fromIndex: number;
    readonly toParentNodeId: string | null;
    readonly toIndex: number;
    readonly targetNodeId: string;
    readonly position: 'before' | 'after';
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `TreeBadge {
    readonly text: string;
    readonly tone?: LyraVariant;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/data/tree/tree.class.js`.
  `type TreeSource = LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>`

- **`components-data-word-cloud-word-cloud-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js`.
  `WordCloudWord {
    readonly text: string;
    readonly weight: number;
    readonly color?: string;
    readonly group?: string;
  }`

- **`components-data-word-cloud-word-cloud-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/data/word-cloud/word-cloud.class.js`.
  `WordCloudLegendItem {
    readonly label: string;
    readonly color: string;
  }`

`lr-data-grid` publishes each server-data request through both `request` and `lr-request`.
Both events carry equivalent frozen `DataGridRequest` details with the same abort signal identity.
Listen to either name to handle each request once.

## `lr-treemap`

In forced colors, each top-level category and its descendants share a texture with its legend swatch.

Show how a total is divided among nested categories. The squarified SVG layout sizes tiles by
weight, groups related tiles under their parent, and identifies top-level groups in the legend.
Tile labels truncate or disappear when space is limited. The full label and formatted value are
available through the tooltip, the tile's accessible name, and the data table.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `nodes` | — | Readonly array of `LyraTreemapNode` values. Assign a new array when the tree changes. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state. Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually. Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table. Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` used for displayed and accessible values. Formatting follows the effective locale by default. |

Each `LyraTreemapNode` has an `id`, a `label`, and optional `value` and `children`. A missing,
non-string, empty or whitespace-only `label` uses the node's `id` for the tile, legend, table,
accessible name and `lr-datum-activate` detail.
Use unique string IDs throughout the tree and positive finite weights for leaves. Branch
weights are derived from their children. The table identifies descendants by their full path
and remains available to assistive technology while visually collapsed. The chart displays up to
1,000 tiles and table rows, chosen level by level and largest first so every top-level category
remains, and shows a notice when it reaches a data or rendering limit. A value too small to draw
stays in the table, with its own notice. A node with a missing, blank or repeated `id`, or a leaf
whose `value` is negative, non-finite or not a number, is omitted with a localized `valueInvalid`
notice ("The value is invalid."); when no node remains, that text is the error status instead. A
zero-valued leaf, or a branch with an empty `children` array and no `value`, is omitted
silently. A node with an invalid value or no valid children does
not reserve its ID, so a later valid node can use it. If `valueFormatter` throws, the value uses
the default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so tile
labels keep their token font size at any width. Set `--lr-treemap-height` to change the plot's
block size; it defaults to `clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))`.

Tab enters the tile group. Left and Right move among siblings, following the reading direction.
Down enters the first child and Up returns to the parent. Home and End move to the ends of the
sibling list. Hover or keyboard focus reveals the tooltip. Escape dismisses it.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `{ id, label, value }` with the numeric weight. A chart removed from the document does
not emit it.

The legend and tiles use the shared `--lr-color-chart-1` through `--lr-color-chart-8` palette.
A nested tile's accessible name and table row include its level and parent path.
**CSS custom properties:** `--lr-treemap-height`.
**CSS parts:** `base`, `plot`, `description`, `tile`, `tile-label`, `tooltip`, `legend`,
`legend-item`, `legend-swatch`, `legend-label`, `data-table`, `data-table-toggle`, `empty`, `loading`,
`error` (every supplied node is invalid), and `limit`.

```html
<lr-treemap id="usage" label="Infrastructure usage" data-table-toggle></lr-treemap>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-treemap.js';

  const chart = document.querySelector('#usage');
  chart.nodes = [
    {
      id: 'compute',
      label: 'Compute',
      children: [
        { id: 'web', label: 'Web servers', value: 60 },
        { id: 'batch', label: 'Batch processing', value: 30 },
      ],
    },
    { id: 'storage', label: 'Storage', value: 10 },
  ];
  chart.valueFormatter = (value) => `${value} credits`;
</script>
```

- **`components-data-treemap-treemap-contracts`** — Node types for hierarchical part-to-whole data.
  Import `@aceshooting/lyra-ui/components/lr-treemap.js`.
  `LyraTreemapNode {
    readonly id: string;
    readonly label: string;
    readonly value?: number;
    readonly children?: readonly LyraTreemapNode[];
  }`

## `lr-sankey`

Show how quantities move across stages. The SVG lays out nodes in columns and connects them
with ribbons whose thickness is proportional to the flow. Each node represents the greater of
its incoming and outgoing totals. The legend identifies nodes with outgoing flows and uses the
same colors as their ribbons. Where space permits, a ribbon displays its supplied label.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `nodes` | — | Readonly array of `LyraSankeyNode` values. Assign a new array when nodes change. |
| `links` | — | Readonly array of `LyraSankeyLink` values. Assign a new array when links change. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state. Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually. Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table. Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` for displayed and accessible values. Formatting follows the effective locale by default. |

Give each node a unique string ID and each link a positive, finite value. Parallel links are
supported. Supply unique link IDs when you need stable link identity across updates. Links
without IDs receive generated IDs. The chart skips dangling links and links with invalid values.
Isolated nodes have a value of zero. Circular flows, including self-links, show an error that
names up to five nodes of one cycle as a locale-formatted list. The chart reads the first 1,000
node entries and 4,000 link entries and shows a notice if input exceeds a limit, repeats a node or
link ID (the later entry is skipped), or a ribbon is too small to represent.
Node order within each stage is a heuristic: relaxation passes pull nodes toward their weighted
neighbors, and the chart keeps whichever ordering, starting from the input order, crosses the
fewest flows. It is not guaranteed to be the minimum possible.
Node totals that exceed the numeric range are reported as `Number.MAX_VALUE`. A later change
into the cycle error is announced assertively. If `valueFormatter` throws, the value uses the
default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so node and
link labels keep their token font size at any width. Label boxes grow to the rendered line height
(an enlarged root font size, for example); a node or ribbon thinner than that line shows no label.
Labels use the available stage gap. Set
`--lr-sankey-label-max-size` to cap their inline size. Set `--lr-sankey-height` to change the
plot's block size; it defaults to `clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))`.

Tab enters the plot at its first node. The arrow keys move through nodes and then links.
Left and Right follow the reading direction. Home and End move to the first and last mark.
Hover or keyboard focus reveals the tooltip. Escape dismisses it. The data table lists plotted
flows (Source, Target, Name, Value), and a second table lists every node's total, including
isolated nodes. Both remain available to assistive technology while visually collapsed.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `LyraSankeyDatum` detail. Node detail is `{ kind: 'node', id, label, value }`. Link detail is
`{ kind: 'link', id, label, value, source, target }`.
An unlabelled link uses a localized description of its endpoints for the event label.

Nodes and ribbons use the shared `--lr-color-chart-1` through `--lr-color-chart-8` palette.
**CSS custom properties:** `--lr-sankey-height`, `--lr-sankey-label-max-size`.
**CSS parts:** `base`, `plot`, `description`, `node`, `node-label`, `link`, `link-label`,
`tooltip`, `legend`, `legend-item`, `legend-swatch`, `legend-label`, `data-table`,
`data-table-toggle`, `empty`, `loading`, `error`, and `limit`.

```html
<lr-sankey id="energy" label="Energy distribution" data-table-toggle></lr-sankey>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-sankey.js';

  const chart = document.querySelector('#energy');
  chart.nodes = [
    { id: 'solar', label: 'Solar generation' },
    { id: 'grid', label: 'Grid' },
    { id: 'homes', label: 'Homes' },
    { id: 'businesses', label: 'Businesses' },
  ];
  chart.links = [
    { source: 'solar', target: 'grid', value: 90 },
    { source: 'grid', target: 'homes', value: 55 },
    { source: 'grid', target: 'businesses', value: 35 },
  ];
</script>
```

- **`components-data-sankey-sankey-contracts`** — Node and link types for weighted flow data.
  Import `@aceshooting/lyra-ui/components/lr-sankey.js`.
  `LyraSankeyNode {
    readonly id: string;
    readonly label: string;
  }`
  `LyraSankeyLink {
    readonly id?: string;
    readonly label?: string;
    readonly source: string;
    readonly target: string;
    readonly value: number;
  }`

## `lr-chord`

Compare weighted relationships between entities. The SVG places entity arcs around a circle in
input order and joins them with ribbons. Arc length represents the entity's total weight.
Ribbon width represents the relationship's weight. The legend lists entities with positive totals.
Hover or keyboard focus on an entity highlights its ribbons and dims the others. Hover or keyboard
focus on a ribbon highlights that ribbon and dims the others.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `entities` | — | Readonly array of up to 32 `LyraChordEntity` values. Assign a new array when entities change. |
| `matrix` | — | Readonly square matrix of relationship weights. Assign a new outer array when weights change. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state. Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually. Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table. Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` for displayed and accessible values. Formatting follows the effective locale by default. |

Each row and column follows the order of `entities`. Give each entity a unique, nonempty string
ID and a string label. Use finite nonnegative weights, with equal values at `matrix[i][j]` and
`matrix[j][i]`. Mirrored values may differ by a relative tolerance of 1e-9 to absorb
floating-point rounding, and the value above the diagonal is used for both. A positive off-diagonal pair makes one ribbon. A positive diagonal entry
makes a self-ribbon and counts once toward its entity's total. Rows containing only zeros
produce no arcs. Invalid input or more than 32 entities shows an error. Totals that exceed the
numeric range are reported as `Number.MAX_VALUE`. The chart shows a notice if geometry is too
small to represent. A later change into an error is announced assertively. If `valueFormatter`
throws, the value uses the default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so entity
labels keep their token font size at any width. Labels use the space from the arc to the plot edge. Set
`--lr-chord-label-max-size` to cap their inline size. Set `--lr-chord-height` to change the plot's
block size; it defaults to `clamp(var(--lr-size-16rem), 100cqi, var(--lr-size-30rem))`. The
circle fits the smaller plot dimension.

Tab enters the first visible entity. Left, Right, Home, and End move within entities or within
the current entity's ribbons. Left and Right follow the reading direction. Down enters an
entity's ribbons and Up returns to that entity.
Hover or keyboard focus reveals the tooltip. Escape dismisses it. The data table lists each
plotted pair once, including self-relationships, with Source, Target, and Value columns. A
second table lists every entity's total, including entities whose total is zero. Both remain
available to assistive technology while visually collapsed.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `LyraChordDatum` detail. Entity detail is
`{ kind: 'entity', id, label, value }`. Ribbon detail is
`{ kind: 'ribbon', source, target, value }`, where `source` and `target` are entity IDs.

Arc labels appear where space permits and are omitted when the circle would become too small;
their boxes grow with the rendered label line, such as under an enlarged root font size;
the full names are available through the tooltip, legend, and accessible names. The diagram
mirrors in right-to-left layouts.
The diagram and legend use the shared `--lr-color-chart-1` through `--lr-color-chart-8` palette.
**CSS custom properties:** `--lr-chord-height`, `--lr-chord-label-max-size`.
**CSS parts:** `base`, `plot`, `description`, `entity`, `entity-label`, `ribbon`, `tooltip`,
`legend`, `legend-item`, `legend-swatch`, `legend-label`, `data-table`, `data-table-toggle`,
`empty`, `loading`, `error`, and `limit`.

```html
<lr-chord id="collaboration" label="Team collaborations" data-table-toggle></lr-chord>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-chord.js';

  const chart = document.querySelector('#collaboration');
  chart.entities = [
    { id: 'design', label: 'Design' },
    { id: 'engineering', label: 'Engineering' },
    { id: 'research', label: 'Research' },
  ];
  chart.matrix = [
    [2, 10, 5],
    [10, 0, 7],
    [5, 7, 0],
  ];
</script>
```

- **`components-data-chord-chord-contracts`** — Entity type for a weighted relationship matrix.
  Import `@aceshooting/lyra-ui/components/lr-chord.js`.
  `LyraChordEntity {
    readonly id: string;
    readonly label: string;
  }`

## `lr-choropleth`

Color geographic regions by a numeric value. The chart renders polygons, multipolygons, and
their holes as SVG and fits their projected bounds to the plot. Mercator limits latitude to
about 85.05° in both hemispheres. Region labels appear where space permits. The map keeps its
geographic orientation in right-to-left layouts.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `geography` | — | GeoJSON or TopoJSON object. Assign a new object when the data changes. |
| `field` | `field` | Property key for each region's numeric value. Defaults to `'value'`. |
| `labelField` | `label-field` | Property key for each region's name. Defaults to `'name'`. |
| `object` | `object` | Name of the one TopoJSON object to draw, such as `'countries'` when the topology also holds an overlapping `'land'` object. Defaults to `''`, which draws every object. An unknown name shows the empty state. GeoJSON ignores it. |
| `projection` | `projection` | `LyraChoroplethProjection` is `'equirectangular'` (default) or `'mercator'`. |
| `palette` | `palette` | `LyraChoroplethPalette` is `'sequential'` (default) or `'diverging'`. |
| `noData` | — | Optional `LyraChoroplethNoData` overrides for the missing-value fill, outline, and label. |
| `label` | `label` | Accessible chart name. A host `aria-label` takes precedence. |
| `description` | `description` | Optional accessible chart description. |
| `loading` | `loading` | Shows the loading state. Defaults to `false`. |
| `withDataTable` | `with-data-table` | Shows the data table visually. Defaults to `false`. |
| `dataTableToggle` | `data-table-toggle` | Adds a button to show or hide the table. Defaults to `false`. |
| `valueFormatter` | — | Optional `(value: number) => string` for displayed and accessible numeric values. Formatting follows the effective locale by default. |

Removing the `field`, `label-field`, `object`, `projection` or `palette` attribute restores that
property's default, and an unsupported `projection` or `palette` attribute reads as the default.
A `-0` region value reads as `0` in labels, the table, the legend and `lr-datum-activate`.

Set `geography` to a GeoJSON Polygon, MultiPolygon, GeometryCollection, Feature, or
FeatureCollection, or to a TopoJSON Topology with named polygon or collection objects.
Use longitude in [−180°, 180°] and latitude in [−90°, 90°]. Projected coordinates, such as a
TopoJSON topology in meters, are rejected as invalid geometry; convert them to longitude and
latitude first. Each ring needs at least four positions, including its repeated first position.
A region that crosses the antimeridian stays contiguous. TopoJSON supports absolute arcs,
transformed integer-delta arcs, and reversed arc references. Features and collection members with
null, Point, MultiPoint, LineString, or MultiLineString geometry are skipped; other non-polygon
types are invalid. Geometry with no drawable area, such as collinear rings, is invalid when no
region can be drawn; otherwise such a region stays in the data table and a `limit` notice says
so.
A region uses its feature ID when present. Missing or repeated IDs receive generated IDs. An
unnamed region uses its ID as its label. Only finite numeric properties count as data, so
numeric strings and missing values use the no-data style.

The decoder accepts up to 1,000 regions, 1,000 entries per collection, 1,000 named TopoJSON
objects, 50,000 raw positions, 50,000 expanded positions, 10,000 arcs, and 10,000 ring arc
references. It limits each position to 16 ordinates, collection nesting to 32 levels, array
traversal to a 100,000-entry budget, and supported property keys and TopoJSON object names to
1,024 UTF-16 code units each. Longer labels are truncated with an ellipsis. A feature whose ID is
longer is skipped. Skipped features still count toward the region limit. Invalid geometry or an
exceeded limit shows an error for the input, and a later change into an error is announced
assertively. If `valueFormatter` throws, the value uses the default formatting.

The plot fills the host's inline size and its coordinates follow the rendered size, so region
labels keep their token font size at any width. Labels use the interior span of the labelled polygon;
a span too narrow for any text gets no label, and label boxes grow with the rendered label line. Set
`--lr-choropleth-label-max-size` to cap their inline size. Set `--lr-choropleth-height` to change the plot's
block size; it defaults to `clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))`.

The sequential palette spans the observed minimum and maximum, with a midpoint color for a
constant value. The diverging palette uses a symmetric domain around zero. The legend shows
the scale endpoints and midpoint, or one swatch for a constant domain. A missing or nonfinite
value keeps the region visible in a distinct fill, which defaults to `--lr-color-no-data`. The
legend includes a missing-value swatch when needed. Set `noData.label` to change the missing-value
caption in the legend, tooltip, and table. The caption is trimmed and limited to 256 UTF-16
code units. Use CSS colors for `noData.color` and `noData.strokeColor`.

Tab enters the first region. The arrow keys and Home and End move through regions in source
order. Left and Right follow the reading direction. Hover or keyboard focus reveals the tooltip.
Escape dismisses it. The data table lists each region’s name and formatted value and remains
available to assistive technology while visually collapsed.

**Events:** `lr-datum-activate` fires on click, Enter, or Space. It bubbles, is composed, and
carries `LyraChoroplethDatum` detail `{ id, label, value }`. An absent value is `null`.

**CSS custom properties:** `--lr-choropleth-height`, `--lr-choropleth-label-max-size`.
**CSS parts:** `base`, `plot`, `description`, `region`, `region-label`, `tooltip`, `legend`,
`legend-item`, `legend-swatch`, `legend-label`, `data-table`, `data-table-toggle`, `empty`,
`loading`, `error`, and `limit`.

```html
<lr-choropleth id="coverage" label="Service coverage" data-table-toggle></lr-choropleth>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-choropleth.js';

  const chart = document.querySelector('#coverage');
  chart.geography = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'west',
        properties: { name: 'West district', value: 12 },
        geometry: {
          type: 'Polygon',
          coordinates: [[[-12, 35], [-6, 35], [-6, 39], [-12, 39], [-12, 35]]],
        },
      },
    ],
  };
</script>
```

This TopoJSON example uses absolute arc coordinates. Assign it to the same `geography` property.

```js
chart.geography = {
  type: 'Topology',
  objects: {
    districts: {
      type: 'GeometryCollection',
      geometries: [
        {
          type: 'Polygon',
          id: 'west',
          properties: { name: 'West district', value: 12 },
          arcs: [[0]],
        },
      ],
    },
  },
  arcs: [[[-12, 35], [-6, 35], [-6, 39], [-12, 39], [-12, 35]]],
};
```

- **`components-data-choropleth-choropleth-contracts`** — Missing-value styling and region activation types.
  Import `@aceshooting/lyra-ui/components/lr-choropleth.js`.
  `LyraChoroplethNoData {
    readonly color?: string;
    readonly strokeColor?: string;
    readonly label?: string;
  }`
  `LyraChoroplethDatum {
    id: string;
    label: string;
    value: number | null;
  }`

## `lr-bar-list`

A ranked list of horizontal bars rendered as plain DOM (no canvas, no charting library). Each row
shows its label over a decorative bar and its formatted value at the row's end, so labels and
values are real text.

The rows are a `<ul role="list">` named by `label` (a host `aria-label` wins; blank falls back to the
localized generic chart name). Each row's text reads "label value"; bars are `aria-hidden`. Bars
share a value column so their lengths use the same scale. Bars
are measured against `max` when it is a positive finite number, otherwise against the largest value
in `items`; values above the scale fill the track, and zero, negative or missing values draw an
empty bar. A missing or non-finite value shows the localized no-data text and always sorts last.

Values are formatted with `Intl.NumberFormat` for the effective locale. A host-only `valueFormatter`
replaces that text; one that throws or returns a non-string falls back to the locale format.
`items` is an owned collection: each assignment is detached into a frozen snapshot of at most the
first 10,000 entries, and entries without a string `label` are skipped. An empty list renders the
`empty` part instead of the list.

**Properties:**

- `items: readonly LyraBarListItem[] = []` (property only)
- `labelWrap: boolean = false` (attribute `label-wrap`, reflected) — wraps a long row label onto several lines at any width instead of truncating it with an ellipsis; a narrow allocation already wraps.
- `hintMode: LyraBarListHintMode = 'disclosure'` (attribute `hint-mode`). Use `tooltip` to show the row's hint on label hover or keyboard focus. Escape dismisses the tooltip. An unsupported value or a removed attribute reads as `disclosure`.
- `selectable: boolean = false` (attribute `selectable`, reflected) enables native toggle buttons for uniquely keyed rows.
- `selected: string = ''` (attribute `selected`, reflected) is the selected key. The empty string means no selection; removing the attribute restores it.
- `label: string = ''` (accessible name of the list)
- `max?: number` (attribute `max`; unset, non-finite or non-positive uses the largest value)
- `sort: LyraBarListSort = 'descending'` (attribute `sort`, reflected; `'descending' | 'ascending' | 'none'`,
  where `none` keeps the order of `items`; an unsupported value or a removed attribute reads as
  `descending`, and a present reflected attribute is repaired to match)
- `valueFormatter?: LyraBarListValueFormatter` (property only; `(value: number) => string`)

```ts
interface LyraBarListItem {
  readonly label: string;
  readonly value: number;
  readonly key?: string;
  readonly color?: string;
  readonly secondary?: string;
  readonly hint?: string;
  readonly markerValue?: number;
  readonly variant?: LyraVariant; // 'neutral' | 'brand' | 'success' | 'warning' | 'danger'
}
```

**Events:** `lr-row-activate` carries `{ key }` and `lr-selection-change` carries `{ selected }`.
Click, Enter, or Space selects a row. Activating the selected row clears selection. Programmatic
selection is silent. Missing, blank or repeated keys leave the corresponding rows static.
Use a stable key distinct from the localized display label to preserve row identity after sorting.

**Slots:** `label-<key>` accepts rich label content and falls back to the row's `label`. The row
toggle takes its accessible name from the displayed label and formatted value. A slotted link
or button keeps its own focus and activation. Give icon-only label content an accessible name.

`secondary-<key>` accepts rich secondary content for that unique row key. Its fallback
is the caller's `secondary` text. Secondary links and the separately focusable `hint` disclosure
are outside the row button, so using either leaves selection alone.

**CSS parts:** `base`, `list` (the `<ul>`), `row`, `bar`, `label`, `value`, `empty`, `toggle`, `secondary`, `hint`, `hint-trigger`, `marker`

**Themeable custom properties:** `--lr-bar-list-bar-color` (fill of bars without a `variant`,
default `var(--lr-color-brand-fill-quiet)`), `--lr-bar-list-bar-size` (bar block size, default
`var(--lr-size-2rem)`). A `variant` row uses `--lr-color-<variant>-fill-quiet`.

The tooltip uses `--lr-overlay-surface` for its background, `--lr-overlay-border` for
its border, `--lr-overlay-radius` for its corners, and `--lr-overlay-shadow-anchored`
for its shadow.

A valid CSS `color` overrides the row's variant. An invalid color falls back to the variant or
default fill. Every label, including rich slotted content, uses the theme's text and surface
colors over the bar. In forced-colors mode the label uses the system text and canvas colors.
`markerValue` uses the same absolute units as the row's value. The logical end of the bar
hatches the marked fraction of the row. When an explicit `max` caps a bar, that fraction
is preserved within the visible bar. Negative and non-finite markers are
omitted. A screen reader can read the marked amount and row total. Use the secondary line to
explain what the marked portion represents.

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-bar-list.js';
</script>

<lr-bar-list id="pages" label="Top pages"></lr-bar-list>

<script type="module">
  const list = document.querySelector('#pages');
  list.items = [
    { label: '/home', value: 8920 },
    { label: '/docs', value: 4310, variant: 'success' },
    { label: '/pricing', value: 2140 },
  ];
  list.valueFormatter = (value) => `${(value / 1000).toFixed(1)}k`;
</script>
```

- **`components-data-bar-list-bar-list-contracts`** — Row type for ranked bar lists.
  Import `@aceshooting/lyra-ui/components/lr-bar-list.js`.
  `LyraBarListItem {
    readonly label: string;
    readonly value: number;
    readonly variant?: LyraVariant;
    readonly key?: string;
    readonly color?: string;
    readonly secondary?: string;
    readonly hint?: string;
    readonly markerValue?: number;
  }`

## `lr-radial-bar`

Concentric progress arcs, one ring per category, drawn as SVG from design tokens. Each arc runs
clockwise from the top (mirrored under a right-to-left direction) and covers `value / max` of a full
circle, where `max` is the segment's own `max`, then the host `max`, then the largest value among segments
without their own `max`.
Values above the scale draw a full ring; zero, negative and missing values draw no arc.

The drawing is `aria-hidden`. Assistive technology reads a `<ul role="list">` named by `label` (a host
`aria-label` wins; blank falls back to the localized generic chart name) with one item per segment,
"label: value of max" (localized `radialBarSegment`; a segment without a value or scale reads
"label: value"). With `withLegend` the same list is the visible legend with color swatches; without
it the list is visually hidden but still read. Numbers are formatted for the effective locale.
`segments` is an owned collection (frozen snapshot, at most 10,000 entries); entries without a
string `label` are skipped. An empty chart renders the `empty` part.

Arcs without a `variant` take the categorical palette `--lr-color-chart-1` to `--lr-color-chart-8` by
position; a `variant` uses `--lr-color-<variant>-fill-loud`. In a narrow allocation the legend
stacks under the drawing.

**Properties:**

- `segments: readonly LyraRadialBarSegment[] = []` (property only; outermost ring first)
- `label: string = ''` (accessible name of the segment list)
- `withLegend: boolean = false` (attribute `with-legend`, reflected)
- `max?: number` (attribute `max`; the full-circle value for segments without their own `max`)
- `valueFormatter?: (value: number) => string` (attribute: false) — formats every value and maximum
  in the segment list (visible legend and its accessible copy). A throwing formatter or a
  `null`/`undefined` result falls back to the locale number format; any other result is converted
  to text. Unset, the locale number format applies.

```ts
interface LyraRadialBarSegment {
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly variant?: LyraVariant;
}
```

**Events:** none.

**Slots:** none.

**CSS parts:** `base`, `chart` (the `<svg>`), `track`, `arc`, `legend` (the `<ul>`), `legend-item`,
`legend-swatch`, `legend-label`, `empty`

**Themeable custom properties:** `--lr-radial-bar-size` (drawing inline size, default
`var(--lr-size-12rem)`), `--lr-radial-bar-track-color` (default `var(--lr-color-surface-raised)`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-radial-bar.js';
</script>

<lr-radial-bar id="browsers" label="Visitors by browser" max="300" with-legend></lr-radial-bar>

<script type="module">
  document.querySelector('#browsers').segments = [
    { label: 'Chrome', value: 275 },
    { label: 'Safari', value: 200 },
    { label: 'Firefox', value: 187, variant: 'warning' },
  ];
</script>
```

- **`components-data-radial-bar-radial-bar-contracts`** — Segment type for concentric progress arcs.
  Import `@aceshooting/lyra-ui/components/lr-radial-bar.js`.
  `LyraRadialBarSegment {
    readonly label: string;
    readonly value: number;
    readonly max?: number;
    readonly variant?: LyraVariant;
  }`

## `lr-category-bar`

One horizontal bar split into consecutive threshold ranges, with an optional marker pointing at a
value on the same scale. `values` lists each range's width from the inline start: `[40, 30, 30]`
draws 0 to 40, 40 to 70 and 70 to 100. Non-finite and negative widths count as zero and draw
nothing. The scale runs from `min` to `min` plus the sum of `values`. Each range takes its color from the matching
`variants` entry (`--lr-color-<variant>-fill-loud`), otherwise from `--lr-color-chart-1` to
`--lr-color-chart-8` by position. A `marker` outside the scale is pinned to the nearer end while its
text keeps the real value; a marker on a boundary belongs to the range that starts there.
The ranges and marker share the same proportional scale. Dividers are painted within the ranges,
leaving their boundaries aligned even when many narrow ranges fit in the bar.

The content is a `role="group"` named by `label` (a host `aria-label` wins; blank falls back to the
localized generic chart name). Its visually hidden `description` text names the marker's range
("Marker: 62, range 40 to 70", localized `categoryBarMarker`) or, without a marker, lists every
range (`categoryBarRange` joined with the locale's list format). The drawing, marker and boundary
labels are `aria-hidden`. With `withLabels` each range's start value and the scale's end show under
the bar; a narrow allocation gives each end value its own space and hides the interior labels. Numbers are formatted for the effective
locale. The scale's end value keeps its own space at the inline end, so a narrow trailing range's
start value truncates before it instead of under it. `values`, `variants` and `markers` are owned
collections. When no range has a positive width, the `empty` part renders inside the same named
group instead.

**Properties:**

- `values: readonly number[] = []` (property only; range widths)
- `variants?: readonly LyraVariant[]` (property only; matched by position)
- `min: number = 0` sets the absolute scale origin. Range widths stay relative to each other.
- `marker?: number` (attribute `marker`; unset or non-finite draws no single marker; a programmatic
  blank string, boolean or other non-numeric write is unset too, a numeric string reads as its number,
  and `-0` reads as `0`)
- `markers: readonly LyraCategoryBarMarker[] = []` adds named comparison markers alongside
  `marker`. Each entry has a finite absolute `value`, a nonblank `label`, and an optional
  semantic `variant`. The component snapshots the array on assignment. Each valid point appears
  in the visible `marker-legend` and contributes its value and range to the accessible description.
- `label: string = ''` (accessible name of the group)
- `withLabels: boolean = false` (attribute `with-labels`, reflected)
- `valueFormatter?: LyraCategoryBarValueFormatter` (property only; receives `(value, role)`).
  The role is `'start'` or `'end'` for range endpoints in the accessible description, `'tick'` for
  visible boundary labels, and `'marker'` for the marker value in the description. A formatter can
  use `'end'` to display the last included integer in a range while leaving the boundary tick at
  its real value. A formatter that throws or returns a non-string falls back to the locale number
  format. The locale format is also used when the property is unset.

- **`components-data-category-bar-category-bar-contracts`** — Labelled range marker type.
  Import `@aceshooting/lyra-ui/components/lr-category-bar.js`.
  `LyraCategoryBarMarker {
    readonly value: number;
    readonly label: string;
    readonly variant?: LyraVariant;
  }`

**Events:** none.

**Slots:** none.

**CSS parts:** `base`, `bar`, `range`, `marker`, `marker-legend`, `labels`, `range-label`, `description`, `empty`

**Themeable custom properties:** `--lr-category-bar-size` (bar block size, default
`var(--lr-size-0-5rem)`), `--lr-category-bar-marker-color` (default `var(--lr-color-text)`).

**Optional peer deps:** none.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-category-bar.js';
</script>

<lr-category-bar id="score" label="Credit score" marker="72" with-labels></lr-category-bar>

<script type="module">
  const bar = document.querySelector('#score');
  bar.values = [40, 30, 20, 10];
  bar.variants = ['danger', 'warning', 'brand', 'success'];
</script>
```

## `lr-todo-list`

Import the item type from the registration entry or the package root.
`LyraTodoItem { readonly text: string; readonly icon?: string; readonly iconPath?: string; readonly severity?: LyraTodoSeverity; readonly count?: number; readonly href?: string; readonly action?: string; readonly done?: boolean }`.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `items` | — | `readonly LyraTodoItem[]`, default `[]`. Assign a new array to update it. |
| `open` | `open` | Whether the disclosure is expanded. Defaults to `false`; reflects. |

**Events:** `lr-action` — an application command was activated. The detail contains `action` and `item`.

**Slots:** `empty` — replaces the localized empty state.

**CSS parts:** `base`, `summary`, `list`, `row`, `action`, `text`, `severity`, `count`, `empty`, `limit`.
Each `row` carries `data-severity` (`urgent`, `normal`, or `info`) and sets `data-done` when completed for styling.

A native disclosure summarizes unfinished and total items. Set `open` to expand it. Assign
`items` as a JavaScript array. Each item has required `text`, optional decorative built-in icon name
`icon` or 24×24 SVG path data `iconPath`, `severity` (`urgent`, `normal`, or `info`), optional nonnegative integer `count`, and
optional `done`. Completed items follow unfinished items. Within each group, urgent items
precede normal items and informational items. Ties keep the caller's order. Counts describe
individual rows and do not contribute to the summary. A missing severity means normal.

Use `href` for navigation, or provide a string `action` to render a command button. Listen for
`lr-action` and read `event.detail.action` and `event.detail.item`. A rejected URL yields an
inert row. Caller-owned text is rendered as plain text. When there are no items, the localized
empty state is visible immediately. Supply a named `empty` slot to replace it. The disclosure uses native keyboard behavior.
The disclosure control is always named by its visible counts; a host `aria-label` names the
disclosure group around it. A blank `icon` or `iconPath` renders no icon. When `items` exceeds the
10,000-entry collection limit, the first 10,000 render with a localized `limit` notice.

```html
<lr-todo-list id="inbox" open></lr-todo-list>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-todo-list.js';
  document.querySelector('#inbox').items = [
    { text: 'Review submissions', severity: 'urgent', count: 3, href: '/submissions' },
    { text: 'Archive notes', action: 'archive' },
    { text: 'Read the brief', done: true },
  ];
</script>
```

## `lr-time-strip`

Use a numeric axis to display intervals. Choose the units and origin for
`min` (default `0`), `max` (default `100`), and all positions. For a day measured in elapsed minutes, set `max`
from its actual duration, including daylight-saving changes. Gaps stay empty.
Set `withEmptyAxis` (`with-empty-axis`) to show the track, ticks and summary when a valid
axis contains no intervals. The legend appears when there are categories or bands to explain.
By default an empty strip shows the localized empty state.
Intervals intersecting the axis are clipped. Overlaps share a row by default.
Set `laneMode` (`lane-mode`) to `pack` to separate overlapping segments into rows.
Segments that touch at an endpoint can share a row. The table reports visible endpoints.
Assign new arrays when data changes.

```html
<lr-time-strip id="periods" min="0" max="120" label="Room use"
  lane-mode="pack" mark-label-placement="top"></lr-time-strip>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-time-strip.js';
  const strip = document.querySelector('#periods');
  strip.kinds = [
    { kind: 'occupied', label: 'Occupied', color: 'var(--lr-color-brand-fill-quiet)',
      edgeColor: 'var(--lr-color-brand-fill-loud)' },
    { kind: 'unobserved', label: 'Unobserved', height: 0.6, style: 'pattern' },
  ];
  strip.segments = [
    { start: 5, end: 35, kind: 'occupied', label: 'Workshop', shortLabel: '+10 min' },
    { start: 25, end: 50, kind: 'occupied', label: 'Setup',
      hatch: { label: 'Shared reservation' } },
    { start: 60, end: 100, kind: 'unobserved' },
  ];
  strip.annotations = [{ start: 5, end: 50, label: 'Room reserved' }];
  strip.edges = [{ start: 25, end: 35, label: 'Extension' }];
  strip.bands = [{ start: 0, end: 15 }, { start: 95, end: 120 }];
  strip.bandLabel = 'Outside opening hours';
  strip.bandPlacement = 'top';
  strip.marks = [{ value: 50 }, { value: 60, label: 'Shift change' }];
  strip.ticks = [{ value: 0, label: 'Start' }, { value: 120, label: 'End' }];
  const origin = Date.parse('2026-03-29T01:00:00+01:00');
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset',
  });
  strip.positionFormatter = minutes => clock.format(origin + minutes * 60_000);
</script>
```

Set `color` or `edgeColor` on a segment to override its kind's fill or thin inset edge.
Each kind accepts a `height` fraction from 0 to 1 and a `style` of `solid`, `outline`,
or `pattern`. On solid segments, set `hatch: { label, color? }` on the kind or segment
to overlay diagonal strokes. Give the hatch a localized label to describe its meaning.
The default stripe color is the theme text color. A segment can clear an inherited
hatch with `hatch: null`. The legend counts visible segments and identifies the hatch.
Hatch labels also appear in segment details and the table. The hatch remains visible
with system colors in forced-colors mode. Matching textures keep each kind identifiable in the
strip and legend.

Mouse or pen hover shows a segment's details; a touch contact does not. Moving keyboard focus to a
segment replaces details left open by a stationary pointer over another segment.
Left and Right inspect adjacent segments in the reading direction. In packed mode,
Up and Down move to the closest segment by midpoint in the adjacent row. Home and End
inspect the first and last segments. Escape dismisses the tooltip. Set `summary` to
supply a domain-specific summary in the caller's language.

`positionFormatter(value, role)` converts each numeric position to text. The strip supplies
`start` and `end` for the endpoints of segments, bands, annotations and edges after clipping,
`tick` for axis ticks and both domain bounds in the summary, and `mark` for point marks.
Existing one-argument formatters still work. For a half-open interval on a whole-day axis,
subtract one day only for the `end` role to show the last included date in the tooltip,
accessible name and table. Geometry uses the original numeric coordinates. Choose the
time zone, origin and unit in the callback. A formatter that throws or returns blank or non-string text falls back
to the supplied tick label or the locale-formatted number. Negative zero is passed and displayed
as `0`. The interval count stays numeric.
Tick labels use available space between adjacent positions and show an ellipsis when needed.
The full text remains available in the tick's text content and native tooltip. When multiple
ticks share a position, the first supplies the visible label.

Set `shortLabel` to paint a compact annotation inside a segment. Its full text accompanies
the segment name in the tooltip and table even when the interval is too narrow to show it.
Short labels sit at inline start. Set `--lr-time-strip-label-justify: center` to center them.
The rounded, inset surfaces leave the interval fill visible. Use `::part(segment-label)`
and `::part(annotation-text)` to style them.
Use `annotations` to center text over independent intervals, including across segments
and gaps. Each annotation takes `{ start, end, label }`, clips to the visible axis,
and shows an ellipsis when its interval is too narrow. The full label and visible endpoints
appear in the table.

Use `bands` for intervals that share a thin lane. `bandPlacement` (`band-placement`)
accepts `top` or `bottom` (default). `bandLabel` (`band-label`) names the lane in the legend.
The legend counts visible bands separately.

Use `marks` for lines at finite values within the axis. The default `markLabelPlacement`
(`mark-label-placement`) is `none` and draws lines for marks with nonblank names.
Set it to `top` or `bottom` to show labels above or below the plot. A mark with no
nonblank label uses `positionFormatter`, then the locale-formatted number. Neighboring
labels stagger over two rows and use an ellipsis when crowded. The first mark at a
position supplies the visible label. Bands and marks appear in the table even when
there are no segments. The Start column gives the position of a point mark.

The `table` property and attribute default to `disclosure` for a native “Chart data”
disclosure. Set `table="hidden"` to keep the native table available to assistive technology
without a visible control, or use `table="none"` when an equivalent accessible view is
provided elsewhere. The strip summary and inspection remain available in all modes.

**CSS parts:** `base` wraps the named group. `track` contains each focusable `segment`
and its optional `segment-label`. `annotation` spans a labeled interval and `annotation-text` styles its rounded text label.
`tooltip` shows the inspected segment. Each `band` occupies an interval in the
`band-lane`. A `mark` crosses the track at one position. Visible `mark-label`
text appears in the `mark-label-lane`.
`edge` marks an interval and `tick` labels an axis position. `legend` and `summary`
describe the data. `table-disclosure` and `table-summary` style the disclosure and its
trigger. `table` exposes the alternative view, and `empty` displays the empty state.

**Custom properties:** Set `--lr-time-strip-height` (default `var(--lr-size-1-5rem)`)
to change the height of each row. `--lr-time-strip-band-color` (default
`var(--lr-color-text)`) colors the secondary intervals and their legend swatch.

- **`components-data-time-strip-time-strip-contracts`** — Interval, axis position, and segment appearance types.
  Import the types from `@aceshooting/lyra-ui/components/data/time-strip/time-strip.class.js`.

  `TimeStripEdge {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
  }`

  `TimeStripSegment {
    readonly start: number;
    readonly end: number;
    readonly label?: string;
    readonly kind: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: TimeStripHatch | null;
    readonly shortLabel?: string;
  }`
  The segment inherits `start`, `end`, and `label` from `TimeStripEdge`.

  `TimeStripAnnotation {
    readonly start: number;
    readonly end: number;
    readonly label: string;
  }`
  The annotation inherits `start` and `end` from `TimeStripEdge`.

  `TimeStripTick {
    readonly value: number;
    readonly label: string;
  }`

  `TimeStripMark {
    readonly value: number;
    readonly label?: string;
  }`

  `TimeStripBandPlacement` accepts `'top' | 'bottom'`.
  `TimeStripLaneMode` accepts `'single' | 'pack'`.
  `TimeStripMarkLabelPlacement` accepts `'none' | 'top' | 'bottom'`.
  `TimeStripPositionFormatter` takes a numeric position and an optional `TimeStripPositionRole`.
  `TimeStripPositionRole` accepts `'start' | 'end' | 'tick' | 'mark'`.
  `TimeStripTable` accepts `'disclosure' | 'hidden' | 'none'`.
  `TimeStripStyle` accepts `'solid' | 'outline' | 'pattern'`; only a `solid` kind paints a hatch.

  `TimeStripHatch {
    readonly label: string;
    readonly color?: string;
  }`

  `TimeStripKind {
    readonly kind: string;
    readonly label?: string;
    readonly color?: string;
    readonly edgeColor?: string;
    readonly hatch?: TimeStripHatch;
    readonly height?: number;
    readonly style?: TimeStripStyle;
  }`

## `lr-tile-map`

Import `@aceshooting/lyra-ui/components/lr-tile-map.js` to compare regional totals on an equal-square grid. The component draws its own SVG and needs no geometry, tile service or map renderer.

```ts
html`<lr-tile-map label="Orders by country" value-label="Orders" with-data-table
  .regions=${[{ code: 'DE', value: 320 }, { code: 'FR', value: 250 }, { code: 'LU', value: 110 }]}>
</lr-tile-map>`;
```

The `regions` property accepts rows with the following shape.

`TileMapRegion {
  readonly code: string;
  readonly value: number;
  readonly label?: string;
}`

The default `europe` layout and the `world` layout use country codes. `us-states` uses postal abbreviations. Country names follow the effective locale through `Intl.DisplayNames`. A row’s optional `label` overrides the country or US state name. Supply `.tiles=${{ NORTH: [0, 0], SOUTH: [0, 1] }}` for custom positions. Coordinates are zero-based integers up to 63. Every placed code draws a square, with no-data squares for codes without a value, and custom codes take locale names rather than US state names whatever `layout` says. Up to 256 finite values are admitted. An unplaced value remains in the ranked table.

**Properties:**

- `regions: readonly TileMapRegion[] = []` (attribute: false) — at most 256 records, identified by
  case-insensitive code; the first valid duplicate wins
- `layout: TileMapLayout = 'europe'` — `'europe' | 'world' | 'us-states'`, the built-in schematic
  arrangement; ignored while `tiles` is set
- `tiles?: Readonly<Record<string, TileMapPosition>>` (attribute: false) — custom positions keyed by
  uppercase code; `TileMapPosition` is `readonly [column: number, row: number]`. Enumeration stops
  after 4,096 keys (the grid's cell count), and only own data positions are read
- `label: string = ''` — accessible map name, also the visible figure caption; a host `aria-label`
  takes precedence for the plot and table names. Blank or whitespace-only text never names anything:
  the localized `"Map"` names the plot and table and the figure caption stays hidden. An
  authored empty host `aria-label` marks the plot decorative (`aria-hidden`), while the ranked
  table keeps a real caption
- `valueLabel?: string` (attribute `value-label`) — heading for the legend and value column;
  omitted or whitespace-only uses the localized `"Value"`, and an empty string leaves it empty
- `withDataTable: boolean = false` (attribute `with-data-table`) — shows the ranked table visually
- `valueFormatter?: (value: number) => string` (attribute: false) — formats legend endpoints, square
  titles and table values

`regions` and `tiles` are read by identity: reassign them, or call `requestUpdate()` with no
arguments after changing them in place, to refresh the projection.

The legend uses the minimum and maximum plotted values, including negative values. `valueLabel` (`value-label`) labels the legend and the table's value column. `valueFormatter` formats values across the plot, legend and table. The ranked native table is available to screen readers by default. Set `withDataTable` (`with-data-table`) to show it visually. Forced-colors mode always displays the numeric alternative.

### CSS parts

`base` is the figure, `plot` is the SVG grid, and `tile` styles each square. Use `legend` for the scale and `table` for the ranked values. `empty` is the localized message shown when no region can be plotted.

## `lr-pivot-table`

A read-only cross-tab (BI pivot table) that aggregates host records into row and column dimensions
and measures, with subtotals, grand totals, collapsible row groups, sorting by a measure, an optional
field builder, and CSV/TSV export and clipboard copy. Everything runs in the browser; there is no
server engine and no optional peer. Import the types from the registration entry or the package
root:
`LyraPivotField { readonly id: string; readonly label?: string; readonly type?: 'string' | 'number' | 'date'; readonly timeZone?: string; readonly accessor?: (record) => unknown; readonly format?: (value: unknown) => string; readonly order?: 'asc' | 'desc' | 'source' }`,
`LyraPivotMeasure { readonly id: string; readonly aggregation: 'sum' | 'count' | 'avg' | 'min' | 'max' | 'distinct'; readonly field?: string; readonly label?: string; readonly format?: Intl.NumberFormatOptions }`,
`LyraPivotSort { readonly measure: string; readonly direction: 'asc' | 'desc' }`,
`LyraPivotConfigDetail { readonly rows: readonly string[]; readonly columns: readonly string[]; readonly measures: readonly LyraPivotMeasure[]; readonly field: string }`,
`LyraPivotSortDetail { readonly sort: LyraPivotSort | null }`,
`LyraPivotToggleDetail { readonly key: string; readonly path: readonly unknown[]; readonly expanded: boolean }`,
`LyraPivotExportFormat` (`'csv' | 'tsv'`) and `LyraPivotZone` (`'fields' | 'rows' | 'columns' | 'values'`).

| Property | Attribute | Purpose |
| --- | --- | --- |
| `data` | — | `readonly unknown[]`, default `[]`. The records; never mutated. Assign a new array to re-aggregate. |
| `fields` | — | `readonly LyraPivotField[]`, default `[]`. `accessor` defaults to the record's own property named `id`; `type: 'date'` groups into calendar days in `timeZone` (default `'UTC'`); `type: 'number'` groups and orders numeric strings as numbers. |
| `rows` | — | `readonly string[]`, default `[]`. Row field ids, outermost first; at most 32 are nested (later ids are ignored). |
| `columns` | — | `readonly string[]`, default `[]`. Column field ids, outermost first; at most 32 are nested (later ids are ignored). |
| `measures` | — | `readonly LyraPivotMeasure[]`, default `[]`. Empty counts records. |
| `sort` | — | `LyraPivotSort \| null`, default `null`. Orders row members within each parent by that measure's row total. |
| `collapsedKeys` | — | `readonly string[]`, default `[]`. Keys of collapsed row groups, stable across data changes. |
| `label` | `label` | Names the table and its scroll region. A host `aria-label` wins. |
| `withBuilder` | `with-builder` | Shows the field builder. Defaults to `false`; reflects. |
| `maxRenderedRows` | `max-rendered-rows` | Most row members rendered (the grand-total row is extra). Defaults to `500`; at least 1. |
| `maxRenderedColumns` | `max-rendered-columns` | Most value columns rendered, counting each measure. The grand-total columns always render. Defaults to `100`; at least 1. |

Arrays (`data`, `fields`, `rows`, `columns`, `measures`, `collapsedKeys`) are read through their own
data properties only: an accessor-backed entry is skipped, and a revoked proxy or unreadable array
counts as empty. At most 10,000 entries of each config array are read. Each property of a field,
measure or sort object is read once, and one that throws reads as missing. A zero aggregate is
always `0`, never `-0`, so `min` and `max` do not depend on which zero came first.

**Methods:** `exportData(format: 'csv' | 'tsv', options?: LyraCsvTextOptions): string`
serializes the rendered grid: one header row per column field plus a measure row, one leading column
per row field, raw numbers, and guarded spreadsheet formulas. CSV accepts the `delimiter`,
`decimal`, and `lineEnding` options. `delimiter: 'auto'` uses the effective locale's decimal
mark to choose a separator. TSV keeps its tab separator and accepts the same decimal and
line-ending options.
`copy(format = 'tsv'): Promise<LyraClipboardWriteOutcome>` writes it to the clipboard.

**Events:** `lr-pivot-config-request` (cancelable, `{ rows, columns, measures, field }`) and
`lr-pivot-config-change`; `lr-pivot-sort-request` (cancelable, `{ sort }`) and `lr-pivot-sort-change`;
`lr-pivot-toggle-request` (cancelable, `{ key, path, expanded }`) and `lr-pivot-toggle`; `lr-copy`
(`{ ok: true, text }`), or `lr-error` then `lr-copy-error` (`{ ok: false, text, reason, error }`).

**CSS parts:** `base`, `builder`, `zone`, `zone-drop-target`, `zone-label`, `zone-list`,
`zone-empty`, `chip`, `chip-dragging`, `chip-label`, `aggregations`, `aggregation-field`,
`aggregation-label`, `aggregation`, `scroller`, `table`, `corner`,
`row-fields-header`, `column-header`, `column-header-subtotal`, `column-header-total`,
`measure-header`, `measure-header-sorted`, `sort-button`, `sort-icon`, `row`, `row-group`,
`row-total`, `row-header`, `row-header-total`, `toggle`, `toggle-icon`, `row-label`, `cell`,
`cell-total`, `cell-empty`, `limit`, `empty`.

**CSS custom properties:** `--lr-pivot-table-max-block-size` (default `none`),
`--lr-pivot-table-border-color` (`var(--lr-color-border-subtle)`), `--lr-pivot-table-cell-padding`
(`var(--lr-space-xs) var(--lr-space-s)`), `--lr-pivot-table-header-bg`
(`var(--lr-color-surface-raised)`), `--lr-pivot-table-surface` (`var(--lr-color-surface)`),
`--lr-pivot-table-total-bg` (`var(--lr-color-neutral-fill-quiet)`), `--lr-pivot-table-indent`
(`var(--lr-space-m)`), `--lr-pivot-table-control-hover-bg` (`var(--lr-color-brand-quiet)`),
`--lr-pivot-table-chip-bg` (`var(--lr-color-surface)`), `--lr-pivot-table-chip-hover-bg`
(`var(--lr-color-surface-raised)`), `--lr-pivot-table-chip-dragging-bg`
(`var(--lr-color-brand-fill-quiet)`) and `--lr-pivot-table-zone-drop-bg`
(`var(--lr-color-brand-quiet)`).

Aggregation: missing values (`null`, `undefined`, `NaN` and the empty string) are skipped by every
aggregation and grouped into one localized `(blank)` member, ordered last, also under a measure sort.
`sum`, `avg`, `min` and `max` read finite numbers only; numeric strings, infinities and bigints are
skipped whatever the field's `type`, and a cell where nothing qualifies is empty instead of showing a
zero. `count` without a `field` counts records; with one it counts present values. `distinct` counts
distinct present values (Dates by exact time). Totals and subtotals aggregate the underlying records,
so an average total is the average of the records. Only a sum whose true total lies beyond the number
range saturates, in whatever order the records come. Members sort ascending (numbers numerically, text
with the locale's collation) unless the field's `order` says otherwise. At most 100,000 records are
aggregated, with a localized note.

Members keep `1` and `'1'` apart and fold `-0` into `0`. In a `type: 'number'` field numeric strings
join the equal number, and other text keeps its own member after the numbers. Dates (a
`type: 'date'` field, or any Date object) group into calendar days. An instant (a Date, epoch
milliseconds, or a string with an offset) falls on its day in the field's `timeZone`, an IANA name that
defaults to `'UTC'`; an unknown zone also means UTC. An ISO date or date-time string without an offset
keeps the day it spells. The label names that day wherever the viewer is. Dates built from local
parts, such as `new Date(2025, 1, 1)`, need `timeZone` set to the zone they were built in, for example
`Intl.DateTimeFormat().resolvedOptions().timeZone`. A `format` callback receives the day as a Date at
midnight UTC. Group by month or year with an `accessor`.

Validation: fields without a nonblank string id, repeated ids, unknown or repeated `rows`/`columns`
ids (a field listed in both keeps its row placement), measures with an unknown aggregation or field,
and `sum`/`avg`/`min`/`max`/`distinct` measures without a field are skipped. A throwing accessor
reads as a missing value; non-object records are skipped.

The table is a native `<table>` with one header row per column field plus a measure row, and one
row-header column indented by depth. Every data cell carries a `headers` list naming its row, its
ancestor rows, every column level and its measure; ids are generated, never taken from your data.
Group rows show their subtotals and a disclosure button with `aria-expanded`; with at least two
column fields, every outer column member also gets a subtotal column. The disclosure buttons share
one tab stop: ArrowUp/ArrowDown and Home/End move between them, ArrowRight expands, ArrowLeft
collapses or moves to the parent (swapped under right-to-left layout), and Enter or Space toggles.
The measure headers of the grand-total column sort the rows (none, ascending, descending) and carry
`aria-sort`. The header row and row-header column stay pinned inside the table's own scroller, which
becomes a labelled, keyboard-scrollable region while it overflows; a narrow allocation scrolls there
instead of widening the page. Numbers format with the element's locale and each measure's `format`
(counts default to whole numbers, other values to at most two fraction digits). Member labels use
the field's `format`, else the locale's number or medium date format (localized words for booleans),
inside `<bdi>`.

Every user change is proposed first. Unless a request listener calls `preventDefault()`, the table
assigns a NEW value to `rows`/`columns`/`measures`, `sort` or `collapsedKeys` (your arrays are never
mutated) and fires the settled event. A host that prevents a request can apply it itself by
assigning the property, now or after saving. A listener that disconnects the table or reassigns the
property cancels the proposal. Builder proposals carry only the valid ids.

With `with-builder`, the field builder lists Fields, Rows, Columns and Values as chips with one tab
stop. Arrow keys move between chips (left and right within an area, swapped under right-to-left
layout; up and down to the neighbouring area). Control or Command with ArrowUp or ArrowDown moves a
chip to the previous or next area; with ArrowLeft or ArrowRight it reorders the chip within its
area. Delete or Backspace removes it. A field moved into Values becomes a `sum` (number fields) or
`count` measure with id `<field>:<aggregation>`, and shows in Fields again. Each area is a `listbox`
of `option` chips, so screen readers pass the keys through; the Values area adds one labelled
aggregation `<select>` per field-backed measure beside its chips. Removing the measure `sort` refers
to also clears `sort` and fires `lr-pivot-sort-change`. Chips also drag by mouse, pen or touch, so a
touch that starts on a chip moves it instead of scrolling the page; Escape, a cancelled
pointer, a lost capture, turning `with-builder` off, or a change that removes the dragged chip
abandons the drag. When a change removes the focused chip or disclosure button, focus moves to the
same field's chip (else a neighbour) or to the nearest visible parent group, unless focus has
already moved to another control. Each applied change is announced through the shared
polite live region, and a prevented one the host did not apply is announced as not applied.

For a visible copy control, compose `lr-copy-button` and let the table supply the text:

```html
<lr-copy-button id="copy" copy-label="Copy table"></lr-copy-button>
<lr-pivot-table id="sales" label="Revenue by region"></lr-pivot-table>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-pivot-table.js';
  import '@aceshooting/lyra-ui/components/lr-copy-button.js';
  const table = document.querySelector('#sales');
  table.fields = [
    { id: 'region', label: 'Region' },
    { id: 'year', label: 'Year', type: 'number' },
    { id: 'revenue', label: 'Revenue', type: 'number' },
  ];
  table.data = [
    { region: 'North', year: 2024, revenue: 120 },
    { region: 'South', year: 2025, revenue: 95 },
  ];
  table.rows = ['region'];
  table.columns = ['year'];
  table.measures = [{ id: 'revenue', field: 'revenue', aggregation: 'sum' }];
  document.querySelector('#copy').valueProvider = () => table.exportData('tsv');
</script>
```

## `lr-data-view`

Import `@aceshooting/lyra-ui/components/lr-data-view.js` to show one dataset as a table, a bar chart or a pie chart from icon-only header toggles, with a value-column picker and a download menu that follows the active view. It composes `lr-widget`, `lr-table`, `lr-lite-chart` (peer-free SVG), `lr-select` and `lr-export-button`; everything but the widget registers on first use, so a panel that never leaves its table never loads the chart.

```ts
html`<lr-data-view label="Sales by region" value-column="revenue"
  .columns=${[
    { id: 'region', label: 'Region' },
    { id: 'revenue', label: 'Revenue', format: (value) => `€${value}` },
    { id: 'margin', label: 'Margin %', additive: false },
  ]}
  .rows=${[{ region: 'North', revenue: 1200, margin: 12 }, { region: 'South', revenue: 800, margin: -3 }]}
  @lr-data-view-change=${(event) => console.log(event.detail.view)}>
</lr-data-view>`;
```

`LyraDataViewColumn` is `{ id, label?, type?: 'text' | 'number', additive?: boolean, format?: (value) => string }`. Each column reads its row's own data property `id`. Without `type`, a column is numeric when at least one cell is present and all present cells are finite numbers (`null`, `undefined` and `''` are missing); strings are never parsed. The label column is `labelColumn` or the first non-numeric column, and the other numeric columns are the value choices (`numericColumns`). The table end-aligns and locale-formats every numeric column other than the label column, including on an all-numeric dataset that has no label column and therefore no chart.

A chart is offered only when the data suits it (`availableViews`). The bar chart needs a label column and a value column with a finite value; negatives are fine. The pie chart needs an additive column (`additive` not `false`) whose finite values are non-negative and have a finite positive total. Missing and non-finite values are skipped, never drawn as zero. Each chart plots `valueColumn` when it suits that chart, else its first suitable column. In a chart view with two or more suitable columns, the `column-picker` lists only those. Beyond `maxSlices` the pie keeps the largest slices, largest first, and adds one localized "Others" slice (`dataViewOthers`) holding the rest. The toggles render only when two or more views are available.

`view` is the requested view and the component never rewrites it. While the data or `views` rule it out, the table shows (`activeView`), and the chart returns when the data suits it again. Toggling and picking go through cancelable requests; programmatic writes are silent. A committed toggle is announced through the shared live region, and focus stays on the pressed toggle. Events of the composed children stay inside the component; requests and export events from content slotted into `empty` or `actions` (for example a nested `lr-widget`) pass through untouched. `.strings` overrides are forwarded to every composed child.

Downloads: the data as CSV or an Excel workbook (XLSX) in every view, with the raw cell values of every column (never `format`), and the active chart as SVG or PNG. The SVG download is the chart's standalone form (`exportStandaloneSvg()` on `lr-lite-chart`): live colors and fonts are resolved into it, so the file renders the same in any viewer. PNG first tries the chart's `exportData('png')` and awaits `snapshotPng()` when the synchronous result is empty. An SVG or PNG download requested while an update is pending waits for it, so data changed just before the click exports the newly rendered chart; a download in a document without a browsing context fails with `lr-export-error`. A failed download fires `lr-export-error` and uses the localized `exportFailed` announcement. `exportData('csv' | 'svg', { delimiter, lineEnding, standalone })` returns the same text synchronously (`''` for SVG while the table shows); SVG is the chart's raw rendered markup unless `standalone: true` requests the downloaded standalone form. Rows and columns are read, never mutated.

Sorting, pagination controls, multiple series and chart styling stay with `lr-table` and `lr-lite-chart`; compose those directly when a panel needs them.

**Properties:**

- `rows: readonly LyraDataViewRow[] = []` (attribute: false) — records, at most 10,000; assign a new
  array to publish a change
- `columns: readonly LyraDataViewColumn[] = []` (attribute: false) — display order; blank and repeated
  ids are skipped, first wins
- `views: readonly LyraDataViewKind[] = ['table', 'bar', 'pie']` — attribute: a space-separated
  list; the table stays the fallback even when omitted. An assigned array is read once through its
  own data entries (no getters or iterators) into a frozen, deduplicated subset in table, bar, pie
  order; unknown entries are skipped and a non-array or unreadable value offers every view.
  Mutating the assigned array afterwards changes nothing: assign a new array
- `view: LyraDataViewKind = 'table'` (reflected) — the requested view, `'table' | 'bar' | 'pie'`;
  an unknown value becomes `'table'` and the attribute is repaired to match
- `activeView: LyraDataViewKind` (read-only) — `view` when available, else `'table'`
- `availableViews: readonly LyraDataViewKind[]` (read-only) — offered and suited to the data
- `numericColumns: readonly string[]` (read-only) — ids of the value choices
- `resolvedValueColumn: string | undefined` (read-only) — the column the active chart plots
- `labelColumn: string | null = null` (attribute `label-column`)
- `valueColumn: string | null = null` (attribute `value-column`) — updated by a committed pick
- `maxSlices: number = 6` (attribute `max-slices`) — pie slices including "Others", clamped 2–50
- `label: string = ''`, `sublabel: string = ''`, `headingLevel: LyraHeadingLevel | null = null`
  (attribute `heading-level`) — the panel title, also the start of each chart's accessible name
- `chartHeight: string = ''` (attribute `chart-height`) — explicit chart height. When unset, `--lr-data-view-chart-height` defaults to `var(--lr-size-16rem)`.
- `expandable: boolean = false` — shows the widget’s fullscreen control.
- `filename: string = 'data'` — download base name, without extension
- `delimiter: LyraDataViewDelimiter = ','` — CSV separator: `','`, `';'`, `'\t'` (attribute `tab`)
  or `'auto'` (`';'` where the locale writes a decimal comma)
- `bom: boolean = false` — prepends a UTF-8 byte-order mark to the CSV download
- `withoutExport: boolean = false` (attribute `without-export`, reflected) — removes the download menu

**Events:** `lr-data-view-change-request` (cancelable) and `lr-data-view-change`, `detail: { view, previousView }`; `lr-data-view-column-change-request` (cancelable) and `lr-data-view-column-change`, `detail: { column, previousColumn }`; `lr-export-request` (cancelable, `detail: { format, view }` with `format` `'csv' | 'xlsx' | 'svg' | 'png'`), `lr-export-complete` (`detail: { format }`) and `lr-export-error` (`detail: { format, error }`).

The named `actions` slot places custom controls before the download button. The `empty` slot supplies a message for an empty dataset. Both can change after mount.

The table shell renders on the server. Fitted chart geometry and the default export control become available after hydration.

### CSS parts

`base` is the composed `lr-widget` and `view` wraps the active view. `table` is the `lr-table`, `chart` the `lr-lite-chart`, `toolbar` the row above a chart holding the `column-picker` (`lr-select`), and `export` the header's `lr-export-button`. The `empty` part exposes custom empty content.

### Localization

`dataViewTable`, `dataViewBarChart` and `dataViewPieChart` name the toggles; `dataViewViewChanged` (`Showing {view}`) is the announcement; `dataViewValueColumn` labels the picker; `dataViewOthers` names the grouped slice; `dataViewExportCsv`, `dataViewExportXlsx`, `dataViewExportSvg` and `dataViewExportPng` label the download formats. All are translated in every catalog.

When a signed or non-additive selection only suits bars, the pie chooses its first suitable column. Switching back restores the bar selection.

The XLSX choice loads the optional `xlsx` peer on demand. Workbook cells preserve finite numbers and booleans. Missing and non-finite numbers stay blank, and formula-looking strings remain literal text. Workbook export accepts up to 250,000 cells including headers, 32,767 UTF-16 code units per text cell, and 4,000,000 text code units in total. Exceeding a limit reports an export error before serialization. Install the supported SheetJS release with `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. An unavailable writer shows a localized export error. To supply an application-specific download, cancel `lr-export-request` for `xlsx`.

For spreadsheet-compatible CSV files, set `delimiter="auto"` to use the effective locale’s separator and decimal mark. The synchronous `exportData('csv', options)` method accepts shared delimiter, decimal and line-ending options. Both APIs export only the configured columns and each row’s own data fields.

## `lr-kanban`

An accessible multi-column board with optional swimlanes, work-in-progress limits, keyboard and
pointer card movement, and windowed rendering of long columns. Import the types from the
registration entry or the package root:
`LyraKanbanColumn { readonly id: string; readonly label: string; readonly limit?: number }`,
`LyraKanbanLane { readonly id: string; readonly label: string }`,
`LyraKanbanCard { readonly id: string; readonly column: string; readonly lane?: string; readonly label: string; readonly description?: string; readonly disabled?: boolean }`,
`LyraKanbanPlacement { readonly column: string; readonly lane: string | null; readonly index: number }`,
`LyraKanbanMoveDetail { readonly card: string; readonly from: LyraKanbanPlacement; readonly to: LyraKanbanPlacement; readonly overLimit: boolean }`,
`LyraKanbanCardContext { readonly column: string; readonly lane: string | null; readonly index: number; readonly total: number; readonly grabbed: boolean }`
and `LyraKanbanCardRenderer = (card: LyraKanbanCard, context: LyraKanbanCardContext) => unknown`.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `columns` | — | `readonly LyraKanbanColumn[]`, default `[]`, in display order. |
| `lanes` | — | `readonly LyraKanbanLane[]`, default `[]`. Empty shows one band with no lane labels. |
| `cards` | — | `readonly LyraKanbanCard[]`, default `[]`. Order within a cell follows this array. Item objects keep their identity. |
| `renderCard` | — | Optional `(card, { column, lane, index, total, grabbed }) => unknown` that replaces the default `label` and `description`. |
| `label` | `label` | Names the board. A host `aria-label` wins; unset, the board is unnamed. |
| `disabled` | `disabled` | Blocks picking cards up. Cards stay focusable. Defaults to `false`; reflects. |
| `enforceLimits` | `enforce-limits` | Refuses, and announces, a move that would take a column past its `limit`. Defaults to `false`. |
| `virtualizeThreshold` | `virtualize-threshold` | A cell with more cards than this renders a window of them. `0` turns windowing off. Defaults to `100`. |

**Events:** `lr-card-move-request` — cancelable, fired before a move with `{ card, from, to, overLimit }`.
`from` and `to` are `{ column, lane, index }`; `lane` is `null` without lanes, and `to.index` counts
the target cell without the moved card. `lr-card-move` — the same detail, fired after the board
assigned the new `cards` array.

A moving card returns to where it started when the host disables it or the board, or truncates
`cards`, mid-move. Its preview index follows a target cell that shrinks, and a move into a column or
lane the host removed is never committed. A disabled card never paints the hover fill. A move keeps
repeated references to the same card object and any skipped records that share the moved card's
id, so the moved card stays the one admitted.

**CSS parts:** `base`, `board`, `column`, `column-over-limit`, `column-header`, `column-label`,
`column-count`, `limit-status`, `cell`, `lane-label`, `cards`, `card`, `card-grabbed`,
`card-disabled`, `content`, `card-label`, `card-description`, `empty`, `limit`. An over-limit column
also carries `data-over-limit`, and a moving card carries `data-grabbed`.

**CSS custom properties:** `--lr-kanban-gap` (default `var(--lr-space-s)`),
`--lr-kanban-column-min-inline-size` (`var(--lr-size-16rem)`), `--lr-kanban-column-bg`
(`var(--lr-color-neutral-fill-quiet)`), `--lr-kanban-column-radius` (`var(--lr-radius-container)`),
`--lr-kanban-column-padding` (`var(--lr-space-s)`), `--lr-kanban-card-bg`
(`var(--lr-color-surface)`), `--lr-kanban-card-hover-bg` (`var(--lr-color-surface-raised)`),
`--lr-kanban-card-border-color` (`var(--lr-color-border)`), `--lr-kanban-card-radius`
(`var(--lr-radius)`), `--lr-kanban-card-padding` (`var(--lr-space-s)`),
`--lr-kanban-card-grabbed-bg` (`var(--lr-color-brand-fill-quiet)`),
`--lr-kanban-card-grabbed-border-color` (`var(--lr-color-brand)`), `--lr-kanban-over-limit-color`
(`var(--lr-color-danger-on-quiet)`), `--lr-kanban-over-limit-bg`
(`var(--lr-color-danger-fill-quiet)`), `--lr-kanban-over-limit-border-color`
(`var(--lr-color-danger)`) and `--lr-kanban-cell-max-block-size` (`var(--lr-size-32rem)`).

A card sits in the cell named by its `column` and, while `lanes` is non-empty, its `lane`. The
first column, lane and card per id wins; a record without a nonblank string id is skipped, a card
naming an unknown column (or, with lanes, an unknown lane) is not shown, and a blank label falls
back to the id. The card's `label` names it in every announcement, including with `renderCard`.
When `cards` exceeds the 10,000-entry collection limit, the first 10,000 render with a localized
`limit` note, and no card can be moved: a commit would drop the entries past the limit.

Every move is proposed first. Unless an `lr-card-move-request` listener calls `preventDefault()`,
the board assigns a new `cards` array — the moved card becomes a shallow copy with its new
`column` (and `lane`), every other entry keeps its identity, and your array is never mutated — and
then fires `lr-card-move`. A host that prevents the request can apply the move itself, at once or
after saving, by assigning `cards`; a prevented move the host did not apply is announced as not
applied. A drop on the starting position fires nothing. A listener that disconnects or disables the
board, or replaces its `cards`, `columns` or `lanes`, cancels the move; `lr-card-move` then does
not fire. If the host changes `cards` while a card is held, the move starts from the card's new
place, and a focused card the host moves keeps focus.

Keyboard: the board is one tab stop. Arrow keys move between cards (up and down through a column
and its lanes, left and right across columns, swapped under right-to-left layout), and Home and
End reach the ends of a cell. Space or Enter picks the focused card up; arrow keys then move it,
Space or Enter drops it, and Escape (on any card), focusing another card or leaving the board
returns it. Trying to pick up a disabled card, or any card of a disabled board, announces that it
cannot be moved; disabling the board while a card is held returns it. Each step is announced
through the shared polite live region, and every card is described by localized keyboard help.
Keys and presses on controls inside a card belong to those controls. Pointer: drag a card with
the primary mouse or pen button; releasing drops it, and a cancelled gesture, a lost pointer
capture or Escape returns it, swallowing the click the release would otherwise produce. The board
does not auto-scroll while dragging: drop within the visible area, or use the keyboard.
Touch input scrolls the board; set `touch-action: none` on `::part(card)` to drag by touch.

A column `limit` must be a whole number at or above zero. Its header then shows the card count
against the limit, counted across every lane. Once the count exceeds the limit, the column shows
a localized over-limit status. A move within a card's own column never changes the count, so it
is never over the limit, even in a column that already is. With `enforce-limits`, a keyboard user
keeps holding a refused card to choose another place, and a pointer drop returns it.

A cell holding more than `virtualize-threshold` cards scrolls on its own, capped by
`--lr-kanban-cell-max-block-size`, and renders only the cards near its viewport. Every card carries
`aria-setsize` and `aria-posinset`. The moving card (or else the board's tab stop) is also
rendered at its own offset when it lies outside the scrolled-to cards, so the board always keeps
one tab stop.

`renderCard` output renders in the card's `content` part inside the board's shadow root, so page
styles do not reach it: style it through `::part(content)`, inherited properties, or elements that
carry their own styles. Columns stack below a 30rem allocation.

```html
<lr-kanban id="board" label="Release board"></lr-kanban>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-kanban.js';
  const board = document.querySelector('#board');
  board.columns = [
    { id: 'todo', label: 'To do', limit: 4 },
    { id: 'doing', label: 'In progress', limit: 2 },
    { id: 'done', label: 'Done' },
  ];
  board.cards = [
    { id: 'a', column: 'todo', label: 'Draft release notes' },
    { id: 'b', column: 'doing', label: 'Pointer drag' },
  ];
  board.addEventListener('lr-card-move', () => localStorage.setItem('board', JSON.stringify(board.cards)));
</script>
```

## `lr-scheduler`

Day, week and work-week time-grid views of the same events `lr-calendar` shows by month. The
component never changes `events`: create, move and resize gestures end in cancelable request
events the host applies by assigning a new array.

`SchedulerView` accepts `'day' | 'week' | 'work-week'`.

**Events data.** `events: SchedulerEvent[] = []` (attribute: false). A `SchedulerEvent` is an
`lr-calendar` `CalendarEvent` (`id?`, `date`, `title`, `color?`, `textColor?`, `data?`) plus
`end?` and `allDay?`, which `lr-calendar` ignores, so one array feeds both components without
conversion. `date` and `end` accept a `Date`, epoch milliseconds, an ISO day (`YYYY-MM-DD`, an
all-day event) or an ISO date-time; a zone-less date-time is a wall time in `timeZone`, `Z` or a
numeric offset makes it an instant. `end` is exclusive (an all-day event ending `2026-03-13` covers
the days before it); without an end, or with one not after the start, an all-day event lasts one
day and a timed event one slot. Rows without a usable `date` or a non-blank `title` are omitted.
Input keeps the first 10,000 records by identity; at most 500 events mount per view, and a
localized `limit` notice reports omitted input either way. Assign a new array to update. Parts of
an event outside the visible hours are not drawn; timed events lasting several days draw one
segment per day.

**Types** (import from `@aceshooting/lyra-ui/components/lr-scheduler.js`):

`SchedulerEvent extends CalendarEvent { readonly id?: string; readonly date: string | number | Date; readonly title: string; readonly color?: string; readonly textColor?: string; readonly data?: unknown; readonly end?: string | number | Date; readonly allDay?: boolean }`

`SchedulerCreateDetail { readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly startDay?: string; readonly endDay?: string }`

`SchedulerChangeDetail { readonly event: SchedulerEvent; readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`

**Properties:**

- `view: 'day' | 'week' | 'work-week' = 'week'` (reflected) — `work-week` drops the locale's
  weekend days (from `Intl.Locale` week data; Saturday and Sunday when unavailable).
- `viewDate: string = ''` (attribute `view-date`) — ISO day the view shows or contains; empty or
  invalid means today in `timeZone`. Navigation writes it. When it is empty, server-rendered markup
  hydrates on the server's day, then switches to the browser's clock; the current-time line appears
  after hydration.
- `firstDayOfWeek: 'auto' | 'sun' … 'sat' = 'auto'` (attribute `first-day-of-week`) — as in
  `lr-calendar`.
- `timeZone: string = ''` (attribute `time-zone`) — IANA zone for positions, labels, today and the
  current-time line; empty or unknown uses the runtime's zone. Day columns are civil days, so
  daylight-saving days keep one column. A wall time skipped by a forward change resolves to the
  change itself and a repeated one to its earlier instant, so later wall times never map to earlier
  instants; skipped slots are `aria-disabled`, show no hover or press feedback, and the keyboard
  steps over them (the slot grid's tab stop rests on the nearest slot that was not skipped, also
  after a change of zone, day range or slot length), and
  every request ends at least one slot after it starts.
- `slotDuration: number = 30` (attribute `slot-duration`) — minutes per slot, normalized to the
  nearest of 5, 10, 15, 20, 30 or 60. Drags and picked-up events snap to it; the keyboard slot grid's
  rows are never shorter than 15 minutes (96 rows a day).
- `dayStartHour: number = 0`, `dayEndHour: number = 24` (attributes `day-start-hour`,
  `day-end-hour`) — visible hours; an inverted pair shows the whole day.
- `businessHoursStart: number = 9`, `businessHoursEnd: number = 17` (attributes
  `business-hours-start`, `business-hours-end`) — time outside is shaded (`off-hours`); the grid
  first scrolls to the start.
- `editable: boolean = false` (reflected) — enables the create, move and resize requests.
- `withoutHeader`, `withoutNavigation`, `withoutNowIndicator: boolean = false` (attributes
  `without-header`, `without-navigation`, `without-now-indicator`).
- `accessibleLabel?: string` (attribute `aria-label`) — a host `aria-label` wins, else the
  localized "Scheduler" (also for a whitespace-only value); an explicit empty string leaves the
  scheduler unnamed.

**Methods:** `refreshTheme()` re-derives readable text colours of coloured events after an inline
token change (theme attribute and colour-scheme changes are picked up automatically).

**Events:**

- `lr-event-select` — `{ event }`, the caller's record (same name and detail as `lr-calendar`).
- `lr-date-select` — `{ date }`: a day header was activated.
- `lr-range-change` — `{ viewDate, start, end }` (ISO days, `end` inclusive): navigation changed
  the visible days; fetch that range here.
- `lr-event-create` — cancelable, `{ start: Date, end: Date, allDay, startDay?, endDay? }`.
- `lr-event-move` — cancelable, `{ event, start, end, allDay, previousStart, previousEnd, startDay?, endDay? }`.
- `lr-event-resize` — cancelable, same detail; only a timed event's end changes.

All-day proposals also carry ISO `startDay` and exclusive `endDay`; store those (not `start`, which
is midnight in `timeZone`) so the record stays all-day on the same days. Unless a listener calls
`preventDefault()`, the proposal stays drawn as pending (`event-pending` part, `data-pending="true"`)
and is announced as requested until `events`, `view`, `viewDate` or `timeZone` next changes or the
element leaves the document; a prevented request restores the original placement and announces the
cancellation. New `events` during a drag or keyboard pick-up keep following the same event (by
identity, then `id`) or abandon the gesture when it is gone. A requested new event still drawn as
pending is not a record yet and cannot be picked up. A picked-up event's arrow moves stop at the
visible hours and days; a timed move across midnight carries focus to the next day, which the
collapsed layout then shows.

```js
scheduler.addEventListener('lr-event-move', (event) => {
  const { event: record, start, end, allDay, startDay, endDay } = event.detail;
  const placement = allDay ? { date: startDay, end: endDay, allDay: true } : { date: start, end, allDay: false };
  scheduler.events = scheduler.events.map((item) => item === record ? { ...item, ...placement } : item);
});
```

**Pointer** (`editable`): drag over empty time to select a range; drag an event to move it across
times and days (all-day bars move across days); drag its bottom `event-resize-handle` to change its
end. A press without movement selects the event. `pointercancel`, lost pointer capture and Escape
abandon the gesture. On touch, a press on an event pans the grid (tap still selects) and a tap on
empty time requests a one-slot event; move and resize on touch through the keyboard model or your
own controls.

**Keyboard:** events are one tab stop — ArrowUp/ArrowDown previous/next event in time,
ArrowLeft/ArrowRight nearest event on an earlier/later day (mirrored under RTL), Home/End first/last,
Enter or Space selects. With `editable`, Space picks the focused event up: arrows move it by a slot
or a day, Shift+ArrowUp/ArrowDown change a timed event's end, Space or Enter drop it, Escape
cancels. The slot grid (`slots`, `role="grid"`, `editable` only) is a second tab stop: arrows move,
Shift+ArrowUp/ArrowDown extend the selection, Enter or Space request it, Escape collapses it (an
Escape with nothing to collapse is left to the page).
PageUp/PageDown show the previous/next period.

**Overlap layout:** overlapping timed events share their cluster's width in columns, and an event
widens into following columns no overlapping event uses. All-day events pack into at most three
lanes; a day's remaining all-day events collapse behind a localized "+N more" disclosure button
(`all-day-limit`, `aria-expanded`) that shows every lane, then reads "Show less". Collapsed bars
are left out of the keyboard order.

**Responsive:** below a 30rem allocation, week views show one day column; the day headers stay as
a compact strip of `aria-pressed` toggles (the attribute is present only while collapsed) that
choose the shown day, and keyboard movement to another day shows that day. The events and slot-grid
tab stops stay on the shown day.

**Forced colors:** events keep an outline, the selected slot range and the current-time line use
`Highlight`, and off-hours keep a dashed edge.

**CSS parts:** `base`, `limit`, `header`, `navigation`, `nav`, `previous-button`, `next-button`,
`today-button`, `nav-glyph`, `title`, `day-headers`, `corner`, `day-header` (with
`day-header-today`, `day-header-active`), `day-header-weekday`, `day-header-date`, `all-day-row`,
`all-day-label`, `all-day`, `all-day-event`, `all-day-limit`, `body`, `time-gutter`, `time-label`,
`slots`, `slot` (with `slot-selected`), `columns`, `day-column`, `off-hours`, `event` (with
`event-preview`, `event-pending`), `event-title`, `event-time`, `event-resize-handle`,
`now-indicator`.

**CSS custom properties:** `--lr-scheduler-slot-block-size` (`var(--lr-size-1-5rem)`),
`--lr-scheduler-time-gutter-inline-size` (`var(--lr-size-4rem)`),
`--lr-scheduler-body-max-block-size` (`var(--lr-size-36rem)`), `--lr-scheduler-gridline-color`,
`--lr-scheduler-hour-line-color`, `--lr-scheduler-off-hours-bg` (`var(--lr-color-surface-container-low)`), `--lr-scheduler-slot-hover-bg`,
`--lr-scheduler-selection-bg`, `--lr-scheduler-event-bg`, `--lr-scheduler-event-color`,
`--lr-scheduler-event-hover-tint`, `--lr-scheduler-event-radius`, `--lr-scheduler-now-color`,
`--lr-scheduler-today-color`, `--lr-scheduler-day-header-hover-bg`,
`--lr-scheduler-day-header-active-bg`, `--lr-scheduler-nav-hover-bg`.

Event text: `textColor` wins; otherwise an event with a `color` gets a readable foreground derived
from its fill, as in `lr-calendar`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-scheduler.js';
</script>

<lr-scheduler view="week" time-zone="Europe/Paris" editable></lr-scheduler>
<script type="module">
  const scheduler = document.querySelector('lr-scheduler');
  scheduler.events = [
    { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
    { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
  ];
  scheduler.addEventListener('lr-event-create', (event) => {
    const { start, end } = event.detail;
    scheduler.events = [...scheduler.events, { date: start, end, title: 'New meeting' }];
  });
</script>
```

## `lr-gantt`

A Gantt chart: a task table beside a horizontal time chart of hierarchical tasks, with
dependency connectors, progress, milestones and a resource timeline view of the same records. The
component never schedules and never changes its inputs: move, resize, progress and reassignment
gestures end in cancelable request events the host applies by assigning a new array.

`GanttView` accepts `'tasks' | 'resources'`; `GanttScale` accepts
`'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'`.

**Tasks data.** `tasks: GanttTask[] = []` (attribute: false). `id` is required and unique (records
without one, and later records repeating one, are omitted). `start` is inclusive and `end`
exclusive; both accept a `Date`, epoch milliseconds, an ISO day (`YYYY-MM-DD`, a day task that
snaps and reports in whole days) or an ISO date-time (a zone-less one is a wall time in
`timeZone`). A task without an `end`, with an end not after its start, or with `milestone: true` is
a milestone diamond. A task whose `start` cannot be parsed keeps its table row with no bar
(`data-unscheduled="true"`). `parent` builds the tree; a dangling or cyclic parent makes the task a
root and trees deeper than 32 levels attach deeper tasks at level 32. A parent without its own
dates spans its children; its progress without its own value is its leaves' progress weighted by
duration (milestones weigh nothing). Every civil day is one equal-width unit, so daylight-saving
days do not change the geometry. Input keeps the first 10,000 records; a localized `limit` notice
reports the rest. Assign a new array to update.

**Types** (import from `@aceshooting/lyra-ui/components/lr-gantt.js`):

`GanttTask { readonly id: string; readonly title: string; readonly start?: string | number | Date; readonly end?: string | number | Date; readonly milestone?: boolean; readonly parent?: string; readonly resourceId?: string; readonly progress?: number; readonly collapsed?: boolean; readonly critical?: boolean; readonly color?: string; readonly textColor?: string; readonly data?: unknown }`

`GanttDependency { readonly from: string; readonly to: string; readonly type?: GanttDependencyType; readonly data?: unknown }`
with `GanttDependencyType = 'finish-to-start' | 'start-to-start' | 'finish-to-finish' | 'start-to-finish'`.

`GanttResource { readonly id: string; readonly name: string; readonly color?: string; readonly data?: unknown }`

`GanttColumn { readonly field: GanttColumnField; readonly label?: string; readonly width?: string }`
with `GanttColumnField = 'title' | 'start' | 'end' | 'duration' | 'progress' | 'resource'`.

`GanttMoveDetail { readonly task: GanttTask; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly resourceId?: string; readonly previousResourceId?: string; readonly startDay?: string; readonly endDay?: string }`

`GanttResizeDetail { readonly task: GanttTask; readonly edge: 'start' | 'end'; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`

**Properties:**

- `dependencies: GanttDependency[] = []` (attribute: false) — orthogonal connectors in
  `view="tasks"` for visible dependencies touching the mounted row window, default type
  `finish-to-start`; dangling endpoints and self-edges are omitted, at most 20,000 are used. A
  violated dependency gets the `dependency-conflict` part and is described as not satisfied. Each
  bar's description lists what it depends on and what it blocks in both views.
- `resources: GanttResource[] = []` (attribute: false) — rows of the resource view, in order (at
  most 1,000); a last "Unassigned" row collects tasks without a known `resourceId`.
- `columns: GanttColumn[] = [{ field: 'title' }, { field: 'start' }, { field: 'end' }]`
  (attribute: false) — at most six from the fixed field set, duplicates dropped; the title column
  is always first. `label` overrides the localized header, `width` is a CSS length.
- `view: 'tasks' | 'resources' = 'tasks'` (reflected) — the task tree, or one row per resource with
  its leaf tasks and milestones packed into lanes.
- `scale: 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year' = 'day'` (reflected) — the unit of
  the two-tier time header; zooming writes it.
- `rangeStart: string = ''`, `rangeEnd: string = ''` (attributes `range-start`, `range-end`) — ISO
  day or date-time bounds of the chart; empty, invalid or inverted bounds derive the range from the
  tasks (one unit before the unit containing the earliest, two after the unit containing the
  latest).
- `timeZone: string = ''` (attribute `time-zone`) — IANA zone for positions, labels and today;
  empty or unknown uses the runtime's zone.
- `firstDayOfWeek: 'auto' | 'sun' … 'sat' = 'auto'` (attribute `first-day-of-week`) — week ticks
  and snapping; `auto` follows the locale.
- `editable: boolean = false` (reflected) — enables move, resize, progress and reassignment
  requests.
- `selectedId: string = ''` (attribute `selected-id`) — the selected task; selection writes it.
- `tableInlineSize: string = ''` (attribute `table-inline-size`) — CSS width of the table; empty
  uses `--lr-gantt-table-inline-size`. The splitter writes it.
- `withoutTable`, `withoutHeader`, `withoutDependencies`, `withoutTodayMarker`,
  `withoutNonWorkingDays: boolean = false` (attributes `without-table`, `without-header`,
  `without-dependencies`, `without-today-marker`, `without-non-working-days`). Without the table,
  titles stay available to assistive technology as row headers.
- `accessibleLabel: string = ''` (attribute `aria-label`) — a host `aria-label` wins, else the
  localized "Gantt chart".

**Methods:** `scrollToDate(value, { align?: 'start' | 'center' })`, `scrollToTask(id)` (expands its
ancestors), `expandAll()`, `collapseAll()`. Smooth scrolling stops under reduced motion.

**Events:**

- `lr-task-select` — `{ task }`, the caller's record.
- `lr-task-toggle` — `{ task, expanded }`: a parent row was expanded or collapsed.
- `lr-task-move` — cancelable, `GanttMoveDetail`; in the resource view a vertical move also carries
  `resourceId` and `previousResourceId`.
- `lr-task-resize` — cancelable, `GanttResizeDetail`.
- `lr-task-progress` — cancelable, `{ task, progress, previousProgress }` (0–1).
- `lr-scale-change` — `{ scale, previousScale }`: zooming changed the scale.
- `lr-range-change` — `{ start: Date, end: Date }`: the visible time span settled after scrolling
  or zooming.
- `lr-table-resize` — `{ inlineSize }`: the splitter resized the table.

Day-task proposals also carry ISO `startDay` and exclusive `endDay`; store those so the record stays
a day task. Unless a listener calls `preventDefault()`, the proposal stays drawn as pending
(`bar-pending` part, `data-pending="true"`) until `tasks` is next assigned; a prevented request
restores the original placement and announces the cancellation. Moving a task never moves its
successors or children.

```js
gantt.addEventListener('lr-task-move', (event) => {
  const { task, start, end, startDay, endDay, resourceId } = event.detail;
  const placement = startDay ? { start: startDay, end: endDay } : { start, end };
  gantt.tasks = gantt.tasks.map((item) => item === task
    ? { ...item, ...placement, ...(resourceId ? { resourceId } : {}) }
    : item);
});
```

**Pointer** (`editable`): drag a bar to move it (vertically in the resource view to reassign it),
its `resize-handle-start`/`resize-handle-end` to change an edge, its `progress-handle` to change
progress. The progress handle follows the progress along the bar's lower edge but stops short of the
resize handles, so all three stay reachable at 0% and 100%; an editable chart leaves a little space
below its last row for it. Summary bars and milestones only move. Moves snap per scale (15 minutes at `hour`, an
hour at `day`, a day at `week`/`month`, a week at `quarter`, a month at `year`; day tasks never
finer than a day). A press without movement selects. `pointercancel`, lost pointer capture, Escape
and disconnection abandon the gesture without an event; dragging near the chart edge scrolls it.
Ctrl or Meta with the wheel zooms around the pointer.

**Keyboard:** the table and chart are one `treegrid` (`grid` in the resource view) with one tab
stop. Arrows move between cells and rows (left/right mirror under RTL); on a parent's title, Right
expands then enters the first child and Left collapses then moves to the parent; Home/End first/last
cell, Ctrl+Home/End first/last row, PageUp/PageDown by a page; Enter selects; `*` expands the row's
siblings; `+`/`-` zoom; `T` scrolls to today. In the resource view Enter or F2 enters a timeline
cell, arrows then move between its bars and Escape returns to the cell. With `editable`, Space
picks the focused bar up: ArrowLeft/ArrowRight move it one snap unit, Shift+ArrowLeft/ArrowRight
change its end, Shift+ArrowUp/ArrowDown change progress by 10%, ArrowUp/ArrowDown reassign it in
the resource view, Space or Enter drop it (requesting the change), Escape or Tab cancel. A start
edge changes only by pointer; a move plus an end change reaches the same placement.

**Virtualization:** in the task view only the visible rows plus five on each side, and the focused
and dragged rows, are mounted; connectors are drawn for visible dependencies touching the mounted
row window.

**Responsive:** below a 40rem allocation the table shows only the title column (the keyboard
skips the hidden columns); below 30rem it narrows and the splitter hides; below 20rem the table
is visually hidden (row headers stay available to assistive technology) and the toolbar is
icon-only. The thresholds measure the host's content box (padding, borders and transforms do not
count) and follow the root font size.

**Forced colors:** bars and milestones keep a border, critical bars a double border, connectors
use `CanvasText` (violated ones stay dashed), and progress, the today line and the selected row use
`Highlight`.

**Slots:** `start`, `end` — toolbar content around the built-in buttons; `empty` — replaces the
localized empty state.

**CSS parts:** `base`, `limit`, `header`, `toolbar`, `zoom-in-button`, `zoom-out-button`,
`today-button`, `button-glyph`, `body`, `table`, `table-header`, `column-header`, `splitter`, `row`
(with `row-selected`), `cell`, `row-header`, `toggle`, `chart`, `timescale`, `timescale-major`,
`timescale-minor`, `tick`, `rows`, `lane`, `non-working`, `bar` (with `bar-summary`,
`bar-critical`, `bar-pending`, `bar-selected`), `bar-label`, `progress`, `progress-handle`,
`resize-handle-start`, `resize-handle-end`, `milestone`, `dependencies`, `dependency` (with
`dependency-conflict`), `today-marker`, `empty`.

**CSS custom properties:** `--lr-gantt-row-block-size` (`var(--lr-icon-button-size)`),
`--lr-gantt-unit-inline-size` (per scale: hour 3rem, day 2.5rem, week 5rem, month 6rem, quarter
8rem, year 10rem), `--lr-gantt-table-inline-size` (`var(--lr-size-20rem)`),
`--lr-gantt-body-max-block-size` (`var(--lr-size-36rem)`), `--lr-gantt-gridline-color`,
`--lr-gantt-non-working-bg`, `--lr-gantt-row-hover-bg`, `--lr-gantt-row-selected-bg`,
`--lr-gantt-bar-bg`, `--lr-gantt-bar-color`, `--lr-gantt-bar-radius`, `--lr-gantt-bar-hover-tint`,
`--lr-gantt-summary-bg`, `--lr-gantt-critical-bg`, `--lr-gantt-progress-bg`,
`--lr-gantt-milestone-bg`, `--lr-gantt-dependency-color`, `--lr-gantt-dependency-conflict-color`,
`--lr-gantt-today-color`, `--lr-gantt-splitter-hover-bg`, `--lr-gantt-button-hover-bg`.

Bar text: `textColor` wins; otherwise a bar with a `color` gets a readable foreground derived from
its fill.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-gantt.js';
</script>

<lr-gantt time-zone="Europe/Paris" editable></lr-gantt>
<script type="module">
  const gantt = document.querySelector('lr-gantt');
  gantt.tasks = [
    { id: 'plan', title: 'Plan' },
    { id: 'spec', title: 'Write spec', parent: 'plan', start: '2026-03-02', end: '2026-03-05', progress: 1 },
    { id: 'review', title: 'Review', parent: 'plan', start: '2026-03-05', end: '2026-03-07' },
    { id: 'ship', title: 'Ship', start: '2026-03-09', milestone: true },
  ];
  gantt.dependencies = [{ from: 'spec', to: 'review' }, { from: 'review', to: 'ship' }];
</script>
```
