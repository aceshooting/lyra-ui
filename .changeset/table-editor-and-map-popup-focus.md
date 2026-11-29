---
"@aceshooting/lyra-ui": patch
---

`lr-table` cell editors use a neutral border at rest and the brand color on visible focus. Customize these states with `--lr-table-cell-editor-border-color` and `--lr-table-cell-editor-focus-border-color`.

`lr-map` preserves focus when a marker activation handler renders and focuses another control during an asynchronous update. The marker popup still opens.

Chart legend text and its background now change together when switching themes, preserving contrast. Together with the cell-editor styles, this adds 80 raw bytes to the packed core registration bundle, which measures 6,005,688 bytes.

With the chart legend contrast fix included, this build adds 21 gzip bytes to agent-tools, 19 to retrieval, and 27 to the server registration bundle. Lyra Gen’s lazy JavaScript also grew. The exceeded limits use measured sizes rounded up to the next 64 bytes.
