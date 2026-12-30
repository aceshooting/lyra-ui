---
'@aceshooting/lyra-ui': patch
---

Pointing at, moving to or selecting one item no longer renews the whole view:

- `lr-flame-graph` paints only the outlines when the pointer or the keyboard moves to another frame.
- `lr-heatmap` paints only around the old and the new cell when `selectedCell` changes. It still paints every cell when `cellColor` is set.
- `lr-pivot-table` keeps the values of its table while the focus moves. A field's `format` function still runs with every move.
- `lr-sankey`, `lr-treemap` and `lr-choropleth` keep their marks while only the tooltip changes.

`lr-flame-graph` and `lr-heatmap` also paint again when a font finishes loading and when the browser restores a lost canvas.
