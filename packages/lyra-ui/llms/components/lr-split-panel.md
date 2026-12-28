<!-- GENERATED from llms/layout/lr-split-panel.md -->

# `lr-split-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-split-panel.js';` (stable alias, registers tag)
- **Class** `LyraSplitPanel`, unregistered from `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `divider`: `--lr-split-panel-divider-active-color`, `--lr-split-panel-divider-hover-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-split-panel`

Set `storageKey` (attribute `storage-key`) to remember committed user resizes on the next mount. The split stores a
percentage for proportional panes and pixels from the selected edge for `primary="start"` or
`"end"`. The stored edge must match the new configuration. Explicit `position` and
`position-in-pixels` bindings win over saved state, including a binding of 50. A finite
`defaultPosition` (attribute `default-position`) supplies the fallback percentage and enables reset by double-click or Enter
on the divider. An accepted reset follows the normal cancelable resize path, commits
`lr-resize-change` and emits `lr-reset` with `{ position, positionInPixels }`. Without either
a binding or a saved value, an unset default starts at 50 percent and leaves the reset gesture off.

Accessible two-pane resizing with the public `wa-split-panel` / `sl-split-panel` contract. Use this
component when migrated markup has named `start` and `end` panes. The separate `<lr-multi-split>` is
Lyra's multi-panel layout: its direct default-slot children, responsive collapse modes, and
multi-divider events are intentionally a different API.

The `lr-resize-request` detail fields `position` and `positionInPixels` measure from the
selected primary edge and agree with accepted public property readback, including `primary="end"`.
Canceling the event preserves both prior values. Direct property writes remain silent.

**Properties:**

- `position: number = 50` (reflected) — divider position from the selected `primary` pane's edge,
  as a percentage from 0–100. With no `primary`, the logical `start` pane is the reference.
- `positionInPixels: number` (attribute `position-in-pixels`) — the same position in pixels.
  Assigning either position updates the other after the component has a layout box; both remain
  synchronized after pointer/keyboard changes and host resizes. Pixel values, snap points and
  `--min`/`--max` are layout pixels, also under an ancestor `transform: scale()` or `zoom`, where a
  drag still follows the pointer.
- `orientation: 'horizontal'|'vertical' = 'horizontal'` (reflected) — side-by-side panes or stacked
  panes. `vertical: boolean = false` (reflected) is the synchronized Shoelace spelling: setting
  either API updates the other. If both attributes occur in initial markup, the canonical
  `orientation` attribute wins; a property write, including one made while detached, is never
  undone by that tie-break. An unsupported value behaves as `'horizontal'` and the attribute is
  repaired.
- `storageKey?: string` (attribute `storage-key`) — persists committed user resizes under this key
  and restores them on the next mount; explicit position bindings win over saved state.
- `defaultPosition?: number` (attribute `default-position`) — initial percentage when neither an
  explicit nor a saved position exists; a finite value also enables the double-click/Enter reset.
- `disabled: boolean = false` (reflected) — makes the divider pointer/keyboard-inert and removes it
  from the tab order. Host resizing can still update synchronized position values. A disabled
  divider never takes the hover/drag fill, even while focused, and paints `GrayText` under forced
  colors.
- `primary?: 'start'|'end'` (reflected) — when unset, the panes resize proportionally and `position`
  stays fixed as the host changes size. An unsupported value behaves as unset and removes the
  attribute. When set, that pane keeps its pixel size and the other pane absorbs the
  resize. Position values are always measured from the selected primary edge.
- `snap: string | LyraSplitPanelSnapFunction = ''` — pointer-drag snap behavior. A string accepts space-separated
  pixels, percentages, and repeat expressions (`'160px 50% repeat(100px)'`) and reflects to the
  `snap` attribute. It parses and caches the numeric value/unit projection from at most the first
  16,384 UTF-16 code units and 256 finite valid tokens; later source text cannot affect snapping. A property-bound
  `LyraSplitPanelSnapFunction` receives `{ pos, size, snapThreshold }` in pixels and returns the desired pixel
  position; callback code decides how to use the supplied threshold. The setter also accepts
  `undefined` for mapped source compatibility, clearing the configuration to the canonical `''`
  read value. Function and empty values remove the serializable attribute.
- `snapThreshold: number = 12` (attribute `snap-threshold`) — maximum pixel distance at which a
  string snap point takes effect. Non-finite values fall back safely and negative values clamp to
  zero.
- `stackBreakpoint?: number | string` (attribute `stack-breakpoint`, unset by default) — opt-in
  inline-size breakpoint below which the panes stack. Accepts a bare pixel number or a
  `px`/`rem`/`em` length (`stack-breakpoint="48rem"`); `%`, viewport units, `calc()` and garbage
  behave as unset. Same vocabulary as `<lr-multi-split>`'s `orientationBreakpoint`.
- `stackBreakpointBasis: 'container' | 'viewport' = 'container'` (attribute
  `stack-breakpoint-basis`) — `container` compares the component's own inline size strictly `<`
  (`rem` resolves against the root font size, like a container query); `viewport` evaluates
  `(max-width: <breakpoint>)`, inclusive, so it flips with a sibling `@media` rule. Any other
  value behaves as `container`.
- `stacked: boolean` (read-only, reflected as the `stacked` attribute and `:state(stacked)`) —
  whether the panes are currently stacked; always `false` while `stackBreakpoint` is unset.

**Stacked mode:** below `stackBreakpoint` the panes leave the split for plain block flow, `start`
above `end` (in either direction), each at its natural block size, and the host's block size follows
them. The divider is removed from layout, the tab order and the accessibility tree, and pointer and
keyboard resizing stop. `position` is kept; one assigned while stacked applies when the panes split
again. `lr-split-panel-stack-change` (`detail: { stacked }`) announces each crossing after the first
render; read `stacked` for the initial layout:

```html
<lr-split-panel stack-breakpoint="48rem" position="40">
  <section slot="start">Controls</section>
  <section slot="end">Results</section>
