<!-- GENERATED from llms/layout/lr-menu.md -->

# `lr-menu`

- **Import** `import '@aceshooting/lyra-ui/components/lr-menu.js';` (stable alias, registers tag)
- **Class** `LyraMenu`, unregistered from `@aceshooting/lyra-ui/components/layout/menu/menu.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 4 parts, 13 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `list`: `--lr-menu-gap`, `--lr-menu-max-block-size`, `--lr-menu-padding`, `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`
- **Documented with** `lr-menu-item`, `lr-dropdown-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-menu` / `lr-menu-item`

The inline semantic menu mapped from Shoelace's `sl-menu`, plus its action-row element. A root
`<lr-menu>` is always visible and owns the named `role="menu"` list, real roving DOM focus,
wrapping keyboard navigation, type-ahead, and one canonical selection event. It deliberately has no
trigger, positioned popup, root open state, placement API, or overlay lifecycle.

Removing or disabling the remembered active item repairs the roving stop without taking focus from
outside controls or the menu's header/footer. If the changed item held actual focus, focus moves to
a valid survivor or through the existing owner dismissal path when none remain.

For a menu button or other anchored overlay, compose the semantic controller inside
`<lr-dropdown>`:

```html
<lr-dropdown aria-label="Row actions">
  <button slot="trigger" aria-label="Row actions">⋮</button>
  <lr-menu>
    <lr-menu-item value="edit">Edit</lr-menu-item>
    <lr-menu-item value="delete" variant="danger">Delete</lr-menu-item>
  </lr-menu>
</lr-dropdown>
```

The dropdown shell owns trigger relationships, positioning, opening/closing, outside dismissal,
focus return, and lifecycle events. The contained menu remains the sole semantic owner: its
`header`/default/`footer` regions and named `role="menu"` list are preserved, while the outer popup
is neutral. This is also the composition used for direct `<lr-dropdown-item>` children.
The trigger's `aria-label` names its button. The dropdown's `aria-label` supplies the contained
menu's fallback name; a `label` or `aria-label` on the menu itself takes precedence.

### `lr-menu`

**Properties:**

- `label?: string` — accessible name for the `role="menu"` list. A host `aria-label`
  attribute is authoritative, including `aria-label=""`; any supplied `label` follows (including `"Menu"` or
  `""`),
  then a containing dropdown's supplied fallback, then the localized menu label. Omission,
  not comparison with an English sentinel, is what selects localization.
- `dropdownOpen: boolean = false` (attribute: false) — the containing dropdown's controlled open
  state, used to synchronize the menu interaction engine while it is rendered inside a popup.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — shows every submenu this menu
  opens, nested ones included, in the browser top layer, placed `fixed` whatever
  `--lr-positioning-strategy` resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail the menu sits in. No DOM node moves; a submenu
  leaves the top layer once it settles closed. Without Popover API support submenus keep their
  ordinary `z-index`. An enclosing menu's or `<lr-menubar>`'s `top-layer` applies too. The menu's
  own and an enclosing menu's apply live to an open submenu; the menubar's applies the next time a
  menu opens.

  A submenu surface stacks at its enclosing overlay's `--lr-overlay-stack-index`, falling back to
  `--lr-layer-dropdown`.
- `submenuLayout: 'flyout' | 'drilldown' = 'flyout'` (attribute `submenu-layout`) — where submenus
  open. `drilldown` shows a submenu in place of the rows, in the same panel, for narrow panels and
  touch. A click, Enter, Space or the into key opens a parent row; nothing opens on hover. Focus
  goes to the first row of the submenu. The row above it (part `back`, named after the parent row)
  leads back, as do Escape and the out key; focus then returns to the parent row. The other rows,
  the header and the footer of the levels above are hidden meanwhile, and closing the menu returns to
  the first level. The outermost menu decides for all its submenus. In `<lr-dropdown>` and
  `<lr-context-menu>`, put the rows into one `<lr-menu submenu-layout="drilldown">`.

**Events:**

- `lr-select` — cancelable, with `detail: { item }`. It originates exactly once at the menu that
  owns the activated item, then bubbles unchanged through ancestor menus and a containing dropdown.
  Preventing it anywhere keeps the current menu/submenu chain open. Inside
  `<lr-dropdown stay-open-on-select>` a submenu selection also keeps the chain open, without
  cancelling the event, so listeners read `defaultPrevented` as `false` unless one of them vetoed
  it. There are no `lr-menu-select`, `lr-menu-item-select`, or nested-selection aliases.

**Slots:** default (`<lr-menu-item>`/`<lr-dropdown-item>` rows, `<lr-menu-label>` captions, and
`<hr>`/`<lr-divider>` separators), `header`, and `footer`. Header and footer are composed controls
or explanatory regions outside the `role="menu"` list, so filters, counts, or footer actions do not
violate the menu required-child contract. Other default-slot content is unsupported: native slot projection does not grant it menu
semantics or keyboard navigation. Put arbitrary content in `slot="header"` or `slot="footer"`. Content that `lr-dropdown`
forwards into its own menu is not covered: its default slot mirrors `sl-dropdown`'s free-form
content.

**CSS parts:** `header`, `list`, `back` (the row that leads one level up in a drilldown), and `footer`. Root `trigger` and `popup` parts do not exist;
style those on `<lr-dropdown>` when using the overlay composition.

**Themeable custom properties:** the standalone menu surface and a submenu's own surface paint from
the **shared overlay-surface family** (16.0.0) — `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default `var(--lr-color-border-subtle)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and, on the submenu only,
`--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is declared on `:host`, so one
declaration on `:root` (or on any ancestor, to scope it) retints this menu together with every other
floating surface. A menu contained by `<lr-dropdown>` paints no surface of its own, so the family has
no effect there — the dropdown's popup carries it. The header/footer dividing rules and a slotted
`<hr>` deliberately stay outside the family on the decorative `--lr-color-border-subtle`: they
separate content rather than draw the surface's edge. Otherwise shared spacing and motion tokens.
Row chrome is controlled through the menu-item properties listed below.

