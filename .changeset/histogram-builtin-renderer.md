---
"@aceshooting/lyra-ui": patch
---

Load the histogram's SVG renderer only when selected in the browser, while keeping server-rendered SVG available. Builtin histograms honor synchronized categories, reference annotations, axis and grid visibility, tooltip suppression, and the legacy value formatter. Import `lr-lite-chart.js` directly when using a standalone lite chart or preloading its renderer.
