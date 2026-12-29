<!-- GENERATED from llms/layout/lr-app-rail.md -->

# `lr-app-rail`

- **Import** `import '@aceshooting/lyra-ui/components/lr-app-rail.js';` (stable alias, registers tag)
- **Class** `LyraAppRail`, unregistered from `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCloseButton` / `without-close-button` since `unreleased`; use property `without-close`; removal not before `41.0.0` — Components with a close action share the name without-close.
- **Optional peers** none
- **Themeable via** 14 parts, 63 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `backdrop`: `--lr-app-rail-panel-inset-block-start`; `base`: `--lr-app-rail-bg`, `--lr-app-rail-shadow`; `footer`: `--lr-app-rail-footer-max-block-size`, `--lr-app-rail-footer-overflow`, `--lr-app-rail-footer-padding`; `header`: `--lr-app-rail-header-min-block-size`, `--lr-app-rail-header-padding`; `nav`: `--lr-app-rail-nav-gap`, `--lr-app-rail-nav-padding`; `panel`: `--lr-app-rail-panel-bg`, `--lr-app-rail-panel-inset-block-start`, `--lr-app-rail-panel-overflow-block`, `--lr-app-rail-panel-overflow-inline`, `--lr-app-rail-panel-radius`, `--lr-app-rail-panel-radius-end-end`, `--lr-app-rail-panel-radius-end-start`, `--lr-app-rail-panel-radius-start-end`, `--lr-app-rail-panel-radius-start-start`, `--lr-app-rail-panel-shadow`; `resizer`: `--lr-app-rail-resizer-z-index`; `toggle`: `--lr-app-rail-collapse-toggle-active-bg`
- **Documented with** `lr-app-rail-item`, `lr-app-rail-group` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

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

### Building an app sidebar

The rail's shortcut uses the same grammar and per-window owner registry as `lr-command-palette`.
The last-connected eligible owner acts once. Rails ignore repeat/composition/key-less events,
`defaultPrevented`, text-entry and contenteditable targets, invisible/inert rails, and pinned modes.
A pinned rail still accepts explicit `toggle()` calls to record a preference. Chords match the
printed key; ASCII letter/digit chords fall back to `event.code` only when the event key is
non-ASCII, preserving Dvorak/AZERTY printed-letter behavior. Mod resolves to Meta on macOS and
Control elsewhere. Built-in controls and applicable external triggers expose `aria-keyshortcuts`.
`lr-button` and `lr-icon-button` forward this and `aria-expanded` to their focused control; other
custom triggers must implement forwarding themselves. Cross-shadow element-reference
`aria-controls` forwarding by those custom triggers is not claimed.

A hidden rail is not a desktop-offcanvas mode: `toggle()` never clears `hidden`, hotkeys ignore it,
and a `trigger-collapses` trigger reports the last inline presentation. Collapse normally preserves
focus. A focused resizer returns focus to the rail, and a hidden nested control returns it to the
visible parent item.

Set `publish-footprint` (`publishFootprint`, default false) to publish the rail host's live
border-box inline size in CSS pixels as `--lr-app-rail-inline-footprint` on its immediate HTML
parent, or the shadow host for a direct shadow child. Use a flex or grid shell that allocates
the rail its intended sidebar width. Siblings inherit the value during resize and collapse.
Mobile mode publishes `0px` even while its overlay is open. If two publishers share a parent,
the latest takes precedence until removed. Removing the last publisher or clearing the option
restores the parent’s previous declaration. The measurement is in layout pixels, so a transformed
ancestor (for example `scale()`) does not distort the published value.

```html
<section style="display:flex">
  <lr-app-rail publish-footprint collapsible resizable label="Navigation"></lr-app-rail>
  <lr-widget expandable label="Activity"
    style="--lr-widget-fullscreen-inset-inline-start: var(--lr-app-rail-inline-footprint, 0px)">
    Recent activity
  </lr-widget>
</section>
```

For a docked inspector or filter panel, set `content-only` (`contentOnly`, default false).
The default slot accepts arbitrary controls. The inline landmark is complementary, the body hides
in icon-only mode, and clicks inside the mobile dialog keep it open. Supply a descriptive label.
Use `collapsible` for the strip control and persist the preferred desktop mode independently of
the mobile overlay.

```html
<lr-app-rail content-only collapsible label="Filters" storage-key="filters" persist="preferred-mode">
  <label><input type="checkbox"> Show archived items</label>
</lr-app-rail>
```

