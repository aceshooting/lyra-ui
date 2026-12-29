## `lr-app-rail`

The `lr-app-rail` styling hooks include `--lr-app-rail-toggle-color`, `--lr-app-rail-toggle-bg`, `--lr-app-rail-toggle-border`, `--lr-app-rail-pin-color`, `--lr-app-rail-pin-pressed-bg`.

The collapsed mobile toggle can float over content without a `::part(toggle)` rule:
`--lr-app-rail-toggle-position` (default `static`; set `fixed`) with
`--lr-app-rail-toggle-inset-block-start` and `--lr-app-rail-toggle-inset-inline-start`, each added to
the device safe-area inset on that logical edge and mirrored under RTL. `--lr-app-rail-toggle-size`
(default `auto`) sets its square size, never below `--lr-icon-button-size`, and
`--lr-app-rail-toggle-radius` (default `var(--lr-radius)`) its corners. The open panel's in-panel
close row ignores the placement hooks.

```html
<lr-app-rail style="--lr-app-rail-toggle-position: fixed; --lr-app-rail-toggle-inset-block-start: var(--lr-space-s); --lr-app-rail-toggle-inset-inline-start: var(--lr-space-s); --lr-app-rail-toggle-radius: var(--lr-radius-pill)"></lr-app-rail>
```

The mobile navigation remains interactive when opened outside an existing native `dialog.showModal()`. An internal native modal surface preserves the authored host and content; Escape, close vetoes, and focus return keep their usual behavior. Ordinary inline rendering is unchanged.

