<!-- GENERATED from llms/layout/lr-reorder-list.md -->

# `lr-reorder-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-reorder-list.js';` (stable alias, registers tag)
- **Class** `LyraReorderList`, unregistered from `@aceshooting/lyra-ui/components/layout/reorder-list/reorder-list.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `6.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 1 custom property — see `@csspart`/`@cssprop` below
- **Documented with** `lr-reorder-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-reorder-list` / `lr-reorder-item`

A generic flat-list reorder primitive: per-row move-up/move-down buttons (always available), plus
Ctrl/Cmd+ArrowUp/ArrowDown from focus anywhere inside a row — the same modifier convention
`<lr-tree>`'s `reorderable` and `<lr-dashboard-grid>`'s `cells-draggable` already establish. By
default this list physically moves its own slotted `<lr-reorder-item>` light-DOM nodes itself
(there is no `data` array prop to reconcile against), and emits `lr-reorder-request` with the full
new order so the host can persist it without hand-rolling its own splice/resort logic. Setting
`controlled` opts into `<lr-tree>`'s controlled `reorderable` contract instead: the list stops
moving anything itself, and waits for the host to reorder its own backing data and re-render the
slotted items to match — reconciled by each item's `value` rather than by element reference, so a
non-keyed host re-render that recreates the moved row (or merely rewrites `value` on the elements
already at each position) still completes the move once the resulting order matches.
`lr-reorder-request` is cancelable — a listener calling `preventDefault()` holds the move open
(mirroring `lr-confirm-bar`'s cancelable approve/deny pattern) until the host calls
`finalizePendingMove()`/`revertPendingMove()`; `controlled` changes what "applying" the move
means (host re-render instead of a physical DOM move) but not this cancelable contract.

Direct item `value` property or attribute edits refresh the owning list's valid identities and
movement boundaries. Correcting a missing or duplicate identity re-enables the corresponding
controls; making it invalid disables them. Identity edits do not emit a reorder event. Removing the
value attribute from an item makes `value` read `''`, like an explicit empty string; use
`hasAttribute('value')` to tell the two apart. A later valid value recovers.

A `locked` item pins its row at its index, for lists mixing editable rows with fixed ones (system
entries, a header row). It renders no move controls, ignores Ctrl/Cmd+Arrow, and is never a move
target, but unlike `disabled` the row stays enabled and its content stays interactive. An unlocked
row moving up or down skips every locked row and swaps with the nearest unlocked row in that
direction, so each locked row keeps its index; `fromIndex`/`toIndex` then differ by more than one.
A move control whose only remaining target is locked is disabled. Locked rows still appear in the
emitted `order`.

```html
<lr-reorder-list label="Columns">
  <lr-reorder-item value="id" locked>ID (fixed)</lr-reorder-item>
  <lr-reorder-item value="name">Name</lr-reorder-item>
  <lr-reorder-item value="created" locked>Created (fixed)</lr-reorder-item>
  <lr-reorder-item value="email">Email</lr-reorder-item>
</lr-reorder-list>
<!-- Moving "email" up emits order ["id", "email", "created", "name"]. -->
```

A `controlled` list can render one window of a longer host-owned sequence — a page, or a
virtualized slice. `has-previous`/`has-next` say rows exist outside the mounted window on that side,
so the edge row's move control and Ctrl/Cmd+Arrow stay enabled toward it instead of disabling at
the window edge. Moving out of the window emits a cross-window `lr-reorder-request` whose detail
adds `value` (the moved row) and `crossWindow` (`'previous'` or `'next'`); the host swaps the row
with its neighbour in its own data and, in its next render, shows whichever window should hold the
row now (the adjacent page, or the same rows shifted by one). Once a different window — or the same
rows at a new `window-start` — settles with the moved `value` mounted, the list restores focus to
that row's move control and announces its position. `window-start` offsets the emitted indexes and
the announced position to the whole sequence; `total-count` supplies the announced total, and
without it a windowed list announces the position alone (`reorderItemMovedPosition`). Update
`window-start` in the same render as the rows it describes, and re-render after the event
dispatch rather than inside the listener — a synchronous membership change during dispatch
cancels the move, as for any request.

```html
<!-- Rows 10-12 of 30: the first row can move onto page one, the last onto page three. -->
<lr-reorder-list label="Playlist" controlled has-previous has-next window-start="10" total-count="30">
  <lr-reorder-item value="track-11">Track 11</lr-reorder-item>
  <lr-reorder-item value="track-12">Track 12</lr-reorder-item>
  <lr-reorder-item value="track-13">Track 13</lr-reorder-item>
</lr-reorder-list>
<!-- Moving "track-11" up emits { order: ["track-12", "track-13"], fromIndex: 10, toIndex: 9,
     value: "track-11", crossWindow: "previous" }. -->
```

Movement boundaries reconcile once after an accepted internal move; native slot changes and item
identity changes remain authoritative. An explicit item `aria-label` avoids content-name
observation; otherwise the item refreshes its cached accessible name when slotted content changes.

### `lr-reorder-list`

**Properties:**

- `label: string = ''` — accessible-name fallback for the internal `role="list"`. A present host
  `aria-label` always wins over `label`, including when the host value is explicitly empty.
- `disabled: boolean = false` (reflected) — disables every item's move buttons and the Ctrl/Cmd+
  Arrow shortcut, without mutating any item's own `disabled` attribute. Disabling the list while a
  move is held reverts that move, with the `reorderMoveCancelled` announcement.
- `autoHideControls: boolean = false` (attribute `auto-hide-controls`, reflected) — hides per-row
  move-up/move-down buttons whenever a row has no available move target (for example a single-item
  list, or a list with only one unlocked row and no neighboring controlled window). When a second
  movable row is added or a controlled window boundary opens, controls reappear automatically.
- `controlled: boolean = false` (reflected) — opts into the controlled mode described above:
  an accepted move waits for a matching host re-render (reconciled by `value`) instead of moving
  the DOM itself. Every move action stays disabled for the whole wait, every item exposes
  `:state(busy)` and the list's `base` part carries `aria-busy="true"`, the same as a
  `preventDefault()`-held move. A host re-render that
  never reaches the exact emitted `order` leaves the move pending indefinitely; one that drops the
  moved `value` entirely (removes or renames that row) cancels it silently, with no announcement.
  Toggling this off while a reconciliation is pending drops it rather than leaving the list stuck
  busy.
- `hasPrevious: boolean = false` (`has-previous`) — while `controlled`, rows exist before the
  mounted window: the first movable row's move-up control and Ctrl/Cmd+ArrowUp stay enabled and emit
  a cross-window request (`crossWindow: 'previous'`). Ignored unless `controlled`.
- `hasNext: boolean = false` (`has-next`) — the same after the last mounted row
  (`crossWindow: 'next'`). Ignored unless `controlled`.
- `windowStart: number = 0` (`window-start`) — while `controlled`, the 0-based sequence position of
  the first mounted valid row; offsets `fromIndex`/`toIndex` and the announced position. Blank,
  negative and non-finite values read as `0`. Ignored unless `controlled`.
- `totalCount?: number` (attribute `total-count`) — while `controlled`, the whole
  sequence's length, used as the announced total; a fraction is truncated. Unset (or zero, a
  fraction below one, negative or non-finite), a list
  with `hasPrevious`, `hasNext` or a nonzero `windowStart` announces only the position, and any
  other list totals by its mounted rows. Ignored unless `controlled`.

