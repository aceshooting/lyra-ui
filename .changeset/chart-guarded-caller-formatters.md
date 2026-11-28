---
"@aceshooting/lyra-ui": patch
---

`lr-chart`, `lr-lite-chart` and `lr-box-plot`: a caller formatter (`formatter`, `valueFormatter`, the tooltip title/footer formatters, and lite-chart's `pointText`, `legendText`, `tableCellFormatter` and `tickFormat`) that throws or returns nothing now falls back to the next formatter or the default text instead of breaking the render, tooltip or export, and a non-string result is converted to text.
