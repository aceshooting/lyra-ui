<!-- GENERATED from llms/overlays/lr-drawer.md -->

# `lr-drawer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-drawer.js';` (stable alias, registers tag)
- **Class** `LyraDrawer`, unregistered from `@aceshooting/lyra-ui/components/overlays/drawer/drawer.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCloseButton` / `without-close-button` since `unreleased`; use property `without-close`; removal not before `41.0.0` — Components with a close action share the name without-close.
- **Optional peers** none
- **Themeable via** 16 parts, 64 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `body`: `--lr-dialog-height`; `footer`: `--lr-dialog-height`; `header`: `--lr-dialog-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-drawer`

A modal panel anchored to one logical edge of the viewport. `LyraDrawer` extends `LyraDialog`, so it
inherits the entire dialog contract unchanged: focus trapping, Escape and opt-in backdrop dismissal,
document scroll locking, browser **top-layer** promotion, overlay stacking, accessible naming, the
`show()`/`hide()`/`close()` methods and the whole
`lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide`/`lr-close` lifecycle. `contained` switches
to an absolute, nonmodal panel inside the nearest containing block; only that mode, `placement`, and
the slide animation are its own.

**Properties:**

- `open: boolean = false` (attribute `open`, reflected) — assigning it runs the same lifecycle as
  `show()`/`hide()`, so the property, the reflected attribute and the two methods can never disagree
- `placement: 'start'|'end'|'top'|'bottom' = 'end'` (attribute `placement`, reflected). An empty
  or unsupported value behaves as `end`.
- `contained: boolean = false` (attribute `contained`, reflected) — position within the nearest
  containing block without a backdrop, page inerting, focus trap, scroll lock, top-layer
  promotion, or global Escape ownership
- `floating: boolean = false` (attribute `floating`, reflected) — an inset, floating sheet: the
  panel keeps a `--lr-drawer-inset` gap (default `var(--lr-space-s)`) from every viewport edge
  (from the containing block's edges with `contained`; the safe-area insets still win where
  larger) and rounds its corners with `--lr-overlay-radius` (default `var(--lr-radius-container)`).
  Off by default, so the drawer stays square and edge-flush.
