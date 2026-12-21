---
'@aceshooting/lyra-ui': patch
---

`lr-rich-text-editor` keeps the caret, the selection, undo history and the pending `change` event when a host writes the current value back, as controlled bindings do on every `input`. A write that changes the content still clears undo history.
