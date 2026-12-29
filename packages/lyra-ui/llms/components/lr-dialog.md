<!-- GENERATED from llms/overlays/lr-dialog.md -->

# `lr-dialog`

- **Import** `import '@aceshooting/lyra-ui/components/lr-dialog.js';` (stable alias, registers tag)
- **Class** `LyraDialog`, unregistered from `@aceshooting/lyra-ui/components/overlays/dialog/dialog.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCloseButton` / `without-close-button` since `unreleased`; use property `without-close`; removal not before `41.0.0` — Components with a close action share the name without-close.
- **Optional peers** none
- **Themeable via** 16 parts, 53 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `body`: `--lr-dialog-height`; `footer`: `--lr-dialog-height`; `header`: `--lr-dialog-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-dialog` / `confirm()` / `prompt()`

General-purpose modal/overlay plus promise-based confirmation and text-entry helpers built on top
of it.

Initial focus retries an explicitly marked custom control once after its shadow content renders, while the dialog still owns the fallback focus.

Removing `label` safely omits its fallback title. Open dialog and drawer names follow supported name
and exclusion attribute changes on direct unslotted headings, while host naming retains precedence;
nested and `slot=""` headings remain outside automatic discovery.

### `lr-dialog`

Dialog and drawer panels follow the [shared surface treatment](../shared/styles-and-tokens.md).
The public panel and body retain their scrolling and focus behavior.

A modal/overlay: `role="dialog"`, focus-trapped while open, dismissible via Escape or (opt-in) a
backdrop click, and scroll-locks the document for as long as it's open. Mapped chrome is present by
default: `label` renders as a visible title and a localized close button renders unless
`without-close` is set. `without-close` plus either header-suppression spelling
support custom chrome: `no-header` is
Shoelace's name and `without-header` is Web Awesome's. Both are current upstream spellings, both are
read, and neither is deprecated.

**Properties:**

- `open: boolean = false` (reflected) — assigning `open` runs exactly the same lifecycle as calling `show()`/`hide()`, so
  the property, the reflected attribute and the two methods can never disagree. `el.open = false`
  therefore emits the full close lifecycle and can be vetoed. Markup that renders open from the start (`<lr-dialog open>`) emits nothing.
