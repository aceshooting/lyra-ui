### `lr-app-rail-item`

Set `--lr-app-rail-item-font-weight` on a rail or item to change the resting label weight
(default `inherit`). Current items continue to use `--lr-app-rail-item-current-font-weight`.

The flyout panel paints from the shared overlay-surface family: `--lr-overlay-surface` (fill), `--lr-overlay-border` (edge) and `--lr-overlay-radius` (corner radius).

The mobile toggle takes the constant `toggleNavigation` name (a `content-only` rail uses
`expand`/`collapse` instead) and an item disclosure takes
`appRailItemToggle` (`Toggle {label}`) in both states; `aria-expanded` carries the state.

Icon-only tooltips use the shared overlay surface, border, radius, anchored shadow
(`--lr-overlay-shadow-anchored`, default `var(--lr-shadow-m)`), and viewport clamp. An open
tooltip follows an inherited direction change to the new trailing side, and closes when the item
becomes `disabled` or an `href` change replaces its link or button.

An explicit navigation item for `<lr-app-rail>`. It renders an accessible link when `href` is
set and enabled, otherwise a button; the rail can add its `icon-only` presentation state without
removing the label from the accessibility tree.

In icon-only presentation the nested disclosure and children list are hidden while `expanded`
is preserved. Returning full restores the list. If a disclosure or descendant had focus, it moves
to the outermost visible parent item's base control. The parent link remains operable. The `end`
slot stays visible; reserve an icon-only rail width of at least twice the nav padding plus the icon
square, item gap and end content. A 1.5rem badge requires 5.5rem with default tokens. Keep end actions
out of default-width compact rails, or use a rail that never collapses. Use `overlay-meta`
for a compact count or status indicator within the existing icon tile:

```html
<lr-app-rail-item href="/inbox" overlay-meta>
  <span slot="start">📥</span>Inbox
  <span slot="meta">
    <span aria-hidden="true">12</span><span class="lr-visually-hidden">12 unread messages</span>
  </span>
</lr-app-rail-item>
```

Supply non-interactive content in `meta`. Localize its descriptive text as part of your
application. For a status dot, hide the visual dot from assistive technology and provide
equivalent text the same way. Use the utility stylesheet for `lr-visually-hidden`.

**Properties:**

- `href: string = ''` — optional destination. Without it, the item renders as a button.
- `target: string = ''` — optional link target.
- `overlayMeta: boolean = false` (attribute `overlay-meta`, reflected) — anchors populated
  `meta` at the tile's top inline-end corner in icon-only mode, without using extra rail
  width or intercepting pointer activation. Expanded meta stays inline. The same content
  describes the native link or button in both modes. End-slot placement is unchanged.
- `stacked: boolean = false` (reflected) — presents the icon above a one-line label that truncates,
  with `meta` as a badge at the icon's corner that also describes the native link or button. The
  current indicator runs along the top edge. `end`, `children` and the disclosure are not shown.
  `<lr-bottom-nav>` sets it on its items. No effect while `icon-only`. In this presentation
  `--lr-app-rail-item-min-block-size` defaults to `var(--lr-size-3rem)`, `--lr-app-rail-item-padding`
  and `--lr-app-rail-item-gap` to `var(--lr-space-2xs)`, `--lr-app-rail-item-font-size` and
  `--lr-app-rail-item-meta-font-size` to `var(--lr-font-size-xs)`, and
  `--lr-app-rail-item-icon-size` to `var(--lr-size-1-5rem)`, applied as the icon's font size.
- `disabled: boolean = false` (reflected) — prevents activation while retaining the item in the rail.
  The disclosure of an item with `children` is disabled too; set `expanded` to show or hide them.
