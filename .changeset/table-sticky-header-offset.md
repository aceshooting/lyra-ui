---
"@aceshooting/lyra-ui": minor
---
`lr-table` adds `--lr-table-sticky-header-offset` and `--lr-table-sticky-footer-offset` (default `0`): under `scroll-mode="page"`, and under `"auto"` while the table keeps page flow, the sticky header row pins that far below the top of the page or outer scroller, and the `columns[].footer` row that far above its bottom, so an app shell's own sticky top bar no longer covers the header. A table that scrolls itself ignores both, since it pins at its own scrollport's edge.
