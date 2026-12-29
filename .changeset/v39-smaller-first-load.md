---
"@aceshooting/lyra-ui": minor
---

- With esbuild and code splitting, `lr-lite-chart` alone loads about 6 KiB less JavaScript initially than in 38.4.0 (gzip). The change varies by component. For example, `lr-data-grid` alone loads about 6 KiB more.
- `lr-lite-chart` loads the buffer behind `appendData()` when a chart first appends, or together with the canvas renderer. Until it has arrived, or when it cannot load, appended points are drawn by the normal update.
- A Markdown document that was streamed no longer keeps the intermediate versions of its source in memory.
- `lr-message-feedback` no longer loads the code that manages open popups.
