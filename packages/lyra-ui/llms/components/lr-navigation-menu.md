<!-- GENERATED from llms/layout/lr-navigation-menu.md -->

# `lr-navigation-menu`

- **Import** `import '@aceshooting/lyra-ui/components/lr-navigation-menu.js';` (stable alias, registers tag)
- **Class** `LyraNavigationMenu`, unregistered from `@aceshooting/lyra-ui/components/layout/navigation-menu/navigation-menu.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `21.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 9 parts, 24 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `actions`: `--lr-navigation-menu-collapsed-actions-inline-size`, `--lr-navigation-menu-collapsed-justify`; `base`: `--lr-navigation-menu-collapsed-justify`; `list`: `--lr-navigation-menu-collapsed-bg`, `--lr-navigation-menu-collapsed-border`, `--lr-navigation-menu-collapsed-padding`, `--lr-navigation-menu-collapsed-radius`; `toggle`: `--lr-navigation-menu-toggle-bg`, `--lr-navigation-menu-toggle-border`, `--lr-navigation-menu-toggle-color`, `--lr-navigation-menu-toggle-font-size`, `--lr-navigation-menu-toggle-font-weight`, `--lr-navigation-menu-toggle-padding-block`, `--lr-navigation-menu-toggle-padding-inline`, `--lr-navigation-menu-toggle-radius`
- **Documented with** `lr-navigation-menu-item` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-navigation-menu`

The `lr-navigation-menu` styling hooks include `--lr-navigation-menu-toggle-hover-bg`, `--lr-navigation-menu-toggle-hover-color`, `--lr-navigation-menu-toggle-active-bg`.

Item disclosure events bubble to the menu. In a menu listener, check `event.target === event.currentTarget` before handling or canceling the menu’s own disclosure.

Floating navigation disclosures follow the [shared surface treatment](../shared/styles-and-tokens.md);
inline disclosures retain their flow presentation.

Site-header navigation following the WAI-ARIA **disclosure navigation** pattern (first-party, no
`wa-*`/`sl-*` counterpart): a `nav` landmark holding a `role="list"` row of
`<lr-navigation-menu-item>` links and disclosure buttons. A disclosure's flyout panel opens in one
shared region below the bar. It never uses `menu`/`menubar` roles — application menus belong to
`lr-menu`, and no arrow key ever opens or closes a panel.

- **Opening.** Hovering a trigger opens its panel after `showDelay` (mouse only; touch and pen never
  open on hover). While a panel is open, hovering another trigger switches immediately and the
  shared region resizes to the new content. A click, Enter or Space opens a panel too. A click on a
  hover-opened trigger *pins* it, so leaving no longer closes it; the next click closes it.
  Opening one panel closes the other (`lr-toggle` with `source: 'peer'`).
- **Hover grace.** A hover that arrives within `skipDelay` ms of a panel closing opens immediately.
- **Closing.** Escape (focus returns to the trigger only when focus was inside the item), a press
  outside the open item or on a non-trigger item, focus leaving the item, a hover-opened panel losing
  the pointer after `hideDelay`, and activating a link — a plain primary click on an `a[href]` inside
  a panel or on a link item, even when a router calls `preventDefault()`. Ctrl, Meta, Shift and
  middle clicks close nothing. A panel that holds focus never switches away on hover.
- **Focus repair.** Whenever a close or collapse would hide the focused element, focus first moves
  to that item's trigger, or to the toggle when the collapsed list hides.
- **Keyboard (bar layout).** Every top-level link or button stays in the Tab order and Tab from an
  open trigger enters its panel. ArrowRight/ArrowLeft move to the next/previous item without
  wrapping (swapped under right-to-left text); Home/End jump to the first/last. Hidden, `inert`
  and `aria-hidden` items are skipped. ArrowDown on an *open* trigger focuses the first control in
  its panel; on a closed trigger, a link or a plain button it does nothing. Inside a panel,
  ArrowDown/ArrowUp/Home/End move between its links and buttons (text fields and composite widgets
  keep their own keys, as do a control outside the sequential focus order, such as one with
  `tabindex="-1"`, and anything inside an overlay open within the panel). Keys with Alt, Ctrl or
  Meta are never handled.

**Properties:**

- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the `nav` landmark by attribute
  presence; an explicitly empty `aria-label=""` leaves it unnamed. Unset, the landmark is named from
  `label`, then the localized `navigation` string ("Navigation"). Several menus on one page (for
  example a header and a footer) need distinct labels, or axe reports `landmark-unique`.
- `label?: string` — the landmark name when no host `aria-label` is set; a blank or
  whitespace-only string is treated as unset and uses the localized default.
- `mobileBreakpoint?: string` (attribute `mobile-breakpoint`) — a bare number or a `px`, `rem` or
  `em` length. The menu collapses while its own content-box inline size is at or below it (the same
  `<=` comparison and name as `lr-page`). Unlike `lr-page` and `lr-app-rail` there is no default:
  unset or unresolvable means the menu never collapses and its row wraps instead. The value `auto`
  instead collapses whenever the items no longer fit on one row in the menu's content box: the menu
  measures the natural inline size of the items, slotted actions and intervening gaps in either layout,
  always as the bar layout draws it (without the `collapsed` custom state, so styles keyed on
  `:state(collapsed)`, such as icons shown only in the folded list, never hold the menu collapsed),
  in the same layout pixels as its content box (so an ancestor CSS `zoom` or transform never shifts
  the threshold), and re-evaluates on resize, web-font loads, item, label or slot changes, and any
  change to an item's natural size, including while the collapsed list is hidden. It collapses as soon
  as the row overflows but expands only once the available size reaches the natural size plus
  `--lr-navigation-menu-auto-collapse-margin`, so a width at the threshold never flaps; while a
  collapsed panel is open the last measured size is kept.
- `autoCompact?: LyraNavigationMenuAutoCompact` (attribute `auto-compact`) adds a compact row
  under `mobile-breakpoint="auto"`. Use `icons` to show start/end adornments and keep each
  label as the control’s accessible name and native tooltip. Items without adornments keep their
  labels. Use `labels` to hide adornments when a label is available. The menu measures the
  full and compact rows at their natural widths. Each stage yields when it overflows and returns
  when its width plus the expansion margin fits. Omission preserves the direct transition from
  the full row to the toggle when action compaction is also unset.
- `autoCompactActions?: LyraNavigationMenuAutoCompactActions` (attribute `auto-compact-actions`)
  lets slotted actions use a compact presentation under `mobile-breakpoint="auto"`.
  With `before-items`, action labels fold first and item labels or adornments fold next.
  With `after-items`, items compact first. Set `auto-compact` to enable the item stage.
  If the shortest row overflows, the toggle replaces the items and the actions stay compact.
  On growth, each wider presentation returns when its measured width plus the expansion margin fits.
  Omit `auto-compact-actions` to keep actions at their full size.
- `expanded: boolean = false` (reflected) — whether the list shows in the collapsed layout. Kept
  while the bar layout is active and applied at the next collapse; reset to `false` (with
  `lr-toggle`, source `programmatic`) when the menu leaves the collapsed layout.
- `indicator: boolean = false` (reflected) — shows a decorative notch under the trigger whose panel
  is open.
- `panelAnchor: LyraNavigationMenuPanelAnchor = 'menu'` (attribute `panel-anchor`, reflected) —
  `menu` aligns every panel with the start edge of the item row, so switching panels resizes one
  region in place; `item` aligns each panel with its own trigger (no resize animation). Unsupported
  values, including untyped property writes, normalize to `menu` and repair the attribute.
- `showDelay: number = 200` (attribute `show-delay`) — hover-open delay in ms.
- `hideDelay: number = 150` (attribute `hide-delay`) — delay before a hover-opened panel closes once
  the pointer leaves the item.
- `skipDelay: number = 300` (attribute `skip-delay`) — the hover grace window; `0` disables it.
  Moving the menu to another document resets the window, so the first hover there waits
  `show-delay`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open floating panel (a menu-level property that applies to every item panel) in
  the browser top layer, placed `fixed` whatever the positioning strategy resolves to, so it paints
  above a sibling surface stacked higher than a `z-index`ed fixed or sticky header, toolbar or rail
  it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the
  top layer once it settles closed. Unset, promotion happens only when a trapping ancestor forces
  it.
- `distance: number = 6` — gap in px between the anchor and a floating panel.
- `collapsed` (read-only boolean getter) — whether the collapsed layout is active; `false` on the
  server and until the first measurement. Mirrored to the `collapsed` custom state.

The three delays are JavaScript timer inputs, not CSS custom properties, and use the same
`show-delay`/`hide-delay` vocabulary as `lr-tooltip`/`lr-popover`. Non-finite values fall back to
the defaults and negative values clamp to `0` (a `0` show delay opens in the same turn).

**Methods:** `show(): void` expands the collapsed list, `hide(): void` aliases `close()`, and
`close(): void` closes the open panel and collapses an expanded list (both announced
with source `programmatic`), for single-page route changes. Focus moves only when the close would
hide the focused element; a router's own later `focus()` still wins.

**Events:** cancelable `lr-toggle-request` for user-initiated changes and accepted `lr-toggle`
with `{ expanded, source: 'user' | 'programmatic' }`. The former can veto the change;
programmatic changes emit only the accepted event, after rendering. `user` covers the toggle, Escape in the
collapsed list, and a link or plain-button activation that collapses it. Nested item `lr-toggle`
events retain the item as their target; filter by target when listening for the menu's event.

The default slot accepts `lr-navigation-menu-item` children. Each renders inside the navigation
list. The `toggle-icon` slot replaces the decorative hamburger glyph. Put persistent header
controls in `slot="actions"`. They appear at the inline end, outside the list, and remain
available when the toggle closes it. Controls stay in place through layout changes, retain
focus and handle their own keys. At narrow widths the actions can wrap below the toggle.

Use `:state(actions-compact)` to hide secondary text or adornments. Give each icon-only control
a localized accessible name on its interactive element and supply its tooltip.

```html
<style>
  lr-navigation-menu:state(actions-compact) .action-label { display: none; }
