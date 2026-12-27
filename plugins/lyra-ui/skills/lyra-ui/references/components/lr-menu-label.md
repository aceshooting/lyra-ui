<!-- GENERATED from llms/layout/lr-menu-label.md -->

# `lr-menu-label`

- **Import** `import '@aceshooting/lyra-ui/components/lr-menu-label.js';` (stable alias, registers tag)
- **Class** `LyraMenuLabel`, unregistered from `@aceshooting/lyra-ui/components/layout/menu/menu-label.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 8 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-menu-label`

The `lr-menu-label` styling hooks include `--lr-menu-label-color` (default
`var(--lr-color-text-quiet)`), `--lr-menu-label-padding` (default `var(--lr-space-xs) var(--lr-space-s)`),
`--lr-menu-label-font-size` (default `var(--lr-font-size-sm)`), `--lr-menu-label-font-weight`
(default `var(--lr-font-weight-semibold)`) and `--lr-menu-label-letter-spacing` (default `normal`),
plus `--lr-menu-label-line-height` (default `var(--lr-line-height-snug)`),
`--lr-menu-label-font-family` and `--lr-menu-label-text-transform` (both default `inherit`).

A non-interactive section heading inside `<lr-menu>`'s default slot. Mirrors `sl-menu-label`.

The host takes `role="presentation"` on connect (a `role="menu"` may only contain menu-item roles,
so a heading with a generic role would make the menu's own children invalid) — unless the consumer
already set a `role`, which is left alone. Removing the attribute or assigning `role = null` restores
`presentation` on both the property and the attribute. A long unbroken heading wraps within a narrow
menu instead of being clipped. `<lr-menu>` enumerates its interactive items by local tag
name (`lr-menu-item` or `lr-dropdown-item`), not `instanceof`, so an adopted same-origin
foreign-realm item remains enrollable. A label matches neither tag, is never enrolled in the roving
tabindex, and can never become a focus stop; nothing on `<lr-menu>` has to know this element exists.

Keep selectable items directly assigned to the menu's default slot, or forward them through a
slot, with `lr-menu-label` as a sibling visual caption. Arbitrary `role="group"` wrappers do not
provide a supported menu-group API. `aria-labelledby` cannot reference this element's shadow
internals because idrefs do not cross a shadow boundary.

**Properties:** `role: string | null = 'presentation'` (reflected). **Events:** none.
**Slots:** default (the heading text). **CSS parts:** `base` (the heading row).

**Themeable custom properties:** the eight `--lr-menu-label-*` hooks listed above, each read through
an inline fallback, so one declaration on the label, the menu or any ancestor retunes every heading.

```html
<lr-menu>
  <lr-menu-label>Recently used</lr-menu-label>
  <lr-menu-item value="open">Open…</lr-menu-item>
</lr-menu>
```

---