**Events:** `lr-reorder-request`
(`detail: LyraReorderDetail { readonly order: readonly string[], readonly fromIndex: number,
readonly toIndex: number, readonly value?: string, readonly crossWindow?: LyraReorderCrossWindow }`,
cancelable) — fired before a move is applied; `order` is an immutable
snapshot of every valid item's stable `value` in the order the move WOULD produce.
While `controlled`, `fromIndex`/`toIndex` are offset by `windowStart`. Only a cross-window move
carries `value` and `crossWindow` (`'previous' | 'next'`); its `order` is the mounted window
without the departing row, and `toIndex` is the position just outside the window
(`windowStart - 1`, or `windowStart` plus the mounted count). A cross-window move completes once a
different window, or a new `windowStart`, settles with the moved `value` mounted; a settled
re-render without that `value` (the host kept a page the row left) completes silently, with no
focus restore. In-window details keep exactly `{ order, fromIndex, toIndex }`. Uncanceled, the
move applies synchronously only if the exact mover, target, membership, order, identities, and
availability remain valid after dispatch — or, while `controlled`, starts waiting for the host's
own re-render to reach that `order` instead. `preventDefault()` holds the move instead: the
internal list exposes `aria-busy="true"`, every move action is disabled, the affected item exposes
`:state(pending)`, and no other move can start until the host resolves it — see **Methods** below.
Synchronous finalize/revert calls from the canceling listener are supported. A held move whose row
or swap target becomes disabled while it waits is reverted the same way. A neighbour that was
already disabled is still a valid swap target: an item's `disabled` removes only its own move
controls, so another row can move past it.

