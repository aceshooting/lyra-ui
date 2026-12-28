<!-- GENERATED from llms/overlays/lr-dropdown.md -->

# `lr-dropdown`

- **Import** `import '@aceshooting/lyra-ui/components/lr-dropdown.js';` (stable alias, registers tag)
- **Class** `LyraDropdown`, unregistered from `@aceshooting/lyra-ui/components/overlays/overlay/dropdown.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 28 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-dropdown`

Set `closable` to show the inherited `close-button` action. Use `--lr-overlay-content-max-block-size` to cap the scrollable content height with or without an arrow.

Set `group="toolbar"` on popovers and dropdowns to coordinate openings across shadow roots in the same document. Opening a member closes open peers with the same nonempty name through cancelable `lr-hide`, without returning focus to their triggers. A veto keeps the newcomer closed. A nested member keeps its enclosing popover or dropdown open. Changing a name applies to subsequent openings.

The complete mapped action-menu component. The public element remains a Popover-style trigger plus
positioned popup shell; the shell is presentation-only, and its contained `lr-menu` is the sole
menu role/name owner. That menu provides the same interaction engine as standalone `lr-menu`, so
direct `lr-dropdown-item`/`lr-menu-item` children get roving focus, disabled skipping, type-ahead,
nested submenu keyboard/pointer intent, and focus return without a second public popup. A
consumer-supplied `lr-menu` in the default slot becomes that contained engine instead of being
wrapped in another menu. This supports both Web Awesome's direct-item shape and Shoelace's
consumer-menu shape.

The inner menu list owns scrolling within the popup's height limit, keeping a consumer menu's
header and footer visible. The outer `popup` and `content` parts allow overflow so nested submenus
remain clickable outside the parent menu in every supported browser. This works with either
submenu authoring shape, with or without `hoist` or an arrow; no overflow override is required.
When the resolved strategy is `fixed` (from `positioning-strategy="fixed"`, `hoist`, an inherited
`--lr-positioning-strategy: fixed`, or the `fixed` default inside `lr-virtual-list` rows, so
`lr-thread-list` row actions, and `lr-flow-canvas` nodes) and a transformed, filtered or contained
ancestor would trap it, an open popup is promoted to the browser's top layer where the native
Popover API exists (see **Anchored overlays and the top layer**). A dropdown in a short virtual
list therefore opens at full size below its row. The popup stays promoted through its hide
transition and returns to its ordinary shadow-tree stacking context once it settles closed; a
submenu nested in a promoted menu is promoted above it. An untrapped fixed dropdown keeps the
z-index layering.

An open lr-dropdown repositions when its effective host or inherited text direction changes,
preserving open state without emitting lifecycle events.

**Direct mapped items.** `<lr-dropdown-item>` is the Web Awesome-compatible name for the same row
implementation as `<lr-menu-item>`. Direct mapped items receive this dropdown's `size` and use its
contained roving-focus, type-ahead, disabled-skipping, selection, and submenu controller; a
consumer-supplied `<lr-menu>` uses that controller directly. This preserves both Web Awesome's
direct-item composition and Shoelace's consumer-menu composition. The canonical item properties,
methods, events, slots, parts, and theme variables are documented in the layout-family
`lr-menu` / `lr-menu-item` section.
The trigger always receives `aria-haspopup="menu"`. `popupRole` is narrowed to the invariant
`'menu'`; assigning another runtime value or authoring another `popup-role` value normalizes it
back to `menu` and never puts a dialog/menu role on the outer positioning shell. This matches Web
Awesome's fixed inner menu role and Shoelace's consumer-menu ownership rather than exposing a
Lyra-only role switch.

ArrowDown opens and focuses the first enabled item; ArrowUp opens and focuses the last enabled
item, whether the interaction owner is slotted or resolved through `for`. With `trigger="manual"` the
arrow keys do not open it either: only `show()`, `showAt()` and `open` do.
The inherited `data-popover="close"` descendant action is also supported and follows the same
disabled/inert and nearest-owner rules described for `lr-popover`.

The generated menu uses the dropdown's presence-sensitive host `aria-label`, `accessibleLabel`, or
localized "Menu" fallback. A consumer-supplied menu keeps its own naming precedence: its host
`aria-label` (including an explicit empty value), then an explicit nondefault `label`, then the
dropdown fallback. Its `header` and `footer` slots remain rendered outside the inner
`role="menu"` list while contained, including after live slot changes; Tab can therefore reach
their controls without putting arbitrary content inside the menu role. An open dropdown stays open
when Tab moves focus out of it; `lr-context-menu` deliberately differs and closes when Tab leaves
its surface.