List density: `--lr-menu-padding` (default `var(--lr-space-xs)`) pads `[part="list"]` and
`--lr-menu-gap` (default `0`) spaces its rows. Both apply inside `lr-dropdown` too and are read only
through `var()` fallbacks, so one declaration on the menu or an ancestor retunes the list without a
`::part(list)` rule. `--lr-menu-max-block-size` (default `var(--lr-size-20rem)`) is the list's
block-size ceiling, past which it scrolls; it also caps a submenu's surface. Inside `lr-dropdown`
the positioned available space still caps it, and a standalone menu can be raised above `20rem`.
To widen a dropdown's menu, set `--lr-overlay-min-inline-size` or `--lr-overlay-inline-size` on the
`lr-dropdown`, not a width on the `lr-menu`: a contained menu is `display: contents`, so its list
lays out directly in the popup and fills whatever width the popup takes. The scrolling list also honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `auto`/`auto`/`auto`), like every other internal scroll container.

Width is a pair, applied to the standalone surface and to a submenu's own surface alike:
`--lr-menu-max-inline-size` (default `var(--lr-size-20rem)`) and `--lr-menu-min-inline-size`
(default `var(--lr-size-10rem)`). They move together — the floor wins over the ceiling, so capping
alone cannot take a menu below 10rem. The viewport and available container or positioned width also
bound the floor, so narrow allocations and enlarged text cannot force the surface outside them.
Neither is declared on `:host`, so an ancestor theme wrapper's
value reaches the menu. The ceiling takes a length or a percentage; `100%` and `none` both uncap it
to the container, and any other value outside `<length-percentage>` is treated as `none` rather than
dropping the cap's safety terms. Those terms — the shared `--lr-popover-viewport-clamp` and the
container allocation — are applied outside the name, so no value of the hook can make a menu wider
than its container or the viewport. (That guarantee is enforced by a registered custom property, so
an out-of-syntax value falls back cleanly instead of invalidating the whole declaration; an engine
without `CSS.registerProperty` degrades to "use `100%`, not `none`".) A menu contained by
`<lr-dropdown>` sizes from its dropdown and is unaffected by both names.

**`--lr-positioning-strategy`** (16.0.0) — the private submenu surface reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-menu>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset submenu beneath it. A menu contained by `<lr-dropdown>` is positioned by the
dropdown instead and is unaffected.

**Methods:** no menu-specific public overlay methods. Use `<lr-dropdown>`'s `show()`/`hide()` and
`open` state for an overlay. Menu-item submenu methods remain public because they drive a row's
nested disclosure.

