---
'@aceshooting/lyra-ui': patch
---

`lr-button` now uses weak references while waiting for icon and description updates, so loading that code no longer keeps removed buttons alive.
