<!-- GENERATED from llms/layout/lr-menubar.md -->

# `lr-menubar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-menubar.js';` (stable alias, registers tag)
- **Class** `LyraMenubar`, unregistered from `@aceshooting/lyra-ui/components/layout/menubar/menubar.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 1 part, 8 custom properties — see `@csspart`/`@cssprop` below
- **Documented with** `lr-menubar-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-menubar` / `lr-menubar-item`

The `lr-menubar` styling hooks include `--lr-menubar-gap` (default `var(--lr-space-xs)`),
`--lr-menubar-padding` (default `var(--lr-form-control-padding-block)`), `--lr-menubar-bg` (default
`var(--lr-color-surface)`), `--lr-menubar-border` (default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`), `--lr-menubar-radius` (default
`var(--lr-radius)`) and `--lr-menubar-shadow` (default `var(--lr-shadow-xs)`).

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

A horizontal application menubar following the APG menubar pattern. Import
`@aceshooting/lyra-ui/components/lr-menubar.js`; it registers the item and menu dependencies.
Use only `lr-menubar-item` elements in the default slot. A title's `menu` slot takes exactly one
`lr-menu`; without it the title is a plain action that dispatches native `click`.

```html
<lr-menubar label="Application">
  <lr-menubar-item>
    File
    <lr-menu slot="menu">
      <lr-menu-item value="new-tab" aria-keyshortcuts="Control+T Meta+T">
        New tab <lr-kbd slot="details" keys="mod+t"></lr-kbd>
      </lr-menu-item>
      <lr-menu-item>Share<lr-menu slot="submenu"><lr-menu-item>Email link</lr-menu-item></lr-menu></lr-menu-item>
      <hr />
      <lr-menu-item value="print">Print…</lr-menu-item>
    </lr-menu>
  </lr-menubar-item>
  <lr-menubar-item>Edit<lr-menu slot="menu"><lr-menu-item>Undo</lr-menu-item></lr-menu></lr-menubar-item>
  <lr-menubar-item>Help</lr-menubar-item>
</lr-menubar>
```

Import `@aceshooting/lyra-ui/components/lr-kbd.js` separately for shortcut chips. Displaying a
shortcut does not bind it. `Control+T Meta+T` describes a handler accepting either `ctrlKey` or
`metaKey`. If the app binds only its platform modifier, keep the ARIA value aligned with the chip:
`item.setAttribute('aria-keyshortcuts', kbd.effectivePlatform === 'mac' ? 'Meta+T' : 'Control+T')`.
The chip's decorative `details` subtree is hidden from assistive technology.

### `lr-menubar`

**Properties:**

- `label?: string` — accessible name of the menubar. The host `aria-label` wins, including `""`;
  a blank or whitespace-only `label` is treated as unset. When both are absent, the localized `menuLabel` ("Menu") names it.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name taking
  precedence over `label`. A host `aria-label` attribute outranks the property, so an empty
  property value empties the name only while no host attribute is set.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows every menu the bar opens,
  nested submenus included, in the browser top layer wherever the Popover API exists, so it paints
  above a sibling surface stacked higher than a `z-index`ed fixed or sticky header it sits in. Placed
  `fixed` while set; no DOM node moves; applies the next time a menu opens. Same contract as
  `<lr-navigation-menu>`'s `top-layer`.
- `size: LyraSize = 'm'` — shared control ladder, inherited by the titles. Unsupported values,
  and removing the attribute, normalize to `'m'`; an unsupported attribute is rewritten.
- `frame: LyraFrame = 'card'` — surface, subtle border and shadow; `'plain'` makes the same
  geometry transparent. Other values, and removing the attribute, normalize to `'card'`; an
  unsupported attribute is rewritten.

ArrowLeft and ArrowRight move between titles in the bar's rendered (computed) direction, so they
mirror under RTL and stay matched to the layout when a CSS `direction` overrides a `dir`
attribute.

**Events:** `lr-select`, cancelable `CustomEvent<MenuItemSelectDetail>`, bubbles once from the
owning menu with `detail.item`. Prevent default to keep the menu open. Checkbox/radio
`lr-menu-item-change-request` also bubbles from its item. There are no menubar lifecycle events or public
open/close methods.

**Slots:** default, containing only `lr-menubar-item` elements. **CSS parts:** `base`.
The menu width hooks `--lr-menu-min-inline-size` and `--lr-menu-max-inline-size` inherit from the
menubar or an ancestor and apply to every slotted menu.

### `lr-menubar-item`

The `lr-menubar-item` styling hooks include `--lr-menubar-item-hover-color` and
`--lr-menubar-item-active-color` (both default `var(--lr-color-text)`).

**Events:** `lr-show` and `lr-hide` fire after the item’s assigned menu changes state. Read `menuOpen` for the current state.

