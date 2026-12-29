---
"@aceshooting/lyra-ui": patch
---

`lr-data-grid` with rows taller than `--row-height` keeps its scroll place when `rowClass`, `selectable`, `strings`, the columns or the width of the grid change. Before, it could jump by the height of a row or more.