**Keyboard and focus:** exactly one navigable row has `tabindex="0"`. ArrowDown/ArrowUp wrap;
Home/End move to the first/last navigable row; Enter/Space activate; printable input performs
locale-aware, accent-insensitive type-ahead against each row's visible label. Keys with Alt, Ctrl or Meta, and
composition keys, are never handled. Pressing a disabled or loading row with the mouse does not
focus it. Rows that are disabled, loading, hidden, `aria-hidden`, inert, or inside an
inert subtree are skipped. Navigation is repaired live when those states or light-DOM membership
change. A root inline menu does not consume Escape or turn Tab into overlay dismissal; a containing
dropdown owns those root-level behaviors.

### `lr-menu-item`

Assigned `details` and `suffix` elements describe the item. The default slot supplies its name.

**Events:** `lr-show` and `lr-hide` fire after the item’s assigned menu changes state. Read `submenuOpen` for the current state.

A focusable action row owned by `<lr-menu>`. The host itself carries `role="menuitem"` (or
`menuitemcheckbox`/`menuitemradio`) and roving `tabindex`; `[part="base"]` is only the visual row.

**Properties:**

- `value: string = ''` — identifier available as `event.detail.item.value` on `lr-select`;
  removing the attribute restores `''`
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'`
- `disabled: boolean = false`
- `variant: 'neutral' | 'danger' = 'neutral'` (legacy `'default'` normalizes to `'neutral'`)
- `type: 'normal' | 'checkbox' | 'radio' = 'normal'` — for `size`, `variant` and `type`, an
  unsupported value or a removed attribute normalizes to the default, and an unsupported
  attribute is rewritten to it
- `checked: boolean = false` — meaningful only for `type="checkbox"`/`type="radio"`
- `group?: string` — narrows a `type="radio"` item's exclusive-choice scope to only the other
  radio items sharing this same string. Unset, the scope is every other `type="radio"` item without a
  group that the same `<lr-menu>` owns directly — a nested submenu's radio items belong to that submenu's own
  `<lr-menu>` instead, so they're never in scope regardless of `group`. Meaningless for
  `type="normal"`/`"checkbox"`