`placement` (default `'start'`) names the inline edge the rail belongs to; `placement="end"` suits
an inspector or assistant docked after the content. The mobile overlay then anchors at the
inline-end edge and slides in from it, and the docked edge border, `resizable` handle (dragging or
arrowing toward the content widens it), `auto-hide` peek and default collapse chevron all face the
content; everything mirrors under RTL. Place the host itself last in your layout. The
`toggle-icon` slot replaces the closed mobile toggle's menu glyph (the open panel keeps its close
glyph and the toggle its localized name), and `--lr-app-rail-mobile-max-inline-size` (default
`85vw`) caps `--lr-app-rail-mobile-width`, so setting both to `100%` gives a full-screen overlay.
Focus trapping, Escape and focus return behave exactly as for the start placement.

```html
<div style="display: flex">
  <main>…</main>
  <lr-app-rail content-only collapsible placement="end" label="Assistant"
    style="--lr-app-rail-mobile-width: 100%; --lr-app-rail-mobile-max-inline-size: 100%">
    <svg slot="toggle-icon" aria-hidden="true">…</svg>
    <form>…</form>
  </lr-app-rail>
</div>
```

**Standalone recipe: viewport offcanvas, one trigger.**

```html
<div class="shell">
  <lr-app-rail id="sidebar" label="Workspace" frame="card" without-toggle trigger-collapses
    for="sidebar-trigger" hotkey="mod+b" storage-key="app" persist="preferred-mode">
    <lr-app-rail-group heading="Platform">
      <lr-app-rail-item href="/projects" current tooltip><span slot="start">▦</span>Projects</lr-app-rail-item>
    </lr-app-rail-group>
    <lr-divider></lr-divider>
  </lr-app-rail>
  <main><button id="sidebar-trigger" type="button">Toggle sidebar</button></main>
</div>
```

```css
.shell { display: flex; block-size: 100dvh; }
.shell main { flex: 1; min-inline-size: 0; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const rail = document.getElementById('sidebar');
document.getElementById('sidebar-trigger').addEventListener('click', () => rail.toggle());
```

Import the rail, group, item and divider from their granular `components/lr-*.js` entries. The
rail owns mobile offcanvas at its viewport breakpoint (600px default). For an inset composition,
use `frame="plain"` and style the sibling main region as a card with surface, radius, border and
shadow tokens. A raised sidebar tint is opt-in with
`--lr-app-rail-bg: var(--lr-color-surface-raised)`.

**Page recipe: allocation offcanvas, two view-scoped controls.**

```html
<lr-page id="workspace">
  <lr-app-rail slot="navigation" id="workspace-nav" label="Workspace" frame="plain"
    mobile-breakpoint="0px" icon-only-breakpoint="0px" collapsible hotkey="mod+b"
    storage-key="app" persist="preferred-mode">
    <lr-app-rail-item href="/projects"><span slot="start">▦</span>Projects</lr-app-rail-item>
  </lr-app-rail>
  <p>Main content</p>
</lr-page>
```

```css
lr-page[view='mobile'] lr-app-rail::part(collapse-toggle) { display: none; }
lr-app-rail lr-divider { align-self: stretch; }
```

```js
const page = document.getElementById('workspace');
const nav = document.getElementById('workspace-nav');
const syncRail = () => { nav.forceMode = page.view === 'mobile' ? 'full' : 'auto'; };
const observer = new MutationObserver(syncRail);
observer.observe(page, { attributes: true, attributeFilter: ['view'] });
syncRail();
// Call observer.disconnect() when disposing this application composition.
```

`lr-page` owns the sole drawer at narrow allocations and its built-in or slotted
`navigation-toggle` owns mobile trigger ARIA. The rail's built-in collapse control owns desktop
collapse. An external desktop control may use `trigger-collapses` if hidden in mobile view.
The pin shows the full rail inside the drawer and preserves its desktop preference. The shortcut
acts only on desktop; it cannot open the page drawer. Give the rail a distinct `label`, since the
page and rail navigation landmarks nest. This recipe uses the page's default start-side placement.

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

### `lr-app-rail-group`

A collapsible group with no heading names its toggle with the constant `appRailGroupToggle`
string (`Navigation group`) in both states; `aria-expanded` carries the state. A host `aria-label`
names the group's `role="group"` container in place of the heading, and names the toggle of a
group without a visible heading; removing it restores the heading as the name.

Titles, and optionally collapses, a section of `<lr-app-rail-item>`s. Grouping is by composition —
the group holds whatever it is given; there is no items array and no renderer callback, so it can
never disagree with what is rendered inside it.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-app-rail.js';
  import '@aceshooting/lyra-ui/components/lr-app-rail-group.js';
</script>

<lr-app-rail>
  <lr-app-rail-group heading="Workspaces" collapsible>
    <button slot="header-actions" aria-label="Add workspace">+</button>
    <lr-app-rail-item href="/atlas" current>Atlas</lr-app-rail-item>
    <lr-app-rail-item href="/beacon">Beacon</lr-app-rail-item>
  </lr-app-rail-group>
