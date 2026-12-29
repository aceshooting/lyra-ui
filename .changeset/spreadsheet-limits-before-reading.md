---
"@aceshooting/lyra-ui": patch
---

- `lr-spreadsheet-viewer`: the limits now also apply inside binary `.xls` files and to every part name and every repeat count of an archive. The sheet limit of `.xlsx`, `.xlsm` and `.xlsb` files applies before their worksheets are read, and a workbook that lists the same worksheet twice shows the load failure. Comments, drawings and charts count once for each sheet that refers to them, the spans of an HTML table count however they are written, and one cell may have up to 1,000 comments.
