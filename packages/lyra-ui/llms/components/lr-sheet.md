<!-- GENERATED from llms/overlays/lr-sheet.md -->

# `lr-sheet`

- **Import** `import '@aceshooting/lyra-ui/components/lr-sheet.js';` (stable alias, registers tag)
- **Class** `LyraSheet`, unregistered from `@aceshooting/lyra-ui/components/overlays/sheet/sheet.class.js`
- **Family** `components/overlays/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `dismissible` / `dismissible` since `unreleased`; use property `without-dismiss`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Deprecated property** `modal` / `modal` since `unreleased`; use property `non-modal`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Deprecated property** `showHandle` / `show-handle` since `unreleased`; use property `without-handle`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 11 parts, 22 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-sheet`

Interactive multi-detent sheet overlay anchored to any logical viewport edge (`bottom`, `top`,
`start`, or `end`) with pointer/touch drag physics, velocity-aware detent snapping, optional
drag-to-dismiss, and modal or non-modal (modeless) presentation.

Built on a native `<dialog>` top-layer element (`showModal()` by default; `show()` when
`non-modal` is set so underlying maps, canvases, or dashboards remain interactive) coordinated
with Lyra's shared overlay stack for Escape ordering, focus trapping, focus return, and document
scroll locking.

### Attributes & properties

- `open: boolean = false` (attribute `open`, reflected) — whether the sheet is open. Assigning after
  initial render runs the cancelable `lr-show` / `lr-close-request` lifecycle; initial markup
  `<lr-sheet open>` opens silently.
- `placement: LyraSheetPlacement = 'bottom'` (`'bottom' | 'top' | 'start' | 'end'`, attribute
  `placement`, reflected) — viewport edge to anchor to. Logical `start` and `end` mirror
  automatically under RTL.
- `detents: readonly number[] = [0.5, 0.9]` (attribute `detents`, comma-separated e.g.
  `detents="0.35,0.65,0.92"`) — ascending snap-point fractions clamped to `[0.05, 1]`, deduplicated
  and sorted ascending (capped at 16 stops).
- `activeDetent: number = 0` (attribute `active-detent`, reflected) — active 0-based index into
  `detents`. Blank attributes preserve `0`; out-of-range indices clamp to `[0, detents.length - 1]`.
- `nonModal: boolean = false` (attribute `non-modal`, reflected) — when `true`, opens modelessly
  via `show()` without a scrim, focus trap, or scroll lock so background content stays clickable;
  when `false` (default), opens modally via `showModal()`.
- `modal: boolean = true` (attribute `modal`) — deprecated inverse of `non-modal`.
- `withoutDismiss: boolean = false` (attribute `without-dismiss`, reflected) — disables built-in
  dismissal affordances (close button, backdrop click, Escape key, and dragging below the lowest
  detent). Programmatic `hide()` always works.
- `dismissible: boolean = true` (attribute `dismissible`) — deprecated inverse of
  `without-dismiss`.
- `label: string = ''` (attribute `label`, reflected) — visible header title when the `label` slot is empty.
- `withoutHeader: boolean = false` (attribute `without-header`, reflected) — suppresses the header
  row completely.
- `withoutHandle: boolean = false` (attribute `without-handle`, reflected) — hides the draggable,
  keyboard-accessible detent handle (`role="slider"`).
- `showHandle: boolean = true` (attribute `show-handle`) — deprecated; use
  `without-handle`, which has the opposite meaning. When both are written, the later one wins.

### Methods

- `show(detentIndex?: number): Promise<void>` — opens the sheet (optionally snapping to
  `detentIndex`), resolving after `lr-after-show`.
- `close(reason?: LyraSheetCloseReason): Promise<void>` — requests closing with `reason` (default
  `'api'`) via cancelable `lr-close-request`, then commits `open = false`, emits non-cancelable
  `lr-hide` and `lr-close` with `{ reason }`, and resolves after `lr-after-hide`.
