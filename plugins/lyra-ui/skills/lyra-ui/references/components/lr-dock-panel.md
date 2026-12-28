<!-- GENERATED from llms/layout/lr-dock-panel.md -->

# `lr-dock-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-dock-panel.js';` (stable alias, registers tag)
- **Class** `LyraDockPanel`, unregistered from `@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-dock-panel-bg`, `--lr-dock-panel-border`; `collapse-toggle`: `--lr-dock-panel-collapse-toggle-hover-bg`, `--lr-dock-panel-collapse-toggle-hover-color`, `--lr-dock-panel-handle-hover-color`; `content`: `--lr-dock-panel-content-overflow`; `handle`: `--lr-dock-panel-handle-active-color`, `--lr-dock-panel-handle-hover-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-dock-panel`

A single panel docked to one edge of whatever contains it, resizable by dragging its inner edge.
First-party invention (no `wa-*`/`sl-*` counterpart). Unlike `lr-multi-split` (which owns and lays out N
sibling panels, and requires restructuring a layout so every panel becomes its direct child), this is
one self-contained element you drop next to your existing content — typically as an absolutely-
positioned child of a `position: relative` parent, or as a flex item alongside a main-content sibling.
It sets no `inset` and stays in the normal flow (`position: relative`), so docking it is up to your CSS: it only manages its own size along the
resize axis (`inline-size` for `start`/`end`, `block-size` for `top`/`bottom`) and fills 100% of the
cross axis, leaving where it sits in the page entirely up to the consumer's own layout. `lr-multi-split`
stays the right primitive for the multi-sibling-panel case; this is the primitive for the single-edge-
docked case.

**Properties:**

- `placement: 'start' | 'end' | 'top' | 'bottom' = 'end'` (reflected) — which edge of the panel's own
  container it's docked to. `start`/`end` are logical-inline (mirror left/right depending on writing
  direction); `top`/`bottom` are block-direction and unaffected by RTL. An unknown, empty or removed
  value resolves to `'end'`, and a present attribute is rewritten to that resolved edge.
- `extent: string = '280px'` — the current docked size along the resize axis, as a CSS length.
- `minExtent: string = '160px'` (attribute `min-extent`) — minimum resize bound, as a CSS length.
- `maxExtent: string = ''` (attribute `max-extent`) — maximum resize bound. Empty means "no explicit
  cap": the live extent of the containing element is used instead (the shadow host when the panel sits
  at the top of a shadow root, looking through a slot; falling back to the viewport if there is no
  container, e.g. not yet connected). An explicit maximum is still capped to that live
  containing extent, and an effective minimum above the maximum is reduced to the maximum, so the
  separator always exposes `min <= now <= max`.
- `collapsible: boolean = false` (reflected)
- `collapsed: boolean = false` (reflected)
- `disabled: boolean = false` (reflected) — disables resizing. The collapse toggle stays available.
- `withoutResize: boolean = false` (reflected, attribute `without-resize`) — when set, no drag handle
  renders at all and the panel is a fixed size.

**Renamed in 8.0.0: `size`/`min-size`/`max-size` are now `extent`/`min-extent`/`max-extent`**, and
the then-current resize detail key moved with them (`{ size }` → `{ extent }`). Everywhere else in the library
`size` names a tier on the shared six-step ladder; here it was an arbitrary CSS length, which is the
collision the rename resolves. It is a clean rename with no alias, and it fails quietly in both
directions: `size="320px"` is now an unknown attribute the browser ignores, so the panel silently
renders at the `280px` default, and `event.detail.size` reads `undefined`.

**Exported types:** `LyraDockPanelEdge = 'start' | 'end' | 'top' | 'bottom'`, readonly
`LyraDockPanelResizeDetail = { extent: string }`, readonly
`LyraDockPanelCollapseChangeDetail = { expanded: boolean }`, and `LyraDockPanelEventMap`.
The former dock-specific `parseLengthPx()` export is removed.

**Events:**

- `lr-resize-request` (cancelable; `detail: { extent }` is the proposed `px` CSS length string),
  fired before every pointer or keyboard resize step. Call `preventDefault()` to reject that step
  without changing the current extent.
- `lr-resize` — frozen `detail: { extent }` (a `px` CSS length string), fired for each accepted
  pointer or keyboard value transition. Fully clamped/no-op attempts emit nothing.
