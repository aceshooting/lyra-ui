---
"@aceshooting/lyra-ui": major
---

**Breaking:** `lr-spreadsheet-viewer` counts the cell references of `anchor`, `highlights` and `scrollToAnchor()` as the workbook does when it loads a file from `src`: `B6` is the workbook's B6. In a sheet whose table starts below or to the right of A1, they counted from the first used cell and marked another cell than the cited one. Migration: if you moved stored references to make up for this, store the workbook's own references again. References into `workbook` and `dataSource` input still count from their first row.
