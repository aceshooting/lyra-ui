---
"@aceshooting/lyra-ui": minor
---

`lr-virtual-list` adds `--lr-virtual-list-sticky-header-offset` (default `0`). Under an external `scrollElement` or the `Window`, the `sticky-group` band pins that far below the scroller's top edge, so it clears an application's own sticky top bar. The offset is resolved live (`px`, `rem`, `em`, CSS math), and the group shown, the push-out, and `scrollToIndex()`/`active-item-id` targets all account for it. A list scrolling its own viewport ignores it.
