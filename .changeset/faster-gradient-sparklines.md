---
'@aceshooting/lyra-ui': patch
---

- `lr-sparkline` with `fill-style="gradient"`: the `fill` part is now a group that holds the gradient and the area path. A fill color token set through `::part(fill)` colors the gradient; a plain `fill` property there changes only a solid area.
