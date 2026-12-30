<!-- GENERATED from llms/layout/lr-tab-group.md -->

# `lr-tab-group`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tab-group.js';` (stable alias, registers tag)
- **Compound usage registrations** `import '@aceshooting/lyra-ui/components/lr-tab.js';`, `import '@aceshooting/lyra-ui/components/lr-tab-panel.js';` — required by the consumer-supplied child tags in this reference; usage-only, not registration dependencies of `lr-tab-group`
- **Class** `LyraTabGroup`, unregistered from `@aceshooting/lyra-ui/components/layout/tab-group/tab-group.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `noPanels` / `no-panels` since `unreleased`; use property `without-panels`; removal not before `41.0.0` — Hiding an optional chrome section uses the shared without- prefix.
- **Optional peers** none
- **Themeable via** 23 parts, 44 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `nav`: `--lr-tab-group-nav-justify`; `panel`: `--lr-tab-group-panel-hover-outline-color`, `--lr-tab-group-panel-hover-outline-offset`, `--lr-tab-group-panel-hover-outline-style`, `--lr-tab-group-panel-hover-outline-width`; `tab`: `--lr-tab-group-tab-flex`, `--lr-tab-group-tab-justify`, `--lr-tab-group-tab-white-space`; `tablist`: `--lr-tab-group-tablist-wrap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tab-group`

Use `--lr-tab-group-tablist-justify` to align fitting horizontal tabs at `start`, `center` or
`end`. The default is normal flex alignment. Overflow aligns to inline-start in either
direction so the first tab stays reachable.

The strip scrolls just enough to show the active tab in full, without animation: on the first
render (a declarative `active`), whenever it changes (keyboard, click or a write to `active`), when
tabs are added later and after the scroll controls appear. The page does not scroll.

Screen-reader users can activate the named close button for each closable tab after the tablist, including for an inactive tab. Keyboard users can press Delete on the focused tab.
Tab moves from the tabs to the first control in the shown panel. A panel without a control is a tab stop itself, so its text can be read and scrolled.

A descriptor’s `aria-labelledby` or `aria-label` names its rendered tab. The default slot supplies the fallback name.

The host `aria-label`, the `accessibleLabel` property, and the `label` fallback name the inner role in that order.

A tab strip. Mirrors `wa-tab-group` / `sl-tab-group`.

Set `href` on a tab descriptor to make its enabled control a native link with `role="tab"`.
For example, `<lr-tab panel="settings" href="#settings">Settings</lr-tab>` selects the
settings panel and follows the fragment on activation. The context menu, middle click, and
modified clicks use the browser's link behavior. Canceling `lr-tab-group-select-request`
also cancels navigation. Tabs without a permitted destination use the usual button.

Arrow navigation keeps the group's existing activation mode and does not visit URLs. For a
route-backed strip, use `activation="manual"` so arrows move focus and Enter or Space follows
the focused link. Set the group's `active` property to the panel key for the current route
on initial load and on router updates, including Back and Forward. For a fragment route whose
keys match panel names, the route handler can assign `group.active = location.hash.slice(1) || 'overview'`
on `hashchange`.

With manual activation, removing the focused unselected tab rehomes actual focus to a valid survivor
while retaining a valid selected tab and panel. This repair emits no show/hide events and preserves
focus already held by an outside control. When the active tab leaves while focus rests on another
surviving tab, that focus stays put; replacing every tab in one update selects the first navigable
new tab rather than leaving every panel hidden.

The internal overflow drawer's lifecycle events (`lr-show`, `lr-hide`, `lr-close` and the rest)
stay inside the group. A `lr-close` listener on the group sees closable `<lr-tab>` descriptors, and
also what components inside the panels emit (a dialog, a nested group): check that the target is a tab
of this group. Selecting an overflow menu item returns focus to More only when a selection listener
has not moved it elsewhere; a focused close action, More control or menu item whose tab leaves hands
focus back to the strip, and `<lr-tab>.blur()` also releases More or the menu item standing for a
collapsed tab. While the drawer module is still loading, focus stays on the visible strip. Disabled
overflow items and an exhausted `fixed-scroll-controls` control read as unavailable and show no
pressed state. A panel whose name matches another tab's internal projection slot (`x-tab` beside a
tab for `x`) still renders in its own panel. Unsupported values of `placement`, `activation` and
`overflow`, from markup or script, resolve to their defaults at once and the attribute is rewritten;
removing the `active` attribute restores `''`.

In a host with a definite block size, `fill-body` (`fillBody`) stretches the active panel to the
body's block size and moves scrolling into the panel content, the same attribute `lr-card` and
`lr-dialog` use. Without it, the body scrolls and each panel keeps its content height.

**Renamed in 8.0.0.** This element used to be `<lr-tabs>`. The tag is now `<lr-tab-group>`, its
single `lr-tabs-change` event is now the `lr-tab-hide` → `lr-tab-show` pair below, and every
`--lr-tabs-*` custom property is now spelled `--lr-tab-group-*` (`--lr-tabs-selected-color` →
`--lr-tab-group-selected-color`, and so on). Neither old spelling survives as an alias, and all
three fail silently: `<lr-tabs>` is an unknown element that renders its children unstyled,
`lr-tabs-change` never fires, and a `--lr-tabs-*` declaration is inert. Rename all three in the same
change.

**Canonical child model:** direct `<lr-tab panel="x">` + `<lr-tab-panel name="x">` pairs. This is
the single shape shared with both upstreams, so markup renames mechanically. The pre-9.0
`<div slot="x" label="…">` data/attribute model is removed; migrate each former child into one
descriptor and one matching panel. An unpaired panel never creates a tab.

Set the native `hidden` attribute on an `<lr-tab>` to omit its button from the strip and keyboard
navigation while keeping its paired panel available. An external control can call `show(name)` to
open that panel. The group's `active` property and a child's explicit initial `active` hint can
also select it. Hidden tabs are skipped when picking a default selection. Hiding the selected
visible tab selects the next visible enabled tab, or the previous one when there is no following
candidate. A shown panel whose tab is hidden takes its accessible name from the descriptor.

The group assigns private projection `slot` values itself; consumers do not need to write them.
Those writes are temporary ownership, not destructive normalization: when a descriptor or panel is
removed, moved to another group, disconnected/reconnected, or adopted into another document, the
group restores that element's latest author-owned `slot` value. An author write made while the group
owns the projection is remembered and then reprojected until release.

**Slots:** default — canonical `<lr-tab>`/`<lr-tab-panel>` pairs. `nav` is the upstream-compatible
projection slot a standalone `<lr-tab>` uses before a hydrated group assigns its private slot.
Use `nav-start` for a brand or heading and `nav-end` for actions. Both sit
inside `nav`, before and after the tablist and its scroll buttons. They follow logical inline
direction on top and bottom strips and sit above and below the tablist on side strips. Their size
reduces the space available to the tabs, including when the overflow menu decides which tabs fit.
Slotted links and controls keep their normal tab order. Tab arrow keys only navigate the tablist.

Each `<lr-tab>`'s content is projected into the real `role="tab"` button, so a tab can carry an icon
or badge while the button's accessible name stays exactly its accessibility-exposed flattened text.
Direct default-slot element roots in that visual label become inert while projected and regain
their latest author-owned inert state when released; use text/glyph markup, not an independent
action. Author `aria-hidden`, hidden, inert, and CSS-hidden branches are excluded from the name, and
direct-label text or visibility changes refresh it. Without an `active` key on the group, `active` on
a paired or labeled unpaneled tab selects it: the group reads an initially active tab and then keeps
the source tab and any matching panel attributes synchronized with its own selection.

#### Server rendering and pages without JavaScript

A server render with `lyraSsrElementRenderers` shows the panel that hydration keeps: the one named by
the group's `active`, else by an `active` tab. When that tab is missing, disabled or inert, or none is
named, the first enabled tab's panel shows. The children need no `active` attribute of their own. The
server writes the children in order, so this last step needs all tabs before the panels and at least
two tabs, and it marks the panel only, not the tab. In any other case, set `active` on the group.

By default the server output has no links, and the other panels stay hidden until hydration. Set
`static-fallback` on a page that must stay complete without JavaScript. Give each tab an `href` and
each panel the matching `id`:

```html
<lr-tab-group static-fallback active="prices" aria-label="Offer">
  <lr-tab panel="prices" href="#prices">Prices</lr-tab>
  <lr-tab panel="terms" href="#terms">Terms</lr-tab>
  <lr-tab-panel id="prices" name="prices">…</lr-tab-panel>
  <lr-tab-panel id="terms" name="terms">…</lr-tab-panel>
