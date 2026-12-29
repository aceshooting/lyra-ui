---
'@aceshooting/lyra-ui': patch
---

`lr-graph` with the canvas renderer starts a zoom or pan of a large graph from the picture already on screen instead of painting every node and link again, and paints again after the browser has restored a lost canvas.
