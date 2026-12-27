---
"@aceshooting/lyra-ui": minor
---

- `lr-data-grid`, `lr-lite-chart` and every simple component download less JavaScript before their first render: about 6 KiB (gzip) less for the grid, 4 KiB for the lite chart and 0.8 KiB for a button or a badge.
- `lr-lite-chart` loads the buffer behind `appendData()` when a chart first appends, or together with the canvas renderer. Until it has arrived, or when it cannot load, appended points are drawn by the normal update.
- A Markdown document that was streamed no longer keeps the intermediate versions of its source in memory.
- `lr-message-feedback` no longer loads the code that manages open popups.
