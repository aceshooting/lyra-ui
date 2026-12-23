---
'@aceshooting/lyra-ui': patch
---

`<lr-data-grid>` `selectedRows`, `copySelectedRows()` and `getColumnFacets()` now return the current rows after an `updateCells()` call that patched cells in place, instead of the rows from before the patch.
