<!-- GENERATED from llms/data/lr-tree.md -->

# `lr-tree`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tree.js';` (stable alias, registers tag)
- **Class** `LyraTree`, unregistered from `@aceshooting/lyra-ui/components/data/tree/tree.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 11 parts, 8 custom properties — see `@csspart`/`@cssprop` below
- **Documented with** `lr-tree-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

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

**Large data trees are windowed.** When `data` holds more than 500 nodes, `lr-tree` mounts only the
rows near the viewport (at most 301), in the virtual list `treeSource` uses. The tree still grows with
its rows, and the nearest scrolling ancestor, or the page, scrolls them. Mounted rows are ordinary
`<lr-tree-item>` children with the same parts, slots, ARIA values and events; keyboard navigation,
selection with its cascade, reordering and bulk operations cover unmounted rows too. What differs
from a smaller tree:

- `querySelectorAll('lr-tree-item')`, a `MutationObserver` and printing see only the mounted rows.
  Read `selectedItems`, event details or your own data instead.
- Every row is a direct child of the tree; a branch does not contain its child rows. A style or
  attribute set on a branch item does not reach them, except `inert`, `hidden` and `aria-hidden`,
  which still exclude the whole subtree. `childItems()` works as before.
- An item for an unmounted row, for example in `selectedItems`, is not in the document. Its identity
  and your own classes and listeners on it last as long as its id stays in `data`. Its `select()`,
  `click()`, `expand()` and `collapse()` work as on a mounted row; `select()` and `click()` also
  scroll to the row and focus it. No native `click` event is sent for it.
- A row's event is dispatched on `<lr-tree>` when that row is not mounted. The detail is the same.
- `expandAll()` and `collapseAll()` create no items for unmounted rows, except for lazy rows without
  children, whose items hold the request. When a listener reads `detail.item` of such an event, the
  item is created, and it stays the same one when the row is scrolled in. `lr-node-toggle` and
  `lr-bulk-toggle` name the rows by id, so use them when you do not need the items.
- A lazy row keeps its pending request while it is not mounted, and when the tree passes the
  threshold. If the tree shrinks below it, a nested loading row asks again. In an `lr-lazy-load` listener, check
  `item.loading` and the `generation`, not `item.isConnected`.
- A row with `inert`, `hidden` or `aria-hidden` is unmounted like any other. Keep its item, or find it
  by id in your own data, to clear the attribute.
- Expanding and collapsing is not animated. A motion in progress when the tree passes the threshold
  ends at once, with its `lr-after-expand` or `lr-after-collapse`.
- Browser find-in-page finds unmounted rows (label, description and badges) in browsers that support
  `hidden="until-found"`; in others it finds mounted rows only.

Set `without-windowing` (`withoutWindowing: boolean = false`, reflected) to mount every row. Declarative
items and trees of up to 500 nodes always mount every row.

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
`revealNode(id: string): Promise<boolean>` does the same for `data`, windowed or not: it opens the
node's ancestors, scrolls to its row and focuses it. It resolves `false` when the id is absent,
disabled or below a disabled node, or when focus moved elsewhere meanwhile. New `data`
assigned during the call, for example to store the expansion, does not stop it. With `treeSource` it
is `revealSourceKey()`.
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
`aria-expanded`/`aria-level`/`aria-setsize`/`aria-posinset`, the selection state and the roving
`tabindex`, driven by `<lr-tree>`) live on the _host_ element itself, not an internal row `<div>` —
so this node's own nested children (whether rendered in its own shadow root or projected from the
light DOM, as further `role="group"` content) are genuine DOM descendants of the treeitem, matching
the WAI-ARIA treeitem pattern's containment expectation.

**Properties — declarative model** (write these as attributes; `item` data seeds the matching state
when assigned):

- `label: string = ''` — the row's label, used only when nothing is slotted into the default slot
- `disabled: boolean = false` (reflected) — removes the item from roving focus and blocks
  select/toggle activation
- `selected: boolean = false` (reflected) — renders the selected state, exposed as
  `aria-selected`; under `selection="multiple"` it is `aria-checked` instead, with `mixed` on a
  partly selected parent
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
  `aria-selected` off the host; an owning tree always publishes an explicit state. Assign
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

**Methods:** `expand()`, `collapse()` (each a no-op if already in that state, disabled, or a leaf;
`expand()` is also a no-op while loading, and `collapse()` cancels a pending lazy load),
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
Server-rendered HTML cannot tell whether an item has slotted content: an item with both `label` and
slotted content shows `label` until its script runs. Leave `label` out where you slot the content.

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
  Cancellation settles without waiting for detached descendants to render. Of several
  overlapping reveals the one that reaches its row last keeps focus; one that is still moving there
  when another arrives resolves `false`.
- in the declarative model, appending a child while the parent is collapsed still registers: a
  `childList` MutationObserver assigns the `children` slot and requests an update, because
  `slotchange` alone cannot see a child added to a slot that is not currently rendered. Editing a
  label in place is picked up the same way.
- a declarative row whose default slot holds only whitespace around its nested items still shows the
  `label` attribute — indentation does not count as slotted label content, which is what makes the
  common `<lr-tree-item label="…">` + nested-children shape render its label.

---
