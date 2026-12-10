---
"@aceshooting/lyra-ui": minor
---

`lr-style-panel` can lay its controls out in columns: set `--lr-style-panel-columns` to the column count, and the panel drops columns as it narrows, down to one, once a column would fall below `--lr-style-panel-column-min-inline-size` (default `12rem`). The accent row and the reset button span every column. Unset, the panel keeps its single column.
