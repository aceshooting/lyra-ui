---
"@aceshooting/lyra-ui": patch
---

- `lr-virtual-list`, and the viewers and lists built on it, render for a new viewport height only when it changes which rows are shown.
- `lr-flow-canvas` renders at most twice when it mounts, once for its content and once for the measured layout, and builds each node name once per render.
- `lr-scroller` renders once when it mounts if its content fits.
- Form controls build a validation message only for an invalid state, and once per update instead of twice.
- Popups read the scroll containers they share with their anchor fewer times when they open.
- Charts read their style once per draw instead of once per token.
- `lr-json-viewer`, `lr-xml-viewer`, `lr-tile-map`, `lr-markdown-editor` and `lr-rich-text-editor` look up a text that repeats in every row or button once per render.
- `lr-select` and `lr-combobox` with many options need about a quarter less memory and are ready sooner: an option draws its check icon only while it is selected.
