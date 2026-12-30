---
"@aceshooting/lyra-ui": patch
---

`lr-split-panel` leaves the new view's saved divider position intact when a resize listener changes `storage-key` during a keyboard step or reset.

`lr-multi-split` also discards a pending resize when the storage key changes during the request or drag and skips saving a keyboard step or drag redirected by an `lr-resize` listener. Neither component saves the step if the listener disconnects it.
