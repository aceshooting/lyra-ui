<!-- GENERATED from llms/overlays/lr-action-bar.md -->

# `lr-action-bar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-action-bar.js';` (stable alias, registers tag)
- **Class** `LyraActionBar`, unregistered from `@aceshooting/lyra-ui/components/overlays/action-bar/action-bar.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `escapeClears` / `escape-clears` since `unreleased`; use property `without-escape-clears`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 6 parts, 21 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `clear-button`: `--lr-action-bar-clear-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`, `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`, `--lr-icon-button-radius`; `toolbar`: `--lr-action-bar-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-action-bar`

A floating or sticky multi-selection contextual bulk-action toolbar (`"N selected"`, primary
slotted actions, optional trailing controls, and clear selection / `Escape` dismissal) designed to
pair with `lr-data-grid`, `lr-table`, and `lr-document-library`.

Positioning is pure CSS (`position: fixed` by default, or `position: sticky` when `sticky` is set)
with logical inline margins and safe-area inset support. Inside its `role="toolbar"` surface,
slotted controls in the default, `count`, and `end` slots share an RTL-aware roving tabindex group
(`ArrowLeft`/`ArrowRight`, `Home`/`End`) with the built-in clear button, while editable fields keep
their own Tab stop and arrow keys, and nested composite widgets (menus, listboxes) keep their own
keyboard handling.

While `open`, unless `without-escape-clears` is set, the bar registers on the shared nonmodal overlay
stack via `activateOverlay()` so pressing `Escape` when topmost requests clearing selection without
dismissing underneath a dialog or menu opened above it. Selection count updates and clear actions
are announced politely through the shared light-DOM `AnnouncementSinkController` without announcing
on initial mount.

**Properties:**

- `open: boolean = false` (reflected) — Whether the action bar is visible and active.
- `count: number = 0` — Selected item count formatted in the active locale for the default summary and polite announcements. Blank, negative, or non-finite values normalize to `0`.
- `placement: LyraActionBarPlacement = 'bottom'` (reflected) — Edge anchor: `'bottom'` or `'top'`. Unsupported values normalize to `'bottom'`.
- `sticky: boolean = false` (reflected) — Uses `position: sticky` inside a scroll container instead of `position: fixed` over the viewport.
- `withoutEscapeClears: boolean = false` (attribute `without-escape-clears`, reflected) — Stops `Escape` from requesting that the selection be cleared while the bar is open.
- `escapeClears: boolean = true` (attribute `escape-clears`, not reflected) — Deprecated; use `without-escape-clears`, which has the opposite meaning. When both are written, the later one wins.
- `label?: string` — Accessible name for the `role="toolbar"`. Omitting it (or blank/whitespace text) falls back to the localized `actionBarLabel` message (`"Selection actions"`).
- `accessibleLabel: string | null = null` (attribute `aria-label`) — Overrides the toolbar's accessible name; wins over `label` and the localized default.

**Methods:**

- `show(): void` — Opens the action bar through the cancelable `lr-show` lifecycle; no-op when already open.
- `close(reason?: LyraActionBarCloseReason): void` — Requests closing with `reason` (default `'api'`) through the cancelable `lr-close-request` lifecycle. Read `open` afterwards to see whether the bar closed.
- `hide(): void` — Alias for `close('api')`.
- `clear(): boolean` — Programmatically requests clearing selection, emitting a cancelable `lr-clear-request` event with `{ reason: 'programmatic' }`, followed by `close('programmatic')` and non-cancelable `lr-clear` once committed. Returns `true` when the clear proceeds and `false` when already closed or prevented.
- `focus(options?: FocusOptions): void` — Moves focus to the active roving toolbar stop (or defers until first render if called before mount).
- `blur(): void` — Removes focus from the active control inside the action bar, if any.

**TypeScript contracts:**

`LyraActionBarPlacement = 'bottom' | 'top'` (deprecated alias: `ActionBarPlacement`)

`LyraActionBarClearReason = 'clear-button' | 'escape' | 'programmatic'` (deprecated alias: `ActionBarClearReason`)

`LyraActionBarCloseReason = LyraActionBarClearReason | 'api' | 'unmount' | (string & Record<never, never>)` (deprecated alias: `ActionBarCloseReason`)

`LyraActionBarClearDetail {
  readonly reason: LyraActionBarClearReason;
}`

`LyraActionBarCloseDetail {
  readonly reason: LyraActionBarCloseReason;
}`

`LyraActionBarEventMap {
  'lr-clear-request': CustomEvent<LyraActionBarClearDetail>;
  'lr-clear': CustomEvent<LyraActionBarClearDetail>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-close-request': CustomEvent<LyraActionBarCloseDetail>;
  'lr-hide': CustomEvent<LyraActionBarCloseDetail>;
  'lr-close': CustomEvent<LyraActionBarCloseDetail>;
  'lr-after-hide': CustomEvent<null>;
}`

**Slots:**

- default — Primary bulk-action controls participating in the toolbar's roving-focus group.
- `count` — Optional custom selection summary replacing the default localized `"{count} selected"` readout.
- `end` — Optional trailing controls rendered before the clear button inside the toolbar's roving-focus group.

**Events:**

- `lr-clear-request` (`CustomEvent<LyraActionBarClearDetail>`, cancelable) — Fired before clearing selection when the clear button is activated (`reason: 'clear-button'`), `Escape` is pressed while open without `without-escape-clears` (`reason: 'escape'`), or `clear()` is called (`reason: 'programmatic'`). Call `preventDefault()` to keep the bar open.
- `lr-clear` (`CustomEvent<LyraActionBarClearDetail>`) — Non-cancelable notification emitted after a clear request is accepted and the bar commits closed, carrying the same `{ reason }` detail.
- `lr-show` (`CustomEvent<null>`, cancelable) — Fired before the bar opens after initial mount; `preventDefault()` keeps it closed.
- `lr-after-show` (`CustomEvent<null>`) — Fired after the show animation completes (or immediately under reduced motion).
- `lr-close-request` (`CustomEvent<LyraActionBarCloseDetail>`, cancelable) — Single cancelable proposal before closing; detail is `{ reason }`. `preventDefault()` keeps the bar open.
- `lr-hide` (`CustomEvent<LyraActionBarCloseDetail>`) — Non-cancelable notification emitted immediately after a close is accepted (or on lasting unmount with `{ reason: 'unmount' }`).
- `lr-close` (`CustomEvent<LyraActionBarCloseDetail>`) — Non-cancelable notification emitted after a close is accepted (or on lasting unmount with `{ reason: 'unmount' }`).
- `lr-after-hide` (`CustomEvent<null>`) — Fired after the bar finishes hiding (or on lasting unmount).

**CSS parts:** `toolbar`, `count`, `actions`, `end`, `clear-button`, `clear-icon`.

**CSS custom properties:** `--lr-action-bar-offset`, `--lr-action-bar-inset-inline`, `--lr-action-bar-padding`, `--lr-action-bar-gap`, `--lr-action-bar-max-inline-size`, `--lr-action-bar-z-index`, `--lr-action-bar-clear-hover-bg`, `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, `--lr-overlay-shadow-anchored`, `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, `--lr-icon-button-radius`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-action-bar.js';
  import '@aceshooting/lyra-ui/components/lr-button.js';

  const bar = document.querySelector('lr-action-bar');
  bar.addEventListener('lr-clear', (event) => {
    console.log('Cleared via', event.detail.reason);
  });
</script>

<lr-action-bar open count="3" label="Row actions">
  <lr-button size="s" variant="neutral" appearance="outlined">Archive</lr-button>
  <lr-button size="s" variant="danger" appearance="filled">Delete</lr-button>
</lr-action-bar>
```
