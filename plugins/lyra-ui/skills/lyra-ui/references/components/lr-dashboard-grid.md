<!-- GENERATED from llms/layout/lr-dashboard-grid.md -->

# `lr-dashboard-grid`

- **Import** `import '@aceshooting/lyra-ui/components/lr-dashboard-grid.js';` (stable alias, registers tag)
- **Class** `LyraDashboardGrid`, unregistered from `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `katex`, `marked`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 6 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `resize-handle`: `--lr-dashboard-grid-resize-handle-color`, `--lr-dashboard-grid-resize-handle-hit-area`, `--lr-dashboard-grid-resize-handle-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-dashboard-grid`

Read `omittedCells` after assigning `layout` for the number of input positions beyond the 1,000-position limit.

Responsive, keyboard-accessible controlled widget grid. It positions layout entries and emits
move, resize, collision, and layout-change requests; the host owns persistence and applies updates.

If every layout cell has authored `[cell-id]` content, use
`components/layout/dashboard-grid/dashboard-grid-register.js`. It registers the grid and empty
state; import `lr-widget.js` and `lr-widget-renderer.js` too when default cells can be created.
The default entry registers that widget stack the first time the grid creates a default cell.

Pointer move and resize gestures measure the rendered column/row pitch, including the gutter, so
movement by four painted tracks proposes four logical columns in either LTR or RTL. Row-height and
gap overrides also govern vertical pointer snapping. The component continues to emit controlled
layout proposals; the caller accepts them by assigning `layout`.
Resizable cells reserve space below their content for the handle, so a custom widget
can put controls in its own trailing corner.

**Properties:** `layout: readonly LyraDashboardCell[] = []` (attribute: false, never mutated by the component),
`columns: number = 12`, `rowHeight: number | string = 80` (attribute `row-height`; also the row
snap pitch), `gap: number | string = 8` (both axes), `collision: 'reject' | 'push' | 'overlap' =
'reject'`, `cellsDraggable: boolean = false` (attribute `cells-draggable` — pointer drag plus
Ctrl/Cmd+Arrow), `cellsResizable: boolean = false` (attribute `cells-resizable` — the resize handle
plus Ctrl/Cmd+Shift+Arrow; both use the visual arrow direction, so under `dir="rtl"` ArrowLeft widens a cell and ArrowRight narrows it; a chord that adds Alt/Option is left to screen readers and the OS), `readonly: boolean = false` (reflected — disables every gesture
grid-wide), `accessibleLabel: string | null = null` (attribute `aria-label`, falls back to a
localized grid name, including for whitespace alone; an explicitly empty value leaves the region
unnamed), `omittedCells: number` (read-only — input positions beyond the 1,000-position `layout`
limit on the latest assignment). `rowHeight` and `gap` take a number of pixels or a CSS length (`px`, `rem`,
`em`, `vw`, `vh`), resolved to pixels when the grid renders — `rem` against the document root, `em`
against the grid; a numeric attribute value parses to a number, and an unresolvable value falls back
to the default.

**Events:** `lr-cell-move` (`detail: { cellId, position, previous }`), `lr-cell-resize`
(`detail: { cellId, size, previous }`), `lr-collision`
(`detail: { cellId, collidedCellIds, policy, accepted }`),
`lr-layout-change` (`detail: { layout }`, the full proposed layout after an accepted change).
The collection-bearing collision and layout-change details are detached and recursively frozen;
listeners apply changes by creating and assigning a new layout. A listener of an earlier event can
apply only the requested move or resize, or change labels: `lr-layout-change` still follows with the
full proposal for the cells it assigned, including pushed ones. A listener that replaces the cells
(adds or removes one, or gives one another geometry, limit or lock) ends the request, and the events
that would follow are not sent.
Rejected-collision feedback is appended immediately to the shared light-DOM polite announcement
sink. Accepted move/resize success is appended only after a later controlled `layout` assignment
contains the requested target geometry; ignoring a request never announces a change that did not
happen. All feedback remains silent while the grid or a composed ancestor is excluded from the
accessibility tree.
**Slots:** `cell-{cellId}`. **CSS parts:** `load-error` (shown while the code of a
default cell cannot be loaded), `base`, `cell`, `empty`, `resize-handle`, `live-region` (an
`aria-hidden` shadow mirror of the latest spoken message). A host `aria-describedby` is projected onto the `base` region.

`layout` is normalized into an immutable snapshot before rendering; assigning the same array again is
ignored (assign a new array after changes), and a new array with unchanged cell geometry keeps a drag
or resize in progress. Reads are bounded to the first 1,000 positions; foreign-realm arrays are accepted; malformed records, hostile accessors, and later
duplicate cell IDs are skipped without discarding valid neighbors. Geometry and min/max constraints
are finite and consistent, and neither the returned array nor its cells alias caller-owned objects.
Each admitted `cell.widget` is also copied immediately through the canonical bounded widget-document
factory: its node records, child arrays, and prop records are frozen without cloning opaque prop or
payload leaves. A hostile or malformed widget is omitted while its otherwise-valid cell remains.
Direct light-DOM children with `cell-id` remain the authored source of truth across insertion,
removal, cell-ID retargeting, reconnect, and document adoption. The first authored child for a cell
ID wins; when it disappears, the default cell is restored without mistaking a forged marker
attribute for a library-owned node.

The default content assigns a version-two document created from `cell.widget` to
`<lr-widget-renderer>.document`; it never uses the legacy `tree` input. Pointer gestures admit only
the primary button/pointer and ignore controls, links, labels, editable content, and interactive
roles in the composed path; the press still propagates, so an open dropdown or popover light-dismisses.
Only one drag or resize gesture runs at a time. Keyboard resizing follows the visual arrow direction
(under RTL, ArrowLeft widens), while pointer resizing uses the logical inline-end handle.

In the narrow stacked layout, a cell that currently owns a resize handle keeps at least the shared
interactive-action block-size (`--lr-icon-button-size`). The handle is absolutely positioned and
cannot contribute intrinsic size itself; the state-aware floor prevents it from overlapping the
preceding cell or gap while short cells without a handle (a `readonly` grid, or a cell's own
`locked`) retain content-derived sizing.
Host, grid, cell, and direct slotted-content boundaries also permit intrinsic inline shrinkage and
inherit `overflow-wrap: break-word`, so an unbroken consumer-authored text run cannot widen a 320px
stack, while consumer flex, grid and table content keeps its own min-content size. This does not seize overflow from child-owned widgets: custom content can still declare
`overflow: auto` and `white-space: nowrap` to retain a contained internal scrollport.

**Themeable custom properties:** `--lr-dashboard-grid-columns`, `--lr-dashboard-grid-row-height`,
and `--lr-dashboard-grid-gap` back the CSS Grid's `grid-template-columns`/`grid-auto-rows`/`gap`.
They are real cascade-authoritative public hooks: the `columns`/`rowHeight`/`gap` properties supply
private computed fallbacks rather than overwriting these public variables inline.
`--lr-dashboard-grid-cell-hover-outline-color`
(default `var(--lr-color-border-strong)`) retints the hover outline on draggable cells. Set it to `transparent` to hide that outline.
The resize handle has a visible corner grip at rest. Set `--lr-dashboard-grid-resize-handle-color`
to change its color from the default `var(--lr-color-border-strong)`. An empty `columns`
attribute restores 12 columns.

**Additional API surface:**

- `LyraDashboardCell`, `LyraDashboardCollisionPolicy`, and
  `LyraDashboardPlacementResult` — readonly public authoring/result types.
- `resolveLyraDashboardPlacement(layout, candidateCellId, requested, columns, policy)` — the only public
  runtime layout utility. It returns an immutable normalized result; collision indexing,
  clamping, sorting, and push-cascade helpers are intentionally implementation-private. An
  unreadable `requested` (null, a throwing accessor, a revoked proxy) returns `accepted: false`
  instead of throwing, and a `push` whose displaced cells cannot all settle overlap-free within the
  safe integer range is rejected rather than returning an overlapping layout.
- `LyraDashboardCellMoveDetail`, `LyraDashboardCellResizeDetail`,
  `LyraDashboardCollisionDetail`, and `LyraDashboardLayoutChangeDetail` — readonly event-detail
  interfaces used by `LyraDashboardGridEventMap`.
- `--lr-dashboard-grid-collision-outline-color` — Outline color of a cell whose current drag/resize preview collides with another cell. Default: `var(--lr-color-danger)`.
- `--lr-dashboard-grid-interaction-shadow` — Box shadow applied during a cell drag or resize. Default: `var(--lr-shadow-m)`.
- `--lr-dashboard-grid-resize-handle-hover-bg` — Background of `resize-handle` on hover, also mixed deeper for its pressed state. Default: `var(--lr-color-brand-quiet)`.
- `--lr-dashboard-grid-resize-handle-hit-area` — Size of the square `resize-handle` pointer target over a cell's trailing/bottom corner. Default: `24px` (the WCAG 2.5.8 minimum, so a widget's own corner controls stay reachable); coarse or hover-less pointers use at least `--lr-icon-button-size`.
