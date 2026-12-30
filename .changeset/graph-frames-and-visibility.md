---
'@aceshooting/lyra-3d': patch
'@aceshooting/lyra-ui': patch
---

- Graphs and other 3D views: a click or tap right after a resize, a data change or while the glow effect loads acts on the item you see at that place, and does nothing if the picture is no longer current. In the `graph-gl2` engine this also holds for `pick()`.
- `lr-graph`: when the data changes while the graph is out of view or in a background tab, the former graph is released from memory at once. The new graph is drawn when it is visible again.
- `lr-graph`: an SVG graph that you move in the page while its code still loads is drawn. Before, it could stay a placeholder.