- `heading?: string`, `label: string = ''`,
  `withoutClose: boolean = false` (attribute `without-close`, reflected; legacy
  `withoutCloseButton` / `without-close-button` deprecated),
  `noHeader: boolean = false` (attribute `no-header`, Shoelace's spelling, reflected),
  `withoutHeader: boolean = false` (attribute `without-header`, Web Awesome's spelling, reflected;
  neither is deprecated), `withFooter: boolean = false` (attribute `with-footer`, reflected; SSR
  hint), and `lightDismiss: boolean = false` (attribute `light-dismiss`) — inherited dialog naming,
  chrome and dismissal options. A plain `aria-label` attribute on the host names the panel, inherited
  unchanged from `lr-dialog`: it is the strongest naming override, by attribute presence including
  an explicitly empty value, ahead of any slotted heading.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`, reflected) — semantic level of
  the generated title, from `1` through `6`, or `none` for visual-only title text. A direct slotted
  heading retains its own native level, and so does a heading element in the `label` slot.
- `returnFocusTo: HTMLElement | (() => HTMLElement | null | undefined) | null = null` (property only) — inherited from `lr-dialog`: an
  explicit focus-return target for every close.
- `size: LyraSize = 'm'` (reflected) — inherited unchanged from `lr-dialog`; caps the panel's
  `max-inline-size` on the same six-step ladder for `start`/`end` placements (`top`/`bottom` are
  unaffected, since those axes are already unconditionally `100%`). At the `m` default the 32rem
  cap exceeds the panel's own 24rem default inline size, so it stays a no-op unless set. Distinct
  from the drawer-specific `--size` CSS custom property below, which maps to this same panel's own
  `inline-size`/`block-size` for the active axis. As on `lr-dialog`, an assertive width (`--size`,
  `--lr-drawer-width`, `--width` or `--lr-dialog-width`) is never clipped by the tier cap; only an
  explicit `--lr-dialog-max-width` and the viewport limit it.
- `fillBody: boolean = false` (attribute `fill-body`, reflected), `fullscreenNarrow: boolean = false`
  (attribute `fullscreen-narrow`, reflected) and `modal: LyraDialogModalController` (property only)
  — inherited unchanged from `lr-dialog`; see the notes below and the `lr-dialog` reference.

More properties: `with-label`: see the component JSDoc.

**Methods:** `show(options?: { returnFocusTo?: HTMLElement | (() => HTMLElement | null | undefined) | null }): Promise<void>`, `hide(): Promise<void>`,
`close(reason?: DialogCloseReason): Promise<void>` — inherited unchanged from `lr-dialog`; each
promise settles after the matching `lr-after-*` event.

**Declarative open and close:** `data-drawer="open <id>"` on any element opens the `<lr-drawer>`
with that `id`, and `data-drawer="close"` on a descendant closes the nearest owning drawer with
reason `'close-action'`. Lookup, nesting, vetoes and disabled/inert handling follow `lr-dialog`'s
declarative rules; `data-dialog` never addresses a drawer and `data-drawer` never addresses a
dialog.

**Events:** `lr-show` (cancelable), `lr-after-show`, `lr-initial-focus` (cancelable),
`lr-close-request` (single cancelable proposal with `{ reason: DialogCloseReason }`), `lr-hide`
(non-cancelable notification with `{ reason: DialogCloseReason }`), `lr-close` (non-cancelable
accepted dismissal with `{ reason: DialogCloseReason }`), and `lr-after-hide` — all inherited
unchanged from `lr-dialog`; see that section for details and veto rules. `lr-after-show` /
`lr-after-hide` fire once the slide animation has finished, so they are deferred by roughly one
animation compared with the state flip. **`lr-close` is not drawer-scoped, same as on `lr-dialog`:**
several components nested inside a drawer (`lr-callout`, `lr-tab`/`lr-tab-group`, the tool dialogs,
and so on) emit the same bubbling, composed `lr-close` name, so a listener bound on `<lr-drawer>`
also receives a descendant's close. Guard with
`if (event.target !== event.currentTarget) return;` before reading `event.detail`, which those
descendants either omit or shape differently from `DialogCloseReason`.

**Animation registry:** the panel uses placement-specific names:
`drawer.showStart`/`drawer.hideStart`, `drawer.showEnd`/`drawer.hideEnd`,
`drawer.showTop`/`drawer.hideTop`, and `drawer.showBottom`/`drawer.hideBottom`. The backdrop uses
`drawer.overlay.show`/`drawer.overlay.hide`. Per-element overrides are RTL-aware through
`rtlKeyframes`; passing `null` disables interpolation while retaining the inherited event/promise
lifecycle.

**Slots:** default (drawer body), `label` (rich header content), `header-actions` (extra header
controls, rendered before the built-in close button), `footer` — all inherited from `lr-dialog`.

**CSS parts:** `base`; `backdrop overlay`; `panel dialog`; `header`; `heading title label`;
`header-actions`; `close-button close-button__base close-button-control close-button__button`; `body`; `footer`.
Names grouped together are aliases on the same functional node. The close button is a native
`<button>` inherited from `lr-dialog`.

**Themeable custom properties:** mapped `--size` controls the active axis. For start/end drawers,
the inherited `--width` and `--lr-dialog-width` remain compatibility fallbacks when neither
`--size` nor `--lr-drawer-width` is set, and `--lr-dialog-max-width` remains an effective cap,
falling back to the `size` property's own tier value (see Properties above) when unset.
The other mapped/inherited aliases are `--backdrop-filter`, `--backdrop-color` (alias of `--lr-dialog-overlay-color`, which wins when both are set), `--spacing`, `--header-spacing`, `--body-spacing`,
`--footer-spacing`, `--show-duration`, and `--hide-duration`. The inherited `--lr-dialog-heading-color` (default `inherit`) colours the header title. Lyra compatibility tokens remain:
`--lr-drawer-width` (default `--lr-size-24rem`; used by
`placement="start"|"end"`, capped at `100%`), `--lr-drawer-height` (default `--lr-size-24rem`;
used by `placement="top"|"bottom"`), `--lr-drawer-enter-x` / `--lr-drawer-enter-y` (the panel's
slide translate offset, used for both the enter and the exit keyframes — `-x` for start/end, `-y`
for top/bottom; both default to `±var(--lr-size-1rem)` and are set per `placement`, with `-x`
explicitly flipped under `:dir(rtl)` since `translateX` is physical. Override to lengthen/shorten
the slide), `--lr-drawer-panel-bg` (the panel's own fill, ahead of the inherited
`--lr-dialog-panel-bg` and the shared `--lr-overlay-surface`; unlike the shared token it does not
retint popups opened inside the drawer), `--lr-drawer-radius` (default `0`, or
`--lr-overlay-radius` while `floating` is set; an explicit value wins either way) and
`--lr-drawer-inset` (default `var(--lr-space-s)`; the `floating` gap, ignored otherwise). It also inherits every `<lr-dialog>` token — `--lr-dialog-overlay-color`,
`--lr-dialog-backdrop-filter`, `--lr-dialog-width`, `--lr-dialog-max-width`, `--lr-dialog-spacing`,
`--lr-dialog-spacing-block`, `--lr-dialog-panel-duration` and `--lr-dialog-backdrop-duration` —
since `LyraDrawer` extends `LyraDialog`, including the shared overlay-surface family the panel
paints from (and its surface treatment, as on `lr-dialog`, where `data-lr-surface="solid"` on a wrapper or
`<html>` needs `theme.css` or `theme-core.css`): `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius` and
`--lr-overlay-shadow-modal`. The drawer's own `[part~="panel"]` rule squares the corners and steps
the default elevation down to `var(--lr-shadow-l)` — three of its edges are flush with the viewport —
so on this tag `--lr-overlay-radius` is overridden unless `floating` is set, while the fill, edge colour and a consumer
`--lr-overlay-shadow-modal` still take effect. `--lr-dialog-height` is deliberately **not** among the
inherited tokens above: `<lr-drawer>`'s own `[part~="panel"]` rule unconditionally sets its own
`block-size` for every placement (`100%` for `start`/`end`, a `--lr-drawer-height`-driven `min()`
for `top`/`bottom`), which always wins the cascade over `<lr-dialog>`'s `--lr-dialog-height`-driven
rule regardless of value, so the property has no effect on `<lr-drawer>`. `<lr-drawer>` also opts
out of `<lr-dialog>`'s inherited `[part="body"]` growth: on `<lr-dialog>` that rule only fills the
panel once `--lr-dialog-height` is set (otherwise the panel is content-sized, so the rule is a
no-op); a drawer's panel is unconditionally a definite size for every placement, so without this
override `body` would always stretch and push `footer` to the panel's far edge. `<lr-drawer>`'s own
`[part="body"]` rule restores the natural content size instead, so `footer` follows immediately
after a short body. Set the inherited `fill-body` attribute to opt back in: `body` then grows to the
panel and becomes a column flex container whose slotted children fill it. The inherited
`--lr-dialog-heading-font-size`, `--lr-dialog-heading-font-weight`,
`--lr-dialog-heading-letter-spacing` and `--lr-dialog-heading-font-family` tokens style the drawer's header title exactly as on
`<lr-dialog>`. The drawer's own
size/width/height tokens take precedence
for its panel, and only the animation _name_ is overridden, so `--lr-dialog-panel-duration` retunes the
slide too and the reduced-motion flattening of the shared `--lr-duration-*` tokens still reaches it.

```html
<lr-drawer open placement="end" heading="Filters">
  <button slot="header-actions" type="button">Reset</button>
  <lr-checkbox>Only active</lr-checkbox>
  <div slot="footer"><button type="button">Apply</button></div>
</lr-drawer>
```

---

The drawer inherits the dialog's opt-in `fullscreen-narrow` attribute (a viewport narrower than 40rem fills the screen) and `--lr-dialog-divider-color`. `--lr-dialog-max-height` and `--lr-dialog-viewport-inset` have no effect on a drawer: use `--lr-drawer-height` for a top or bottom drawer, and `--lr-drawer-inset` for the gap of a `floating` one. `--lr-dialog-radius` has no effect either: use `--lr-drawer-radius`.

Further custom properties:

- `--lr-dialog-body-overflow` (default `auto`): `overflow` of the body region, for example `hidden` when slotted content manages its own scrolling.
- `--lr-dialog-color` (default `var(--lr-overlay-color, inherit)`): Text colour of the drawer panel.
- `--lr-dialog-close-color` (default `var(--lr-color-text-quiet)`), `--lr-dialog-close-hover-color` (default `var(--lr-icon-button-color, var(--lr-color-brand))`) and `--lr-dialog-close-hover-bg` (default `var(--lr-color-brand-quiet)`): Inherited dialog close-button tokens.
- `--lr-dialog-close-size` (default `var(--lr-icon-button-size)`, never below `1.5rem`) and `--lr-dialog-close-radius` (default `var(--lr-overlay-radius, var(--lr-radius-container))`): Inherited size and corner radius of the close button alone.
- `--lr-drawer-close-color` (default `var(--lr-dialog-close-color, var(--lr-color-text-quiet))`), `--lr-drawer-close-hover-color` (default `var(--lr-dialog-close-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))`) and `--lr-drawer-close-hover-bg` (default `var(--lr-dialog-close-hover-bg, var(--lr-color-brand-quiet))`): Drawer-scoped close-button foreground and hover/press background tokens; win over `--lr-dialog-close-*` without cascading `--lr-icon-button-*` into slotted body controls.
- `--lr-icon-button-radius`, `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, `--lr-icon-button-border`, `--lr-icon-button-hover-border` and `--lr-icon-button-active-border`: The shared icon-button tokens also paint the close button. Set on the drawer or an ancestor, they reach slotted icon buttons too.
- `--lr-dialog-header-bg` (default `transparent`): Background of the header row.
- `--lr-dialog-header-border` (default `var(--lr-border-width-thin) solid var(--lr-dialog-divider-color)`): Border shorthand of the header's bottom rule; `none` removes it. The footer rule keeps `--lr-dialog-divider-color`.
- `--lr-dialog-header-wrap` (default `wrap`): Flex wrapping (`flex-wrap`) of the header row.
- `--lr-dialog-heading-line-height` (default `inherit`): Line height of the visible header title.
