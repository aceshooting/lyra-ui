---
"@aceshooting/lyra-ui": patch
---

- `lr-scheduler`, `lr-chord`, `lr-sankey`, `lr-treemap` and `lr-choropleth` render when their data or `withDataTable` is still `undefined` at the first render. Before, they stayed blank.
- A linked `lr-stat` inside a linked `lr-card` keeps Shift, Ctrl, Command and middle clicks on its content away from the card's link. A click on a disabled `lr-card` inside a linked `lr-stat` no longer follows the stat's link.
- `lr-masonry`, `lr-time-range`, `lr-rating` and `lr-code-editor` follow a CSS `direction` that differs from the `dir` attribute.
