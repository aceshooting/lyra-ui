---
'@aceshooting/lyra-ui': patch
---

`lr-spreadsheet-viewer`, `lr-csv-viewer` and `lr-dataset-viewer` no longer read every visible column header from a `dataSource` again when a layout or state change leaves the visible column range unchanged.
