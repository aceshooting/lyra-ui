---
'@aceshooting/lyra-ui': patch
---

`lr-data-grid` keeps keyboard focus in the grid when a refresh fails or the rows are cleared.
When a row moves or disappears, focus from its expand button or a button in a formatted cell
follows the row or returns to the cell at its former position.
