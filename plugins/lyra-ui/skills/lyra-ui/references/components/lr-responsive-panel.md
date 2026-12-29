<!-- GENERATED from llms/layout/lr-responsive-panel.md -->

# `lr-responsive-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-responsive-panel.js';` (stable alias, registers tag)
- **Class** `LyraResponsivePanel`, unregistered from `@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js`
- **Family** `components/layout/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 6 parts, 15 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `backdrop`: `--lr-responsive-panel-overlay-color`; `base`: `--lr-responsive-panel-docked-block-size`; `body`: `--lr-responsive-panel-body-overflow`; `panel`: `--lr-responsive-panel-bg`, `--lr-responsive-panel-overlay-panel-bg`, `--lr-responsive-panel-overlay-panel-shadow`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-responsive-panel`

The overlay surface enters the browser top layer, so sticky headers, clipped ancestors, and
stacking contexts cannot cover it. The host stays in its authored slot, and ordinary inline/overlay
transitions retain the same body and slotted content. When opened outside an existing native
`dialog.showModal()`, an internal native modal surface preserves interactivity. Escape, close
vetoes, and focus return keep their usual behavior.

The same slotted content either docked inline in its containing layout or presented as a
full-screen/bottom-sheet/side-anchored overlay, depending on the panel's allocated inline size.
Docked inside a host with a definite block size, the panel stays within it and scrolls its body;
an unsized host hugs the content. First-party invention (no `wa-*`/`sl-*` counterpart).

**Properties:**

- `open: boolean = false` (reflected) — in the inline presentation this just means visible/mounted;
  in the overlay presentation this is the actual modal open/closed state. A non-boolean property
  write is coerced to a boolean.
- `mode: LyraResponsivePanelMode = 'auto'` (reflected) — `'auto'` tracks `overlay-breakpoint`
  against the component's allocation; `'inline'`/`'overlay'` force that presentation.
- `effectiveMode: LyraResponsivePanelEffectiveMode` (readonly) — the currently resolved
  `'inline'|'overlay'` presentation.
- `shape: LyraResponsivePanelShape = 'fullscreen'` (reflected) — only affects the overlay
  presentation's visual treatment: `'fullscreen'` covers the whole viewport; `'bottom-sheet'`
  anchors to its block-end edge and does not cover the full height; `'start'`/`'end'` anchor to the
  matching *logical* inline edge instead, like a docked sidebar's slide-in-from-the-edge overlay
  counterpart — the anchored edge and the panel's rounded free edge both flip automatically under
  `dir="rtl"` (logical `inset-inline-*`/border-radius properties, no `:dir()` selector involved).
  Has no visual effect while the effective presentation resolves to `'inline'`. An unsupported
  value, or removing the attribute, normalizes to `'fullscreen'` (property and reflected attribute
  alike).
  `'popover'` is the one non-modal shape: it places the panel beside its anchor, without backdrop,
  focus trap, inert page or scroll lock.
- `for: string = ''` (reflected) — id of the control in the panel's own root that `shape="popover"`
  is anchored to. The control also receives `aria-haspopup`, `aria-expanded` and `aria-controls`, and
  the focus when the panel closes.
- `anchor: Element | null = null` (property only) — element to place the popover against, ahead of
  `for`. It receives no ARIA.
- `placement: Placement = 'top'` and `distance: number = 8` — as on `lr-popover`.
- `narrowShape: LyraResponsivePanelNarrowShape | undefined` (attribute `narrow-shape`, reflected) —
  `'fullscreen'|'bottom-sheet'|'start'|'end'`: the modal shape that replaces the popover on a narrow
  viewport. Unset, the panel stays a popover at every width.
- `narrowBreakpoint: string = '40rem'` (attribute `narrow-breakpoint`) — the viewport width for
  `narrow-shape`, as a media query length.
