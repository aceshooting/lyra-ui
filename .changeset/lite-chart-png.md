---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` exports PNG like the canvas charts. `exportData('png')` returns a PNG data URL of the rendered plot at its CSS size times `devicePixelRatio`, and the new `snapshotPng(options?)` follows `lr-chart`'s contract: it waits for pending updates, accepts `width`, `height` and `includeLegend`, and rejects with the same typed errors. The image is drawn from the live SVG and its computed styles rather than from serialized markup, so theme tokens arrive as resolved colors, forced-colors textures are kept, label text is always drawn as text, and every tick keeps its own reading direction under RTL. A supplied size scales the current view uniformly instead of laying the plot out again.

`snapshotPng()` on `lr-chart`, its subclasses, `lr-box-plot` and `lr-lite-chart` accepts a `background` CSS color, resolved in the chart's theme scope and painted under the plot and legend; omitted, the PNG stays transparent as before. `lr-histogram` with `renderer="builtin"` now supports `exportData('png')` and `snapshotPng()` through its SVG plot instead of returning an empty string and rejecting with `NotSupportedError`.
