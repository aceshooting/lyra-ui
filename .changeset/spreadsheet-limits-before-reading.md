---
"@aceshooting/lyra-ui": patch
---

- `lr-spreadsheet-viewer`: the limits now also apply inside binary `.xls` files and to every part name of an archive. The sheet limit of `.xlsx`, `.xlsm` and `.xlsb` files applies before their worksheets are read, and a workbook that lists the same worksheet twice shows the load failure.
