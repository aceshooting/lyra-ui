---
"@aceshooting/lyra-ui": patch
---

`lr-export-button` no longer takes focus when it connects disabled or loading, or when that state clears, while neither it nor its menu has focus. Focus is still parked on the host and handed back to the trigger only when the trigger or a menu entry was focused.