**Properties:**

- `open: boolean = false` (reflected), `placement: Placement = 'bottom-start'`,
  `distance: number = 0`, `skidding: number = 0`, and `for: string = ''` — the same positioning
  vocabulary as `lr-popover`, except the mapped dropdown sits flush against its trigger by default.
  An explicit distance still wins, and generic `lr-popover` keeps its own default of `8`. While the
  arrow is shown, a dropdown measures `distance` to the arrow tip instead of the panel edge, so the
  default arrow touches the trigger without covering it.
- `size: LyraSize = 'm'` (reflected) — propagated to directly owned mapped items. Accepts the
  six-step Lyra ladder and `small`/`medium`/`large` aliases.
- `disabled: boolean = false` (reflected) — prevents pointer/keyboard/programmatic opening and
  dismisses an already-open dropdown when enabled. Initial `disabled` plus `open` markup or
  pre-upgrade property writes normalize closed regardless of assignment/attribute order.
- `stayOpenOnSelect: boolean = false` (attribute `stay-open-on-select`, reflected) — suppresses the
  default selection close for direct and nested selections.
- `hoist: boolean = false` (reflected) — uses viewport-fixed positioning; otherwise the popup uses
  the containing-block (`absolute`) strategy.
- `sync?: 'width'|'height'|'both'` (reflected) — copies the trigger dimension(s) onto the popup. A synchronized
  width is not capped at the default `20rem`; `--max-width` and `--lr-overlay-max-inline-size` still cap it.
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) — <!-- llms-default-exempt: the inherited declaration names lr-popover's own default; defaultPositioningStrategy overrides it here -->
  see `<lr-popover>`. `hoist: boolean = false` is its retained exact alias
  (`hoist` ⇔ `positioning-strategy="fixed"`); writing either spelling updates the other, so the two
  attributes can never disagree. Prefer `positioning-strategy` in new code. `<lr-dropdown>` also
  inherits `<lr-popover>`'s `trigger`/`showDelay`/`hideDelay`/`hoverBridge`, and honors the
  cascading `--lr-positioning-strategy` custom property ahead of this mirrored `absolute` default
  when neither spelling is authored on the instance. The popover-only `hover-card` keyword
  opens a dropdown like `hover focus`; its trigger keeps the menu `aria-haspopup`/`aria-expanded`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — inherited from `<lr-popover>`:
  always shows the open menu in the browser top layer, placed `fixed` whatever
  `positioning-strategy`/`hoist` say, so a dropdown in a `z-index`ed fixed header opens above a
  sibling surface stacked higher. Submenus of a promoted menu stay above the sibling surface too.
  Unset, a dropdown is promoted only when a trapping ancestor forces it (see **Anchored overlays
  and the top layer**).
- `containingElement?: HTMLElement` (property only) — an external element that counts as inside for
  light-dismiss handling.
- `withoutArrow: boolean = false` (attribute `without-arrow`, reflected) — suppresses the
  pointer. Set `without-arrow` to preserve the previous omitted-arrow appearance.
- `arrowPlacement`, `arrowPadding`, `fullWidthTrigger` (`full-width-trigger`), and
  `accessibleLabel` (`aria-label`) are inherited from `lr-popover`.
- `closable: boolean = false` (reflected) and `group: string = ''` (reflected) are inherited from
  `lr-popover`: the localized `close-button` action, and the named dismissal group shared with
  popovers.
- `popupRole: 'menu'` (attribute `popup-role`) is the narrowed inherited surface. Dropdowns cannot
  be changed into dialogs; use `lr-popover popup-role="dialog"` for arbitrary dialog-like content.
- `resolvedPlacement: Placement | null` (read-only) — inherited from `lr-popover`: the Floating UI
  placement the open popup actually settled on after flipping and RTL mirroring, or `null` while
  closed or before initial placement completes.

**Methods:** `show(): Promise<void>` and
`hide(options?: { focusTrigger?: boolean }): Promise<void>` use the same cancelable before-events,
after-events, focus return, and settlement rules as `lr-popover`. `reposition(): void` immediately
recomputes placement after an imperative anchor/layout change. `focusOnTrigger(options?): void`
focuses the interaction owner (the slotted trigger, else a connected `forElement`, else the `for`
target) at its focusable control, so a wrapper around a button focuses the button, and
`getMenu(): LyraMenu | null` returns the live generated or
consumer-supplied contained menu engine. `getPopupRect(): DOMRect | null` (inherited from
`lr-popover`) returns the bounding rectangle of the visible positioned popup surface, or `null`
while closed, hidden, or before initial placement completes. `showAt()` remains available for Lyra's virtual-anchor
compatibility surface.

