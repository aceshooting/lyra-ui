---
"@aceshooting/lyra-ui": patch
---

`lr-tree`: when a listener assigns new data during `collapseAll()`, the call sends no more events for rows that left the data, and it closes the open branches that came in.
`lr-tree`: `lr-bulk-toggle` after `expandAll()` also names a lazy branch whose children a listener assigned at once.