</lr-tab-group>
```

- Until hydration, the strip is a navigation landmark with one real link per enabled tab. An unsafe
  `href` is dropped, as after hydration.
- Where scripting is off, all panels show one under the other.
- Where scripting is on but the script has not run, or never loads, the active panel shows, and also
  the panel that the URL fragment names. For a fragment inside a panel, that also needs
  `reservations.css`. A tab without an `href` cannot open its panel in this state.
- Hydration replaces the links with the usual tabs. With a `top` strip the active panel keeps its
  position. A link that has the focus passes it to its tab, which
  `activation="auto"` also selects, and a panel that the fragment names
  becomes the active one, unless its tab is disabled or missing; the panel then moves up.
  The same holds for a fragment inside a panel. A focused link wins over the fragment.
- Before hydration, a print shows all panels.
- Without declarative shadow DOM and without a script, the labels and all panels show as plain
  content, also with `reservations.css`; the labels are then not links.

Implements the WAI-ARIA APG tabs pattern. With the default `activation="auto"`, Left/Right (swapped
under RTL, or Up/Down when `placement` is `start`/`end`) move focus _and_ selection together; with
`activation="manual"` they move focus only and Enter/Space commits. Home/End jump to the first/last
enabled tab, and a roving `tabindex` follows the focused tab. Keys pressed with Alt, Ctrl or Meta,
and IME composition keys, are never handled (Alt+ArrowLeft stays browser Back).
Keyboard handling starts from the real event-target tab (then actual shadow focus), so a controlled
`active` write cannot make Arrow/Delete/Enter operate on a different remembered tab.
An enabled `closable` `<lr-tab>` also puts `aria-keyshortcuts="Delete"` on its real tab button.
Delete emits that descriptor's `lr-close` request without creating a second tab stop or changing
selection.

**Properties:**

- `active: string = ''` (reflected) — the active tab's panel name; falls back to the first enabled
  tab whenever the current value doesn't resolve to one, and to the following (else preceding)
  enabled tab when the active tab is removed, disabled or made inert (tracked via a
  `MutationObserver`). A name assigned while the group has no tabs yet is kept and selected once
  its tab arrives
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name applied to the
  `role="tablist"` strip; attribute-reflects from a host-level `aria-label`. `null` omits the
  attribute; an explicitly empty value is preserved (there is no localized default name).
- `label?: string` — fallback accessible name for the strip when no `aria-label` is supplied. The
  drawer trigger and drawer use the same resolved name, or the localized navigation label when
  neither is set.
- `placement: 'top' | 'bottom' | 'start' | 'end' = 'top'` (attribute `placement`, reflected) — which
  edge the strip sits on. `start`/`end` are _logical_, so they mirror under RTL with no `:dir()`
  rule of your own; either turns the tablist vertical, which sets `aria-orientation="vertical"` and
  switches the navigation keys to Up/Down per the APG.
- `fillBody: boolean = false` (attribute `fill-body`, reflected) — stretches the active panel to the body's available block
  size in a height-bounded group. The panel's content can own scrolling in this mode. By default
  the body scrolls while a top or bottom tab strip keeps its natural height.
- `activation: 'auto' | 'manual' = 'auto'` (reflected) — `auto` moves selection with focus; `manual`
  moves focus only and waits for Enter or Space. Use `manual` whenever revealing a panel is
  expensive: automatic activation would reveal every panel the user arrows past. Under `manual` the
  roving `tabindex="0"` sits on the _focused_ tab, which may differ from the selected one.
- `withoutScrollControls: boolean = false` (reflected, attribute `without-scroll-controls`) and
  `noScrollControls: boolean = false` (reflected, attribute `no-scroll-controls`) — the same opt-out
  under Web Awesome's spelling and Shoelace's. Both are read, either one suppresses the overflow
  scroll controls described below, and neither is deprecated: a consumer arriving from either
  upstream finds their own attribute working. Left unset, an overflowing horizontal strip gets the
  controls.
- `overflow: LyraTabGroupOverflow = 'scroll'` (reflected) — horizontal strips support native scrolling,
  a More menu for trailing tabs (`'menu'`), a responsive navigation drawer (`'drawer'`), or
  multi-row wrapping (`'wrap'`).
  Vertical strips use native scrolling.
- `mobileBreakpoint: string = '48rem'` (attribute `mobile-breakpoint`) — maximum allocated inline size
  at which a horizontal drawer-enabled strip moves into its drawer.
- `withoutPanels: boolean = false` (attribute `without-panels`, reflected) — renders a navigation
  landmark with native route links, omits the body and panels, and marks the active route with
  `aria-current="page"`. Deprecated alias: `noPanels: boolean = false` (`no-panels`, non-reflected).
- `staticFallback: boolean = false` (attribute `static-fallback`, reflected) — makes server output
  usable without JavaScript. See [Server rendering](#server-rendering-and-pages-without-javascript).
- `fixedScrollControls: boolean = false` (reflected, attribute `fixed-scroll-controls`) —
  keeps both controls laid out across an overflowing range. Without it, the start control is hidden
  at the logical start and the end control is hidden at the logical end; an exhausted control is a
  no-op in either mode. The flag never makes controls appear on a row that fits, which remains gated
  on real overflow.
- `defaultSlot: HTMLSlotElement` (property only) — the real unnamed shadow slot expected by mapped
  integrations. Lyra exposes it for slot observation but keeps it hidden because every accepted
  tab and panel is projected through a deterministic named slot.

**Methods:** `show(name: string): void` activates the matching enabled, non-inert tab through the
same `lr-tab-hide` then `lr-tab-show` sequence as pointer/keyboard selection. A hidden descriptor
with a matching panel is eligible and stays out of the strip. Unknown, disabled, inert, and
already-active names are no-ops. `focusTab(name: string, options?: FocusOptions): boolean` moves
keyboard focus to the real `role="tab"` button of the matching enabled, non-inert tab and moves the
roving `tabindex` with it — for example after `show(name)`, or when closing an overlay opened from a
tab. Under `activation="auto"` focus and selection move together, so focusing an unselected tab
also selects it exactly as `show()` does (`lr-tab-hide`/`lr-tab-show`, never `lr-activate`); under
`activation="manual"` only focus moves. It returns `false` and changes nothing for an unknown,
hidden, disabled or inert name, or for a tab added since the group last read its children (await
`updateComplete` first). If the browser cannot focus the target, for example because CSS hides
the tab strip, the method returns `false` without updating selection or the roving tab stop.
Calling `focus()` on an `<lr-tab>` descriptor does the same for that tab.

```js
group.show("activity");
group.focusTab("activity");
```

**Navigation without panels.** For routes whose content lives outside the group, set `without-panels` (legacy alias `no-panels`), give each `lr-tab` a route key in `panel` and a destination in `href`, and bind `active` to the current route. The strip becomes a navigation landmark. Its links have native Tab order, Enter and modified-click behavior, and the active route has `aria-current="page"`. Arrow keys and Home/End move focus without changing routes. The group omits the body and panel relationships. Both drawer and More-menu overflow work with these links.

**Responsive drawer.** Set `overflow="drawer"` on a horizontal tab group to replace the strip with a navigation button at or below its allocated `mobile-breakpoint` (default `48rem`). For example, `<lr-tab-group overflow="drawer" mobile-breakpoint="900px" aria-label="Sections">` names both the button and the drawer. The drawer uses the original tab labels, icons, links, disabled states and selected panel. Choosing a tab follows the usual selection request and events, then returns focus to the button. Above the breakpoint the usual horizontal strip returns. Side placements keep their vertical strip.

**Overflow menu.** A horizontal group with `overflow="menu"` reserves room for the More trigger
when its tabs exceed the available inline size. The trigger represents the active tab when that
tab is inside the menu. Under either activation mode, Arrow keys and Home/End move among the
visible tabs and the More trigger. Enter, Space or ArrowDown opens the menu (ArrowUp opens it on the last choice). Within it, Up/Down and
Home/End move through the choices, Enter or Space selects, and Escape returns to the trigger.
A disabled or inert tab cannot be selected. Author-hidden descriptors stay out of both the
strip and the menu. `show(name)` can still select a tab by name, and `focusTab(name)` can
focus the More trigger for a tab inside the menu. Override the `tabGroupMore` message to name the
trigger, and set `--lr-tab-group-tab-padding` to tighten spacing in a compact header. The group
updates which tabs fit when their measured widths change, including after font, icon, or padding
changes.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tab-group.js';
  import '@aceshooting/lyra-ui/components/lr-tab.js';
  import '@aceshooting/lyra-ui/components/lr-tab-panel.js';
</script>

<lr-tab-group overflow="menu" aria-label="Workspace" style="inline-size: min(100%, 18rem);">
  <lr-tab panel="overview">Overview</lr-tab>
  <lr-tab panel="history">Activity history</lr-tab>
  <lr-tab panel="exports">Saved exports</lr-tab>
  <lr-tab-panel name="overview">Workspace overview</lr-tab-panel>
  <lr-tab-panel name="history">Recent activity</lr-tab-panel>
  <lr-tab-panel name="exports">Files ready to download</lr-tab-panel>
</lr-tab-group>
```

