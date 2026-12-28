---
"@aceshooting/lyra-ui": patch
---

The canvas renderer of `lr-lite-chart` matches its SVG renderer, and chart legends match their plots.

- `lr-lite-chart` with canvas bars activates the bar under the pointer in grouped and stacked charts, keeps `colors` and the selection outline in dense charts, and places bars on their ticks with `category-alignment="edge"`.
- Canvas scatter points are found at their new place after only `labels` changed.
- Canvas lines, bars and points stay in place when the values span more than the largest number.
- `lr-lite-chart` draws SVG marks when the browser gives no 2D context.
- The CSV export of a scatter chart keeps the data it started with when a formatter replaces it.
- Legend swatches of `lr-chart` use `--fill-color-N` and `--border-color-N` as the plot does, and the `color` of a spatial series.
- `lr-histogram` and `lr-histogram-core` keep what a listener of `lr-legend-visibility-change-request` writes to the element.
- A histogram with one right-closed interval and no upper bound is labeled with the lower edge that it counts.
- `without-limit-summary` no longer removes the notice about dropped values for assistive technology.
- Charts in a `sync-group` try again on the next pointer or focus visit when the synchronization code could not be loaded.