- `lr-resize-change` — a fresh frozen detail snapshot, fired exactly once on genuine `pointerup`
  after at least one accepted value transition, and after each genuine accepted keyboard step. `pointercancel`,
  lost capture, disconnect/adoption, live policy/geometry mutation, no-op attempts, and a prevented
  `lr-resize-request` all emit nothing.
- `lr-toggle-request` (cancelable) and `lr-toggle` (accepted) are the shared disclosure pair;
  their fresh frozen details contain `{ expanded }`. The former can veto the built-in toggle or a
  call to `expand()`, `collapse()` or `toggle()` (`preventDefault()` leaves the host `collapsed`
  property unchanged). Neither is fired when a consumer assigns `collapsed` directly. Both details
  are fresh readonly/frozen snapshots.

**Methods:** `expand()`, `collapse()` and `toggle()` drive the fold through that same cancelable
pair, exactly as the built-in toggle does, so a consumer-owned control (in the content's own header
row, or a rail item) keeps the panel's disclosure semantics without `collapsible`. `expand()` and
`toggle()` return whether the panel is expanded afterwards, `collapse()` whether it is collapsed; a
call that would not change the state emits nothing. A call made by an `lr-toggle-request` listener
answers that request: the last one decides.

Events bubble and are composed, so a listener on an ancestor (for example an `lr-multi-split` that
contains this panel and listens for its own `lr-resize-request`) should ignore events whose `target`
is not the element it listens on. Keyboard: the arrow keys step by 16px and Home/End jump to the
minimum/maximum extent, each through `lr-resize-request`; Alt, Ctrl and Meta chords are left to the
browser. Collapsing while focus is in the content or on the handle moves focus to the collapse toggle,
else to the first focusable `rail` item (or the first focusable control inside a rail wrapper), else
to the host; expanding while focus is on a rail item moves it to the toggle or the host, since the
rail hides, and turning `collapsible` off while the toggle has focus moves it the same way. Focus
lands after the update renders, so several properties changed together resolve against the parts
that actually render, and focus a listener already moved elsewhere is left alone.

Use `lr-resize` for live layout feedback and `lr-resize-change` for persistence. Type imports move from `DockPanel*` to
`LyraDockPanel*`.

**Slots:** default — the panel's own content; `rail` — shown in the collapsed rail only while
`collapsed`, after the toggle, typically one icon button per section (each with its own accessible
name, usually calling `expand()`); `collapse-icon` and `expand-icon` — decorative glyphs replacing the
toggle's chevron while expanded and collapsed respectively (for example panel-close and panel-open
icons). The toggle's accessible name is constant in both states and `aria-expanded` reports the state:
`appRailItemToggle` (`Toggle {label}`) with the host's own accessible name, or `panelToggle`
(`Toggle panel`) when the host has none. A slotted glyph keeps its orientation.

**CSS parts:** `base` (the panel root), `content` (wraps the default slot; hidden while `collapsed`;
while expanded content overflows it, it takes a tab stop with `role="region"`, named by the host's
accessible name), `handle` (the draggable resize edge; rendered when resizing is enabled and the panel is expanded),
`collapse-toggle` (only rendered when `collapsible`), `rail` (wraps the `rail` slot; hidden unless
`collapsed`)

