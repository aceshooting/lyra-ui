<!-- GENERATED from llms/agent-tools/lr-tool-result-dialog.md -->

# `lr-tool-result-dialog`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tool-result-dialog.js';` (stable alias, registers tag)
- **Class** `LyraToolResultDialog`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/tool-result-dialog/tool-result-dialog.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 29 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tool-result-dialog`

User dismissal emits cancelable `lr-close-request` with `{ reason }` before closing. The maximize button emits `lr-maximize-change` with `{ maximized }` after an accepted toggle.

The panel accepts `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`, and `--lr-overlay-shadow-modal`.

Opening above an existing native `dialog.showModal()` keeps this dialog interactive, including
pointer input, keyboard focus, and Escape dismissal. Its host and slotted children remain in their
authored DOM locations, and closing leaves the underlying native modal open.

A full tool-call detail overlay: a status/duration header plus a `body` slot where a consumer
typically places a `<lr-tab-group>` with Input/Preview/JSON/Raw panels. First-party invention (no Web
Awesome equivalent). This component knows nothing about what's inside that slot — it only supplies
the modal chrome around it. It keeps its own shadow template rather than nesting a `<lr-dialog>`,
so slot-forwarding does not put a forwarding `<slot>` where a slotted `<lr-tab-group>`'s own light-DOM
child scan expects real projected content, while its modal behavior participates in the shared
overlay stack.

Closing returns focus to the element that held it when the dialog opened, including an opener the host re-shows only after the close.

A non-empty host `aria-label` names the dialog before a direct `accessibleLabel` value; without
either, the visible tool title names it. This precedence applies in ordinary and native modal contexts.

**Properties:**

- `open: boolean = false` (reflected) — whether the dialog is open; set it directly or use the
  lifecycle methods below
- `lightDismiss: boolean = false` (attribute `light-dismiss`) — opt in to backdrop-click
  dismissal; Escape and the built-in close button remain available without it
- `accessibleLabel: string | null = null` (attribute `aria-label`) — a non-empty host attribute names
  the semantic dialog owner, taking precedence over a direct property value. Without either, its
  visible heading supplies the accessible name.
- `toolName: string = ''` (attribute `tool-name`) — the tool's name, rendered prominently in the
  header
- `status: 'pending'|'running'|'success'|'error'|'denied'|'incomplete' = 'pending'` (reflected) —
  drives the header's status badge; same status vocabulary as `<lr-tool-call-chip>`. `incomplete`
  (21.1.0) is a call that ended without a result; its badge reads `Incomplete` in the neutral
  pending look, through its own `--lr-tool-result-dialog-incomplete-*` pair; an unknown value
  normalizes and reflects as `pending`
- `durationMs?: number` (attribute `duration-ms`) — how long the call took, in milliseconds; omitted
  from the header entirely when unset
- `maximized: boolean = false` (reflected) — near-fullscreen presentation of the same open dialog

**Methods:** `show(): void` opens the dialog; `hide(reason: ToolResultDialogCloseReason = 'api'):
void` is the reasoned API dismissal;
`close(reason: ToolResultDialogCloseReason = 'api'): void` closes the dialog (no-op if already
closed), emits `lr-close` with `{ reason }`, and returns focus to whatever had it before
the dialog opened. Built-in triggers call this with `'escape'`, `'backdrop'` when `lightDismiss` is
enabled, or `'close-button'`; a
consumer's own close affordance (e.g. a footer action button) should call it directly with its own
reason string so every dismissal path funnels through the same event.

**Events:** `lr-close` (`detail: { reason: ToolResultDialogCloseReason }` — `'escape'|'backdrop'|
'close-button'|'api'|string`) fired exactly once per dismissal (`'backdrop'` requires
`lightDismiss`). This name is not dialog-scoped: nesting this dialog inside a consumer's own
`<lr-dialog>` means that dialog's `lr-close` listener also observes this event — see
`<lr-dialog>`'s `lr-close` section (in `overlays.md`) for the full list of emitters and the
target-filtering guard. `lr-maximize-change-request` (cancelable, `detail:
{ readonly maximized: boolean }`, the would-be new `maximized` state) fired when the header's
maximize/restore toggle is clicked, before `maximized` changes. `preventDefault()` vetoes the toggle.
`lr-maximize-change` (`detail: { readonly maximized: boolean }`) reports the committed toggle
after the update. `lr-close-request` is cancelable before user dismissal;
`close()` and `hide()` do not fire it. Its `detail.reason` is
`'escape'`, `'backdrop'`, or `'close-button'`, and `preventDefault()` keeps the dialog open.

**Slots:** `body` (the dialog's main content — typically a `<lr-tab-group>` with Input/Preview/JSON/Raw
panels, entirely consumer-assembled), `footer` (optional action buttons, rendered in a bottom row —
the footer row itself is hidden via `[hidden]` when nothing is slotted)

**CSS parts:** `backdrop`, `panel` (`role="dialog"` while open), `header`, `title` (wrapper around
tool name/status/duration), `tool-name`, `status`, `duration`, `header-actions`, `maximize-button`,
`close-button`, `body`, `footer`

**Themeable custom properties:** `--lr-tool-result-dialog-overlay-color` (default
`var(--lr-color-overlay)` — the backdrop scrim color, the shared token `<lr-dialog>` and
`<lr-widget>` also read, so one theme override restyles every scrim in the app),
`--lr-tool-result-dialog-maximized-inset` (default `max(var(--lr-space-l),
var(--lr-safe-area-*))` on each side — the inset applied to the panel while `[maximized]`, so the
panel clears a notch or home indicator; overridable e.g. to leave a persistent app rail visible), and
`--lr-tool-result-dialog-spin` (default `var(--lr-duration-ambient) linear`, i.e. `1.8s linear`,
and effectively stopped under reduced motion because that duration collapses to `0.001ms`), plus shared
tokens `--lr-color-surface/-border/-text-quiet/-brand/-brand-quiet/-success/-success-quiet/
-danger/-danger-quiet/-warning/-warning-quiet`, `--lr-space-*`, `--lr-radius`, `--lr-shadow-xl`,
`--lr-icon-button-size`, `--lr-focus-ring-*`, `--lr-transition-base`.

**Optional peer deps:** none.

```html
<lr-tool-result-dialog tool-name="run_query" status="success" duration-ms="1240">
  <lr-tab-group slot="body">
    <lr-tab panel="preview">Preview</lr-tab>
    <lr-tab panel="json">JSON</lr-tab>
    <lr-tab-panel name="preview">Query results</lr-tab-panel>
    <lr-tab-panel name="json"><lr-json-viewer></lr-json-viewer></lr-tab-panel>
  </lr-tab-group>
  <button slot="footer">Rerun</button>