</lr-split-panel>
<script type="module">
  const split = document.querySelector('lr-split-panel');
  split.addEventListener('lr-split-panel-stack-change', (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.detail.stacked) split.querySelector('[slot="end"]').scrollIntoView({ block: 'nearest' });
  });
</script>
```

**Events:** `lr-resize-request` (cancelable and
fired before each pointer or keyboard resize step; `detail: LyraSplitPanelRepositionDetail`, where
`{ position, positionInPixels }` is the final snapped and constrained proposed position measured
from the selected `primary` pane's edge. Call `preventDefault()` to leave both position properties
unchanged. It is not emitted when a consumer assigns `position` or `positionInPixels` directly),
`lr-resize` (non-cancelable with the accepted position detail) and the mirrored `lr-reposition`
(non-cancelable, no detail) fire after each accepted step. `lr-resize-change` carries the accepted
position after each keyboard step or on pointer release after a changed drag. `lr-reset` carries
`{ position, positionInPixels }` after an accepted divider reset. Pointer cancellation
and rejected steps do not settle, and neither does a step whose `lr-resize` or `lr-reposition`
listener moves the divider elsewhere, or a drag in which the application moves the divider while it refuses a
step: that position is not stored under `storage-key`. `lr-split-panel-stack-change` (`detail: { stacked }`) fires when
`stackBreakpoint` stacks or unstacks the panes after the first render. All events bubble and are composed; filter nested resize events
with `event.target === event.currentTarget`. Direct property assignments stay silent.

**Slots:** `start` (logical start pane), `end` (logical end pane), `divider` (optional decorative
custom-handle content inside the separator; its assigned subtree is inert, so the separator remains
the sole pointer/keyboard resize control). Under RTL, logical start/end and horizontal pointer/arrow
behavior mirror together; vertical behavior does not invert.

**CSS parts:** `base` (outer wrapper), `start panel` and `end panel` (each pane exposes its
individual token plus the shared `panel` token), and `divider` (focusable `role="separator"`,
with value/min/max and disabled ARIA state).

**Themeable custom properties:** `--divider-width` (default `4px`), `--divider-hit-area` (requested
default `12px`), `--min`
(default `0`) and `--max` (default `100%`) for the primary pane, or the start pane when no primary is
selected. Lyra-prefixed aliases are `--lr-split-panel-divider-width`,
`--lr-split-panel-divider-hit-area`, `--lr-split-panel-min`, and `--lr-split-panel-max`; when both
spellings are set, the Lyra-prefixed value wins. Constraint values may be lengths, percentages, or
`calc()` expressions and are re-applied when their computed sizes change.

`--lr-split-panel-divider-min-hit-area` (default `var(--lr-icon-button-size)`) sets the divider's
minimum hit region in both orientations. Together with the requested hit area, it lets a
fine-pointer layout narrow the grab zone independently of surrounding controls.
`--lr-split-panel-divider-color` (default `var(--lr-color-border)`) styles the resting divider.
`--lr-split-panel-panel-overflow` (default `auto`) is both panes' `overflow`: `auto` keeps each pane
its own scroll container; `visible` lets content such as popups and shadows spill past the pane.
`--lr-split-panel-divider-hover-color` (default `var(--lr-color-brand)`) is the divider's background
on hover/keyboard focus. `--lr-split-panel-divider-active-color` (default
a `color-mix()` of the hover color, so the pressed divider deepens like the other splitters) is its
background while being dragged. Both are independent, component-scoped hooks rather than the bare shared token, so
retinting this divider does not also retint any other component that happens to default to the same
color.

Keyboard: focus the divider, then use Left/Right for a horizontal split or Up/Down for a vertical
split. Each arrow moves one percent of the current allocation; horizontal arrows mirror under RTL.
`Home` and `End` move to the current `--min` and `--max` bounds; Alt, Ctrl and Meta chords are left to
the browser. Pointer dragging uses capture and
cleans up on pointer up, cancellation, capture loss, disconnect, and orientation changes.

**Optional peer deps:** none.

```js
import "@aceshooting/lyra-ui/components/lr-split-panel.js";
```

```html
<lr-split-panel
  primary="start"
  position-in-pixels="240"
  snap="25% 50% 75%"
  aria-label="Resize editor panes"
  style="block-size: 20rem; --min: 10rem; --max: 30rem"
>
  <nav slot="start" aria-label="Files">…</nav>
  <main slot="end">…</main>
  <span slot="divider" aria-hidden="true">⋮</span>
</lr-split-panel>
```

**Known gotchas:** a vertical split needs a definite block size so percentages have an axis to
resolve against. `snap` callbacks are JavaScript functions and must be assigned as properties, not
serialized into an HTML attribute. The visible divider can remain narrow because its transparent
hit region expands independently; use `--divider-width` for the painted line and
`--divider-hit-area` for the requested interaction region.

---
