<!-- GENERATED from llms/viewers/lr-highlight-layer.md -->

# `lr-highlight-layer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-highlight-layer.js';` (stable alias, registers tag)
- **Class** `LyraHighlightLayer`, unregistered from `@aceshooting/lyra-ui/components/viewers/highlight-layer/highlight-layer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-highlight-layer`

A presentational overlay that paints highlight rectangles (percent-of-box coordinates) over
positioned content and owns their activation, active/flash styling, and keyboard access. `items`
order is the caller's own reading order; the layer does not re-sort geometrically. Fills its nearest
positioned ancestor.

Each `rects` entry uses the overlay box's physical top-left corner as its origin, including in
right-to-left layouts. `x` and `width` are percentages of the box's width. `y` and `height` are
percentages of its height. For example, `{ x: 25, y: 10, width: 50, height: 5 }` spans the middle
half of the box horizontally and runs from 10% to 15% down. A PDF viewer `region` anchor uses the
same units relative to the rendered page.

**Properties:** `items: HighlightLayerItem[] = []` (attribute: false), with IDs trimmed and required
to be nonempty and the first item retained when IDs repeat; at most the first 10,000 items and, per
item, the first 1,000 `rects` positions are read, all within 50,000 values for one assignment. An
ignored item counts as one value, and a longer `rects` list is cut without losing the item
(`itemsTruncated` tells when something was left out); `activeHighlightId: string | null = null`
(attribute `active-highlight-id`), and `withoutInteraction: boolean = false` (attribute
`without-interaction`, reflected) — turns off click/keyboard activation. A rectangle is eligible
only when `x`/`y`/`width`/`height` are finite numbers and both dimensions are nonnegative; an item
with a missing/non-array `rects` collection and each invalid rectangle are omitted from paint, focus,
and activation. With `without-interaction`, the base is `aria-hidden` pure paint with no group role,
accessible name, or controls. If every rectangle is invalid, no shadow subtree is rendered.

**Getters:** `itemsTruncated: boolean` (read-only, JS-only) — true when the latest `items` assignment
lost highlights or rectangles to one of the limits above, or when an item could not be read. Records
dropped for an invalid ID or invalid coordinates do not set it by themselves, but the limits count
input positions before invalid records are dropped: an invalid rectangle after 1,000 valid ones
still sets it. Read it after the assignment, for example to
say beside the document that not all highlights are shown.

**Methods:** `flash(id)` briefly re-triggers the flash styling for an already-rendered rect (e.g. a
re-click of the same source citation). Reassigning the original array or the snapshot returned
by `items` keeps the current cue. Assigning a fresh array or disconnecting clears it.

**Events:** `lr-highlight-activate` — a rect was activated (click, or Enter/Space while focused).
`detail: { highlightId }`.

**CSS parts:** `base` (the absolutely-positioned overlay, inset 0), `rect` (one visual highlight
rectangle; carries `data-tone`/`data-active`/`data-flash` state attributes), and `rect-target`
(transparent activation geometry with a minimum pointer/focus area independent of the visual
rectangle). When more than one logical highlight would create overlapping minimum hit areas, the
individual targets are replaced by `highlight-actions` (a non-overlapping action list, at most half
the box tall and scrolling) containing one `highlight-action` button per rendered highlight. The
switch is layer-wide: while no two highlights' hit areas overlap, every highlight keeps its in-place
target, and once any pair overlaps, every highlight in the layer moves to the action list. The
overlap check is bounded: a layout too dense to decide within its comparison budget uses the action
list. The
action matching `activeHighlightId` carries `aria-current="true"` and a thick outline. Keyboard focus and the roving
tab stop follow a highlight's `id` when `items` is re-sorted or prepended.

Enter/Space activation ignores Alt/Ctrl/Meta-modified, IME-composing and auto-repeating keys, and
arrow navigation ignores modified or composing keys, so browser shortcuts keep working. `items` are
snapshotted with each rectangle sanitized once; only `id`, `rects`, a string `label` and a known
`tone` are kept, so other fields and invalid tones do not reach `items` or the rendered state. A
whitespace-only item `label` is treated as absent.
The active highlight has a thicker outline by default. It grows mostly outward to keep the
content inside small rectangles legible. Under reduced motion (the media query or an ancestor's
`data-lr-motion="reduce"`), `flash(id)` keeps the tone's fill and briefly emphasizes the outline;
the rect then carries `data-flash="reduced"`. In forced colors, an unfilled system-color outline marks the
rectangle, with a dashed outline for the flash cue.

**Themeable custom properties:**
`--lr-highlight-layer-accent-bg`, `--lr-highlight-layer-accent-outline`,
`--lr-highlight-layer-success-bg`, `--lr-highlight-layer-success-outline`,
`--lr-highlight-layer-warning-bg`, `--lr-highlight-layer-warning-outline`,
`--lr-highlight-layer-danger-bg`, `--lr-highlight-layer-danger-outline`,
`--lr-highlight-layer-neutral-bg`, and `--lr-highlight-layer-neutral-outline` control each
tone independently. Each tone defaults to a translucent fill and an opaque outline using the
corresponding Lyra color. `--lr-highlight-layer-flash-bg` defaults to a translucent brand tint.
`--lr-highlight-layer-outline-width` sets the outline of inactive highlights (defaults to
`--lr-border-width-thin` at rest and `--lr-border-width-medium` on hover or press).
`--lr-highlight-layer-active-outline-width` sets the active outline and emphasized flash outline
(defaults to `--lr-border-width-thick`). Set either width to `0px` to hide that outline.
Highlight action buttons accept `--lr-highlight-layer-action-bg` (default `var(--lr-color-surface)`), `--lr-highlight-layer-action-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-highlight-layer-action-active-bg`.