- `loading: boolean = false`
- `href?: string` — when set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/relative; see
  `safeLinkHref`, or `safeDownloadHref` when `download` is set, which drops `mailto:`),
  `[part="base"]` renders as a real `<a href=…>` instead of a `<span>`, and activation (click, or
  the owning menu's Enter/Space handling, which forwards through `click()` for a link item so the
  anchor's own native default action runs) navigates there in addition to firing the usual
  `select()`/`lr-select` contract. The anchor carries the row's accessible name as its own
  `aria-label` (the text a host `aria-labelledby` references, else a non-empty host `aria-label`,
  otherwise the visible label) and keeps it live when either changes, because its visible label
  sits behind the decorative label wrapper. A disabled or loading row, and a submenu parent, keep
  the anchor without its `href`, so no plain, modified or middle click navigates. An
  unsafe/unparseable value falls back to the plain `<span>`, matching `lr-button`'s identical
  fallback
- `target?: string` — native anchor `target`, used only while `href` resolves to a link. Setting it
  (e.g. `'_blank'`) always force-adds `noopener noreferrer` to the rendered anchor's `rel`,
  matching `lr-button`'s identical pattern
- `rel?: string` — independently settable author relationship tokens, no default. Author tokens are
  merged rather than replaced: `opener` is always stripped, and whenever `target` is set the
  non-removable `noopener noreferrer` floor is added, so a same-tab link (no `target`) keeps
  exactly the author's tokens while a link opening a new context can never lose the guard
- `download?: string` — native anchor `download` attribute, used only while `href` resolves to a
  link. Presence narrows the safe-URL allowlist to `safeDownloadHref`'s, which drops `mailto:` — a
  mail handoff names no retrievable bytes, so it cannot be a download target
- `hasSubmenu: boolean` (read-only)
- `submenuOpen: boolean = false` — transient live state; assigning it drives an existing submenu
  without moving focus and disconnect resets it

**Methods:**

- `click(): void` forwards programmatic activation through the visual-row path
- `select(): void` activates through the current owning menu; it is inert while disabled/loading
- `openSubmenu(focus: 'first' | 'last' | 'none' = 'first'): Promise<void>`
- `closeSubmenu(): Promise<void>`
- `getTextLabel(): string` returns the accessibility-visible label used by type-ahead; it follows
  label edits within one microtask

The computed name is derived from the row's own visible label and does not depend on whether the
menu is currently displayed, so a row inside a closed dropdown — whose popup is `visibility:
hidden` — is named the same as an open one, and `getTextLabel()` drives type-ahead either way.
A row with no label text carries **no** `aria-label` attribute rather than an empty one, so the
browser falls back to the row's own content; an `aria-label` or `aria-labelledby` you set yourself,
including an explicitly empty value, still wins.

A checkbox activation first emits cancelable `lr-menu-item-change-request` with the proposed
`detail: { value, checked }`. A listener can prevent the event or assign `checked` during dispatch,
including assigning its current value. The owning menu's `lr-select` still follows. Activating a
submenu parent opens its submenu and emits neither checkbox-change nor selection.

A `type="radio"` item works the same way, with exclusive-choice semantics layered on top:
activating an already-checked radio is a no-op on `checked` — no `lr-menu-item-change-request`, no
state change, matching native `<input type="radio">` — but still falls through to the owning menu's
usual selection. Activating an unchecked radio fires `lr-menu-item-change-request` with
`checked: true`. When the proposal commits, this item becomes `checked` and every other `type="radio"`
item the same owning `<lr-menu>` owns directly whose `group` matches is unchecked directly
(without an `lr-menu-item-change-request` of its own).

**Events:**

- `lr-menu-item-change-request` — cancelable checkbox/radio-state proposal; never fired when
  activating an already-checked radio.
- `lr-menu-item-state-change` — internal navigation repair signal with
  `detail: { disabled, hidden, inert }`; the owning menu consumes and contains it, so it does not
  escape a menu or a composite wrapper as an apparent public event

Item activation itself is private owner plumbing, not a public child event. Listen for `lr-select`
on the owning menu.

**Slots:** default label, `start` (canonical leading content), `icon` / `prefix` (leading aliases),
`details`, `end` (canonical trailing content), `suffix` (trailing alias), and `submenu`. Display slots are
inert visual content; their accessibility-visible default-slot text names the focusable host. The
submenu slot accepts either one nested `<lr-menu>` or direct mapped items. Long `details` and
`suffix` content shrinks and ellipsizes within the allocated row in both directions rather than
expanding the popup.

**CSS parts:** `base`, `start`, `icon` (alias on `start`), `prefix`, `label`, `details`, `end`,
`suffix` (alias on `end`), `checkmark`, `checked-icon`, `spinner`, `spinner__base`, `submenu-icon`,
and `submenu`.

**Themeable custom properties:** `--lr-menu-item-gap`, `--lr-menu-item-radius`,
`--lr-menu-item-danger-color`, `--lr-menu-item-danger-hover-bg`,
`--lr-menu-item-danger-active-bg`, `--lr-menu-item-checked-bg` (default `transparent`),
`--lr-menu-item-color` (default `inherit`; a resting row's text, which danger, disabled and checked
rows override), `--lr-menu-item-checked-color` (default `inherit`, which follows `--lr-menu-item-color`),
`--lr-menu-item-checked-font-weight` (default
`inherit`), and `--submenu-offset`, plus shared size/focus/color/spacing tokens. The checked hooks
apply to a `type="checkbox" checked` or `type="radio" checked` row's `[part="base"]` (never a
`type="normal"` row or a submenu parent, which ignore `checked`), matching the
checked/selected-state hooks `<lr-option>`, `<lr-select>`, `<lr-combobox>`, and `<lr-tree-item>`
already expose; unset, a checked row paints identically to an unchecked one. A disabled or loading
row takes no hover or pressed fill, so its resting paint, a checked fill included, stays put under
the pointer. Left unset, `--lr-menu-item-danger-active-bg` mixes its pressed step from
`--lr-menu-item-danger-hover-bg`, the way the ordinary pressed fill follows `--lr-menu-item-hover-bg`.

