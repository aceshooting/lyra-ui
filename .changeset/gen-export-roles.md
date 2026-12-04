---
'@aceshooting/lyra-gen': minor
---

`exportViewData()` now exports every role whose props carry tabular data, not just the original fourteen: bar-list, box-plot, bubble-chart, calendar, category-bar, chord, comparison, context-meter, donut-chart, graph, histogram, horizontal-bar, kpi-row, map (markers and choropleth values), mind-map, radar-chart, radial-bar, radial-chart, scatter-chart, span-waterfall, test-results, tile-map, timeline, trace-tree, tracker and tree. Numbers stay raw. `exportableRoles` lists the exportable roles and `canExportNode(node, state?)` tells a host whether a node yields at least one row, so empty menu entries can be hidden. `DataExportHeadings` gains translatable keys `q1`, `median`, `q3`, `x`, `y`, `radius`, `status`, `kind`, `start`, `end`, `duration`, `time`, `location`, `longitude` and `latitude`; existing keys are reused where they apply, and hosts that omit the new keys get English defaults.
