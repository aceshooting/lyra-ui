---
"@aceshooting/lyra-ui": patch
---

- `lr-progress-bar` and `lr-progress-ring` no longer throw when their label holds an SVG with an element named `slot`.
- `lr-model-select` and `lr-voice-picker` with `allow-custom` never commit the typed id of a disabled entry, also when a `lr-change-request` listener disables it.
- `toast()` keeps the placement and the action it was called with when you reuse the options object, and a `lr-toast-item` waits for a `lr-toast` that its own scoped registry defines later.
- `data-dialog` and `data-drawer` buttons work inside a closed shadow root that holds the dialog or drawer.
- `lr-dialog` and `lr-drawer` return focus to the first opener after a `lr-hide` listener reopened them. `prompt()` resolves with the value that `validate` accepted, also when a listener clears the field while the dialog closes.
- `lr-action-bar` sends no `lr-clear` for a selection that a `lr-clear-request` or `lr-close` listener opened the bar for.
- `lr-notification-list` ignores a read button that is still visible after `without-read-actions` was set. `toggle()` of `lr-help` counts each call before the first render.
- `lr-empty` and `lr-app-rail-group` follow a heading `role` that is added or removed in place.
- `lr-kbd`, `lr-empty`, `lr-badge` and other components that treat an empty default slot differently follow text that is written into an existing text node.
- `lr-sheet`: a panel that you drag away leaves from where you release it, and the drag no longer sizes a sheet inside it.
- A press on the first pixels of a button in a `lr-alert` that slides in counts.
- Styles: a pressed close button of `lr-toast-item` and `lr-alert`, and an open `lr-navigation-menu-item`, keep the hover colour you set; an inline `lr-callout` follows `--lr-callout-gap`; the dot and the pulse ring of `lr-badge` and `lr-tag` follow colours set through `::part()`; and the dot of a `variant="text"` tag stays visible with `appearance="accent"`.
- `lr-chip-group`: an `all-value` of spaces names no chip. `lr-qr-code` reports a value that is too long without loading the optional peer.
