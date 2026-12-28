---
'@aceshooting/lyra-docs': minor
---

`<lr-xlsx-editor>` no longer loses text while you type. A save leaves a cell or formula field that has focus open and saves the last applied contents, edits made while a save runs are kept, and setting `activeSheet` applies open text first. After an edit during a save, `acknowledgeSaved()` returns `stale-save`, and the workbook still counts as changed. A copied formula now follows the cell where it is pasted (`=A1+B1` becomes `=A2+B2` one row below), parts with `$` stay, and a cut formula keeps its text. Text with dots such as `2.1.12` becomes a date only in locales that write dates with dots, so version numbers stay text in English.
