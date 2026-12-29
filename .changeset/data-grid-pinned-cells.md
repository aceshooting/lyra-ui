---
'@aceshooting/lyra-ui': patch
---

`lr-data-grid` with pinned columns shows all cells again after sideways scrolling. With a fixed row height and many rows, most cells between the pinned columns could stay blank.

Pinned header and footer cells also stay above their column when a selection column scrolls away.

In Firefox, a click on a pinned cell reaches that cell instead of the one scrolled under it.