</style>
<lr-navigation-menu aria-label="Library" mobile-breakpoint="auto"
  auto-compact="icons" auto-compact-actions="before-items">
  <lr-navigation-menu-item href="#recent"><span slot="start" aria-hidden="true">◷</span>Recent activity</lr-navigation-menu-item>
  <button slot="actions" type="button" aria-label="Search library" title="Search library">
    <span aria-hidden="true">⌕</span><span class="action-label">Search library</span>
  </button>
</lr-navigation-menu>
```

**CSS parts:** `base` (the `nav`), `list`, `list-compact` (compact row only), `toggle`
(collapsed layout only), `toggle-icon`, `toggle-label`, `actions`, `indicator` (with
`indicator`, bar layout only) and `indicator-arrow`.

**Custom states:** `collapsed`, `compact` and `actions-compact`.

**Custom properties:** `--lr-navigation-menu-gap` (default `var(--lr-space-xs)`, both layouts),
`--lr-navigation-menu-indicator-size` (default `var(--lr-size-0-375rem)`),
`--lr-navigation-menu-indicator-color` (default
`var(--lr-overlay-border, var(--lr-color-border-subtle))`, matching the panel edge), the
collapsed-layout toggle's resting hooks `--lr-navigation-menu-toggle-bg` (default `transparent`),
`--lr-navigation-menu-toggle-color` (default `var(--lr-color-text)`),
`--lr-navigation-menu-toggle-border` (default `0`), `--lr-navigation-menu-toggle-radius` (default
`var(--lr-radius)`), `--lr-navigation-menu-toggle-padding-block` (default `0`),
`--lr-navigation-menu-toggle-padding-inline` (default `var(--lr-space-m)`),
`--lr-navigation-menu-toggle-font-size` (default `inherit`),
`--lr-navigation-menu-toggle-font-weight` (default `var(--lr-font-weight-medium)`), its pointer
states `--lr-navigation-menu-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-navigation-menu-toggle-hover-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-toggle-active-bg` (default a `color-mix()` of
the toggle's hover background toward `--lr-color-mix-partner`) and
`--lr-navigation-menu-toggle-active-color` (default `var(--lr-color-text)`, while pressed), the collapsed-list hooks `--lr-navigation-menu-collapsed-gap` (default `var(--lr-navigation-menu-gap,
var(--lr-space-xs))`), `--lr-navigation-menu-collapsed-justify` (default `space-between`, aligning
the collapsed toggle and optional `actions` row), `--lr-navigation-menu-collapsed-actions-inline-size`
(default `auto`; set `100%` for a full-width collapsed actions row), `--lr-navigation-menu-collapsed-padding` (default `0`),
`--lr-navigation-menu-collapsed-bg` (default `transparent`), `--lr-navigation-menu-collapsed-border`
(default `none`), and `--lr-navigation-menu-collapsed-radius` (default `0`),
`--lr-navigation-menu-auto-collapse-margin` (default `var(--lr-space-m)`; with
`mobile-breakpoint="auto"`, the extra inline size a collapsed menu needs beyond the one-row natural
size before it expands again; negative values behave like `0`), and
`--lr-positioning-strategy` (read by the items when positioning their panels). All are read through
inline fallbacks, so they can be set on the menu or any ancestor.

**Collapsed layout.** A "Menu" toggle (`aria-expanded`/`aria-controls` pointing at the list; the
visible text is the localized `menuLabel`) shows and hides the items as a column. Items stretch to
the full width and each panel opens in flow below its trigger, indented with a decorative subtle
rule. Hover and arrow keys are off; Escape first closes an open panel (focus to its trigger), then
collapses the list (focus to the toggle). Any library overlay open inside the list (a popover,
dropdown, dialog or tooltip) takes Escape before either, as does one open inside a standalone item's
panel; Escape with Ctrl, Alt or Meta, or during input-method composition, closes nothing. The same nodes serve both layouts; nothing moves between
containers, so the collapse never drops focus. Crossing the breakpoint closes the open panel
(source `programmatic`) and repairs focus. For a drawer, place the menu inside `lr-drawer` or
`lr-page`'s `navigation` slot.

**Host allocation.** The host defaults to `display: block; flex: 1 1 0%; min-inline-size: 0`. In a
flex-row header (including `lr-page`'s header) the menu therefore takes the remaining space rather
than its content size; a content-sized collapsed menu could otherwise shrink to its toggle and never
measure wide enough to leave the collapsed layout. Outside a flex parent the declaration is inert.
In a column flex parent (for example `lr-page`'s navigation region) the host grows in the block axis
instead — set `flex: none` there. Shrink-to-fit contexts (an `auto` grid track, inline-flex, floats,
absolute positioning) can still latch collapsed: give the menu a definite inline size there.

**Motion.** Panels open and close through the `navigation-menu.show` and `navigation-menu.hide`
registry animations; a switch between panels resizes the shared region (timed by
`--lr-navigation-menu-switch-duration`) while the new content slides in through
`navigation-menu.enter-from-start` or `navigation-menu.enter-from-end`. The menu is the registry host
for every owned item, so `setAnimation(menu, 'navigation-menu.show', null)` applies to all of them.
Reduced motion flattens every transition and skips the resize.

**SSR and hydration.** The server renders the bar layout with the landmark named. Every link item is
an `<a>`; every other item renders as a trigger (caret visible, `aria-expanded="false"`) because slot
content cannot be inspected on the server, and every panel renders hidden, even for `open` markup.
The first browser update drops the caret and ARIA from plain buttons, sets `role="listitem"` on the
item hosts, keeps only the first `open` item, and reveals and positions its panel.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-navigation-menu.js';
</script>

<header style="display: flex; align-items: center; justify-content: space-between">
  <a href="/">Acme</a>
  <lr-navigation-menu aria-label="Main" mobile-breakpoint="40rem">
    <lr-navigation-menu-item>
      Products
      <ul slot="panel">
        <li><a href="/analytics">Analytics</a></li>
        <li><a href="/billing">Billing</a></li>
      </ul>
    </lr-navigation-menu-item>
    <lr-navigation-menu-item href="/docs" current>Docs</lr-navigation-menu-item>
    <lr-navigation-menu-item href="/pricing">Pricing</lr-navigation-menu-item>
  </lr-navigation-menu>
  <a href="/sign-in">Sign in</a>
</header>
```