Four more row-chrome hooks land in 16.0.0, each an inline fallback: `--lr-menu-item-hover-bg` (default `var(--lr-color-brand-quiet)`) is the enabled
row's fill under the pointer, and the pressed state mixes from that same value, so a retuned hover
fill keeps its pressed step instead of snapping back to the brand default; `--lr-menu-item-active-bg`
(default `color-mix(in oklab, var(--lr-menu-item-hover-bg, var(--lr-color-brand-quiet)),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`) overrides that pressed fill directly,
matching `--lr-option-active-bg`'s equivalent hook — unset, the pressed row keeps mixing from
`--lr-menu-item-hover-bg`; `--lr-menu-item-icon-color` (default
`inherit`) recolours `[part="icon"]` without touching the label beside it, so it still follows the
row while the row is disabled or `variant="danger"` unless you say otherwise; and
`--lr-menu-item-min-height` (default `max(var(--lr-form-control-height), var(--lr-size-24px))`)
sets the row's minimum block size for a denser or roomier menu, replacing a `::part(base)` rule per
item. A value below the 24px floor is your call, exactly as it is when overriding the shared ladder
itself.

Row density hooks, also inline fallbacks: `--lr-menu-item-padding-block` (default
`var(--lr-form-control-padding-block)`), `--lr-menu-item-padding-inline` (default
`var(--lr-form-control-padding-inline)`), `--lr-menu-item-font-size` (default
`var(--lr-form-control-font-size)`), `--lr-menu-item-font-weight` (default `inherit`),
`--lr-menu-item-letter-spacing` (default `normal`), `--lr-menu-item-details-font-size` (default
`var(--lr-font-size-sm)`), `--lr-menu-item-details-font-family` (default `inherit`),
`--lr-menu-item-details-font-weight` (default `inherit`), `--lr-menu-item-details-line-height`
(default `inherit`), `--lr-menu-item-details-white-space` (default `nowrap`), and
`--lr-menu-item-details-color` (default `var(--lr-color-text-quiet)`) for `[part="details"]`, and
`--lr-menu-item-icon-size` (default `inherit`), which sets both the font size and fixed inline/block
box dimensions of `[part="icon"]` (remaining `auto` when unset) to size and align a slotted
`lr-icon` or any `1em` glyph. `--lr-menu-item-icon-inline-size` (default
`var(--lr-menu-item-icon-size, auto)`) sets the width of the icon column apart from the glyph, which
stays centred in it. `lr-dropdown-item`
reads the same row tokens.

```html
<lr-menu style="--lr-menu-padding: 2px; --lr-menu-item-padding-block: 2px; --lr-menu-item-font-size: var(--lr-font-size-sm); --lr-menu-item-icon-size: 14px;">
  <lr-menu-item value="profile"><lr-icon slot="icon" name="user"></lr-icon>Profile</lr-menu-item>
</lr-menu>
```

Any element assigned to `details` counts as content, including a shadow-rendered
`<lr-kbd slot="details" keys="mod+t">` chip or an icon. An intentionally empty placeholder element
also shows the part and reserves one `--lr-menu-item-gap`; whitespace-only text and empty forwarding
slots keep the part hidden. This also applies to `lr-dropdown-item`.

### Nested submenus

Both supported authoring shapes use the `submenu` slot:

```html
<lr-menu label="Share actions">
  <lr-menu-item value="share">
    Share
    <lr-menu slot="submenu" label="Share options">
      <lr-menu-item value="email">Email</lr-menu-item>
      <lr-menu-item value="link">Copy link</lr-menu-item>
    </lr-menu>
  </lr-menu-item>
</lr-menu>
```

```html
<lr-dropdown-item>
  Share
  <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
  <lr-dropdown-item slot="submenu" value="link">Copy link</lr-dropdown-item>
</lr-dropdown-item>
```

The submenu presentation is private to the parent row, not a second root-menu API. A submenu parent
has `aria-haspopup="menu"`, explicit `aria-expanded="true|false"`, the transient
`submenu-open` state, and a logical-direction chevron. Its submenu is named from the parent row's
name — the text its `aria-labelledby` references, else a non-empty `aria-label`, else its visible
label — unless the submenu supplies its own `aria-label`, `aria-labelledby` or `label`. Disabling,
loading, hiding or inerting a parent row closes its open submenu. Activation keys act on the focused
row only: Enter, Space or the into-branch arrow pressed on a disabled row that script focused does
nothing. Touch input never arms the hover intent delay.

Submenus prefer the inline end of their parent and flip to the other side when necessary. When
neither side has enough space, they can open above or below the parent, keeping their labels
readable within the viewport instead of shrinking to the remaining strip beside a wide menu.

