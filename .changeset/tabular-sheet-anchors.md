---
'@aceshooting/lyra-ui': patch
---

`lr-csv-viewer` and `lr-dataset-viewer` now ignore highlights and reject jumps for ranges that name a sheet, such as `Two!A1`. Use `A1` to target the current table. Workbook searches in `lr-spreadsheet-viewer` now look up each result by sheet key without scanning every sheet.