The registration module also registers `lr-navigation-menu-item`.

### `lr-navigation-menu-item`

One entry of the bar. The kind follows from the markup:

1. A safe `href` makes a **link item**: a native `<a>` with `aria-current="page"` while `current`
   (otherwise `"false"`). Its `panel` slot is never displayed. This is decided from attributes alone,
   so it is stable without JavaScript. An unsafe scheme such as `javascript:` renders a button.
2. Otherwise the item is a native `<button type="button">`: a **disclosure trigger** when the `panel`
   slot has content (it gains `aria-expanded` in both states, `aria-controls` pointing at the panel
   in the same shadow root, and the caret), or a **plain button** with no disclosure state when it
   does not — useful for single-page routers. Activating a plain button closes the open panel (and
   collapses the collapsed list).

The panel has no role and no name; the lists and links inside own the semantics. Outside an
`lr-navigation-menu` the item works as a plain in-flow disclosure: no positioning, no overlay, no
hover opening.

**Properties:**

- `accessibleLabel: string | null = null` (attribute `aria-label`) — forwarded by presence to the link or button,
  including an explicitly empty value.
- `href: string = ''` — link URL, sanitized; a safe value makes a link item.
- `target: string = ''` — native link target. Any non-empty value forces `noopener noreferrer`.
- `rel: string = ''` — author tokens are kept, `opener` is dropped in any letter case, duplicates
  collapse, and `noopener noreferrer` is added whenever `target` is set; nothing left omits the
  attribute.