- `label: string = ''` (reflected) — mapped visible title. The richer `label` slot wins over it.
- `withLabel: boolean = false` (attribute `with-label`) — server-rendering hint that a `label` slot
  child is provided, so the titled header is present before hydration; in the browser the real slot
  content decides, so `with-label` without a label never renders an empty heading. Also on `lr-drawer`.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`, reflected) — `1`–`6` expose
  the generated visible title (string property or rich `label` slot) at that semantic level;
  invalid untyped values retain level 3, while `none` keeps visual title text without heading
  semantics. A direct light-DOM heading retains its own native/ARIA level, and so does a heading
  element (`h1`–`h6` or `role="heading"`) slotted into `label`: the title wrapper (a block `div`)
  then drops its own role and `aria-level`, re-checked whenever the slot's content changes.
- `heading?: string` — legacy visible-title fallback, after the `label` slot and `label` property;
  it has no effect when a direct light-DOM heading already supplies custom chrome
- `withoutClose: boolean = false` (attribute `without-close`, reflected) — removes the
  localized close (X) button, which renders by default. The legacy `withoutCloseButton` /
  `without-close-button` alias remains accepted (deprecated, not reflected).
- `noHeader: boolean = false` (attribute `no-header`, reflected) — Shoelace's spelling
  (`sl-dialog`'s `no-header`), which suppresses the entire header row
- `withoutHeader: boolean = false` (attribute `without-header`, reflected) —
  Web Awesome's spelling (`wa-dialog`'s `without-header`) for the same header suppression. Both
  names are current upstream spellings, both are read, and neither is deprecated or removable
- `fillBody: boolean = false` (attribute `fill-body`, reflected) — makes `[part="body"]` a column
  flex container whose slotted children share the block space `--lr-dialog-height` (or a drawer
  panel) leaves it.
- `withFooter: boolean = false` (attribute `with-footer`, reflected) — keeps the footer wrapper
  rendered as an SSR/hydration presence hint even before assigned slot content is observable
- `fullscreenNarrow: boolean = false` (attribute `fullscreen-narrow`, reflected) — opt-in
  full-screen layout below a `40rem` viewport width: the panel drops the viewport inset, corner
  radius and size caps, fills the viewport and pads itself with the `--lr-safe-area-*` insets. At
  wider viewports it renders exactly as without the attribute. The `(max-width: 40rem)` breakpoint
  is evaluated with `matchMedia()` and followed live while the dialog is connected.
- `size: LyraSize = 'm'` (reflected) — `'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' |
  'large'`. Panel-width tier, on the shared six-step ladder: `20rem` (`2xs`), `24rem` (`xs`), `28rem`
  (`s`/`small`), `32rem` (`m`/`medium`), `38rem`
  (`l`/`large`), `48rem` (`xl`) — each value feeds `--lr-dialog-max-width`'s private default. An
  explicit `--lr-dialog-width`/`--lr-dialog-max-width` still wins over every tier. The mapped
  `--width` alias is read before `--lr-dialog-width`, for both the width and the default cap, so
  when both reach a dialog `--width` wins, wherever each one is set: a global
  `lr-dialog { --width: 40rem }` beats a per-dialog `--lr-dialog-width`. Size a single dialog
  through `--width` as well when a global `--width` is in play, or use `--lr-dialog-max-width`,
  which is read first for the cap.
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — opt in to a backdrop click closing
  the dialog; Escape and explicit `close()`/`hide()` calls remain available.
- `modal: LyraDialogModalController` (writable, property only) — `activateExternal()` temporarily
  yields focus/Escape ownership to a third-party modal; balanced `deactivateExternal()` resumes it
  without changing `open`
- `returnFocusTo: HTMLElement | (() => HTMLElement | null | undefined) | null = null` (property only) — persistent focus-return target for
  every close (Escape, backdrop, close button, `close()`, `hide()`, `open = false`), for a dialog
  opened from an element that will not be focusable when it closes, such as a menu item hidden
  with its menu. It replaces the opener as the target and writes no ARIA on the element; a per-call
  `show({ returnFocusTo })` wins over it. A target that is disconnected, disabled, inert or
  otherwise unfocusable at close falls back to the opener. A callback can look up a replacement
  element at close, and may run again on a deferred retry. Returning `null` or `undefined` also
  falls back to the opener. The property persists across close and reconnect.

A plain host `aria-label` is the strongest naming override. It changes naming only: mapped title
chrome remains visible. The fallback order appears below.

**Methods:**

- `show(options?: { returnFocusTo?: HTMLElement | (() => HTMLElement | null | undefined) | null }): Promise<void>` — opens the dialog and
  resolves after `lr-after-show`; no-op/veto returns an already-resolved promise.
  `options.returnFocusTo` is the per-call form of the `returnFocusTo` property: it wins over the
  property for this opening only and is forgotten on close; passed while already open, it re-targets
  the pending close, and an explicit `null` there clears it back to the property or the opener.

```js
menuItem.addEventListener('click', () => {
  void dialog.show({ returnFocusTo: () => document.getElementById('menu-trigger') });
});
```
- `hide(): Promise<void>` — identical to `close('api')`, resolving after `lr-after-hide`
- `close(reason: DialogCloseReason = 'api'): Promise<void>` — closes the dialog, returns focus to
  an explicit `returnFocusTo` that can take focus, else whatever had it right before opening, and resolves after `lr-after-hide`. The return is attempted
  as the close begins and, if that attempt could not land (a host commonly hides its own opener
  while the dialog is open and re-shows it in response to `lr-hide`, `lr-close` or
  `lr-after-hide`), again once the exit animation has finished and one animation frame has passed.
  That second pass only acts while focus is still inside the dialog or has fallen to `<body>` —
  focus moved elsewhere in the meantime is never taken back. It also covers an opener that loses
  focus while the host reacts to the close. When the opener sat in a popup that has closed since,
  such as a dropdown's menu row, focus goes to that popup's own return target (the dropdown
  trigger). When the opener was removed, such as a deleted row's button, focus goes to the control that
  took its place, else to the nearest one around it. When none of these can take focus, focus is left where it is. `lr-drawer` inherits the same behavior.
  `DialogCloseReason = 'escape' | 'backdrop' | 'close-button' | 'close-action' | 'api' | 'unmount' | string` —
  `'escape'`/`'backdrop'` are emitted by the dialog's own built-in dismiss triggers;
  `'close-button'` by the built-in header close button (rendered unless `without-close` is
  set); `'close-action'` by a declarative `data-dialog="close"` (or, in a drawer,
  `data-drawer="close"`) action; `'api'`
  covers `close()` with no argument, `hide()`, and `open = false`; `'unmount'` is emitted
  automatically if the dialog is removed from the DOM while still `open` by anything other than its
  own `close()` (a consumer's own cleanup code, a parent re-render that drops it); any other string
  is whatever a caller passes (e.g. a footer Cancel button calling `dlg.close('cancel')`, or
  `confirm()`'s own `'confirm'`/`'cancel'`).

**Events:**

- `lr-show` — cancelable pre-open veto
- `lr-after-show` — opening animation finished
- `lr-initial-focus` — cancelable immediately before the first automatic focus movement. A
  CSS-hidden dialog defers it until rendered; reconnecting the same open activation does not repeat
  it.
- `lr-close-request` — single cancelable proposal before closing with `{ reason: DialogCloseReason }`.
  Covers built-in controls (`'escape'`, `'backdrop'`, `'close-button'`, `'close-action'`),
  `hide()`, `open = false`, and `close()`. Preventing default keeps the dialog open.
- `lr-hide` — non-cancelable notification emitted immediately after a close is accepted (or when an
  open dialog unmounts); detail is `{ reason: DialogCloseReason }`.
- `lr-close` — non-cancelable accepted dismissal with `{ reason: DialogCloseReason }`. It fires
  after `open` becomes false. External removal while open reports `{ reason: 'unmount' }`.
  Filter by event target to distinguish the owning dialog from nested component dismissals.
- `lr-after-hide` — closing animation finished

The two `lr-after-*` events are never cancelable.

**Declarative open and close:** markup alone can drive a dialog, with the same attribute Web
Awesome documents, so migrated markup keeps working:

```html
<button data-dialog="open edit-user">Edit user</button>
<lr-dialog id="edit-user" label="Edit user">
  <p>Form fields</p>
  <button slot="footer" data-dialog="close">Cancel</button>
