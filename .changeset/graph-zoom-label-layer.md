---
'@aceshooting/lyra-ui': patch
---

`lr-graph` with the canvas renderer zooms large graphs with far fewer full repaints. Crossing the zoom level at which node labels appear or disappear, and zooming out while everything drawn is already painted, no longer repaint every node and link. Selecting a node of a dense graph now always shows its label, the keyboard focus ring follows the cursor while the view still moves, and leaving the 2D view frees the bitmaps of the last gesture.
