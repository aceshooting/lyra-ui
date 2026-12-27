---
'@aceshooting/lyra-ui': patch
---

Overlays, toasts and `lr-virtual-list` rows no longer carry the code path for browsers without the native Popover API. Every supported browser (Chrome 120, Firefox 125, Safari 17 or later) has it. The check that told a native `:popover-open` selector from a polyfilled one and the replacement row positioning of `lr-virtual-list` are removed. Recovery after a failed `showPopover()` call stays.