- `label: string = ''` — accessible name for the overlay presentation's `role="dialog"`, used
  verbatim when set — but a plain `aria-label` attribute on the host wins outright over `label`
  when both are present, the standard ARIA convention for a consumer that wants full control over
  the announced name (matching `lr-dialog`'s `accessibleLabel` pattern). Without a host
  `aria-label` and with an empty `label`, this falls back to the `header` slot's content: a heading
  element (`h1`–`h6` or `[role="heading"]`) among the slotted header content wins if present —
  the first in document order that is not hidden from assistive technology (`hidden`,
  `aria-hidden="true"`, `inert` or `display: none` on it or a header ancestor), so a wrapper holding
  a heading and a close button is named by the heading alone — otherwise the header slot's combined
  text content is used (mirrors `lr-dialog`'s
  header fallback, via `aria-label` rather than `aria-labelledby` since the header
  content is light DOM while `[part="panel"]` is in shadow DOM). A panel opened with none of a host
  `aria-label`, `label`, or header content uses the localized `responsivePanel` fallback (`"Panel"`
  in the default locale), so its dialog is unnamed only when the host has an empty `aria-label=""`. Unused in the inline presentation, which
  has no dialog semantics to name. Removing the attribute restores the empty default.
- `overlayBreakpoint: string = '768px'` (attribute `overlay-breakpoint`) — CSS length compared with
  the component's allocated inline size in `mode="auto"`; at or below it, the effective presentation
  is `'overlay'`. Removing the attribute restores `'768px'`. A zero-size allocation (the host or an
  ancestor is `display: none`) is not a measurement and keeps the current presentation.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — host-level name for the overlay
  dialog; wins over `label` and the header fallback, and an explicit empty value leaves the dialog
  unnamed.

**Methods:** `show(): void` opens the panel; `hide(): void` is an alias for `close()`.
`close(reason: LyraResponsivePanelCloseReason = 'api'): void` requests a close by
emitting `lr-close-request` with `{ reason }` before changing `open`. A listener can call `preventDefault()` to
keep the panel open; otherwise it sets `open = false`. The overlay presentation then returns focus
to whichever element triggered the open. The inline presentation does so only when focus is still
inside the panel as it closes; focus elsewhere on the page, or moved there by a listener, stays put.
No-op if already closed. Built-in overlay
triggers call this with `'escape'`/`'backdrop'`; a consumer's own close affordance (a footer button,
a docked panel's own toggle) should call it directly with its own reason string.

**Events:** cancelable `lr-close-request` (`detail: { reason: LyraResponsivePanelCloseReason }`),
followed by non-cancelable `lr-close` with the same detail after `open` becomes false. `close()`
and overlay controls use this lifecycle; direct `open` writes remain state assignments. Filter
by event target when the panel contains other components that emit `lr-close`. `lr-mode-change`
(`detail: LyraResponsivePanelModeChangeDetail` = `{ mode: LyraResponsivePanelEffectiveMode }`; fired whenever
the _effective_ mode — not the `mode` prop's possibly-`'auto'` literal value — changes between
`'inline'` and `'overlay'`; never fired on the initial render, only for a live change thereafter).

**Slots:** default (the panel body), `header` (optional header content, rendered above the body),
`footer` (optional footer content, e.g. action buttons, rendered below the body).

**CSS parts:** `base`, `backdrop`, `panel`, `header`, `body`, `footer` (`backdrop` is only rendered
in the modal overlay presentations).

The docked frame accepts `--lr-responsive-panel-bg`, `--lr-responsive-panel-docked-radius` and
`--lr-responsive-panel-docked-border-color`. Set `--lr-responsive-panel-padding` to override
header, body and footer padding, and `--lr-responsive-panel-gap` for the footer action gap.

**Content-owned scrolling.** `--lr-responsive-panel-docked-block-size` (default `auto`) sizes the
docked `base`; set `100%` to fill a host whose block size is set. `--lr-responsive-panel-body-overflow`
(default `auto`) is the `body` overflow, and `body` already shrinks below its content. Set both
(`100%` and `hidden`), with `--lr-responsive-panel-padding: 0` if the child brings its own spacing,
and give the slotted child `block-size: 100%`, so that child is the only scroll container. The
overflow setting applies to the overlay presentations too; a bottom sheet still stops at
`--lr-responsive-panel-sheet-max-block-size`.

```html
<lr-responsive-panel open mode="inline" style="block-size: 100%;
  --lr-responsive-panel-docked-block-size: 100%; --lr-responsive-panel-body-overflow: hidden;">
  <app-results style="block-size: 100%"></app-results>
</lr-responsive-panel>
```
The overlay dialog accepts a programmatic `accessibleLabel` and references the host's
`aria-describedby` targets, on the one element that owns the dialog role (the native modal carrier
when one is presented above another modal dialog), following ids that appear or change later. Writing `open` in a close-request listener resolves the request.

**Themeable custom properties:** `--lr-responsive-panel-overlay-color` (default
`var(--lr-color-overlay)` — the overlay presentation's backdrop scrim color),
`--lr-responsive-panel-sheet-max-block-size` (default `85dvh`, falling back to `85vh` where `dvh`
isn't supported — the maximum height of a `shape="bottom-sheet"` overlay panel, so a long sheet
stops short of the top of the viewport instead of covering it; it has no effect on
`shape="fullscreen"` or on the inline presentation),
`--lr-responsive-panel-side-inline-size` (default `var(--lr-size-20rem)` — the width of a
`shape="start"`/`shape="end"` overlay panel along the inline axis; no effect on any other shape or
on the inline presentation),
`--lr-responsive-panel-popover-inline-size` (default `var(--lr-size-20rem)` — the width of a
`shape="popover"` panel, capped by the space beside its anchor),
`--lr-responsive-panel-overlay-panel-bg` (default `var(--lr-overlay-surface, var(--lr-color-surface-container-highest))`), and
`--lr-responsive-panel-overlay-panel-shadow` (default `var(--lr-overlay-shadow-modal, var(--lr-shadow-l))`). The latter two are
inherited inline fallbacks for `[part="panel"]` only while the effective presentation is overlay;
they do not affect inline panels. Plus shared tokens (`--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-space-*`, `--lr-radius`, `--lr-shadow-l`). Overlay panels pad the safe-area insets of the
viewport edges they touch (all four for `fullscreen`; not the top of a `bottom-sheet` or the free
inline edge of `start`/`end`), and under forced colors a partial sheet draws its free edge in
`CanvasText`.

**Optional peer deps:** none.

```html
<lr-responsive-panel
  id="settings-panel"
  label="Settings"
  shape="bottom-sheet"
  overlay-breakpoint="48rem"
>
  <span slot="header"><h2>Settings</h2></span>
  <div>Panel body content — a form, a list, anything.</div>
  <span slot="footer"
    ><button onclick="document.getElementById('settings-panel').close()">
      Done
    </button></span
  >
</lr-responsive-panel>
```

**Popover shape.** The application opens the panel, as with every other shape; a click on the anchor
does not toggle it by itself. Escape closes it with reason `'escape'`, a press outside the panel and
its anchor with reason `'backdrop'`. An `autofocus` control inside takes the focus on opening,
otherwise the focus stays where it is. Without a `for` or `anchor` element the panel opens as a modal
`fullscreen` panel and warns once in development.

```html
<button id="filters" onclick="const p = document.getElementById('filter-panel'); p.open ? p.close() : p.show()">Filters</button>
<lr-responsive-panel id="filter-panel" mode="overlay" shape="popover" for="filters"
  placement="bottom-start" narrow-shape="bottom-sheet" label="Filters">
  <label>Name <input></label>
</lr-responsive-panel>
```

Breakpoint detection uses `ResizeObserver` on the component allocation. Resizing a parent layout
across `overlayBreakpoint` while `mode="auto"` updates the effective presentation without
unmounting or re-creating the slotted content.
Inline and overlay presentations share the same shadow DOM, so slotted content and scroll position
survive the transition. Focus already inside the panel is preserved. If focus is outside when an
open inline panel becomes an overlay, focus moves to the first composed focus target (falling back
to the panel), so it cannot remain behind `aria-modal="true"`. An allowed close restores the element
captured when the panel originally opened, even when that original open happened inline. The return
is attempted as the overlay closes and, if that attempt could not land (a host commonly hides its
own opener while the panel is open and re-shows it in response to `lr-close` or its own
`open = false` write), again once the close's update has completed and one animation frame has
passed. That second pass only acts while focus is still inside the closed panel or has fallen to
`<body>` — focus moved elsewhere in the meantime is never taken back — and when the opener still
cannot take focus, focus is left where it is. The overlay
presentation participates in the shared modal stack rather than nesting a `<lr-dialog>`.

The granular route exports the pure
`resolveResponsivePanelEffectiveMode(mode: LyraResponsivePanelMode,
belowBreakpoint: boolean): LyraResponsivePanelEffectiveMode` resolver alongside the
`LyraResponsivePanelMode`/`LyraResponsivePanelEffectiveMode`/`LyraResponsivePanelShape`/`LyraResponsivePanelNarrowShape`/
`LyraResponsivePanelCloseReason`/`LyraResponsivePanelCloseDetail`/`LyraResponsivePanelModeChangeDetail`
types. It's the same logic
the element's allocation observer calls: `'inline'`/`'overlay'` pass straight through
unchanged; `'auto'` resolves to `'overlay'` when `belowBreakpoint` is true, `'inline'` otherwise —
exposed standalone so a consumer can compute or unit-test the same resolution without a real browser
window.

**Known gotchas:**

- assigning `open` directly still does not emit `lr-close` and therefore cannot be vetoed; use
  `close()` when the dismissal event/reason or a close guard is required. While overlay chrome is
  active, however, the `true` → `false` state transition restores opener focus regardless of
  whether it came from an allowed `close()` call, a property write, or attribute removal.
- crossing inline → overlay while already open preserves focus that is already inside and moves
  outside focus into the panel; do not expect focus to remain on page content behind the modal.
- `shape="bottom-sheet"`/`shape="start"`/`shape="end"` have no visible effect at all while the
  effective presentation is `'inline'` — they only change the overlay presentation's
  anchoring/height/width.
- `shape="start"`/`shape="end"` are logical, not physical: `'start'` anchors to the inline-start
  edge (left in `dir="ltr"`, right in `dir="rtl"`) and `'end'` to the inline-end edge, so neither
  value alone tells you which physical side a given instance renders on without also knowing its
  resolved direction.
- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if overlay chrome was still active
  across the move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no update in
  between, so `willUpdate()` alone wouldn't otherwise notice.
- `overlay-breakpoint` follows allocation, not the viewport. Use `mode="overlay"` for a deliberate
  viewport-modal policy independent of the component's containing layout.

---