</lr-tool-result-dialog>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-tool-result-dialog.js";
  import "@aceshooting/lyra-ui/components/lr-tab-group.js";
  import "@aceshooting/lyra-ui/components/lr-tab.js";
  import "@aceshooting/lyra-ui/components/lr-tab-panel.js";
  import "@aceshooting/lyra-ui/components/lr-json-viewer.js";

  const dialog = document.querySelector("lr-tool-result-dialog");
  dialog.querySelector("lr-json-viewer").data = { rows: [] };
  dialog.open = true;
  dialog.addEventListener("lr-close", () => (dialog.open = false));
  dialog.addEventListener("lr-maximize-change-request", (e) =>
    console.log("maximized:", e.detail.maximized)
  );
</script>
```

While open, the panel (or its native carrier) owns `role="dialog"` + `aria-modal="true"`, with the
explicit accessible name or its tool-name heading as the fallback. Document scroll is locked, and
Tab/Shift+Tab are bounded to the
panel's own focusable content in header-buttons → `body` slot → `footer` slot order (resolved
shadow-piercingly, so a slotted custom element's real focusable target inside its own shadow root is
found too). On open, focus moves to the first focusable element (falling back to the panel itself);
on close, focus returns to whatever element triggered the open (captured at open time via the active
element, since the trigger typically lives entirely outside this component). `maximized` toggles
between the constrained modal size and a near-fullscreen size within the same open dialog and
open/close lifecycle — unlike `<lr-widget>`'s fullscreen mode there's no separate non-modal resting
state, so no additional scroll-lock/focus-trap bookkeeping is needed for that transition alone.
Backdrop clicks leave the dialog open by default; add `light-dismiss` to opt in, matching
`<lr-dialog>`, `<lr-drawer>`, and `<lr-lightbox>`.

**Known gotchas:**

- a reconnect that preserves the same element instance (e.g. a drag-and-drop reparent) resumes its
  shared overlay registration and re-acquires the scroll lock if `open` was still `true` across the
  move — `disconnectedCallback`/`connectedCallback` fire back-to-back with no intervening update, so
  `willUpdate` never reruns to notice `open` did not change
- this component deliberately does **not** compose `<lr-dialog>` internally; it keeps its own
  panel template so a slotted `<lr-tab-group>` (or any other light-DOM-scanning child) sees real
  projected content rather than a forwarding `<slot>`, while still sharing the overlay stack
- `close()` is a no-op when `open` is already `false` — calling it twice in a row only fires
  `lr-close` once
- the `maximize`/`close` buttons are always the first elements in the Tab order while open,
  regardless of visual position, followed by `body` then `footer` content

**Additional API surface:**

- `--lr-tool-result-dialog-running-color` — Running status foreground. Default: `var(--lr-color-brand)`.
- `--lr-tool-result-dialog-running-bg` — Running status background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-tool-result-dialog-pending-color` — Pending status foreground. Default: `var(--lr-color-text-quiet)`.
- `--lr-tool-result-dialog-pending-bg` — Pending status background. Default: `transparent`.
- `--lr-tool-result-dialog-success-color` — Success status foreground. Default: `var(--lr-color-success)`.
- `--lr-tool-result-dialog-success-bg` — Success status background. Default: `var(--lr-color-success-quiet)`.
- `--lr-tool-result-dialog-error-color` — Error status foreground. Default: `var(--lr-color-danger)`.
- `--lr-tool-result-dialog-error-bg` — Error status background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-tool-result-dialog-denied-color` — Denied status foreground. Default: `var(--lr-color-warning)`.
- `--lr-tool-result-dialog-denied-bg` — Denied status background. Default: `var(--lr-color-warning-quiet)`.
- `--lr-tool-result-dialog-incomplete-color` — Incomplete status foreground (21.1.0). Default: `var(--lr-color-text-quiet)`.
- `--lr-tool-result-dialog-incomplete-bg` — Incomplete status background (21.1.0). Default: `transparent`.

---

**Shared tokens:** the close and action buttons read the shared icon-button tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius`; the dialog panel paints the shared floating surface through `--lr-overlay-surface`, `--lr-overlay-border` and `--lr-overlay-radius`.