</lr-dialog>
```

- Activating any element with `data-dialog="open <id>"` calls `show()` on the `<lr-dialog>` with
  that `id`. The id is looked up in the trigger's own tree (its shadow root or document) first, then
  in its document. An id that matches nothing, or matches something other than a dialog, is ignored.
- Activating a descendant with `data-dialog="close"` (including one inside a descendant's open
  shadow root) closes the nearest owning dialog with reason `'close-action'`. A nested dialog
  consumes its own close action, so its parent stays open.
- Both use the ordinary lifecycle, so `lr-show` and `lr-close-request` can veto them.
- Activation is a `click`, so Enter/Space on a native or custom button counts. A `disabled`,
  `aria-disabled="true"` or inert action does nothing, and so does a click whose default was already
  prevented.
- Dialogs register themselves, so a dialog defined under another tag name works the same. One
  delegated document listener per phase serves every dialog and drawer; both are installed when the
  first one connects and removed when the last one disconnects.
- `<lr-drawer>` uses `data-drawer` instead; `data-dialog` never addresses a drawer.

The open sequence is `lr-show` → `lr-initial-focus` (when focus would move) → `lr-after-show`; the
close sequence is `lr-close-request` → state change → `lr-hide` → `lr-close` → `lr-after-hide`.
**`lr-show` and `lr-close-request` fire _before_ the state changes**, so reading
`el.open` inside either handler returns the _old_ value.

`lr-after-show`/`lr-after-hide` settle after the public registry animations `dialog.show` /
`dialog.hide` (panel) and `dialog.overlay.show` / `dialog.overlay.hide` (backdrop). Per-element
registrations win over page defaults; keyframes-only overrides retain the token-derived duration
and easing. Under `prefers-reduced-motion: reduce`, registry timing flattens to zero while the end
frame and lifecycle remain intact. Passing `null` skips native interpolation but still emits the
matching after-event before the method promise resolves. Because dialogs now animate on close too,
`lr-after-hide` is normally deferred by roughly one animation. A removal while open emits
`lr-hide`, `lr-close` (`{ reason: 'unmount' }`) and `lr-after-hide` in that
order, none of them cancelable, since the element is already gone.

**Stacking and the top layer:** an open dialog is promoted into the browser **top layer**, normally
via `popover="manual"`. When an already-open native modal would make it inert, an internal native
`<dialog>` uses `showModal()` instead, preserving the authored host and slots in place. Both paths
escape ancestor stacking contexts and `overflow` clips: a `transform`ed parent, an `isolation: isolate` wrapper or a
`z-index: 2147483647` sticky header can no longer render on top of it or crop it, which no `z-index`
value alone can guarantee. The `z-index` in the stylesheet remains only as the fallback for a user
agent without popover support, and `popover="manual"` is deliberate — light dismiss and Escape stay
this component's own contract rather than the user agent's, where an `auto` popover would close on
the user agent's terms instead. In the ordinary popover path, the host gains a `popover="manual"`
attribute (component-owned bookkeeping — don't set or remove it), any `z-index` you were fighting
with becomes irrelevant, and the panel is no longer clipped by an ancestor's `overflow: hidden`.
Beyond that, the dialog participates in the shared per-document overlay stack: only the topmost
overlay receives Escape, Tab trapping, or backdrop dismissal, while overlays beneath stay open until
the top one closes.

**Slots:** default (the dialog body), `label` (rich header content — an element, markup, anything;
rendered inside `[part="heading"]` and used as the panel's accessible name, winning over the
plain-string `label` and legacy `heading` properties), `header-actions` (extra header controls,
rendered in the header row _before_
the built-in close button), `footer` (action buttons, rendered in a bottom row, hidden entirely when
empty). A wrapper's forwarding `<slot>` child fills `label`, `header-actions` or `footer` only with
what it actually renders (its assigned content or its own fallback), so an empty forward adds no
empty row.

**CSS parts:** `base`; `backdrop overlay`; `panel dialog`; `header`; `heading title label`;
`header-actions`; `close-button close-button__base close-button-control close-button__button`; `body`; `footer`.
Names grouped together are additive aliases on the same functional node, so a mapped
`::part(title)` rule styles the same visible title as Lyra's `::part(heading)`.
The close button is one native `<button>` painted from the shared `--lr-icon-button-*` tokens, so all
four of its part names style the same painted surface. Importing `<lr-dialog>` or `<lr-drawer>` does
not register `<lr-icon-button>`; import that component where an application uses it.

**The body is keyboard-reachable while it overflows.** `[part="body"]` is the element that scrolls
(the panel itself clips with `overflow: hidden`, so header and footer stay in view without a rule of
your own), so it carries `tabindex="0"` **only while its content actually overflows**. A short body keeps `tabindex="-1"` and never
becomes a gratuitous stop, and so does a body set to `--lr-dialog-body-overflow: hidden`, which
hands scrolling to its content. Resize and content changes update the body's tabindex as its overflow
changes; `<lr-drawer>` uses the same behavior.

It takes focus like any other stop, so it styles like one: `::part(body):focus-visible` draws the
standard `--lr-focus-ring-*` ring, inset (`outline-offset` is negative) because the body is flush
with the panel edges, where an outset ring would be clipped or would collide with the header rule.
Restyle it through `::part(body)` as usual; do not remove the outline without replacing it.

It never steals initial focus from real content: an `[autofocus]` element wins, then the first
focusable control _inside_ the body, and the body itself is used only when there is nothing else to
focus. So a dialog full of form controls focuses its first control, and a dialog full of text is scrollable with the arrow keys, Page Up/Down and Home/End once Tab reaches it.

**Border reaches the close button the same way background/color/radius do.** The native `<button>`
close control has no border by default. Only `--lr-icon-button-border`, `--lr-icon-button-hover-border`
and `--lr-icon-button-active-border` give it one; there is no `--lr-dialog-close-*` border property.
Setting those custom properties on this element or an ancestor therefore styles the close control's
border directly through ordinary inheritance, the same way background, color and radius tokens do.
Size remains the one exception that does not cross this way: set `--lr-icon-button-size-scope` (or
the application-wide `--lr-theme-icon-button-size`) on this element or an ancestor, never
`--lr-icon-button-size`, which every Lyra element re-declares on its own host.

The close button reads `--lr-icon-button-radius`, `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`,
`--lr-icon-button-active-bg`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`,
`--lr-icon-button-active-color`, `--lr-icon-button-border`, `--lr-icon-button-hover-border` and
`--lr-icon-button-active-border`. Unset, the colors fall back to `--lr-dialog-close-color`,
`--lr-dialog-close-hover-color` and `--lr-dialog-close-hover-bg`.

