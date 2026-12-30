---
'@aceshooting/lyra-ui': patch
---

Methods called right after you assign new data, or before the first render of an element in the page, now work on that data. This covers `scrollToIndex()` of `lr-virtual-list` and `lr-data-grid`, `editCell()`, `resetEditors()` and `resetCellEditor()` of `lr-table`, the scroll and expand methods of `lr-gantt`, the row and column selection of `lr-heatmap`, and `fit()` and `focusNode()` of `lr-graph`, `lr-knowledge-graph-explorer`, `lr-flow-canvas` and `lr-org-chart`.
