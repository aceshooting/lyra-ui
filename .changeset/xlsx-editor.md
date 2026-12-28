---
'@aceshooting/lyra-docs': minor
---

New experimental `<lr-xlsx-editor>`, a spreadsheet editor for `.xlsx`, `.xlsm`, `.xltx` and `.xltm` files. Import `@aceshooting/lyra-docs/xlsx/editor`; it needs no stylesheet. It edits cells in a grid and in a formula bar, with several sheets, undo and redo, copy and paste, and keyboard use. Only edited cells change; existing styles, charts, comments, macros and custom data are kept. A save can also add a date format, and it updates what the file stores about formulas and their calculation. Formulas are kept and can be written, but not calculated: a spreadsheet program calculates them when it opens the saved file. Macros are kept and never run. `@aceshooting/lyra-docs/xlsx` has the same editing without a user interface: `createXlsxSession()`, `inspectXlsxPackage()` and `fetchXlsxBytes()`.
