---
'@aceshooting/lyra-ui': patch
---

- Prevent `lr-toggle-group` from freezing the page when a toggle is waiting for a scoped definition.
- Keep `lr-slider` range steps and submitted values in sync when stepping immediately after a value change. Resetting a form during `lr-time-range` input now cancels the pending keyboard change.
- Keep `lr-swatch-picker` clicks and arrow keys tied to the visible swatch when the palette changes.
- Release old paged token lists when `lr-token-input` is cleared and avoid measuring the same range edit twice in an auto-growing `lr-textarea`.
