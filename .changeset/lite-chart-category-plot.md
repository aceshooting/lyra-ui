---
"@aceshooting/lyra-ui": minor
---

`lr-lite-chart` aligns categorical line points with bar centers by default when charts share a sync group. Set `category-alignment="edge"` or `"band"` to choose the positions explicitly.

Use `null-style="gap-mark"` to distinguish missing observations from zero. Use `categoryBands` to label a range of categories with a shaded region in the plot or a strip above it.

The legend can toggle series visibility without a charting dependency. Use `hiddenDatasets` and the legend visibility events to control the selection. The value axis rescales to visible data, and each series keeps its original color.

The new Lite Chart behavior adds 7,197 raw bytes to the packed core registration bundle across the same 11 JavaScript files.