**Themeable custom properties:** `--lr-dock-panel-collapsed-size` (default
`var(--lr-icon-button-size)`) — the persistent "rail" width/height the panel holds at while
`collapsed`, rather than collapsing to zero (a zero-size collapsed panel would have nowhere to host
the re-expand toggle); component-specific since collapse never zeroes the box. `--lr-dock-panel-collapse-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-dock-panel-collapse-toggle-hover-color` (default
`var(--lr-color-brand)`) theme the toggle's hover state and are reused verbatim (color) or through
`color-mix()` (background) for its pressed state; `--lr-dock-panel-handle-hover-color` (default
`var(--lr-color-brand)`) themes the handle's hover/keyboard-focus state, and
`--lr-dock-panel-handle-active-color` (default a `color-mix()` of the hover color) themes it while
being dragged. `--lr-dock-panel-handle-color` sets the resting line color (default `var(--lr-color-border)`).
`--lr-dock-panel-handle-size` sets its thickness (default `var(--lr-size-3px)`).
`--lr-dock-panel-handle-hit-area` sets the resize target width along the inner edge (default
`var(--lr-space-m)`). The target sits inside the panel's clipped edge, over its content, so precise
pointers get exactly that width and content beside the edge stays clickable; set it to the visible
line (for example `3px`) to give the content every pixel. Coarse or hover-less pointers get at
least `--lr-icon-button-size`. `--lr-dock-panel-bg` (default `var(--lr-color-surface)`) and
`--lr-dock-panel-border` (default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`)
paint `base`; `--lr-dock-panel-border: 0` with a transparent background gives a frameless panel.

**Content-owned scrolling.** `content` always fills the panel. Set
`--lr-dock-panel-content-overflow: hidden` (default `auto`) and give the slotted child
`block-size: 100%`, so that child (a sticky toolbar above a virtualized list, for example) is the
only scroll container; `content` then takes no tab stop. Plus shared tokens `--lr-color-surface`, `--lr-color-border`,
`--lr-color-border-subtle`, `--lr-color-brand`, `--lr-color-brand-quiet`, `--lr-color-text`,
`--lr-radius`, `--lr-space-xs`, `--lr-focus-ring-width/-color/-offset`, `--lr-transition-fast`,
`--lr-icon-button-size`.

**Optional peer deps:** none.

```html
<div style="position: relative; block-size: 100vh;">
  <lr-dock-panel placement="end" extent="320px" min-extent="200px" max-extent="480px" collapsible
    style="position: absolute; inset-block-start: 0; inset-inline-end: 0;">
    <div>Sidebar content — a chat thread list, an inspector, anything.</div>
  </lr-dock-panel>
</div>
<script type="module">
  const panel = document.querySelector("lr-dock-panel");
  panel.addEventListener("lr-resize", (e) => updateLayoutPreview(e.detail.extent));
  panel.addEventListener("lr-resize-change", (e) => persistExtent(e.detail.extent));
  panel.addEventListener("lr-toggle", (e) => console.log(e.detail.expanded));
</script>
```

Pointer-drag-resize admits only a primary pointer using its primary button, then mirrors
`lr-multi-split`'s pointer-capture technique (`pointerdown` captures the pointer on the handle;
`pointermove` computes a new size; `pointerup`/`pointercancel`/`lostpointercapture` all release it,
since a drag can end without a clean `pointerup`) but reasons in raw pixels throughout rather than
percent. A genuine interaction — pointer movement or a keyboard step
(<kbd>ArrowLeft</kbd>/<kbd>ArrowRight</kbd> for the inline axis, <kbd>ArrowUp</kbd>/<kbd>ArrowDown</kbd>
for the block axis, 16px per step) — commits `extent` as a rounded `px` string regardless of what
unit `extent`/`min-extent`/`max-extent` were originally expressed in. Passive container/bounds
reconciliation emits neither resize event and preserves an in-range authored relative unit.

**Known gotchas:**

- `collapsed` doesn't zero the panel's box — it shrinks to the persistent rail size
  (`--lr-dock-panel-collapsed-size`). Without `rail` items the toggle centers in that rail and the
  collapsed `base` stops clipping, so neither the toggle nor its focus ring is cut by the rail's
  border. With `rail` items it stacks the toggle and those items (a
  column on `start`/`end`, a row on `top`/`bottom`) and grows past that size to fit them. `extent` itself is left untouched while collapsed, so
  re-expanding restores what it was unless the current bounds require a valid clamp.
- Parent or flex allocation shrink, direct out-of-range property writes, and live min/max changes
  reconcile atomically. A later container grow does not silently restore an extent that was clamped
  during shrink.
- `handle` only renders while `!disabled && !withoutResize && !collapsed`; `collapse-toggle` only renders while
  `collapsible` — a panel with `without-resize` and without `collapsible` renders neither control,
  just fixed-size slotted content. Dragging is also disabled whenever `collapsed` is `true`, even
  without `without-resize`.
- The collapse-toggle's chevron rotates to point toward the panel's pinned edge when expanded (the
  direction clicking it will shrink toward) and away from it when collapsed — this is folded through
  both `placement` and, for `start`/`end`, current RTL-ness, so the same markup visually flips correctly
  under `dir="rtl"` with no extra author work.

---