- `current: boolean = false` (reflected) — on a link, `aria-current="page"`; on a trigger or plain
  button, only the `base-current` part (a disclosure is not the page — mark the current link inside
  the panel instead).
- `open: boolean = false` (reflected) — whether the panel is shown. A write is refused silently only
  when the item cannot disclose: it is a link item, or its `panel` slot is empty once slot content can
  be inspected. Within one menu only one item is open at a time.

**Methods:** `focus(options?)` and `click()` forward to the link or button, and `blur(): void`
removes focus from it.

**Events:** `lr-toggle` — `detail: LyraNavigationMenuToggleDetail` (`{ expanded, source }`,
where `expanded` is the new state and `source` is `'user' | 'programmatic' | 'peer'`, the same
vocabulary as `lr-details`), not
cancelable,
fired after an accepted change renders and never for initial markup. `user` covers click, Enter,
Space, hover, Escape, light dismiss, focus leaving and link activation; `programmatic` covers `open`
writes, the menu's `close()`, a layout change and losing the panel content; `peer` means a sibling
opened. Panel content such as `lr-details` also bubbles `lr-toggle`, so a delegated listener filters
on `event.target.localName`.

**Slots:** default — the label; `start`/`end` — adornments inside the link or button; `panel` —
flyout content; `expand-icon` — replaces the caret (inert, `aria-hidden`).