The into-branch and back-out arrow keys swap under RTL, following the menu's rendered (computed)
direction, so a CSS `direction` that overrides a `dir` attribute keeps the arrows matched to where
submenus open. Enter/Space and the into key open and focus
the first child; the back-out key and Escape close only the innermost branch and return focus to its
parent row. Pointer hover uses an intent delay, outside pointer dismissal closes the branch, and at
most one branch per level is open; a branch opened by hovering on past another one still closes
once the pointer moves on. A loading row's spinner rotates on the ambient duration
(`--lr-duration-ambient`) with a linear easing and stops under reduced motion. Selection bubbles as the same single `lr-select`; a non-vetoed
selection closes the full nested chain.

### `lr-dropdown-item`

The Web Awesome-compatible name for the same item implementation. It shares all menu-item
properties, slots, parts, methods, checkbox/radio/state events, roving focus, and canonical parent
`lr-select` behavior. Its host also exposes native, non-bubbling, composed `focus` and `blur`
events.

**Attributes:** `href`, `target`, `rel`, and `download` — the same link-rendering properties
documented above for `<lr-menu-item>`, settable directly in markup
(`<lr-dropdown-item href="/settings" target="_blank">`). The `rel` guard is identical: author
tokens merge rather than get replaced, `opener` is always stripped, and setting `target` force-adds
the non-removable `noopener noreferrer` floor, so a same-tab link keeps exactly the author's tokens
while a link opening a new context can never lose the guard.

**Events:** native, non-bubbling, composed, non-cancelable `focus` and `blur` (`FocusEvent`) when
the focusable host gains or loses focus, plus the shared menu-item events above.

**Slots:** inherits the shared menu-item slots, including canonical `start` (leading) and `end`
(trailing) alongside `icon`/`prefix`, `details`, `suffix`, and `submenu`.

**CSS parts:** the shared menu-item parts (including `start` and `end`), except that the loading
spinner is `spinner-base` (beside `spinner`).

**Custom states:** `:state(active)` (the item has focus), `:state(checked)`, `:state(disabled)`,
`:state(has-submenu)` (content in the `submenu` slot), `:state(link)` (`href` resolves to a safe link)
and `:state(submenu-open)`, e.g. `lr-dropdown-item:state(submenu-open) { font-weight: 600; }`.

**Themeable custom properties:** every `<lr-menu-item>` hook above, including 16.0.0's
`--lr-menu-item-hover-bg`, `--lr-menu-item-active-bg`, `--lr-menu-item-icon-color` and
`--lr-menu-item-min-height`.
`--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius` are listed on this tag
because it shares a stylesheet directory with `<lr-menu>`, whose surface reads them; a dropdown item
is a row **inside** that surface and paints no surface of its own, so setting them here is a no-op —
set them on the menu or on any ancestor instead. The row's own corner stays `--lr-menu-item-radius`.

`submenuOpen` reflects to canonical `submenu-open`. HTML normalizes Web Awesome's documented
mixed-case spelling to `submenuopen`, so that lowercase token is a permanent compatibility alias.
Adding either spelling opens the submenu and synchronizes the other; removing either closes it and
removes both. Internal close paths — `closeSubmenu()`, Escape, outside dismissal, selection,
replacement, and disconnect — clear both spellings, preventing a persistent alias from reopening a
dismissed branch. An open request made before submenu content connects — assigning `submenuOpen` or
adding either spelling — remains pending until it does. A request made while the item is `disabled`
or `loading` is dropped and both spellings are cleared, so enabling the item later does not open it.
`:state(checked)` is set only for a `checkbox` or `radio` row without a submenu, matching
`aria-checked`.

### 9.0 migration

Root overlay behavior moved from `<lr-menu>` to `<lr-dropdown>`. Migrate mechanically:

- Move a former menu `trigger` slot and menu `open`, `placement`, `anchor`, or
  `close-on-escape-anywhere` policy to an enclosing `<lr-dropdown>`.
- Replace `menu.show()`/`menu.hide()` and menu `lr-show`/`lr-hide` listeners with the equivalent
  dropdown APIs/events.
- Replace `lr-menu-select` (`detail.value`) and `lr-menu-item-select` listeners with one
  `lr-select` listener on the menu or dropdown and read `event.detail.item`.
- Replace menu `::part(trigger)`/`::part(popup)` rules with dropdown part styling. Menu
  `header`/`list`/`footer` parts remain on the semantic controller.

Standalone mapped `<sl-menu>` markup needs no wrapper: the mechanical `sl-` → `lr-` tag rename
continues to produce an inline menu.

---