- `current: boolean = false` (reflected) — marks this as the destination for the current page/view;
  reflects `aria-current="page"` on `[part='base']` and drives the current visual treatment. The rail
  has no built-in routing, so the consumer sets this per item (e.g. by comparing `href` against the
  current location). `active`, a deprecated alias in both property and attribute form, was removed
  in 16.0.0 (available since 11.2.0; eligible for removal from 13.0.0) — use `current`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open icon-only label flyout in the browser top layer, placed `fixed` whatever the
  positioning strategy resolves to, so it paints above a sibling surface stacked higher than a
  `z-index`ed fixed or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer`
  documentation in `llms/components/lr-popover.md`). Anchoring, RTL placement, focus and Escape
  dismissal are unchanged and no DOM node moves. Unset,
  promotion happens only when a trapping ancestor forces it. `<lr-app-rail top-layer>` applies it to
  every descendant item without overwriting an item's own value.
- `tooltip: boolean = false` (reflected) — opt-in hover or keyboard-focus flyout (the focused control matches `:focus-visible` and no pointer press preceded it)
  (`[part='tooltip']`) showing
  this item's label text while the rail's `icon-only` mode (set externally by the parent
  `<lr-app-rail>` as the viewport narrows) hides it from view. No effect outside icon-only mode,
  since the label is already visible there. Escape dismisses it, for hover and keyboard focus alike.
  `false` (the default) reproduces the exact existing output.
- `rel?: string` — link relationship tokens for the anchor; `opener` is dropped and a `target`
  always adds `noopener noreferrer`.
- `expanded: boolean = false` (reflected) — whether this item's own `children` are shown. `false`
  renders the item without its children.
  Driven through the same request/commit pair as `<lr-app-rail-group>`'s `collapsed`, see Events
  below.
- `togglePlacement: 'start' | 'end' = 'end'` (attribute `toggle-placement`, reflected) — where the
  `children` disclosure sits: `end` after `[part="end"]`, or `start` before `[part="base"]` (the
  leading chevron of a folder tree). Logical, so `start` is the right edge under RTL. The
  disclosure stays a sibling of the link/button; at `start` it is also first in the focus order.
  An unrecognized value, or removing the attribute, normalizes to `end`.
- `highlight: 'base' | 'row' = 'base'` (reflected) — which element paints the hover, press and
  current fills. `row` paints `[part="row"]`, so one continuous fill covers `base`, `meta`, `end`
  and the disclosure, while each keeps its own activation, focus order and focus ring. An
  unrecognized value, or removing the attribute, normalizes to `base`. Under forced colors the
  current row (and its hovered or pressed state) paints `Highlight`/`HighlightText`; the pressed
  fill of a current item mixes from its own current fill. A disabled row and its disclosure paint
  no hover fill.

A host `aria-label` is copied to the rendered native link or button by attribute presence,
including an explicitly empty value; without it, the default slot supplies the native name. The
same precedence supplies the tooltip text when that opt-in flyout is visible, and the disclosure's
interpolated `{label}` (see Events below); without it both read the default slot only, never the
`start`, `meta`, `end` or `children` slots.

Listen for `lr-activate` to handle activation of an item's own base link or button. The event
bubbles once with `detail.item` identifying the activated item, including for keyboard activation.
Use a delegated listener on the rail, or compare `event.detail.item === event.currentTarget`
on an item that also contains children. Disclosure, meta and end actions have independent targets.

**Events:** `lr-toggle-request` — cancelable, emitted before `expanded` changes from the built-in
disclosure (`detail: { expanded }` is the proposed state, matching `<lr-app-rail-group>`'s
event name and detail shape). Call `preventDefault()` to keep the current state, or assign
`expanded` from the listener to resolve it yourself; a write during the dispatch suppresses the
default commit even when it assigns the value the property already held. Not emitted for a direct
`expanded` write. `lr-toggle` — non-cancelable, emitted after `expanded` is written, never for a
vetoed or listener-resolved request (`detail: { expanded }`). `lr-activate` — bubbles, emitted when
the item's own enabled base link or button is activated (`detail: { item }`).

Disabling a focused item, or removing all children of an item whose disclosure or children held
focus, moves focus to the item's base control or the rail instead of dropping it to the document.

**Methods:** `focus(options?: FocusOptions): void` moves focus to the internal native link or
button; a call before the first render is applied once it renders. `blur(): void` removes focus
from it. `click(): void` activates the internal native link or button; it is a no-op while
`disabled` and before the item is connected.

If an `href`/`disabled` update replaces a focused link or button, focus follows an available native
replacement. When that replacement is disabled or inert, focus returns to the available element
that led into the item, or to the stable owning rail surface when no return target exists. A newer
external focus move is always preserved, and this repair dispatches no activation event.

**Slots:** default (the visible label), `start` (the leading decorative icon, always hidden from
assistive technology and inert across its flattened subtree; the default slot or host `aria-label`
names the native control, which remains the sole action).

- `meta` slot — secondary trailing text (an unread count, a keyboard shortcut). It renders
  as a sibling of the item's link or button and stays separate from its accessible name.
  Visually clipped in `icon-only` mode unless `overlay-meta` is set.
- `end` slot — trailing controls or adornments (an overflow-menu trigger, a status badge). Also a
  sibling of the link/button — the shape `<lr-details>` uses for `header-actions` — so a slotted
  control keeps its own click, keyboard activation and focus order instead of being swallowed.
  Unlike `meta` it stays visible in `icon-only` mode, where it shares the narrow rail's width with
  the icon.
- `children` slot — nested `<lr-app-rail-item>`s disclosed beneath this item (the
  treeitem-with-link pattern: the row itself navigates, a separate disclosure expands its own
  child rows). Slotting anything into it grows a built-in `[part="toggle"]` disclosure button as a
  SIBLING of the item's own link/button, never nested inside it, so the link keeps navigating on
  its own and the disclosure keeps toggling on its own — clicking one never triggers the other.
  Leaving `children` empty renders neither the disclosure nor `[part="children"]` at all: an item
  authored without any `children` content renders as a plain item. The disclosure carries `aria-expanded` (both states) and `aria-controls` pointing
  at `[part="children"]`'s id, and a localized accessible name interpolating this item's own label
  (`Toggle {label}` in the default locale — no literal fallback, so a
  `registerLyraLocale()` translation or a `.strings` override always reaches it). `<lr-app-rail-group>`
  cannot express this pattern: its collapsible heading *is* the toggle, so a navigable link cannot
  live inside it without nesting an interactive element inside a button.

  `icon-only` forwards from this item onto every `<lr-app-rail-item>` it directly owns through
  `children` — including ones appended later — exactly how `<lr-app-rail-group>` forwards onto the
  items and nested groups it owns. The disclosure is a fixed icon-button-sized square in full
  presentation, sharing the link/button state tokens. Icon-only hides it and the nested list while
  preserving expansion and recovering focus to the visible parent item. There is no ancestor-current treatment — `<lr-app-rail-group>` has
  no equivalent concept for a group containing the current item, so none is invented here either; a
  current descendant stays perceivable only through its own `current` property.

Both wrappers (`[part="meta"]`, `[part="end"]`) are hidden while empty, so an item using neither
renders no extra wrappers. While the mobile overlay is open, a click on `meta` or `end` content does
not close it. Put `data-lr-rail-keep-open` on any default-slot subtree (for example a search form,
a confirmation bar, or a “show more” button) to keep the overlay open through clicks inside it.
A click that reaches no enabled link or button (a group heading's text outside its collapse
control, an `aria-disabled="true"` control, or anywhere on a disabled item) navigates nowhere and
also keeps the overlay open. Other default-slot clicks retain their usual close behavior.

**CSS parts:** `row` (the wrapper around `base`, `meta`, `end` and `toggle`; paints the fills with
`highlight="row"`), `base`, `icon` (hidden while `start` is empty, so an icon-less item reserves no
icon column and no gap before its label), `label`, `current-indicator` (a decorative inline indicator rendered
only while the item is `current`/`aria-current="page"`, mirroring `<lr-conversation-item>`'s
shipped `active-indicator` part — suppressed by default while `icon-only`, see the current-ring
tokens below), `tooltip` (the hover or keyboard-focus flyout (the focused control matches `:focus-visible` and no pointer press preceded it), only rendered while
`tooltip` is set, the item is `icon-only`, and it is hovered or keyboard-focused), `meta` (the wrapper around the `meta` slot,
hidden while empty), `end` (the wrapper around the `end` slot, hidden while empty), `toggle` (the
`children` disclosure, rendered only while something is slotted into `children`; a sibling of
`base`, never nested inside it), `toggle-icon` (the wrapper around the disclosure chevron,
direction-aware through this wrapper's own `transform` — mirrors `<lr-app-rail-group>`'s own
`[part="toggle-icon"]`) and `children` (the wrapper around the `children` slot, rendered only
alongside `toggle`; hidden — but present, so `aria-controls` keeps resolving — while `expanded` is
`false`).

**Themeable custom properties:** `--lr-app-rail-item-current-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-app-rail-item-current-color` (default
`var(--lr-color-brand)`), and `--lr-app-rail-item-current-font-weight` (default
`var(--lr-font-weight-semibold)`) — background, text/icon color, and font weight of the `current`
(`aria-current="page"`) item. All three are scoped to `[aria-current='page']` only and declared as
inline `var()` fallbacks at the point of use, never on `:host`, so any can be set on the item itself
_or on any ancestor_ — including on `<lr-app-rail>` or a wrapper above it, to retheme every item's
current state at once. `--lr-app-rail-item-current-font-weight` mirrors `<lr-stepper>`'s
`--lr-stepper-current-font-weight` and `<lr-segmented>`'s `--lr-segmented-selected-font-weight`.
The default current and hover treatments pair brand loud-fill text with brand quiet fill, which
requires 4.5:1 contrast. Custom brand inputs and item foreground/background overrides must preserve
the rendered pair across pointer states; see the
[semantic colour contrast contract](../shared/styles-and-tokens.md#semantic-colour-contrast-contract).
`--lr-app-rail-item-current-indicator-color` (default `var(--lr-color-brand)`),
`--lr-app-rail-item-current-indicator-width` (default `var(--lr-size-2px)`), and
`--lr-app-rail-item-current-indicator-inset-inline` (default `0 auto`; set `auto 0` to place the
indicator at the inline-end edge instead) theme `[part="current-indicator"]`.
`--lr-app-rail-item-current-indicator-display` (no default; unset resolves to `none` while
`icon-only`) restores the indicator bar in icon-only presentation — a full-height edge bar reads
as a rendering glitch on the square icon-only tile, so it is suppressed there by default; full
presentation is unaffected either way, since its own `[part="current-indicator"]` rule declares no
`display` at all. `--lr-app-rail-item-current-ring` (no default; unset resolves to `none` in full
presentation and an inset ring in icon-only presentation) sets `box-shadow` on `[part="base"]`
while current: unset, icon-only gets an inset ring automatically — the non-color-only signal
(WCAG 1.4.1) that replaces the bar suppressed there, since full presentation already conveys
current state through the indicator bar and `--lr-app-rail-item-current-font-weight`. Setting this
token explicitly applies the same value in both presentations.
Ordinary interaction states are independently inheritable through
`--lr-app-rail-item-hover-bg`, `--lr-app-rail-item-current-hover-bg` (the current row's hover fill; unset, one mix tier past the current fill), `--lr-app-rail-item-hover-color`,
`--lr-app-rail-item-active-bg`, and `--lr-app-rail-item-active-color` (default
`var(--lr-color-brand-on-quiet)`). On the current item `--lr-app-rail-item-current-color` also colors
the hovered row and wins over `--lr-app-rail-item-hover-color`, because the hover fill derives from the
current fill. While pressed, `--lr-app-rail-item-active-color` wins, then the current color. With none of
them set, a hovered or pressed current item uses `var(--lr-color-brand-on-quiet)`.
`--lr-app-rail-item-color` (default `var(--lr-color-text)`) sets the resting text and icon color.
`--lr-app-rail-item-radius` (default `var(--lr-radius)`) applies to labeled rows and icon-only
tiles. `--lr-app-rail-item-min-block-size` defaults to `var(--lr-icon-button-size)`. To make
labeled rows more compact, set it to `2rem` and reduce block padding as needed. The minimum is
24 CSS px on hovering fine-pointer devices without touch input. Other devices retain the
shared icon-button floor. Other controls keep their own sizes.
`--lr-app-rail-item-padding` (default `var(--lr-space-s)`),
`--lr-app-rail-item-padding-inline-start` and `--lr-app-rail-item-padding-inline-end` (unset, each
follows `--lr-app-rail-item-padding`; icon-only items keep no inline padding),
`--lr-app-rail-item-gap` (default `var(--lr-space-s)`, the gap between `[part="icon"]` and
`[part="label"]`, and also between the item's control and the `meta`/`end` adornments),
`--lr-app-rail-item-meta-color` (default `var(--lr-color-text-quiet)`),
`--lr-app-rail-item-meta-font-size` (default `var(--lr-font-size-sm)`),
`--lr-app-rail-item-icon-size` (default `var(--lr-icon-button-size)`, not
floor-clamped since the icon is decorative, not itself a pointer target), and
`--lr-app-rail-item-font-size` (default `inherit`, set after the `font` shorthand so only the size
is retuned while family/weight/line-height stay inherited) retune the row's geometry.
While `icon-only`, `[part="base"]` resolves to a square hit target matching the icon-button
footprint used elsewhere in this library (`aspect-ratio: 1` against its already floor-clamped
block size) instead of stretching across the rail's icon column. `--lr-app-rail-item-icon-only-size`
(no default) sizes that square directly on both axes, with a 24 CSS px minimum. This size is
independent of `--lr-app-rail-item-min-block-size`, so a taller expanded row can coexist with
an icon-only square pinned to `--lr-icon-button-size`. When unset, the square derives its size
from the row's block size and the shared icon-button floor.

**`--lr-positioning-strategy`** (16.0.0) — the icon-only flyout tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-app-rail-item>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset rail item's flyout beneath it.

`--lr-app-rail-item-children-gap` (defaults to `--lr-app-rail-item-gap`) sets the gap between the
item's own row and its `[part="children"]` list, independent of the gap inside the row.
`--lr-app-rail-item-toggle-size` (default `var(--lr-icon-button-size)`) sizes the disclosure's
square on both axes, floored at the 24 CSS px minimum pointer target.

`--lr-app-rail-item-indent` (default `var(--lr-space-l)`) sets `[part="children"]`'s
`padding-inline-start`. Applied once per nesting level — a doubly-nested `children` list compounds
two insets automatically, since each level's own `[part="children"]` applies the token again.
Logical, so it mirrors under `dir="rtl"` with no separate rule.

**Optional peer deps:** none.

---
