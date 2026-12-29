---
"@aceshooting/lyra-ui": patch
---

`lr-data-grid` with 80 or more rows keeps the focus and a text selection when its columns are assigned again, for example by an app that builds the column list on every render. The focus also stays when a column gets a formatter or is pinned while a cell is edited, and when the rows get a class or a detail view. After sorting, a focused row checkbox still belongs to the same row, so Space no longer selects another one.