While a consumer-supplied menu is contained, the dropdown snapshots every integration field it owns
(`dropdownOpen`, owner/contained/role flags, stay-open policy, size, and label). Removing/swapping that menu or
disconnecting the dropdown restores the exact author values, so reuse outside this dropdown does
not retain hidden parent policy.

**Events:** `lr-select` is the single mapped selection path: cancelable, bubbling/composed, with
`detail: { item }` carrying the activated element. Preventing it keeps the complete submenu chain
open; `stay-open-on-select` applies the same default suppression declaratively. Nested selection is
not translated or re-emitted at each level, so a listener on `lr-dropdown` receives exactly one
event. `lr-show` (cancelable), `lr-after-show`, `lr-hide` (cancelable unless disabled), and `lr-after-hide` retain
the Popover lifecycle; none fires for initial open markup.

Dropdown motion resolves `dropdown.show` / `dropdown.hide` through the public animation registry;
it retains the dropdown's `--show-duration` / `--hide-duration` defaults when an override supplies
only keyframes. Passing `null` disables motion without skipping the after-event or promise.

**Slots:** `trigger`; default (`lr-dropdown-item`/`lr-menu-item` rows, or one consumer-supplied
`lr-menu`; that menu may use its own `header`/`footer` regions). **CSS parts:** `trigger`;
`popup dialog popup-popup base base__popup panel` (all six tokens on the neutral positioned
popup, preserving the popover, Web Awesome and Shoelace wrapper names on the same node); `menu`
(the generated menu; a supplied `lr-menu` is your own element and does not get this part, so style it
directly); `content body`; the inherited `close-button` (shown when
`closable` is set); the retained optional
`arrow popup-arrow` token set; and the inherited `hover-bridge` — the invisible quad the positioner
clips across the `distance` gap between trigger and popup, rendered only while a `hover`-triggered
dropdown with `hover-bridge` set is open, so a pointer travelling from the trigger to the popup
never leaves both at once and the surface does not close underneath it. It paints nothing by
default; style it only to debug the travel region.

**Themeable custom properties:** `--show-duration` and `--hide-duration` (both default
`var(--lr-transition-fast)`), mapped `--max-width` and `--arrow-size`, plus retained
`--lr-overlay-max-inline-size` and `--lr-overlay-arrow-size` fallbacks, and the inherited
`--lr-overlay-inline-size` / `--lr-overlay-min-inline-size` popup width hooks (a `top-layer` popup
honours them too). The popup uses `--lr-dropdown-padding` (default `var(--lr-space-xs)`) around the menu, so
`--lr-overlay-content-padding` does not reach it; tune menu list spacing with `--lr-menu-padding`
(default `var(--lr-space-xs)`), the contained `lr-menu`'s list padding. The popup surface is
`lr-popover`'s, so the whole overlay-surface family reaches it unchanged: `--lr-overlay-surface`,
`--lr-overlay-color` (default `inherit`), `--lr-overlay-border`, `--lr-overlay-radius`,
`--lr-overlay-shadow-anchored`, the `closable` close button's shared icon-button tokens
(`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, and
`--lr-icon-button-radius`), and the cascading
`--lr-positioning-strategy` override documented on `<lr-popover>`
(`llms/components/lr-popover.md`).

```html
<lr-dropdown aria-label="File actions" size="small">
  <button slot="trigger">Actions</button>
  <lr-dropdown-item value="rename"
    ><span slot="details">⌘R</span>Rename</lr-dropdown-item
  >
  <lr-dropdown-item>
    Share
    <lr-dropdown-item slot="submenu" value="email">Email</lr-dropdown-item>
    <lr-dropdown-item slot="submenu" value="link">Copy link</lr-dropdown-item>
  </lr-dropdown-item>
  <lr-dropdown-item value="delete" variant="danger">Delete</lr-dropdown-item>
</lr-dropdown>
<script type="module">
  document
    .querySelector("lr-dropdown")
    .addEventListener("lr-select", (event) => {
      console.log(event.detail.item.value);
    });
</script>
```