A responsive navigation rail, and the library's application sidebar, that adapts across three presentations as the _viewport_ narrows (not
this element's own inline size): `'full'` (nav items show icon + label, inline), `'icon-only'` (a
narrower inline rail, icons only), and `'mobile'` (hidden behind a toggle button; opening it shows a
focus-trapped floating overlay over the page). First-party invention (no `wa-*`/`sl-*` counterpart).
Breakpoints are viewport-width `matchMedia()` queries against `icon-only-breakpoint`/
`mobile-breakpoint`, not a `ResizeObserver` on this element — presentation tracks the actual device/
window width the way a native OS shell's navigation does, not however much horizontal space a
particular layout happens to give it. `[part="base"]` (the inline `'full'`/`'icon-only'`
presentation) and `[part="panel"]` (the mobile overlay) are the _same_ element promoted in place
across modes (mirrors `<lr-widget>`'s fullscreen mode) — never both at once, and slotted nav
content is never duplicated.

In mobile mode the closed `[part="panel"]` has no shadow and parks one pixel beyond the inline-start
edge, including at fractional widths. The open-only `--lr-app-rail-panel-shadow` defaults to
`var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`. Elevation snaps with the open state while the panel slides. Only real open/close
changes animate: runtime direction changes and entering mobile mode leave a closed panel parked
without a sweep. Closed content remains inert. Keep the rail outside ancestors establishing a fixed
containing block (`transform`, `filter`, `will-change: transform`, or layout/paint containment),
because geometric parking otherwise follows that ancestor's edge instead of the viewport.

Opting in to `resizable` adds a continuously draggable width for the `'full'` state: a
`[part="resizer"]` handle (pointer-drag, Left/Right-arrow keyboard stepping, RTL-aware, and Home/End
to jump to the minimum/maximum; keys with Alt, Ctrl or Meta are left to the browser) clamped to
`[minRailWidth, maxRailWidth]`. Set `storageKey` (attribute `storage-key`) to persist the fields
selected by `persist` to `localStorage` under `lr-app-rail:${storageKey}` and restore them on the
next mount (mirrors `lr-multi-split`'s `storage-key`; effective `mode` is breakpoint-derived and never
persisted). The backward-compatible allowlist is `open width`; use
`persist="width preferred-mode"` for durable layout preference without restoring the transient
mobile overlay. Without a `storageKey` there is no persistence — listen for `lr-rail-resize` and
persist its committed `widthPx` yourself. Listen for the preceding cancelable
`lr-rail-resize-request` event when a host needs to veto a proposed width.
`preferredMode` separately lets a host manually prefer `'full'`/`'icon-only'` for the non-mobile
breakpoint axis (e.g. a user's own collapse toggle) while `mobile-breakpoint` continues to be tracked
automatically regardless — it's only consulted while `forceMode` is `'auto'` or unset; an explicit
`forceMode` value takes priority on that same axis. A `preferredMode` restored from `localStorage` on mount is
observable the same way a live change is: it fires `lr-mode-change` too (see **Events** below),
letting a consumer that syncs app chrome to the rail's mode pick up the restored value on load.

**Properties:**

- `frame?: LyraFrame` — optional `'card'` floating frame or `'plain'` edgeless inline surface.
  Unset retains the flush rail. Unknown values clear the attribute. In mobile mode framing is inert.
- `triggerCollapses: boolean = false` (attribute `trigger-collapses`) — extend the `trigger`/`for`
  association to full/icon-only modes, managing `aria-expanded`, `aria-controls` and
  `aria-keyshortcuts`. Wire the trigger's click to `toggle()`. Independent of `collapsible`, which
  alone decides whether the built-in collapse control renders.
- `hotkey: string = ''` — optional chord such as `mod+b`, `ctrl+b`, `meta+b`, or `alt+b`.
  Requires a non-Shift modifier. Removing the attribute restores the empty default. See the shortcut
  behavior below.

- `mode: LyraAppRailMode` (custom accessor, reflected, read-only as of 9.0.0) — always resolves to
  one of the three real modes (`'full'|'icon-only'|'mobile'`), never `'auto'`; assigning it now
  throws (`el.mode = 'icon-only'` -> TypeError).
- `forceMode?: 'full' | 'icon-only' | 'auto'` (attribute `force-mode`, not reflected) — replaces `mode`'s
  former write side as of 9.0.0. Assigning `'full'`/`'icon-only'` pins the non-mobile axis, so the
  element stops responding to `icon-only-breakpoint`; assigning `'auto'` (or leaving it unset)
  releases the pin and resumes automatic viewport tracking. `'mobile'` can never be force-pinned
  here, and the pin never suppresses it: while `mobile-breakpoint` matches, `mode` reports
  `'mobile'`, and leaving that breakpoint restores the pinned mode. This mirrors `preferredMode`'s
  scope below. Widen `mobile-breakpoint` for a guaranteed-mobile state, or set
  `mobile-breakpoint="0px"` for a rail that never goes mobile. Settable via the
  `force-mode` attribute too (`force-mode="icon-only"`, `force-mode="auto"`).
- `iconOnlyBreakpoint: string = '960px'` (attribute `icon-only-breakpoint`) — any valid CSS length,
  used directly in a `(max-width: ...)` media query; below it the rail switches from `'full'` to
  `'icon-only'`.
- `mobileBreakpoint: string = '600px'` (attribute `mobile-breakpoint`) — same mechanism; below it the
  rail switches from `'icon-only'` to `'mobile'`. Should be smaller than `iconOnlyBreakpoint` to
  produce all three states as the viewport narrows.
- `open: boolean = false` (reflected) — whether the mobile floating overlay is shown. Only meaningful
  while `mode` is `'mobile'`; leaving mobile mode closes it so a later mobile transition cannot
  restore a stale modal. Set this directly, or use the built-in toggle button — there is no separate
  `show()`/`hide()` pair.
- `label?: string` — optional accessible name for the rail's navigation landmark and mobile dialog.
  A blank or whitespace-only string is treated as unset and uses the localized navigation
  fallback. A host-level `aria-label` attribute (including an explicit empty
  value) takes precedence.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — the host `aria-label` as a
  property; overrides `label` and the localized default on the landmark and the mobile dialog. An
  empty property leaves the rail unnamed only while no non-empty host `aria-label` is set; a
  non-empty host attribute always wins.
- `preferredMode?: 'full' | 'icon-only' | null` (attribute `preferred-mode`) — manually prefers
  `'full'` or `'icon-only'` for the non-mobile breakpoint axis, while `mobile-breakpoint` continues to
  be tracked automatically regardless — e.g. a user's manual collapse toggle that should still yield
  to a genuinely too-narrow-for-any-inline-rail viewport. Only consulted while `forceMode` is
  `'auto'` or unset (see above); an explicit `forceMode` value takes full priority.
  Unset (the default) reproduces the original breakpoint-only behavior exactly. Any other
  value, including an empty string or `'mobile'` (written directly or restored from storage), is
  treated as unset.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — forwards `top-layer` to every
  descendant `<lr-app-rail-item>` (its icon-only label flyout; see the `<lr-popover>` `topLayer`
  documentation in `llms/components/lr-popover.md`) so one attribute covers the rail. An item's
  own `top-layer` is never overwritten; either one promotes.
- `collapsible: boolean = false` (reflected) — opts in a desktop collapse control rendered inside
  `[part="header"]`. It flips the rail between its `'full'` and `'icon-only'` presentations by
  writing `preferredMode`, so the `mobile-breakpoint` keeps being tracked automatically and a
  genuinely too-narrow viewport still wins. The control is not rendered at all while `mode` is
  `'mobile'`, and `[part="header"]`'s layout is unchanged when this is unset. The collapse survives
  a reload only when `storage-key` is set AND `persist` includes `preferred-mode` — the default
  `persist` is `open width`, which does not. Pair them: `persist="width preferred-mode"`. Either
  route announces itself through the existing `lr-mode-change` event; there is no new event.
- `autoHide: boolean = false` (reflected, attribute `auto-hide`) — opts the desktop rail into an
  auto-hide ("peek") mode. The rail rests as the `'icon-only'` strip (an unset `preferredMode` reads
  as `'icon-only'` instead of following `icon-only-breakpoint`; `preferredMode` and `forceMode` keep
  their meaning). While a non-touch pointer moves inside the strip, or keyboard focus enters it, the
  rail expands to full width as an overlay: the strip's inline footprint stays in the layout, so the
  content beside it never reflows, and the expansion grows toward the inline end and mirrors under
  RTL. It collapses back once the pointer has left and keyboard focus is no longer inside, after
  `peekCloseDelay`; Escape closes it at once and it stays closed until the pointer and focus have
  both left. Touch pointers and boundary events fired with no movement (a cursor resting where the
  page loaded) never open it, and pointer-originated focus (a click) does not hold it open. The rail
  docks at full width only while pinned: the built-in `[part="pin-button"]` writes
  `preferredMode`, so it persists through `storage-key` with `persist` including `preferred-mode`
  (the default `persist` does not, so set `persist="preferred-mode"`). The mobile presentation is
  unchanged, `[part="collapse-toggle"]` is not rendered while this is set (the pin replaces it),
  `mode` stays `'icon-only'` while peeking, and the resizer is hidden until pinned. Unset leaves auto-hide off.
- `peekOpenDelay: number = 150` (attribute `peek-open-delay`) — milliseconds a moving pointer must
  stay inside the strip before it peeks open; keyboard focus opens it at once. Non-finite values use
  the default and negative values clamp to `0`.
- `peekCloseDelay: number = 300` (attribute `peek-close-delay`) — milliseconds the peek stays open
  after the pointer left and keyboard focus is no longer inside. Non-finite values use the default
  and negative values clamp to `0`.
- `peeking: boolean` (read-only getter, reflected `peeking` attribute) — whether the `auto-hide`
  rail is currently expanded as a temporary overlay. Always `false` while `auto-hide` is unset or the
  rail is pinned (`'full'`) or `'mobile'`. Disconnecting resets it silently.
- `withoutToggle: boolean = false` (reflected, attribute `without-toggle`) — suppresses the built-in mobile
  `[part='toggle']` hamburger/OPEN button, for a consumer that already owns an external mobile-menu
  trigger wired to this rail's own `open` property (pair it with `trigger`/`for` below so focus
  still returns to that external trigger on close). `false` (the default) reproduces the exact
  existing output. This does not remove the button once the overlay is open: at that point it has
  been reparented inside the trapped `[part="panel"]` (see the CSS parts entry below) as the
  panel's only in-panel dismiss control, and hiding it there too would leave the open panel with no
  in-panel way to close it at all besides Escape/backdrop.
- `withoutHeader: boolean = false` (reflected, attribute `without-header`) — hides `[part="header"]`
  unconditionally, including its border and padding, even when header content is slotted or
  `collapsible`/`auto-hide` is set. When unset and neither `collapsible` nor `auto-hide` shows a
  header control, `[part="header"]` also collapses automatically if every slotted `header` child
  carries `hidden`.
- `withoutClose: boolean = false` (reflected, attribute `without-close`, the same
  spelling as `lr-dialog`; legacy `withoutCloseButton` / `without-close-button` deprecated and
  un-reflected) — hides that built-in close control inside the open mobile overlay, for
  an application that renders its own close control in the panel. Only the open-state control is
  hidden: the closed-state toggle still renders (unless `without-toggle` is also set), and Escape,
  a backdrop click and focus return to the opener keep working. The application's own control must
  dismiss the overlay, e.g. with `rail.open = false`; without one, Escape and the backdrop are the
  only dismiss paths. No effect outside `'mobile'` mode. Slotted content styles itself for the
  overlay from the reflected `mode` and `open` attributes:

  ```html
  <style>
    .own-close { display: none; }
    lr-app-rail[mode='mobile'][open] .own-close { display: inline-flex; }
  </style>
  <lr-app-rail without-close>
    <span slot="header">Acme <button class="own-close" type="button">Done</button></span>
    …
  </lr-app-rail>
  ```

  ```js
  rail.querySelector('.own-close').addEventListener('click', () => { rail.open = false; });
  ```
- `trigger: HTMLElement | null = null` (attribute: false) — direct reference to an external element
  that opens this rail's mobile overlay (e.g. an application-chrome hamburger button used together
  with `withoutToggle`). When set (or resolved through `for`), closing the overlay by any path —
  Escape, backdrop click, a nav-item click, or the built-in toggle itself — returns focus to it, the
  same guarantee the built-in toggle's own click already gets. The return is attempted as the
  overlay closes and, if that attempt could not land (a host commonly keeps its own menu button
  `visibility: hidden` while the drawer is open and re-shows it from its own render in response to
  `lr-toggle`), again once the close's update has completed and one animation frame has passed, so
  the host's re-render has applied. That second pass only acts while focus is still inside the rail
  or has fallen to `<body>` — focus moved elsewhere in the meantime is never taken back — and
  focuses the first candidate that can actually hold focus: the trigger, then the element that held
  focus when the overlay opened (none when focus was on `<body>`), then the built-in
  `[part='toggle']` (unavailable under `withoutToggle`), then the rail host, and finally
  `focusFallback` when set; when none of them can take focus (the host hidden, or inert — under an
  inert ancestor or behind a stacked modal), focus is left where it is. The host
  temporarily receives `tabindex="-1"` only when it has no authored tabindex; the temporary
  attribute is removed once focus moves off the host or the rail disconnects, while a blur caused
  only by the window or tab losing system focus (the host stays the focused element) leaves it in
  place, so focus is still on the host when the window regains focus. Needed because a consumer's
  own JS-driven `open = true` never focuses anything, and even a real click does not reliably focus
  its target in every browser. Resolved when the overlay opens and again when it closes, so
  reassigning it (or `for`) while the overlay is open changes where focus returns; when the
  association no longer resolves at close, the target resolved at open still applies. Read alongside
  `for`; this direct reference wins when both resolve to different elements. Unset (the default,
  `null`), no external element is a return candidate: a close still returns focus to the built-in
  toggle when its own click opened the overlay, otherwise to the element that held focus at open,
  and the deferred pass still runs over its remaining candidates (that element, the built-in toggle,
  the rail host, then `focusFallback`) — only the trigger candidate depends on the association. The
  resolved trigger
  also receives `aria-expanded` (rendered in both states) and `aria-controls` pointing at the rail's
  own panel, so an external control announces the overlay's state across the shadow boundary.
  Because a light-DOM element cannot hold a raw reference into another element's shadow tree,
  engines resolve `aria-controls` to the `<lr-app-rail>` host itself; either resolution is correct.
  The association applies while `mode` is `'mobile'`, or in full/icon-only when `trigger-collapses`
  is set; otherwise it is released. Disconnect also releases it, and reassigning `trigger` moves the
  state to the new element.
