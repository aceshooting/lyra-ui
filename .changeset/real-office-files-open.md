---
'@aceshooting/lyra-ui': patch
---

`lr-spreadsheet-viewer` opens legacy `.xls` workbooks that carry an embedded theme package, and `.xlsb`/`.xlsx` workbooks with a Power Pivot data model or printer settings; both were refused as malformed archives. `lr-archive-viewer` lists ZIP files whose entry names use code page 437 instead of UTF-8. `lr-document-preview` lays out a text file above 256 KiB in blocks, so a file of several megabytes no longer freezes the page.
