---
"@aceshooting/lyra-ui": patch
---

`lr-tree` with more than 100 rows keeps one scroll height. Rows not yet seen counted as 24 pixels high instead of their real height, so the scrollbar and the page below the tree moved while scrolling. The size, row height, control size, large text and descriptions now count, and the focus ring of such a row is no longer thinner at its corners. Printed pages now show the `icon` of every row in `data`; rows that had never been in view came out without it.
