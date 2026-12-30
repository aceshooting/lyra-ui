---
"@aceshooting/lyra-ui": patch
---

In `lr-chart-3d`, calling `focusRow()` just after selecting a row now keeps the cursor and table page on the requested row. Unfiltered charts also use less memory. In `lr-box-plot`, a legend click no longer hides a replacement series if the data changes during the click.

`lr-scatter-chart` now renders points when `selectedPoints` or `pinnedPoints` is initially undefined.
