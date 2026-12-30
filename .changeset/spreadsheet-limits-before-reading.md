---
"@aceshooting/lyra-ui": patch
---

- `lr-spreadsheet-viewer`: resource limits now apply consistently across `.xls`, `.xlsx`, `.xlsm`, `.xlsb`, ODS and HTML spreadsheets before sheet parsing, workbooks with duplicate worksheet references fail to load, and a cell is limited to 1,000 comments.