**Overflow scrolling.** The tablist is a native scroll container (`overflow-x: auto`). A
horizontal row that does not fit additionally gets two pointer scroll controls flanking it inside
`[part="nav"]`. Horizontal tablists hide the browser scrollbar when these controls are enabled.
Touch, trackpad and keyboard scrolling still work. Set `without-scroll-controls` or
`no-scroll-controls` to use the browser scrollbar in a horizontal strip. Vertical tablists use the
browser scrollbar. Logical edge state drives both controls and the mask: at the initial edge only the
inline-end fade/control appears, in the middle both appear, and at the final edge only inline-start
appears. Native scroll plus a `ResizeObserver` on the strip and its rendered tabs refresh that state,
so intrinsic label/font geometry changes cannot leave stale controls. The same contract works under
RTL, and forced-colors mode removes the alpha mask entirely instead of obscuring text. A row that
fits gets neither affordance.

Controls are rendered only for horizontal placement. A `start`/`end` strip scrolls natively in the
block direction, and in a fixed block allocation the vertical nav, tablist, and panel body stay
within the group: the tablist and body become their own scroll containers rather than expanding the
host. One horizontal control press travels 80% of the visible row smoothly, or instantly under
`prefers-reduced-motion`; under RTL the physical delta mirrors.

The controls are `aria-hidden="true"` and `tabindex="-1"`: a pointer affordance only, matching
upstream. The strip is already fully keyboard-scrollable without them — the roving `tabindex` puts
every tab one arrow key away and focusing a tab scrolls it into view — so two extra tab stops in the
middle of the strip would buy no capability. They still carry a localized `aria-label`, so the name
is there for automation and for a consumer that chooses to expose them. Pressing one does not move
focus off the tab the user was on.

