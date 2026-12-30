---
"@aceshooting/lyra-ui": patch
---

- `lr-table` now matches JSON escapes in mutable rows and frozen rows consistently. A query containing only combining marks also retains empty records.
- `lr-data-view` ignores an open chart picker after a switch to the table, even before the next render.
- `lr-pagination` disables Next at the largest safe page number when the total is unknown.