**Methods:** `finalizePendingMove()` — applies a move held via `preventDefault()` (or, while
`controlled`, starts waiting for the host's own re-render instead of moving the DOM itself).
`revertPendingMove(options?: { silent?: boolean })` — discards a held move, restoring the prior
order; pass `{ silent: true }` to suppress the built-in `reorderMoveCancelled` announcement, e.g.
when a host is deferring the decision to a flow of its own (a confirmation dialog, say) that will
communicate the outcome itself. Both methods no-op when nothing is pending.

**Slots:** default — `<lr-reorder-item>` elements.

**CSS parts:** `base` — the internal `role="list"` wrapper. A host `aria-describedby` is projected onto that list.

**Themeable custom properties:** `--lr-reorder-list-gap` (default `var(--lr-space-2xs)`) — gap
between rows.

```html
<lr-reorder-list label="Form fields">
  <lr-reorder-item value="name">Name</lr-reorder-item>
  <lr-reorder-item value="email">Email</lr-reorder-item>
  <lr-reorder-item value="phone">Phone</lr-reorder-item>
</lr-reorder-list>
<script type="module">
  document
    .querySelector("lr-reorder-list")
    .addEventListener("lr-reorder-request", (e) => console.log(e.detail.order));
</script>
```

**Known gotchas:**

- Boundary-disabled state (`atStart`/`atEnd`), `listDisabled`, and `pending` are readonly effective
  state computed by the owning list and exposed through item custom states. `atStart`/`atEnd` stay
  positional within the mounted rows, so with `hasPrevious`/`hasNext` an edge row is `atStart` yet
  its move control stays enabled toward the neighbouring window.
- Every item requires a unique, nonempty stable `value`. Missing, whitespace-only, and later
  duplicate identities remain visible but their move actions are unavailable until corrected.
- Ctrl/Cmd+Arrow is consumed only for a valid owned move. A boundary/no-op gesture or one from a
  nested input, select, link, button, summary, editable region, ARIA widget (slider, combobox,
  listbox, textbox and the like) or custom control retains its native action; a plain focusable
  row wrapper (`tabindex`) still moves its row.
- No pointer drag-and-drop; move-up/move-down buttons and the keyboard shortcut only.
- `controlled` reconciliation is keyed by `value`, never by element reference: a host re-render
  that recreates the moved row as a brand-new element, or one that leaves every node in place and
  just rewrites `value` at each position (the common outcome of a non-keyed `Array.map()` into the
  default slot), both complete the move once the resulting order matches.

---

### `lr-reorder-item`

**Properties:**

- `value: string = ''` — required unique, nonempty stable identifier included in the parent's
  `lr-reorder-request` order array.
- `aria-label` (host attribute) — names the row and is appended to each repeated move action's
  accessible name in place of the row content. A blank or whitespace-only value counts as absent,
  so the row content is used; an explicitly empty value omits the row context.
When the host has no `aria-label`, the item derives a bounded accessible text projection from its
row content for the repeated move-action names.
- `disabled: boolean = false` (reflected) — disables this row's own move buttons only; does not
  hide its slotted content.
- `locked: boolean = false` (reflected) — pins this row at its index: no move controls are
  rendered, the row ignores Ctrl/Cmd+Arrow and is never a move target; other rows skip over it.
  The row itself is not disabled. `atStart`/`atEnd` stay positional. Toggling it refreshes the
  owning list's move availability.
- `atStart: boolean`, `atEnd: boolean`, `listDisabled: boolean`, `pending: boolean` (readonly) —
  effective owner state. Corresponding custom states include `:state(at-start)`, `:state(at-end)`,
  `:state(list-disabled)`, `:state(pending)`, and `:state(busy)`. `:state(invalid-identity)` is
  present while an owning list excludes the row because its `value` is missing or duplicated; a
  standalone row never carries it.

Each move control also carries its localized `moveUp` or `moveDown` action as an `aria-label`
fallback. The reflected `ariaLabelledByElements` relationship retains the full action and row name
and takes precedence in supporting browsers. Automation tools that omit reflected element references
may report only the action fallback; repeated actions can be located within their owning row.

**Events:** `lr-move-request` (`detail: { direction: 'up' | 'down' }` — a move button was activated
while not disabled; handled by the parent `<lr-reorder-list>`, which performs the actual move)

**Methods:** `focusMoveButton(direction: 'up' | 'down'): boolean` — moves focus to the requested
move control and returns whether it did; a no-op returning `false` when that control is disabled
for any reason (this item's own `disabled` or `locked`, the owning list's `listDisabled`, a move
held or a controlled reconciliation pending anywhere in the list, an invalid identity, or that
direction already being this item's boundary or offering only locked rows). The owning `<lr-reorder-list>` uses it for its own post-move
focus restore, including onto a freshly recreated element instance while `controlled`; a host can
call it the same way.

**Slots:** default — arbitrary row content.

**CSS parts:** `base` (row wrapper), `move-up-button`, `move-down-button`,
`move-up-button-control` / `move-down-button-control` (each move control's own native `<button>` —
as of 16.0.0 the move controls are composed `<lr-icon-button>`s: the old part names keep placement,
rotation and activation, while background, radius, hover/press mixes, focus ring and hit-area floor
come from `--lr-icon-button-*`, and the component's own `--lr-reorder-item-move-button-*` hooks still
win over those defaults), `content` (default-slot wrapper).

**Border reaches the composed move controls the same way background/color/radius do.** This
component paints no resting border on either move control, so it relays no
`--_lr-icon-button-border-default` into their private fallback tier. The public `--lr-icon-button-border` (with `--lr-icon-button-hover-border` and `--lr-icon-button-active-border`) is the FIRST arm
of the token chain, resolved by ordinary custom-property inheritance regardless of whether this
component relays a default for that same property, so setting it on either move control or an
ancestor reaches it exactly as the background/color/radius tokens do. Size
remains the one exception that does not cross this way: use `--lr-theme-icon-button-size`, never
`--lr-icon-button-size` — every `LyraElement` re-declares the latter on its own `:host`, so it
never reaches a composed child (see `llms/tokens.md`).

**Themeable custom properties:** `--lr-reorder-item-gap` (default `var(--lr-space-xs)`) — gap
between the move buttons and the row content; `--lr-reorder-item-align` (default `center`) sets
their `align-items`, and `--lr-reorder-item-move-button-margin-block-start` (default `0`) lowers the
buttons to the first line of content aligned to `flex-start`. The move-button interaction paints are independent,
inherited inline fallbacks: `--lr-reorder-item-move-button-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-reorder-item-move-button-hover-color` (default
`var(--lr-icon-button-color, var(--lr-color-brand))`), `--lr-reorder-item-move-button-active-bg` (default `color-mix(in oklab,
var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-reorder-item-move-button-active-color` (default `var(--lr-reorder-item-move-button-hover-color)`). Set them on an item
or any ancestor to retheme only the hover or pressed move affordance.

---
