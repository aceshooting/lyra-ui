---
"@aceshooting/lyra-ui": minor
---

`lr-spreadsheet-viewer` gains a built-in `.xlsx` reader on the npm-published `fflate` and `saxes` packages, new optional peers. It is used only when the SheetJS `xlsx` peer cannot load, so a page that installs SheetJS renders exactly as before. It reads shared, inline and formula strings, numbers, booleans, error codes and dates by number format (both date systems) across every sheet, within the viewer's row, column, cell, sheet and archive limits plus an inflate-ratio guard; other number formats render as plain numbers, and legacy `.xls` still needs SheetJS. The autoloader loads the viewer with either `xlsx`, or `fflate` and `saxes` together, in `optionalPeers` or `data-lyra-optional-peers`. In development the viewer prints one warning only when neither reader can read a workbook; a missing SheetJS peer alone, and `loadSheetJsCached()`, no longer warn.
