---
"@aceshooting/lyra-ui": patch
---

- `lr-tree`: when a listener assigns new data during `collapseAll()`, the call follows the new rows and order, sends no events for rows that left, became leaves, became disabled, or closed, yields to a re-entrant `expandAll()`, and leaves data assigned in `lr-after-expand` or `lr-after-collapse` alone in both nested and windowed trees.
- `lr-tree`: `expandAll()` and `collapseAll()` avoid extra render passes when an `lr-node-toggle` listener only writes the reported disclosure state back into `data`.
- `lr-tree`: `lr-bulk-toggle` after `expandAll()` also names a lazy branch whose children a listener assigned at once.