- `for: string = ''` — id of an external element that opens this rail's mobile overlay, the
  label/`htmlFor`-style alternative to assigning `trigger` directly (mirrors `<lr-page-rail>`'s
  `for`). Resolved against this element's own root (shadow root or document) when the overlay opens
  and again when it closes. Ignored once `trigger` is itself set.
- `focusFallback: HTMLElement | string | null = null` (attribute `focus-fallback`) — opt-in
  last-resort target for the mobile overlay's deferred focus return, tried only after every built-in
  target (the `trigger`/`for` association, the element that held focus at open, `[part='toggle']`,
  the rail host) is unavailable — typically the application's main region, for a host that takes the
  navigation, or the region around it, out of the layout as the overlay closes. Accepts an element or
  an id, the same element-or-id shape as `<lr-intersection-observer>`'s `root`; an id (the attribute
  always holds one — an id, not a selector) is resolved like `for`, against the rail's own root
  (shadow root or document), and `''` means unset. Resolved when the deferred pass runs, so
  reassigning it after opening, or re-creating the element under the same id before the pass runs,
  is honored; property and attribute writes set the same value and the last write wins. It never
  outranks a target that can take focus, so it changes no close that already lands, and it is not
  used by the synchronous attempt, by a close caused by leaving `'mobile'` (a breakpoint or
  `forceMode` change), or in the full/icon-only presentations. A target that is missing,
  disconnected, in another document, hidden, inert or under an inert ancestor, `aria-hidden`,
  disabled, or not focusable leaves focus where it is, and so does anything inside this rail
  (unavailable whenever the rail host is). The target needs `tabindex="-1"` (or another way to take
  focus): unlike the host, the rail never adds a tabindex to it. Unset (`null`) reproduces the
  existing behavior exactly.

  ```html
  <main id="content" tabindex="-1">…</main>
  <lr-app-rail without-toggle for="menu-button" focus-fallback="content">…</lr-app-rail>
  ```
