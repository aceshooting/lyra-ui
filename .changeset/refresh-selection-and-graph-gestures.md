---
"@aceshooting/lyra-ui": patch
---

- `lr-data-grid` respects the requested initial page when loading rows from a server. Cell updates during a page or sort change leave rows from the other view intact when `rowKey` is a function.
- `lr-document-library` returns to the first page when a local search, filter or sort changes.
- `lr-graph` keeps the current zoom and pan when preset data changes. SVG hover follows the same node or edge across updates, and dragging a node moves it in large force layouts. In `lr-graph-legend`, a press on one type can no longer hide a replacement type.
- `lr-flow-canvas` uses the first configured input when a connection ends on the body of a card. Connections also work with touch and inside closed shadow roots.
- `lr-source-picker` and `lr-retrieval-results` ignore actions on rows that have disappeared and respect data replaced by selection listeners.
- `lr-heatmap` keeps the keyboard cursor on a cell that remains available after a refresh. It and `lr-gauge` preserve an explicitly assigned role even when it matches the generated one. The heatmap also preserves an explicit accessible label in that case.
