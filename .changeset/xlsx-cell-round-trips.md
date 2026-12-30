---
'@aceshooting/lyra-docs': patch
---

- Saving and reopening a workbook preserves literal text such as `_x0041` immediately before a control character.
- Copying a blank cell or a column ending in a blank cell now preserves that blank on plain-text paste.
- In a read-only spreadsheet session, `readCells()` now reports `read-only` for each cell, consistent with `can()`.