- `resizable: boolean = false` (reflected) — opts a continuously draggable width in for the `'full'`
  state, exposing a `[part='resizer']` handle clamped to `[minRailWidth, maxRailWidth]`. `false`
  (the default) renders no resizer and leaves the fixed-width `--lr-app-rail-width` CSS token
  in effect.
- `railWidth?: number | string` (attribute `rail-width`) — the rail's current width while
  `resizable`; settable/gettable directly. A CSS length (`px`, `rem`, `em`, `vw`, `vh`) resolved
  live — `rem` against the document root, `em` against the rail — or a number of pixels; a plain
  numeric attribute value parses to a number, and a drag or keyboard resize writes a number. Unset
  defers to `--lr-app-rail-width`'s own resolved width.
- `storageKey?: string` (attribute `storage-key`) — when set, persists the fields selected by
  `persist` to `localStorage` under `lr-app-rail:${storageKey}` and restores them on the next
  mount. Each field is restored only when the consumer has not assigned it on that same mount: an
  `open`/`rail-width`/`preferred-mode` attribute, or a `.open=${false}`-style binding, wins over
  stored state, and a restored `open` fires no `lr-toggle`. Effective `mode` is breakpoint-derived
  and never persisted. Unset means no persistence.
- `persist: string = 'open width'` — whitespace-separated field allowlist used with `storageKey`.
  Valid `LyraAppRailPersistField` tokens are `open`, `width` (`railWidth`, stored in pixels), and
  `preferred-mode`
  (`preferredMode`). The default preserves the existing open+width behavior. Use
  `persist="width preferred-mode"` when overlay-open state is controlled or should stay
  session-only.
- `minRailWidth: number | string = 190` (attribute `min-rail-width`) — minimum `railWidth` a
  drag/keyboard resize can reach: a CSS length or a number of pixels, resolved like `railWidth`.

- `maxRailWidth: number | string = 440` (attribute `max-rail-width`) — maximum `railWidth` a
  drag/keyboard resize can reach, resolved the same way.
- `placement: 'start' | 'end' = 'start'` (reflected) — the inline edge the rail belongs to,
  mirrored under RTL; `end` docks it after the content (see the `placement="end"` notes below). An
  unrecognized value, or removing the attribute, normalizes to `start` (property and reflected
  attribute alike).
- `contentOnly: boolean = false` (attribute `content-only`, reflected) — the default slot holds
  inspector or filter controls rather than navigation (see the content-only section below).
- `publishFootprint: boolean = false` (attribute `publish-footprint`) — publishes the docked host's
  border-box inline size to its layout parent as `--lr-app-rail-inline-footprint` (zero in mobile
  mode).