**CSS parts:** `base` (the `<a>` or `<button>`, also carrying `base-current` while `current` and
`base-open` while its panel is open — state lives in the part name because only pseudo-classes may
follow `::part()`), `base-current`, `base-open`, `start`, `label`, `end`, `expand-icon` and `panel`.

**Custom properties:** `--lr-navigation-menu-item-padding-inline` (default `var(--lr-space-l)`),
`--lr-navigation-menu-item-min-block-size` (default
`var(--lr-form-control-height-m, var(--lr-theme-form-control-height-m, var(--lr-size-2-5rem)))`,
never below `--lr-icon-button-size`), `--lr-navigation-menu-item-font-size` (default
`var(--lr-font-size-m)`), `--lr-navigation-menu-item-font-weight` (default
`var(--lr-font-weight-medium)`), `--lr-navigation-menu-item-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-navigation-menu-item-hover-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-item-active-bg` (default a `color-mix()` of
the item's hover background toward `--lr-color-mix-partner`), `--lr-navigation-menu-item-open-bg`
(default `var(--lr-color-brand-quiet)`; unless the hover or active background is set, hovering or
pressing an open trigger mixes from this fill, and under forced colors an open trigger keeps a
system-colour outline), `--lr-navigation-menu-item-active-color` (default
`var(--lr-color-text)`), `--lr-navigation-menu-item-current-color` (default
`var(--lr-color-brand)`), `--lr-navigation-menu-item-current-font-weight` (default
`var(--lr-font-weight-semibold)`), `--lr-navigation-menu-item-current-indicator-color` (default
`currentColor`), `--lr-navigation-menu-item-current-indicator-size` (default
`var(--lr-border-width-thick)`; set `0` to hide the current indicator bar),
`--lr-navigation-menu-item-current-indicator-inset` (default `var(--lr-space-s)` in bar layout and
`var(--lr-space-xs)` when stacked), `--lr-navigation-menu-item-current-indicator-radius` (default
`var(--lr-radius-pill)`), `--lr-navigation-menu-panel-padding` (default `var(--lr-space-s)`),
`--lr-navigation-menu-panel-max-inline-size` (default `var(--lr-size-48rem)`, also capped by the
space the viewport leaves), `--lr-navigation-menu-panel-indent` (default `var(--lr-space-l)`,
collapsed layout), `--lr-navigation-menu-show-duration` and `--lr-navigation-menu-hide-duration`
(default `var(--lr-duration-fast)`), `--lr-navigation-menu-switch-duration` (default
`var(--lr-duration-base)`), the shared floating-surface family `--lr-overlay-surface`,
`--lr-overlay-border` (panels take the subtle edge tier), `--lr-overlay-radius` and
`--lr-overlay-shadow-anchored`, and `--lr-positioning-strategy` (the floating panel is `fixed` by
default). All are inline fallbacks, so they can be set on the item, on the menu or on any ancestor.
The item does not take the `size` ladder.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-navigation-menu-item.js';
</script>

<lr-navigation-menu-item>
  Products
  <ul slot="panel">
    <li><a href="/analytics">Analytics</a></li>
  </ul>
</lr-navigation-menu-item>
<lr-navigation-menu-item href="https://example.com/" target="_blank" rel="external">Example</lr-navigation-menu-item>
```