**Events:**

- `lr-tab-group-select-request` (`detail: { value: string, previousValue: string }`) — a user
  activation (click, Arrow/Home/End under `activation="auto"`, Enter/Space under
  `activation="manual"`) is about to switch to a tab that is not active; `active` still holds
  `previousValue` while it dispatches. Cancelable: `preventDefault()` keeps the current tab, and
  none of `lr-tab-hide`/`lr-tab-show`/`lr-activate` fire. A listener may instead resolve it by
  assigning `active` itself, which also suppresses the built-in switch. Re-picking the active tab
  and `show()` never ask.
- `lr-tab-show` (`detail: { name: string }`) — a tab became active via click, keyboard, or `show()`,
  or because the active tab was removed, hidden, disabled or made inert and selection moved to its following
  (else preceding) tab. Not fired for the initial default or a direct `active` write.
- `lr-tab-hide` (`detail: { name: string }`) — the outgoing tab, emitted immediately _before_ the
  matching `lr-tab-show`, so a listener that tears down the old panel always runs before the one
  that builds the new one; the only event when no tab remains to select. Not fired when there was no
  previous selection.
- `lr-activate` (`detail: { value: string }`) — fired on **every** user activation of a navigable
  tab (a click, an Arrow/Home/End key under `activation="auto"`, or Enter/Space under
  `activation="manual"`), whether or not the active tab actually moved. Bubbling, composed, not
  cancelable — it reports that the user picked a tab and gates nothing. `value` is the activated
  tab's panel name, the same identity `lr-tab-show` reports under the key `name`. Use it for the
  repeat pick `lr-tab-show` deliberately stays silent for: "reload that panel". From the keyboard
  that case is otherwise unobservable, because Home on an already-first active tab (or End on an
  already-last one) activates a tab and produces no click at all. When an activation _does_ move the
  tab, `lr-tab-hide` and `lr-tab-show` are emitted first. The programmatic `show()` method is not a
  user activation and never fires it.

