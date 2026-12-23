---
'@aceshooting/lyra-ui': minor
---

Large data sets draw and update with less work, and several components load less code up front:

- `lr-chart` and `lr-lite-chart` update prepared series in place instead of rebuilding them, and dense line series draw through a canvas path.
- `lr-graph` loads its 2D canvas, SVG and 3D code only for the view in use. `focusNode()` and `fit()` called before that code has loaded still apply once it has. `edges` keeps up to 20,000 entries (was 10,000).
- `lr-tree`, `lr-file-tree`, `lr-json-viewer`, `lr-data-grid`, `lr-trace-tree`, `lr-span-waterfall` and `lr-task-list` read each source record fewer times.
- While a chart's data table is hidden, a chart with thousands of values gives assistive technology an evenly spread sample of 64 rows. Set `with-data-table` for the full table.
- `lr-tab-group` no longer keeps a stale scroll fade after folding tabs into its overflow menu.
