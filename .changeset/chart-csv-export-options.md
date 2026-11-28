---
"@aceshooting/lyra-ui": minor
---

`lr-chart`, `lr-lite-chart`, `lr-box-plot` and `lr-heatmap`: `exportData('csv', options)` accepts `{ delimiter, lineEnding }` (exported as `LyraCsvTextOptions`); the default stays comma-separated with CRLF rows. `lr-context-inspector` gains `exportDelimiter`, `exportLineEnding` and `exportBom`, forwarded to its embedded `lr-export-button`.
