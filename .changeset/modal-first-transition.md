---
"@aceshooting/lyra-ui": patch
---

Changing `open` before the first render of a dialog, drawer, sheet, popover, dropdown or tooltip now supersedes a pending `show()`, `hide()` or `close()`. Reopened overlays stay visible and canceled transitions no longer emit stale completion events.
