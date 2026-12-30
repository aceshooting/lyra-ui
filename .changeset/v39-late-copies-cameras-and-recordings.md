---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-live': patch
'@aceshooting/lyra-3d': patch
---

Work that finishes late no longer acts on something that has ended or changed:

- `lr-push-to-talk` sends no more audio after a recording was cancelled or the control was disabled or removed. A normal stop still delivers the last part.
- `lr-qr-code` and `lr-image-viewer` report no failure for a value or source that was replaced meanwhile.
- `lr-alert`: `show()` and `hide()` called before the first render give way to a later call, and their promises also settle when the alert is removed.
- `lr-selection-toolbar` reports no copy after it closed, and a late failure no longer marks a newer selection. `lr-json-viewer` and `lr-log-viewer` report no copy after copying was switched off or the copied content is gone. In a live log, a copied line that is still in a new `entries` array is confirmed on its new row.
- `lr-live-chat` starts no tool, opens no stored conversation and downloads no picture for a conversation that was closed or replaced.
- The WebGL2 graph cancels its frames in the window it is shown in.
