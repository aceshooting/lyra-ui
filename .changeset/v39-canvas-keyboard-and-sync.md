---
"@aceshooting/lyra-ui": patch
---

Fixes in the charts, the timeline and the table.

- On a canvas plot of `lr-lite-chart`, ArrowUp and ArrowDown move between the series, so every series can be reached and activated by key. Enter activates the mark that the pointer last reached.
- A canvas plot of `lr-lite-chart` takes part in its `sync-group`, shows a texture per bar series in forced colors, draws no bar for zero in dense charts, and keeps edge-aligned bars on their ticks while data is appended.
- `lr-lite-chart` ignores a click on a bar whose data was replaced since it was drawn, and a range set right after `resetZoom()` stays.
- `lr-lite-chart` keeps the band of two visible series when another series is hidden, totals the plotted points in the legend of a scatter chart, and spreads very large values on a logarithmic scatter axis.
- `lr-lite-chart` applies the shared limit on values to every series when only some of them are typed arrays.
- `snapshotPng({ includeLegend: true })` shows the legend swatch of a dashed line.
- `revealSourcePoint()` of `lr-chart` finds a point of the latest `preparedData` when it was replaced twice within one frame.
- In `lr-timeline` with `marker-alignment="center"`, forced colors no longer cover the markers, and connectors end outside large ordered markers.
- Sortable headers of `lr-table` show the pointer cursor.
