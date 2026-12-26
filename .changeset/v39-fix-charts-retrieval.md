---
"@aceshooting/lyra-ui": minor
---

- `lr-entity-card` and `lr-entity-dossier`: use `without-focus`; `without-focus-button` is deprecated and keeps working until 41.0.0.
- `lr-chart-3d`: use `selected-key` (`selectedKey`); `selected-id` (`selectedId`) is deprecated and keeps working until 41.0.0.
- `lr-histogram-core`: the bar colors have their own tokens, `--lr-histogram-fill-color-1` to `--lr-histogram-fill-color-6`. The shorter `--fill-color-1` to `--fill-color-6` still work when they are not set.
- `lr-lite-chart`: a server render contains the points of a scatter chart and its reference lines, and the browser keeps them when it hydrates the page.
- `lr-lite-chart`: when the code for a scatter plot, an annotation or another plot part cannot load, the chart shows and announces a localized message (`part="error"`). The next chart update tries again.
- `lr-lite-chart`: `legend-display="value-percentage"` uses the localized `chartValuePercentageLabel` message instead of fixed brackets.
- `lr-box-plot`: `exportData('csv')` works without `labels`.
- `lr-graph`: when its own 2D, 3D or source code cannot load, the graph shows and announces a localized message instead of loading for ever, `updateComplete` resolves, and a later update tries again.
- `lr-lite-chart`: the reading line of the canvas renderer is hidden while a pointer selects or moves a range.
- `lr-retrieval-results`: the selection checkboxes appear in a long list that was first rendered while hidden.
- `lr-chart`: `exportData()` and `snapshotPng()` use the latest `preparedData` when it was replaced several times within one frame.