```html
<!-- element model: renames straight across from wa-/sl- -->
<lr-tab-group placement="start" activation="manual">
  <lr-tab panel="general">General</lr-tab>
  <lr-tab panel="danger" disabled>Danger zone</lr-tab>
  <lr-tab-panel name="general">General settings</lr-tab-panel>
  <lr-tab-panel name="danger">Danger zone</lr-tab-panel>
</lr-tab-group>
```

**CSS parts:** `base` and `tab-group` are aliases on the same root wrapper around the tablist and
panels; `nav` (the row wrapping the
tablist together with the two overflow scroll controls; mirrors the upstream part of the same name),
`nav-start` and `nav-end` (navigation slot wrappers),
`tablist` and `tabs` (aliases on the `role="tablist"` row of tab buttons and scroll container),
`body` (wrapper around all panels), `scroll-button`, `scroll-button__base` and `scroll-button__button` (aliases shared by
both overflow controls), `scroll-button-start`/`scroll-button--start` and
`scroll-button-end`/`scroll-button--end` (aliases on the individual
controls that scroll the tabs toward their inline start and end — under RTL "start" is the
right-hand one), `scroll-button-glyph` (the chevron wrapper inside a control; this wrapper is what
mirrors under RTL, never the icon), `tab` (a single tab button), `active-tab-indicator` (the selected
tab's directional indicator), and `panel`
(a single `role="tabpanel"` wrapper, one per tab, hidden unless active). Menu mode additionally
exposes `overflow-trigger` (More), `overflow-menu` (the popup) and `overflow-item` (a menu choice).
Drawer mode exposes `overflow-trigger` on its navigation button and `overflow-drawer` on the modal drawer.
The two scroll controls exist in the DOM for horizontal `placement` in scroll mode when no
scroll-control opt-out is set. Non-overflow and inactive-edge qualifiers are wrapped in `:where()`, so a consumer's
own `::part(scroll-button)` rule can override presentation without `!important`.

**Themeable custom properties:** `--lr-tab-group-nav-slot-gap` (default `var(--lr-space-m)`)
spaces navigation slot items and separates them from the tab strip. `--lr-tab-group-tablist-gap`
(default `var(--lr-space-m)`, `var(--lr-space-2xs)` on a vertical strip) spaces the tabs, and
`--lr-tab-group-gap` (default `var(--lr-space-s)`) separates the strip from the panel.
`--lr-scroll-fade-size` (default `2rem`) — width of the mask fade
at each inline scroll edge of the tablist, painted only while the tablist actually overflows and
only for a horizontal `placement`. `--lr-tab-group-selected-color` (default
`var(--lr-color-brand)`) — text color of the selected tab, scoped to `[aria-selected='true']` only,
so it never repaints a hovered unselected tab. `--lr-tab-group-indicator-color` (default
`var(--lr-color-brand)`) — the selected tab's indicator rule, themeable independently of its text
color (an underline on a `top`/`bottom` strip, an inline edge on a vertical one).
The navigation track accepts `--lr-tab-group-nav-bg`, `--lr-tab-group-nav-border`,
`--lr-tab-group-nav-border-block-end` (default `var(--lr-tab-group-nav-border, none)`),
`--lr-tab-group-nav-justify` (default `normal`), `--lr-tab-group-nav-radius`,
`--lr-tab-group-nav-padding` and `--lr-tab-group-nav-shadow`.
Use `--lr-tab-group-tab-radius` for the tab corners, `--lr-tab-group-tab-selected-bg` for the
selected tab, and `--lr-tab-group-tab-hover-bg` for hovering an unselected tab. Both fills default
to transparent. To make a contained track, use a tinted nav and rounded tabs with
`--lr-tab-group-track-width: 0px` and `--lr-tab-group-indicator-color: transparent`.

`--lr-tab-group-hover-color` (default `var(--lr-color-text)`) — text color of a hovered, non-disabled
tab, independent of the two selected-state hooks. All three are declared as inline `var()` fallbacks
at the point of use rather than on `:host`, so each can be set on the element _or on any ancestor_ —
the pattern exists because `::part(tab)[aria-selected='true']` is invalid CSS (Shadow Parts forbids
an attribute selector after `::part()`). The upstream hooks `--indicator-color` (selected indicator),
`--track-color` (resting strip rule), and `--track-width` (resting strip-rule thickness) are read
first, with the Lyra/token values as fallbacks; `--lr-tab-group-track-width` (default
`var(--lr-border-width-thin)`) is the Lyra-prefixed strip-rule thickness behind `--track-width`, on
whichever edge `placement` puts the rule, and the selected underline keeps overlapping it exactly.
The tab buttons themselves take `--lr-tab-group-tab-padding` (default
`var(--lr-space-s) var(--lr-space-xs)`), `--lr-tab-group-tab-font-size` (default `inherit`),
`--lr-tab-group-tab-min-block-size` (default `auto`, for a taller touch-friendly strip),
`--lr-tab-group-tab-flex` (default `0 0 auto`; set `1 1 0%` for equal-width tabs),
`--lr-tab-group-tab-justify` (default `normal`; set `center` to centre equal-width labels),
`--lr-tab-group-tab-max-inline-size` (default `none`; caps each tab of a horizontal strip, where a
longer label ends in an ellipsis and stays the full accessible name), and
`--lr-tab-group-tab-white-space` (default `nowrap`; set `normal` to wrap long labels); because the
group renders the real tab button, these are set on the group or an ancestor, not on `<lr-tab>`.
`--lr-tab-group-tablist-wrap` (default `nowrap`, or `wrap` under `overflow="wrap"`) sets
`flex-wrap` on `[part~="tablist"]` for CSS-only responsive wrapping inside media or container
queries. Under `@media print`, `[part="nav"]` is hidden automatically so only the active panel
prints.
`--lr-tab-group-vertical-nav-max-inline-size`
(default `var(--lr-size-12rem)`) caps a `start`/`end` nav's logical inline size while still allowing
it to shrink in a constrained allocation. Its inline fallback means it can be set on the group or
an ancestor; long single-line tab labels ellipsize within the cap rather than expanding the group or
starving the panel.

`--lr-tab-group-active-bg` (defaults to mixing the resting tab fill with the theme's pressed share) and
`--lr-tab-group-active-color` (default
`var(--lr-tab-group-hover-color, var(--lr-color-text))`) style a pressed, non-disabled tab.
The overflowing row's controls have their own hooks:
`--lr-tab-group-scroll-button-hover-color` (default `var(--lr-color-text)`),
`--lr-tab-group-scroll-button-active-bg` (default `color-mix(in oklab, transparent,
var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-tab-group-scroll-button-active-color` (default `var(--lr-color-text)`). Each is an
inline fallback, so a wrapper can retheme the interaction state without affecting ordinary tabs,
selection, or the other control state.

`--lr-tab-group-body-overflow` (default `auto`) sets the body part's `overflow`; set `visible` or `clip` when content that rounds one device pixel taller than the body (some zoom levels and pixel ratios) shows a spurious scrollbar. `fill-body` keeps its own `clip`.

`--lr-tab-group-block-size` (default `100%`) is the block size, and the maximum, of the group inside its host. Where an outer container scrolls the page, set it to `auto` and `--lr-tab-group-body-overflow` to `visible`: the group then keeps its natural height and has no scroll area of its own.

Set `--lr-tab-group-panel-padding` (default `var(--lr-tab-group-panel-padding-block-start, var(--lr-space-xs)) 0 0 0`) or `--lr-tab-group-panel-padding-block-start` (default `var(--lr-space-xs)`) on the group or an ancestor to adjust the padding of the `panel` wrapper; both accept `0` for a flush layout. Use `--padding` on an individual `lr-tab-panel` for its inner padding.

The active panel's mouse-hover preview — a subtler cue than `:focus-visible` for a panel that is
also keyboard-focusable, matching `lr-scroller`'s viewport and `lr-carousel`'s scroll container —
has its own four-longhand outline shape: `--lr-tab-group-panel-hover-outline-width` (default
`var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))`),
`--lr-tab-group-panel-hover-outline-style` (default `solid`),
`--lr-tab-group-panel-hover-outline-color` (default
`var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))`, set to `transparent`
to opt out of the hover treatment entirely), and `--lr-tab-group-panel-hover-outline-offset` (default
`var(--lr-focus-ring-offset)`).

Otherwise shared tokens — `--lr-space-xs/-s/-m`,
`--lr-color-border/-border-subtle/-text-quiet/-text/-brand`, `--lr-transition-interactive`, `--lr-radius`,
`--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none.

```html
<lr-tab-group aria-label="Settings" active="general">
  <lr-tab panel="general">General</lr-tab>
  <lr-tab panel="advanced" disabled>Advanced</lr-tab>
  <lr-tab panel="downloads" hidden>Downloads</lr-tab>
  <lr-tab-panel name="general">General settings…</lr-tab-panel>
  <lr-tab-panel name="advanced">Advanced settings…</lr-tab-panel>
  <lr-tab-panel name="downloads">Saved downloads…</lr-tab-panel>
</lr-tab-group>
<button id="show-downloads" type="button">Show downloads</button>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tab-group.js';
  import '@aceshooting/lyra-ui/components/lr-tab.js';
  import '@aceshooting/lyra-ui/components/lr-tab-panel.js';

  const group = document.querySelector('lr-tab-group');
  document.querySelector('#show-downloads').addEventListener('click', () => {
    group.show('downloads');
  });
</script>
```

**Known gotchas:**

- **`inert` on a child excludes its tab from arrow-key navigation, exactly as `disabled` does.** An
  inert element refuses focus outright, so a roving `tabindex` that stepped onto one would leave
  `focus()` a silent no-op and strand the arrow key with focus back on `<body>`. The tab button
  rendered for an inert source child is itself marked `inert`, so the two can never disagree,
  Home/End skip it, and `active` is never resolved to it. Only the child's **own** `inert` counts,
  never an ancestor's: a tab group inside a subtree an open modal has inerted is inert as a whole,
  and treating every tab as unreachable there would reset `active` to `''` and blank every panel for
  as long as the dialog is open.
- Tabs are rebuilt from direct children via a `MutationObserver` because a
  brand-new tab's `slot` name has no matching `<slot>` to fire `slotchange` on until this component
  has already rendered one for it, and neither `slotchange` nor any Lit lifecycle hook observes a
  plain attribute edit on a light-DOM child at all. Text/content and relevant
  accessibility/visibility mutations below a direct `<lr-tab>` refresh that button's flattened
  name; arbitrary nested mutations inside panels remain ignored.
- If two `<lr-tab>` descriptors share the same panel name, the first wins. A second matching panel
  is likewise ignored for projection, keeping selection, focus, events, and ARIA idrefs unambiguous.
- The navigation keys follow `placement`, not the writing mode: a `top`/`bottom` strip uses
  Left/Right (swapped under RTL), and a `start`/`end` strip uses
  Up/Down with no RTL swap, because block flow does not reverse. Only one pair is live at a time —
  there is no set of keys that works for both placements.
- The two overflow controls are `aria-hidden`, so an automated check that looks for a _focusable_
  "scroll tabs" button will not find one. Assert on `[part~="scroll-button"]` (and on the tablist's
  `scrollLeft` moving) instead.

---
