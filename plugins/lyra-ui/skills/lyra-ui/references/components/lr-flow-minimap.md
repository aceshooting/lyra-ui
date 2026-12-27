<!-- GENERATED from llms/data/lr-flow-minimap.md -->

# `lr-flow-minimap`

- **Import** `import '@aceshooting/lyra-ui/components/lr-flow-minimap.js';` (stable alias, registers tag)
- **Class** `LyraFlowMinimap`, unregistered from `@aceshooting/lyra-ui/components/data/flow-minimap/flow-minimap.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 9 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `viewport`: `--lr-flow-minimap-viewport-color`, `--lr-flow-minimap-viewport-min-size`; `viewport-hit-area`: `--lr-flow-minimap-viewport-min-size`
- [Shared guides](../index.md#library-wide-topics)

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
- With `cooperative-gestures` on the canvas, a plain wheel over the minimap scrolls the page; it zooms
  while Ctrl or Meta is held.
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
