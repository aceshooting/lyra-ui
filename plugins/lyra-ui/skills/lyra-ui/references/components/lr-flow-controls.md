<!-- GENERATED from llms/data/lr-flow-controls.md -->

# `lr-flow-controls`

- **Import** `import '@aceshooting/lyra-ui/components/lr-flow-controls.js';` (stable alias, registers tag)
- **Class** `LyraFlowControls`, unregistered from `@aceshooting/lyra-ui/components/data/flow-controls/flow-controls.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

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
