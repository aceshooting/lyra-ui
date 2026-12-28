---
"@aceshooting/lyra-ui": patch
---

- `lr-sheet`: the content of a closing sheet can no longer be reached or activated.
- `lr-toast`: `create()` rejects when the `icon` factory removes the region, and a toast that returned focus removes from the page no longer reports `lr-after-hide`.
- `lr-transcript-feed` stays at the latest caption when `maxRenderedEntries` or `withTimestamps` changes while it follows.
- `lr-path-strip` shows its limit notice when no retained entry is valid.
- `lr-stream-status`: `--lr-stream-status-dot-opacity` also applies to the pulsing dot.
- `lr-graph`: a selected edge without a width stays hidden in SVG, the hit area around nodes and edges reports hover and shows the hover and press colors, and the expansion badge no longer blocks clicks on its node.
