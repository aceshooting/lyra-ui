---
"@aceshooting/lyra-ui": minor
---

- `lr-lite-chart` loads the buffer behind `appendData()` when a chart first appends, or together with the canvas renderer. Until it has arrived, or when it cannot load, appended points are drawn by the normal update.
- A Markdown document that was streamed no longer keeps the intermediate versions of its source in memory.
- `lr-message-feedback` no longer loads the code that manages open popups.