</lr-app-rail>
```

**Properties:**

- `heading: string = ''` — the section title. The `heading` slot replaces it when populated.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — `'1'`–`'6'` set the heading
  landmark's level; `'none'` keeps the title visible without heading semantics. Invalid values
  fall back to `'3'`. JavaScript callers use strings, matching the other heading controls. Without
  `collapsible`, a heading element (`h1`–`h6` or `role="heading"`) slotted into `heading` keeps its
  own level: the `heading` part then drops its role and `aria-level`, re-checked whenever the slot's
  content changes. With `collapsible` the slotted content is the collapse button's text, which a
  button presents as plain text, so the `heading` part keeps its role and `heading-level` sets the
  level; slot phrasing content (a `span`, an icon) there rather than a heading element.
- `collapsible: boolean = false` (reflected) — opts in the built-in collapse control. The heading's
  own text becomes the button carrying `aria-expanded` and `aria-controls`, which is the accordion
  pattern. An unnamed group uses the localized `appRailGroupToggle` name in both states.
- `collapsed: boolean = false` (reflected) — whether the content is hidden. `collapsed` governs
  visibility whether or not `collapsible` is set, so a consumer can drive collapse entirely from its
  own chrome.
- `highlight: 'toggle' | 'header' = 'toggle'` (reflected) — with `collapsible`, which element paints
  the hover, focus and press fills. `header` paints `[part="header"]` while it is hovered or holds
  focus, so one fill covers the collapse control and `header-actions`; the actions stay outside
  the collapse button. An unrecognized value, or removing the attribute, normalizes to `toggle`.
- `headerActionsReveal: 'always' | 'hover' = 'always'` (attribute `header-actions-reveal`,
  reflected) — `hover` fades `[part="header-actions"]` in only while the header is hovered or holds
  focus. It keeps its space and its place in the focus order, so tabbing to an action reveals it;
  devices without a hovering pointer always show it. An unrecognized value, or removing the
  attribute, normalizes to `always`.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the collapse button.
- `click()` activates the rendered collapse button and sends the cancelable toggle request.
- With a plain heading, all three methods use native host behavior.

**Events:** `lr-toggle-request` — cancelable, emitted before `collapsed` changes from the built-in
control (`detail: { expanded }` is the proposed state). Call `preventDefault()` to keep the current state,
or assign `collapsed` from the listener to resolve it yourself; a write during the dispatch
suppresses the default commit even when it assigns the value the property already held. Not
emitted for a direct `collapsed` write. `lr-toggle` — non-cancelable, emitted after `collapsed` is
written, never for a vetoed or listener-resolved request (`detail: { expanded }`).

**Slots:** default — the group's items, and any nested `<lr-app-rail-group>`s; `heading` — rich
heading content; `header-actions` — controls beside the heading, rendered as a sibling of the
collapse control so activating one never toggles the group (and, in the rail's mobile overlay, never
closes it). Collapsing a group that holds focus moves focus to the collapse control.

**CSS parts:** `base`, `header`, `heading`, `heading-text`, `toggle`, `toggle-icon`,
`header-actions`, `content`. A host `aria-describedby` is projected onto the `base` group.

**Themeable custom properties:** `--lr-app-rail-group-gap` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-padding-block` (default `var(--lr-space-xs)`),
`--lr-app-rail-group-heading-color` (default `var(--lr-color-text-quiet)`),
`--lr-app-rail-group-heading-font-size` (default `var(--lr-font-size-sm)`),
`--lr-app-rail-group-heading-font-weight` (default `var(--lr-font-weight-semibold)`),
`--lr-app-rail-group-heading-gap` (defaults to the item gap, `--lr-app-rail-group-gap`), and
`--lr-app-rail-group-hover-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-app-rail-group-hover-color` (default `var(--lr-color-brand)`),
`--lr-app-rail-group-active-bg` (no default), `--lr-app-rail-group-active-color` (default
`var(--lr-color-brand)`). With `highlight="header"`, `--lr-app-rail-group-header-hover-bg` (defaults
to `--lr-app-rail-group-hover-bg`) and `--lr-app-rail-group-header-active-bg` (defaults to
`--lr-app-rail-group-active-bg`) paint `[part="header"]`.

The owning rail marks a slotted group `icon-only` exactly as it marks a slotted item, and the group
forwards that to the items and nested groups it *directly* owns — including ones appended later —
so grouping survives the rail's icon-only presentation. A nested group re-forwards in turn, so
exactly one element ever writes `icon-only` onto any given node and a nested group clips its own
heading too. In that mode the heading text is clipped out of layout — whether or not the group is
collapsible — but stays in the accessibility tree. While `collapsible` too, `[part="toggle"]`
resolves to a square hit target matching the icon-button footprint used elsewhere in this library,
instead of stretching across the header row (mirroring `<lr-app-rail-item>`'s own `[part="base"]`).

**Optional peer deps:** none.

---