- `hide(): Promise<void>` — alias for `close('api')`.
- `snapTo(detentIndex: number): void` — snaps to the clamped `detentIndex`, emitting `lr-snap-change`
  and announcing the new size when the active detent changes.

### Slots

- default — scrollable sheet body content.
- `label` — rich header title content (wins over the `label` property).
- `header-actions` — extra controls rendered in the header row before the close button.
- `footer` — footer action row (hidden automatically when empty).

### Events

- `lr-show` — cancelable event fired before opening (`preventDefault()` keeps the sheet closed).
- `lr-after-show` — fired after the open transition completes.
- `lr-close-request` — single cancelable proposal fired before closing, covering built-in affordances
  (`'escape'`, `'backdrop'`, `'close-button'`, `'drag'`), `close()`, `hide()`, and `open = false`,
  with detail `{ reason }`. `preventDefault()` keeps the sheet open.
- `lr-hide` — non-cancelable notification emitted immediately after a close is accepted (or when an
  open sheet unmounts) with detail `{ reason }`.
- `lr-close` — non-cancelable notification emitted after a close is accepted (or when an open sheet
  unmounts) with detail `{ reason }`.
- `lr-after-hide` — fired after the close transition completes.
- `lr-snap-change` — fired when the active detent changes via drag, keyboard navigation, or
  `snapTo()` with detail `{ index: number; detent: number }`.

### CSS parts

`base`, `backdrop`, `panel`, `handle`, `handle-bar`, `header`, `title`, `header-actions`,
`close-button`, `body`, `footer`.

### CSS custom properties

`--lr-overlay-surface`, `--lr-overlay-border`, `--lr-sheet-bg`, `--lr-sheet-color`,
`--lr-sheet-border-color`, `--lr-sheet-radius`,
`--lr-sheet-shadow`, `--lr-sheet-overlay-color`, `--lr-sheet-backdrop-filter`,
`--lr-sheet-spacing`, `--lr-sheet-spacing-block`, `--lr-sheet-duration`,
`--lr-sheet-backdrop-duration`, `--lr-sheet-handle-color`, `--lr-sheet-handle-hover-bg`,
`--lr-sheet-handle-active-bg`, `--lr-sheet-handle-width`, `--lr-sheet-handle-height`,
`--lr-sheet-close-color`, `--lr-sheet-close-hover-color`, `--lr-sheet-close-hover-bg`,
`--lr-sheet-close-active-bg`.

### Usage

**TypeScript contracts:**

`type LyraSheetPlacement = 'bottom' | 'top' | 'start' | 'end';`

`type LyraSheetCloseReason = 'escape' | 'backdrop' | 'close-button' | 'drag' | 'api' | 'unmount' | (string & Record<never, never>);`

`type LyraSheetCloseSource = LyraSheetCloseReason;`

`LyraSheetCloseDetail {
  readonly reason: LyraSheetCloseReason;
}`

`type LyraSheetHideDetail = LyraSheetCloseDetail;`

`LyraSheetRequestCloseDetail {
  readonly reason: LyraSheetCloseReason;
}`

`LyraSheetSnapChangeDetail {
  readonly index: number;
  readonly detent: number;
}`

`LyraSheetEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-close-request': CustomEvent<LyraSheetRequestCloseDetail>;
  'lr-hide': CustomEvent<LyraSheetHideDetail>;
  'lr-close': CustomEvent<LyraSheetCloseDetail>;
  'lr-after-hide': CustomEvent<null>;
  'lr-snap-change': CustomEvent<LyraSheetSnapChangeDetail>;
}`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-sheet.js';

  const sheet = document.querySelector('lr-sheet');
  sheet.addEventListener('lr-snap-change', (event) => {
    console.log('Snapped to detent', event.detail.index, event.detail.detent);
  });
</script>

<lr-sheet
  label="Filters"
  placement="bottom"
  detents="0.35,0.65,0.92"
  active-detent="0"
>
  <p>Adjust filters or drag the handle to expand.</p>
  <div slot="footer">
    <button type="button">Apply</button>
  </div>
</lr-sheet>
```
