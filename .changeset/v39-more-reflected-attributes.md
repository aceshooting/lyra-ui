---
'@aceshooting/lyra-ui': minor
---

More properties write their attribute when your code sets them. Each attribute worked in markup before. An element whose options you leave alone gets none of them. CSS selectors such as `lr-treemap[loading]` now also match an element whose property was set from code. Stored DOM snapshots can show the new attributes; update them.

- `with-data-table` and `data-table-toggle`: `lr-chart` and the elements for its chart types (`lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart`), `lr-box-plot`, `lr-histogram-core`, `lr-lite-chart`, `lr-chord`, `lr-choropleth`, `lr-sankey` and `lr-treemap`; `lr-tile-map` with `with-data-table`.
- `size`: `lr-chart` and the same elements for its chart types. `orientation`: `lr-carousel`.
- `frame`, `actions-layout`, `toolbar-placement` and `toolbar-align`: `lr-prompt-input`.
- `with-legend`: `lr-box-plot` and `lr-lite-chart`. `without-tooltip`: `lr-lite-chart`.
- `loading`: `lr-chord`, `lr-choropleth`, `lr-sankey`, `lr-treemap` and `lr-command-palette`.
- `searchable`: `lr-country-picker`, `lr-currency-picker`, `lr-locale-picker`, `lr-time-zone-picker` and `lr-unit-picker`.
- `copyable`: `lr-diff-view` and `lr-document-compare`. `without-copy` and `without-toolbar`: `lr-log-viewer`. `readonly`: `lr-approval-queue`.
- `lr-data-grid`: `hasNext = false` writes `has-next="false"`.
