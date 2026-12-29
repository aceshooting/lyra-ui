---
'@aceshooting/lyra-docs': minor
---

Saving in `<lr-xlsx-editor>` leaves the active cell or formula field open and saves the last applied contents. Edits made during a save are kept. Setting `activeSheet` applies open text first. After an edit during a save, `acknowledgeSaved()` returns `stale-save` and the workbook still counts as changed. A copied formula follows the cell where it is pasted. For example, `=A1+B1` becomes `=A2+B2` one row below. References with `$` keep their fixed parts and a cut formula keeps its text. Text such as `2.1.12` becomes a date only in locales that write dates with dots, so version numbers stay text in English.
