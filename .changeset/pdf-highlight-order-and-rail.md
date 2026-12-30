---
"@aceshooting/lyra-ui": patch
---

- In `lr-pdf-viewer`, clicking overlapping highlights selects the last one in the list even when it is already active.
- `lr-page-rail` ignores load and page changes from nested viewers when following a viewer without snapshots.
- `lr-highlight-layer` stops accepting clicks and keyboard input as soon as you set `withoutInteraction`.
