---
'@aceshooting/lyra-ui': patch
---

Large collections respond faster:

- `lr-data-grid` prepares only the rows on screen when an editable or custom-formatted grid is sorted, filtered or edited, and sorts by several plain columns in one fast pass per column.
- `lr-document-library` reuses the row elements of the page it replaces when a search, tag filter or sort brings in other documents.