**Properties:** `disabled: boolean = false` — removes the title from traversal, closes its menu,
and suppresses mouse, touch, keyboard and programmatic activation. Disabled `mousedown` does not
move focus. Consumer capture listeners on a further ancestor can still observe a dispatched
click, but listeners on the item and bubbling ancestor listeners do not receive it. Disabling the
focused title moves focus to the next enabled title, or releases it when no title can take it.
`menuOpen: boolean` (read-only) — whether the assigned menu is open.

**Slots:** default, the visual label; `menu`, exactly one `lr-menu` (the first assigned menu wins;
other elements are hidden and ignored, and get their own `hidden` value, `until-found` included,
back once released). **CSS parts:** `base`, `label`. Beyond `lr-show`/`lr-hide`, native `click`
is the action contract for a title without a menu. **Methods:** `click(): void` does nothing while
disabled, otherwise dispatches a native host click.

The host owns `role="menuitem"`, literal `aria-disabled`, and, only with a menu,
`aria-haspopup="menu"` plus literal `aria-expanded`. Its accessible name comes from the default
slot, so open menu contents never leak into it; author `aria-label` or `aria-labelledby` wins.
Menus inherit the title's name — the text its `aria-labelledby` references, else a non-blank
`aria-label`, else the visible label — unless given their own `aria-label`, `aria-labelledby` or
`label`, and follow an authored rename. A dangling `aria-labelledby` reference falls back the same
way and never names the menu from its own open items. An empty title
leaves the menu's localized `menuLabel` fallback intact.

**Themeable custom properties:**

- `--lr-menubar-item-hover-bg` (default `var(--lr-color-brand-quiet)`) paints hover, focus-visible
  and the open title.
- `--lr-menubar-item-active-bg` (default
  `color-mix(in oklab, var(--lr-menubar-item-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))`)
  paints the pressed title, including when already open.
- `--lr-menubar-item-hover-color` and `--lr-menubar-item-active-color` (both default
  `var(--lr-color-text)`) are the matching text colors.

All four hooks inherit from the item, menubar or any ancestor. A disabled title is dimmed with the
shared `not-allowed` cursor and takes no hover, focus or pressed fill. Open titles receive an outline in
forced colors; a focused open title keeps its focus ring instead. Reduced motion removes menu transitions and minimizes title transitions.

### Keyboard and pointer behavior

| Focus | Key | Result |
|---|---|---|
| Title | Left/Right | Previous/next enabled title, wrapping; directions reverse in RTL |
| Title | Home/End | First/last enabled title |
| Title | Down, Enter, Space | Open and focus first menu item; Enter/Space click a plain action |
| Title | Up | Open and focus last menu item; unhandled on plain actions |
| Title | Printable character | Case- and accent-insensitive typeahead with a 500ms buffer |
| Expanded title | Traversal or matching typeahead | Carry the open menu along; focus stays on the title |
| Menu leaf | Inline forward/back arrow | Carry to next/previous title; nested back closes only that submenu |
| Menu | Up/Down, Home/End, Enter/Space | Existing menu navigation and activation |
| Open menu/title | Escape | Close the innermost menu; menu focus returns to its title |
| Open menu/title | Tab | Close and continue native traversal; Shift+Tab from the menu returns to its title. Tab between the menu's header, list and footer keeps it open |

Handled keys prevent page scrolling. Escape/Tab while collapsed and unmatched typeahead remain
unhandled. Header/footer inputs retain their own arrow behavior. Disabled, hidden, aria-hidden and
inert titles are skipped. Moving onto a plain action collapses an open menu.

Clicking a menu title toggles its menu and keeps focus on the title. While one menu is open,
hovering another enabled menu title carries the menu immediately; hovering while collapsed,
hovering plain actions, and touch pointer-over events do nothing. Clicking a title that hover just
opened closes it. Outside pointers, focus leaving the menubar, removal or disablement close the
menu. Selection closes and focuses its title unless canceled. Reconnecting resumes collapsed.
Closing preserves the current focus even with another overlay beneath; if nothing remains focused
because the menubar was removed, the shared overlay stack may focus its previous entry.

### Sizing and narrow allocations

Titles wrap, with no horizontal scrollbar or automatic overflow menu. The keyboard order stays
linear. Long titles ellipsize while retaining their full accessible name. A single row measures
`max(H, 24px + 2P + 2B)`, where H is `--lr-form-control-height`, P is
`--lr-form-control-padding-block`, and B is `--lr-border-width-thin`. With default tokens this is
26px at `xs`, 32px at `s`, 36px at `m`, and 42px at `l`; each title is at least 24px in both axes.
Font, inline padding and radius follow the shared size ladder. Coarse-pointer size floors still
apply. The shadcn theme gives 32px at `s` and 36px at `m`. Additional wrapped rows add their title
height plus the shared gap. No container containment is imposed, so intrinsic sizing in a centered
grid or shrink-to-fit header remains content-based. Both tags render and hydrate on the server;
menu wrappers begin hidden and inert until connected client behavior attaches their menus.

---
