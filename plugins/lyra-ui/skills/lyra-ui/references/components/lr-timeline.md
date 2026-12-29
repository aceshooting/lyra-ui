<!-- GENERATED from llms/data/lr-timeline.md -->

# `lr-timeline`

- **Import** `import '@aceshooting/lyra-ui/components/lr-timeline.js';` (stable alias, registers tag)
- **Class** `LyraTimeline`, unregistered from `@aceshooting/lyra-ui/components/data/timeline/timeline.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 2 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Documented with** `lr-timeline-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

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

Horizontal time layouts allocate their block size
from the actual item content and lane offsets. The height follows content growth, shrinkage, and
changes in lane count. `--lr-timeline-time-extent` still controls only the main-axis distance, and
horizontal scrolling retains clipping on the cross axis. The end of that distance, `var(--lr-size-8rem)`
or half of it when it is shorter, is room for the latest item. Vertical time layouts keep the `--lr-timeline-time-extent` axis and reserve room after it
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
`cluster` — the native count button rendered while that item represents a cluster, with a
`--lr-icon-button-size` minimum action surface; `cluster-count` — its painted count pill; `base`, `opposite` (wrapper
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