- `dragging: boolean = false` (reflected, read-only as of 9.0.0) — `true` for the duration of an
  active pointer-driven resize drag (not a keyboard step); reflected so a consumer (or this
  component's own styles) can suppress `[part='base']`'s `transition: inline-size` during the drag,
  which otherwise visibly "chases" the pointer instead of tracking it 1:1. This component always
  owned every drag transition itself; assigning it now throws (`el.dragging = true` -> TypeError).

Also settable as a plain `aria-label` attribute (`accessibleLabel`): overrides the computed
`label`/localized-default accessible name on both the navigation landmark and the mobile dialog
role.

**Methods:** `toggle(): void` opens/closes the mobile overlay through cancelable `lr-toggle-request`, or
flips the full/icon-only preference. It is a no-op while disconnected. While pinned, it records
only the preference; releasing `forceMode` applies it.

`toggleCollapse(): void` performs the same `'full'`/`'icon-only'` flip `collapsible`'s
built-in control does, for a consumer rendering its own control (app chrome, a command palette, a
keyboard shortcut). A no-op while `mode` is `'mobile'`. While `forceMode` pins the mode the
preference alternates relative to `preferredMode ?? mode` on every call and takes effect once the pin is released.

**Events:** An enabled child rail item bubbles `lr-activate` with `detail.item` identifying the activated item. The rail emits `lr-peek-change` (`detail: LyraAppRailPeekChangeDetail` = `{ peeking: boolean }`; the
`auto-hide` rail started or stopped peeking; non-cancelable, and not fired for the silent reset a
disconnect performs), `lr-mode-change` (`detail: LyraAppRailModeChangeDetail` = `{ mode: LyraAppRailMode }`; the
effective mode changed, whether from a breakpoint crossing, a `forceMode` assignment, or a
persisted `preferred-mode` restored on mount (`storage-key` + `persist="preferred-mode"`) — the
restored-on-mount case fires once, from the first `updated()` after that mount's render and
attribute reflection have both landed, rather than synchronously during the mount itself; it is
not fired for a redundant reassignment to the mode already in effect, nor when the first mount's
settled mode never left the `'full'` default), `lr-toggle-request` (`detail: LyraAppRailToggleDetail` = `{ expanded: boolean }`;
cancelable proposal before a user-triggered overlay change), and non-cancelable `lr-toggle` with
the same detail after the accepted state change. Forced responsive closes emit only `lr-toggle`;
direct property writes remain silent. Nested `lr-app-rail-group` and rail-item disclosures bubble
their own `lr-toggle`/`lr-toggle-request` through the rail under the same names; a rail-level
listener checks `event.target === rail` to tell the overlay's own pair from a nested disclosure's.
`lr-rail-resize-request` (`detail: LyraAppRailResizeDetail` = `{ widthPx: number }`; a cancelable
proposed width from drag or keyboard stepping, emitted before the component assigns
`railWidth` — call `preventDefault()` to keep the current width. A synchronous request listener
that disables resizing, leaves full mode, or disconnects the rail also cancels the proposal,
preserving any width the listener assigned and publishing no accepted resize. Assigning
`railWidth` inside the request listener resolves the proposal, including a write of its current value. It is not fired when a consumer sets `railWidth` directly), and `lr-rail-resize` (`detail: LyraAppRailResizeDetail` =
`{ widthPx: number }`; non-cancelable committed width, emitted immediately for a genuine keyboard
step and once at pointerup for a genuine drag. Clamped/no-op steps, canceled/lost gestures, and
consumer property writes emit no committed event).

**Slots:** default (nav items — generic slotted content, e.g. `<a>`/`<button>` elements the consumer
builds with its own icon+label structure; clicking in this slot closes the mobile overlay if open,
except on a group's or item's disclosure toggle, a group's `header-actions` and an item's `meta`/`end`
content), `header` (logo/brand content, shown above the nav items in every mode), `footer` (a trailing
user/settings trigger, shown below the nav items), `collapse-icon` (decorative glyph for the
desktop collapse button), `pin-icon` (decorative glyph for the auto-hide pin button) and
`toggle-icon` (decorative glyph for the closed mobile toggle; defaults to a menu glyph, while the open
panel's toggle keeps the built-in close glyph). In
icon-only mode, the brand stacks above the desktop collapse control. The default collapse
chevron follows the rail state and reading direction. Custom glyphs keep their orientation.

**CSS parts:** `base`, `header`, `nav`, `footer`, `toggle` (hidden via CSS outside `'mobile'` mode, or
-- while it is not also serving as the panel's only in-panel dismiss control -- via `withoutToggle`;
reparented to be the first child of `[part="panel"]` for exactly as long as the mobile overlay is
open, so the shared focus trap, scoped to the panel alone, can reach it and Tab cycles through it
like `<lr-dialog>`'s in-panel close button, then moved back to its resting position, a sibling
immediately ahead of `[part="panel"]`, once closed; the same button element is reused throughout,
never destroyed/recreated, so a reference captured before opening remains valid after closing, and
it renders as its own reserved row ahead of the `header` slot rather than an absolute overlay on
top of it, so a wide/slotted header is never obscured; `withoutClose` hides it in that open,
in-panel position), `toggle-icon` (the decorative wrapper around
the toggle's glyph), `backdrop`, `panel` (`base`/`panel` are mutually exclusive on the same
underlying element — see above), `resizer` (the `resizable` opt-in's drag handle, only rendered while
`resizable` and `mode` is `'full'`; its hit target lies wholly outside the rail's inline-end edge,
so it never covers the rail's scrollbar or its items, and is `--lr-app-rail-resizer-hit-area` wide,
default 24px, at least `--lr-icon-button-size` for coarse or hover-less pointers), `resizer-track`
(the slim 3px visible drag line flush with the rail edge inside that hit target, tinted
`--lr-color-brand` on hover),
`collapse-toggle` (the opt-in desktop collapse control, rendered inside `[part="header"]` only while
`collapsible` is set and `mode` is not `'mobile'`; it renders `aria-expanded` in both states, points
`aria-controls` at `[part="nav"]` — the item list whose presentation actually changes, never the
containing `[part="base"]`/`[part="panel"]` — and takes a localized name from the
constant `toggleNavigation` key in both states; with `content-only`, it and `toggle` are named by
`collapse`/`expand` for the state they act on) and `collapse-icon` (the decorative glyph wrapper),
`pin-button` (the `auto-hide` pin control, rendered inside `[part="header"]` while the rail is peeking or pinned, never in the resting strip; `aria-pressed` renders `"true"`
while pinned and `"false"` otherwise, the constant name comes from `appRailPin` in both states, and it
takes the `--lr-icon-button-size` hit area) and `pin-icon` (its glyph wrapper). Collapsing to `'icon-only'` keeps each item's own accessible name and
clips its `label`/`meta` visually, while hiding nested disclosure controls and child lists — so `aria-expanded` reports which of the two
presentations is on screen, for magnifier and braille users, rather than announcing hidden content.

**Themeable custom properties:**
`--lr-app-rail-frame-gap` (default `var(--lr-space-s)`), `--lr-app-rail-frame-radius` (default
`var(--lr-radius)`), `--lr-app-rail-frame-border` (default `var(--lr-border-width-thin) solid
var(--lr-color-border-subtle)`, every side; `--lr-app-rail-edge-border` still wins on the inline
end), and `--lr-app-rail-frame-shadow` (default `var(--lr-shadow-s)`) customize a
card frame. The card host uses `display: flow-root` to contain its margins; a consumer overriding
host `display` owns that formatting context. Plain frames default to a transparent background,
while an explicit `--lr-app-rail-bg` still wins. Forced colors restores the plain frame's
boundary. `--lr-app-rail-panel-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`) affects only the open mobile
panel; no value can paint elevation while closed. Prefer that token over an unqualified
`::part(panel)` shadow rule, which would also paint while closed; state-scope a part override with
`lr-app-rail[mode="mobile"][open]::part(panel)`.

`--lr-app-rail-peek-shadow` (default `var(--lr-shadow-l)`), `--lr-app-rail-peek-bg` (default
`var(--lr-color-surface-overlay)`) and `--lr-app-rail-peek-radius` (default `0`, or
`var(--lr-app-rail-frame-radius)` under `frame="card"`) restyle the `auto-hide` rail while it
overlays the content; the overlay sits on the `--lr-layer-dropdown` layer token, below modals and
popovers.
`--lr-app-rail-pin-pressed-color` (defaults to the glass-qualified brand text colour when available, then `--lr-color-brand`), `--lr-app-rail-pin-hover-bg` (default `var(--lr-color-brand-quiet)`) and
`--lr-app-rail-pin-hover-color` (default `var(--lr-color-brand)`) tint the pin control on hover.
Motion uses the shared transition tokens and stops under `prefers-reduced-motion`.

Other hooks: `--lr-app-rail-width` (default `15rem` — the inline rail width in
`'full'` mode), `--lr-app-rail-icon-width` (default `4rem` — the inline rail width in `'icon-only'`
mode), `--lr-app-rail-mobile-width` (default `18rem`, capped at `--lr-app-rail-mobile-max-inline-size`,
default `85vw` — the mobile overlay panel width), `--lr-app-rail-overlay-color` (default `var(--lr-color-overlay)` — the mobile backdrop scrim
color; component-specific since no shared token exists), `--lr-app-rail-panel-inset-block-start`
(default `0`, applied to both `[part="panel"]` and `[part="backdrop"]` — raise it to leave room for
a fixed app bar/status area above the drawer instead of the panel/scrim starting flush with the
viewport top), `--lr-app-rail-panel-radius` (default `0` — uniform corner radius of `[part="panel"]`;
pairs naturally with a nonzero `--lr-app-rail-panel-inset-block-start`, which exposes the panel's top
corners). Four direction-aware per-corner tokens each default to `--lr-app-rail-panel-radius`, so
setting only the uniform token still rounds all four corners uniformly:
`--lr-app-rail-panel-radius-start-start` and `--lr-app-rail-panel-radius-end-start` (logical
`border-start-start-radius`/`border-end-start-radius` — the two corners at the panel's own flush
inline-start edge, since under the default `placement` the drawer sits flush against
`inset-inline-start: 0`; with `placement="end"` the flush corners are the other pair) and
`--lr-app-rail-panel-radius-start-end`/`--lr-app-rail-panel-radius-end-end` (logical
`border-start-end-radius`/`border-end-end-radius` — the two corners away from that flush edge, the
pair a flush-against-one-edge drawer typically rounds). All four are logical, so which physical
corner each one paints swaps under `dir="rtl"` with no second consumer rule.
`--lr-app-rail-panel-overflow-block` (default `auto`) and
`--lr-app-rail-panel-overflow-inline` (default `clip`) — `[part="panel"]`'s logical overflow axes;
either non-`visible` value clips a `position: fixed` popup opened by a slotted/nav-item control
(e.g. a slotted `<lr-select>`/`<lr-menu>`) whenever its rendered box extends past the panel,
regardless of that popup's own containing block. Per the CSS overflow spec, a lone `visible` axis
paired with a non-`visible` other axis computes as `auto` instead (still clipping) — set **both**
tokens to `visible` together to actually stop the clipping, accepting that wide header/footer
content can then scroll/bleed both ways. `--lr-app-rail-bg` (default
`var(--lr-color-surface)` — `[part="base"]`'s background, the docked non-overlay presentation),
`--lr-app-rail-shadow` (default `none` — `[part="base"]`'s docked box shadow; `frame="card"` keeps
`--lr-app-rail-frame-shadow` and peeking keeps `--lr-app-rail-peek-shadow`), and
`--lr-app-rail-panel-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))` — `[part="panel"]`'s
background, the mobile overlay presentation; kept separate from `--lr-app-rail-bg`/
`--lr-app-rail-overlay-color` since the panel is deliberately themed as a modal surface, not the
docked rail chrome). `--lr-app-rail-header-padding` and `--lr-app-rail-footer-padding` (both default
`var(--lr-space-m)`) retune `[part="header"]`/`[part="footer"]`'s padding independently.
`--lr-app-rail-footer-max-block-size` (default `none`) caps the footer; set `--lr-app-rail-footer-overflow`
(default `visible`) to `auto` beside it, so that a longer footer scrolls on its own.
`--lr-app-rail-header-min-block-size` (default `auto`, the property's own initial value, so unset leaves the height natural) reserves a minimum height for `[part="header"]`, for content that
mounts or resizes asynchronously. `--lr-app-rail-nav-padding` and `--lr-app-rail-nav-gap` (default `var(--lr-space-s)`/`var(--lr-space-xs)`) retune `[part="nav"]`'s own padding and inter-item gap — the rail's vertical rhythm. Plus shared
tokens (`--lr-color-border`, `--lr-color-border-subtle`,
`--lr-color-surface`, `--lr-color-text`, `--lr-color-brand`, `--lr-color-brand-quiet`,
`--lr-space-*`, `--lr-radius`, `--lr-shadow-l` (the mobile overlay panel's default elevation, while
open only), `--lr-shadow-s` (the `frame="card"` default elevation), `--lr-icon-button-size`,
`--lr-focus-ring-*`, `--lr-transition-base`). The logical edge shorthands
`--lr-app-rail-header-border`, `--lr-app-rail-footer-border`, and `--lr-app-rail-edge-border`
control the header block-end, footer block-start, and docked rail inline-end borders respectively.
Set a shorthand to `none` to hide its border. The default uses `--lr-color-border-subtle`.
The docked resizable rail uses `--lr-color-border` for the visible separator in its default frame.
The plain frame omits the edge by default and keeps a system-colored boundary in forced colors.
Forced colors also paint the pressed pin button and an engaged resizer track with `Highlight`, and
draw a `CanvasText` edge on the open mobile panel's free side. `resizable`'s width is driven entirely by
`railWidth`'s inline `inline-size` style rather than a new custom property.
The mobile toggle's hover/pressed background and foreground are independently inheritable through
`--lr-app-rail-toggle-hover-bg`, `--lr-app-rail-toggle-hover-color`,
`--lr-app-rail-toggle-active-bg`, and `--lr-app-rail-toggle-active-color`. `[part="collapse-toggle"]`
takes `--lr-app-rail-collapse-toggle-size` (default `var(--lr-icon-button-size)`) for both axes,
with a 24 CSS px minimum on hovering fine-pointer devices without touch input and the larger
shared icon-button floor on other devices. Its resting glyph color uses
`--lr-app-rail-collapse-toggle-color` (default `var(--lr-color-text)`). The matching
interaction hooks are `--lr-app-rail-collapse-toggle-hover-bg` (default
`var(--lr-color-brand-quiet)`), `--lr-app-rail-collapse-toggle-hover-color` (default
`var(--lr-color-brand)`), `--lr-app-rail-collapse-toggle-active-bg` (no default) and
`--lr-app-rail-collapse-toggle-active-color` (default `var(--lr-color-brand)`). The resizer track uses
`--lr-app-rail-resizer-hover-bg` and `--lr-app-rail-resizer-active-bg`; `--lr-app-rail-resizer-hit-area`
(default `24px`) sizes its pointer band, and `--lr-app-rail-resizer-z-index` (default `auto`)
controls `[part="resizer"]`'s stacking level. Each hook is an inline
fallback at its exact state rule and preserves the previous brand or active-mix value when unset.

**Optional peer deps:** none.

```html
<lr-app-rail
  label="Main navigation"
  icon-only-breakpoint="960px"
  mobile-breakpoint="600px"
  resizable
>
  <span slot="header"><img src="/logo.svg" alt="Acme" /></span>
  <a href="/inbox" aria-label="Inbox"
    ><svg aria-hidden="true">...</svg><span>Inbox</span></a
  >
  <a href="/settings" aria-label="Settings"
    ><svg aria-hidden="true">...</svg><span>Settings</span></a
  >
  <span slot="footer"><button>Profile</button></span>
</lr-app-rail>
<script type="module">
  const rail = document.querySelector("lr-app-rail");
  rail.addEventListener("lr-rail-resize-request", (e) => {
    if (e.detail.widthPx > 360) e.preventDefault();
  });
  rail.addEventListener("lr-rail-resize", (e) =>
    localStorage.setItem("railWidth", String(e.detail.widthPx))
  );
</script>
```

An auto-hide sidebar that peeks open over the content and docks only when pinned, remembering the pin:

```html
<lr-app-rail auto-hide label="Workspace" storage-key="app" persist="preferred-mode">
  <lr-app-rail-item href="/inbox" current>
    <svg slot="start" aria-hidden="true">...</svg>Inbox
  </lr-app-rail-item>
</lr-app-rail>
```

```ts
rail.forceMode = "icon-only"; // pin the desktop presentation; below mobile-breakpoint it is still 'mobile'
rail.forceMode = "auto"; // release the force, resume live breakpoint tracking
```

The package root also exports a pure `computeAppRailMode(iconOnlyMatches: boolean, mobileMatches:
boolean, preferredMode?: 'full' | 'icon-only' | null): LyraAppRailMode` resolver (plus the
`LyraAppRailMode`/`LyraAppRailModeInput`/`LyraAppRailPreferredMode`/`LyraAppRailPersistField`/
`LyraAppRailModeChangeDetail`/`LyraAppRailToggleDetail`/`LyraAppRailResizeDetail`/`LyraAppRailPeekChangeDetail` types) — the same
logic the element's internal `matchMedia` listeners call, exposed standalone so a
consumer can compute or unit-test the same resolution without a real browser window. `mobileMatches`
wins over everything else when true (the viewport is narrower than both breakpoints at once);
otherwise `preferredMode` (when set to `'full'` or `'icon-only'`) wins over `iconOnlyMatches`; any
other value is ignored.

The mobile state keeps its own panel template rather than nesting `<lr-dialog>`, while its modal
behavior participates in the shared overlay stack. It is a plain `<div>` with an explicit
`role="navigation"` (swapping to `role="dialog"` while the overlay is open) rather than a literal
`<nav>` tag, since a
`<nav>`'s implicit role can't be overridden to `role="dialog"` without an `aria-allowed-role`
violation. In `'icon-only'` mode, slotted nav items lose their visible text label — give each one a
real accessible name (`aria-label`, visually hidden text, or `title`) regardless, since this
component only lays out whatever is slotted and can't inspect or fix up a consumer's own markup.

**Known gotchas:**

- `mode` is the readonly `LyraAppRailMode` result. `forceMode` accepts the non-mobile
  `LyraAppRailPreferredMode` values plus the `'auto'` release sentinel, so whether the rail is
  pinned or tracking the viewport remains directly observable.
- reassigning `icon-only-breakpoint`/`mobile-breakpoint` after first render tears down and rebuilds
  the `matchMedia` listeners, but does not itself clear `forceMode` — if a consumer set
  `forceMode = 'icon-only'`, changing the breakpoints won't resume auto-tracking until
  `forceMode = 'auto'` is set explicitly.
- leaving `'mobile'` mode while `open` (via a breakpoint crossing or a `forceMode` reassignment)
  auto-closes the overlay through the same path as the toggle button, so `lr-toggle` still fires
  and the scroll lock/focus trap still release normally — a consumer listening only for explicit
  toggle-button clicks would miss this closure.
- the mobile panel is also given `inert` whenever `mode === 'mobile'` and `open` is `false` — it's
  removed from the accessibility tree and tab order via `inert` at the same time it's hidden visually
  via `transform: translateX(calc(-100% - var(--lr-size-1px)))`, both applied simultaneously rather than one implying the other.
- the offscreen slide direction for the mobile panel is flipped for RTL via a `:dir(rtl)` CSS
  selector (`translateX(calc(100% + var(--lr-size-1px)))`), not through the shared `internal/rtl.ts` JS helper used for pointer/
  keyboard math elsewhere in this library — a physical `transform` isn't expressible with logical
  properties, so this one case is handled purely in CSS.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if the overlay was still active
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `resizable`'s drag handle is pointer-only (`pointerdown`/`pointermove`/`pointerup`/
  `pointercancel`/`lostpointercapture`) plus discrete Left/Right-arrow keyboard stepping (8px per
  press, RTL-aware) — there's no dedicated touch gesture beyond what Pointer Events already unify.
- reassigning `railWidth` while `resizable` is unset has no visible effect on the rendered width —
  the fixed-width `--lr-app-rail-width` token still governs `'full'`-mode width until `resizable`
  is also set.
- reassigning `icon-only-breakpoint`/`mobile-breakpoint`/`preferredMode` does not itself un-force a
  previously-forced `mode` — same caveat as above, `preferredMode` is only consulted while `mode`
  isn't force-pinned.
- the built-in toggle physically moves in the DOM: it is a sibling immediately ahead of
  `[part="base"]`/`[part="panel"]` while closed (or outside mobile mode), and the first child of
  `[part="panel"]` while the mobile overlay is open. This is a real reparent via `insertBefore`
  (not a template-conditional recreate), so an event listener or a captured element reference
  stays valid across the transition — a MutationObserver watching a specific fixed container would
  still need to account for the move.
- opening the mobile overlay moves initial focus to the first focusable nav item (or the panel
  itself when nothing in the slotted content is focusable), never to the toggle — even now that
  the toggle lives inside the panel as its structurally-first child. Tab still reaches it as part
  of the trap's normal cycle.
