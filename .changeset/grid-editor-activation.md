---
"@aceshooting/lyra-ui": patch
---

In `lr-data-grid`, holding Enter keeps the newly opened editor active and holding F2 toggles a checkbox only once. If an invalid draft loses focus, the grid keeps any new editor opened by the `lr-cell-edit-invalid` listener.
