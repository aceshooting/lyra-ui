---
'@aceshooting/lyra-ui': patch
---

`updateComplete` of an `lr-graph` in the 3D view now also waits until the code that draws the view has loaded. It could resolve earlier, so `updateComplete` was no sign that the graph could already draw or answer a click.