**Themeable custom properties:** mapped aliases are `--backdrop-filter`, `--backdrop-color` (alias of `--lr-dialog-overlay-color`, which wins when both are set), `--width`, `--spacing`,
`--header-spacing`, `--body-spacing`, `--footer-spacing`, `--show-duration`, and
`--hide-duration`. The individual region properties override `--spacing`; mapped properties in
turn fall back to the retained Lyra tokens: `--lr-dialog-overlay-color` (default
`var(--lr-color-overlay)` —
the backdrop scrim color), `--lr-dialog-backdrop-filter` (default `none` — a `backdrop-filter` on
the scrim, e.g. `blur(3px)`, for a frosted-glass treatment over the page behind it),
`--lr-dialog-width` (default `auto` — the panel shrink-wraps to content; set it for an assertive
width instead), `--lr-dialog-max-width` (default `var(--lr-dialog-width, var(--_lr-dialog-max-width))`
— the panel's max-inline-size cap, applied as
`min(var(--lr-dialog-max-width, var(--lr-dialog-width, var(--_lr-dialog-max-width))), 100%)`, where
the private `--_lr-dialog-max-width` is the `size` property's own tier value (`32rem` at the `m`
default, unchanged); when
`--lr-dialog-width` is set but `--lr-dialog-max-width` is left at its default, the cap falls back to
the requested width itself — not the tier default — so an assertive width isn't silently clipped;
the viewport is still a hard limit either way), `--lr-dialog-max-height` (default `100%` — the
panel's max-block-size cap, the block-axis twin of `--lr-dialog-max-width`, applied as
`min(var(--lr-dialog-max-height, 100%), 100%)` so the viewport stays a hard limit),
`--lr-dialog-viewport-inset` (default `var(--lr-space-l)` — the gap between the viewport edges and
the panel on all four sides; the `--lr-safe-area-*` insets still win where larger; replaces the
`::part(dialog) { max-block-size }`-style overrides), `--lr-dialog-height` (default `auto` — the panel
shrink-wraps to content on the block axis; always capped at
`100%`, i.e. the viewport, like every other panel dimension). With it set, `[part="body"]`'s own
`flex: 1 1 auto` is what actually gives slotted content a definite, fillable block size:
`[part="header"]` and `[part="footer"]` keep their natural size and only `[part="body"]` grows or
shrinks into the remaining space, matching `--lr-dialog-width`'s pairing with `--lr-dialog-max-width`
on the other axis. Add the `fill-body` attribute to make `[part="body"]` a column flex container
whose slotted children grow into that remaining space (`min-block-size: 0`), so an expanded chart,
preview or editor fills the dialog without a `::part(body)` rule; light-DOM rules on a slotted child
still win, so `flex: none` keeps a heading or toolbar at its natural size. On `<lr-drawer>`,
`fill-body` also restores the body growth the drawer otherwise opts out of.
`--lr-dialog-heading-color` (default `inherit`), `--lr-dialog-heading-font-size` (default `inherit`), `--lr-dialog-heading-font-weight` (default
`var(--lr-font-weight-semibold)`), `--lr-dialog-heading-letter-spacing` (default `normal`) and
`--lr-dialog-heading-font-family` (default `var(--lr-font-heading)`) style the visible header title (`[part~="heading"]`), including
`confirm()`'s, and `--lr-dialog-heading-line-height` (default `inherit`) sets its line height.
`--lr-dialog-color` (default `var(--lr-overlay-color, inherit)`) sets the panel's text colour,
`--lr-dialog-header-bg` (default `transparent`) sets the header row's background fill, `--lr-dialog-close-color` (default `var(--lr-color-text-quiet)`), `--lr-dialog-close-hover-color` (default `var(--lr-icon-button-color, var(--lr-color-brand))`) and `--lr-dialog-close-hover-bg` (default `var(--lr-color-brand-quiet)`) style the built-in close button's resting/hover/press foreground and hover/press background without cascading `--lr-icon-button-*` into slotted body buttons,
`--lr-dialog-close-size` (default `var(--lr-icon-button-size)`, never below `1.5rem`) and
`--lr-dialog-close-radius` (default `var(--lr-overlay-radius, var(--lr-radius-container))`) size and round that button alone, and
`--lr-dialog-header-wrap` (default `wrap`) controls `flex-wrap` on the header row.
`--lr-dialog-header-border` (default `var(--lr-border-width-thin) solid var(--lr-dialog-divider-color)`)
is the header's bottom rule as a border shorthand (`none` removes it; the footer rule keeps
`--lr-dialog-divider-color`), and `--lr-dialog-body-overflow` (default `auto`) is the body's
`overflow`, for example `hidden` when slotted content manages its own scrolling. `--lr-dialog-spacing` (default `var(--lr-space-l)` —
the padding inside `[part="body"]` and the _inline_ padding of the header and footer rows),
`--lr-dialog-spacing-block` (default `var(--lr-space-m)` — the _block_ padding of the header and
footer rows, which are tighter than the body by default), `--lr-dialog-panel-duration` (default
`var(--lr-duration-base)` — the panel's enter/exit animation duration) and
`--lr-dialog-backdrop-duration` (default `var(--lr-duration-fast)` — the backdrop's fade duration).
The panel paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-highest)`
— the panel fill), `--lr-overlay-border` (default `var(--lr-color-border-subtle)` — the panel edge and the
header's and footer's dividing rules unless `--lr-dialog-divider-color` is set), `--lr-overlay-radius` (default `var(--lr-radius-container)` — the panel
corner and the close button's) and `--lr-overlay-shadow-modal` (default `var(--lr-shadow-xl)` — the
panel's elevation). None is declared on `:host`, so one declaration on `:root` (or on any ancestor,
to scope it) retints the dialog together with every popup opened from it. Two dialog-scoped hooks
split the panel from that family: `--lr-dialog-panel-bg` (default: the `--lr-overlay-surface` chain)
fills this panel only, so popups, menus and listboxes opened inside the dialog keep the overlay
surface, `--lr-dialog-radius` (default `var(--lr-overlay-radius, var(--lr-radius-container))`) rounds
this panel only, and `--lr-dialog-divider-color` (default: the `--lr-overlay-border` chain) colours the
header's and footer's dividing rules apart from the panel edge. The modal tier is a
separate name from `--lr-overlay-shadow-anchored`, which anchored popups read, so raising popups
never raises dialogs.

**Surface treatment.** The panel follows the style system's surface axis like other floating chrome.
With no surface chosen anywhere — no `data-lr-surface`, no `setLyraStyle({ surface })`, and either
no theme stylesheet or `theme.css` — it paints the built-in profile's Glass: the fill at
`--lr-theme-surface-opacity` (default 60%) over a 12px backdrop blur. The blur sits on an internal
layer behind the panel content, so `getComputedStyle(panel).backdropFilter` reads `none` even while
the backdrop is blurred; translucency never appears without that blur. `theme-core.css` defaults to
Solid instead. For an opaque panel set `data-lr-surface="solid"` on the element or call
`setLyraStyle({ surface: 'solid' })`; both work without a theme stylesheet. The attribute on a
wrapper or on `<html>` needs `theme.css` or `theme-core.css`, which carry the rules for scopes:
`tokens-root.css` and the built-in token layer do not. Reduced transparency, increased contrast and
forced colours paint it opaque too. `<lr-drawer>` behaves the same way.

Otherwise the shared tokens the panel and its chrome read include the `--lr-size-20rem` /
`-24rem` / `-28rem` / `-32rem` / `-38rem` / `-48rem` width ladder behind `size`, `--lr-space-l`,
`--lr-space-m`, `--lr-space-s` and `--lr-space-xs` (spacing defaults), the `--lr-safe-area-*` insets
on the fixed frame, `--lr-color-overlay` (the scrim default), `--lr-color-text-quiet`,
`--lr-color-brand` and `--lr-color-brand-quiet` with `--lr-color-mix-partner`/`--lr-color-mix-active`
(the close button's foreground and its hover/pressed fills), `--lr-border-width-thin`,
`--lr-icon-button-size` (the close button's hit-area floor), `--lr-focus-ring-width`,
`--lr-focus-ring-color`, `--lr-focus-ring-offset`, `--lr-font-weight-semibold`,
`--lr-transition-fast`, and `--lr-layer-modal` behind `--lr-overlay-stack-index` (whose starting
base tier can be raised with `--lr-overlay-stack-base`, default `1000`, so overlays stack above
host-application fixed layers). Under `forced-colors: active`, dialog and drawer panels paint
explicit `Canvas` fill, `CanvasText` foreground, and a visible `CanvasText` border.

**Optional peer deps:** none.

```html
<lr-dialog id="dlg" heading-level="2">
  <span slot="label">Delete item?</span>
  <button slot="header-actions" type="button">Help</button>
  <p>This cannot be undone.</p>
  <div slot="footer">
    <button id="cancel" type="button">Cancel</button>
    <button id="confirm" type="button">Delete</button>
  </div>
</lr-dialog>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-dialog.js";

  const dlg = document.getElementById("dlg");
  // Listeners first: `lr-show` is emitted synchronously inside show().
  dlg.addEventListener("lr-show", () =>
    console.log("opening; el.open is still", dlg.open)
  );
  dlg.addEventListener("lr-after-show", () =>
    console.log("enter animation done")
  );
  dlg.addEventListener("lr-close", (e) =>
    console.log("closed:", e.detail)
  );
  dlg.addEventListener("lr-after-hide", () =>
    console.log("exit animation done")
  );
  document
    .getElementById("cancel")
    .addEventListener("click", () => dlg.close("cancel"));
  await dlg.show(); // identical state change to dlg.open = true; settles after lr-after-show
</script>
```

A dialog with no chrome of Lyra's own, animating faster and blurring the page behind it:

```html
<lr-dialog
  without-header
  aria-label="Preview"
  light-dismiss
  style="--lr-dialog-backdrop-filter: blur(4px); --lr-dialog-panel-duration: 120ms;
         --lr-dialog-backdrop-duration: 80ms; --lr-dialog-spacing: 0"
>
  <img src="/poster.jpg" alt="Poster" />
</lr-dialog>
```

Accessible naming and visible title are separate. Naming precedence is: (1) host `aria-label`, by
attribute presence including an explicitly empty value, (2) the copied text of an unslotted direct
light-DOM heading, then (3) the shadow-owned visible title wrapper.
Visible-title precedence is the rich `label` slot, then the mapped `label` property, then legacy
`heading`. The direct-heading case copies text because an IDREF cannot cross from the panel's shadow
tree to a light-DOM heading; the mapped title wrapper can use `aria-labelledby` because it lives in
the same shadow root. `no-header`/`without-header` removes the mapped title, so custom-chrome dialogs
should provide a direct heading or a host `aria-label`.

**Known gotchas:**

- `role="dialog"`/`aria-modal="true"` are only present on `[part="panel"]` while `open` is `true` —
  inspecting closed markup won't show them.
- An `[autofocus]` element anywhere in the slotted content takes initial focus instead of the first
  focusable element, including one inside a slotted custom element's own open shadow root — so
  `<lr-input autofocus>` behaves like `<input autofocus>`. With nothing marked, the first focusable
  element still wins, unchanged.
- `lr-initial-focus` is the veto point for Lyra's automatic focus move. It fires once per logical
  open, only when the rendered panel is ready to receive focus; canceling it does not disable the
  trap or later focus return.
- In the ordinary popover path, the host gains a `popover="manual"` attribute and keeps it —
  only top-layer membership (`:popover-open`) tracks `open`, not the attribute — and carries
  `data-closing` for exactly as long as the exit animation runs (pointer events are dead for that
  window, so a dismissing dialog can't swallow a click meant for the page underneath). Both are
  component-owned bookkeeping — don't set or remove them.
- Heading detection observes child, subtree, and character-data changes, so mutating an
  already-slotted direct heading's text updates the copied panel `aria-label` live.
- Only _unslotted direct_ children are scanned for a heading — one nested several layers deep,
  inside a slotted custom element's own shadow root, or carrying a `slot` attribute, is left to the
  consumer to label explicitly via `label` or the `label` slot.
- A reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if `open` was still `true` across the
  move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in between, so
  `willUpdate()` alone wouldn't otherwise notice.
- Tab-trap focus order follows the default (body) slot, then the `footer` slot — the same order the
  flattened tree already tabs through — and is resolved shadow-piercingly, so a slotted custom
  element's real focusable target inside its own shadow root is found even though the host tag
  itself isn't a native focusable element.

### `confirm()`

A drop-in async replacement for `window.confirm()`, built on `<lr-dialog>`.

```ts
import { confirm } from "@aceshooting/lyra-ui/components/overlays/dialog/confirm.js";

const ok = await confirm({
  title: "Delete conversation?",
  description: "This cannot be undone.",
  confirmLabel: "Delete",
  variant: "danger",
});
if (ok) deleteConversation();
```

`confirm(options: ConfirmOptions): Promise<boolean>` where
`ConfirmOptions = { title: string; description?: string; confirmLabel?: string /* = 'Confirm' */; cancelLabel?: string /* = 'Cancel' */; variant?: 'neutral' | 'danger' /* = 'neutral' */; size?: LyraSize /* = 'm' */; headingLevel?: LyraHeadingLevel /* = '2' */; className?: string; ownerDocument?: Document /* = document */ }`.

Resolves `true` only when the confirm button is pressed — Escape, a backdrop click, and the cancel
button all resolve `false`. It sets `lightDismiss = true` on its transient dialog explicitly, so the
backdrop-click branch works, and `withoutClose = true`, so it renders no header close button. Mounts a
transient `<lr-dialog>` on `document.body` for the duration
of the call and removes it after its exit animation, rather than reusing a persistent page-level region
(contrast `lr-toast`'s `toaster.ts`). It remains interactive above an already-open native modal through
`lr-dialog`'s native modal carrier; accepting or dismissing the confirmation leaves that modal open. Concurrent calls are distinct dialogs in the shared overlay
stack, each tied to its own returned promise. `title` becomes the dialog's own header title
(`label`), rendered in `[part~="heading"]` at `headingLevel` and naming the dialog; `size` sets the
dialog's width tier and `className` adds classes to the transient `<lr-dialog>`. `description`, if
provided, becomes a direct light-DOM `<p data-lr-confirm-description>` whose quiet-colour and
zero-margin defaults have zero specificity, so any application rule wins.

**Styling surface.** Both actions are `<lr-button>` elements in the `footer` slot, so every
`--lr-button-*` token, look and density applies: cancel is `variant="neutral" appearance="outlined"`,
confirm is `appearance="accent"` with `variant="brand"`, or `variant="danger"` for
`variant: 'danger'`. Each carries `data-lr-confirm-action="cancel" | "confirm"`. Scope overrides
with `className`:

```css
.app-confirm { --lr-dialog-heading-font-size: var(--lr-font-size-lg); --lr-button-radius: var(--lr-radius-pill); }
```

**Known gotchas:**

- Every dismissal path (confirm button, cancel button, Escape, backdrop click) funnels through
  `<lr-dialog>`'s own `close()`/`lr-close` event, so there is exactly one place that
  resolves the promise and tears the dialog down — a consumer never needs to (and shouldn't) call
  `.remove()` itself. `lr-close` is not cancelable: veto a dismissal through `lr-close-request`,
  which leaves `confirm()` pending and mounted.
- The neutral confirm button pairs `--lr-color-on-brand` with `--lr-color-brand`; the danger
  variant pairs `--lr-color-on-danger` with `--lr-color-danger`. Each of those resolves through its
  variant's row of the semantic grid (`--lr-color-<variant>-fill-loud` /
  `--lr-color-<variant>-on-loud`), which in turn reads the matching `--lr-theme-color-*` hook and
  falls back to the shared neutral ramp — so retheming the grid retints the confirm button with no
  `::part()` rule, in light and dark alike.
- Importing `confirm` is side-effect free and does not load `<lr-dialog>` or `<lr-button>`. The
  first call imports and registers both, so the dialog mounts asynchronously: never query for it in
  the same task as the call. A failed import rejects the promise; the next call retries.
- `ownerDocument` mounts the dialog into another document (an iframe or popup). That window must
  have the Lyra dialog and button elements registered; otherwise the promise rejects with a
  `TypeError`, before anything is loaded or registered in the calling window. Labels resolve their
  language from that document's body.

### `prompt()`

A drop-in async replacement for `window.prompt()`, and the text-entry sibling of `confirm()`, with
the same module conventions.

```ts
import { prompt } from "@aceshooting/lyra-ui/components/overlays/dialog/prompt.js";

const name = await prompt({
  title: "Rename conversation",
  label: "Name",
  value: conversation.name,
  validate: (value) => (value.trim() ? null : "Enter a name"),
});
if (name !== null) renameConversation(name);
```

`prompt(options: PromptOptions): Promise<string | null>` where
`PromptOptions = { title: string; label: string; description?: string; value?: string /* = '' */; placeholder?: string; validate?: (value: string) => string | null | undefined; confirmLabel?: string /* = 'Confirm' */; cancelLabel?: string /* = 'Cancel' */; size?: LyraSize /* = 'm' */; headingLevel?: LyraHeadingLevel /* = '2' */; className?: string; ownerDocument?: Document /* = document */ }`.

Resolves the submitted string when the confirm button is pressed or Enter is pressed in the field,
and `null` on Escape, a backdrop click, the cancel button or removal. The body holds one labelled
`<lr-input data-lr-prompt-field>` (`label` names it) that starts with `value` and takes focus when
the dialog opens, through the dialog's own `lr-initial-focus` hand-off. Submitting runs
`validate(value)` first: a returned non-empty message becomes the field's `errorText` (announced
and `aria-invalid="true"`), the field keeps focus and the dialog stays open; typing clears it, and
`null`, `undefined` or `''` accepts the value. The message is rendered as given, so localize it in
the caller. The default action labels resolve the shared `'confirm'` and `'cancel'` messages
through the active locale, exactly as `confirm()`'s do.

Everything else matches `confirm()`: a transient `<lr-dialog>` on `document.body` with
`lightDismiss` on and no header close button, removed after its exit animation; `title` is the
header title at `headingLevel`; `size` and `className` are forwarded; dismissal funnels through
`close()`/`lr-close`, so an `lr-close-request` veto keeps it open; focus returns to the
opener once it settles. Actions are `<lr-button>` elements in the `footer` slot carrying
`data-lr-prompt-action="cancel" | "confirm"`, and `description` becomes a zero-specificity
`<p data-lr-prompt-description>` above the field, so `--lr-dialog-*`, `--lr-input-*` and
`--lr-button-*` tokens scoped through `className` all apply. Importing `prompt` is side-effect
free; the first call imports and registers `<lr-dialog>`, `<lr-input>` and `<lr-button>`, so the
dialog mounts asynchronously, and `ownerDocument` works as for `confirm()`.

---
