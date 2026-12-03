---
"@aceshooting/lyra-ui": patch
---

`lr-histogram` now honors the `data-table` slot and exposes the `data-table` and `data-table-toggle` parts in its built-in SVG renderer as well as Chart.js. Without a supplied table, the generated alternative stays available to assistive technology.
The built-in renderer also exposes the `legend`, `legend-item`, `legend-swatch`, `description`, `limit` and `sync-crosshair` parts. `lr-chart` keeps its generated or slotted data table when the Chart.js peer cannot load.
