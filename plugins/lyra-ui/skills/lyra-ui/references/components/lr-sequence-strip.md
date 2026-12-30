<!-- GENERATED from llms/data/lr-sequence-strip.md -->

# `lr-sequence-strip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-sequence-strip.js';` (stable alias, registers tag)
- **Class** `LyraSequenceStrip`, unregistered from `@aceshooting/lyra-ui/components/data/sequence-strip/sequence-strip.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 7 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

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
  the cell that represents it gets `aria-disabled="true"` and no hover or press styling, but still
  shows the selection while `selectedIndex` points at it. Activating it (click or Enter/Space) emits nothing, and roving Left/Right/Home/End navigation —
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
items" text, rendered only while `items` is empty), `limit` (localized notice when more than 10,000
items are supplied, or more than 10,000 categories are supplied and the cells or legend use them.
It reports the retained count, or the scan limit if the first 10,000 entries have no usable IDs),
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
  `sequenceStripBucketSummary` (`"{items} in {ranges}"`).
- **9.0 migration:** rename category `{ key }` to `{ id }` and item `{ category }` to
  `{ categoryId }`. Reassign after changes; caller mutation no longer changes the installed
  snapshot. Category clauses use effective-locale `Intl.ListFormat` punctuation.

---
