---
"@aceshooting/lyra-ui": patch
---

`lr-style-panel`: `openAccentPicker(anchor)` no longer moves the controls around a hidden panel. The popover closes when its anchor or the panel leaves the document, and a call with an element that is not visible resolves to `false`.
