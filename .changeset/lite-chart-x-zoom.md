---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` adds opt-in `zoomable` x zoom for bar and line category axes, with no peer dependency: drag across the plot (touch drags horizontally) or extend a selection with Shift+arrows from a focused mark and press Enter, then restore with double-click, Escape, the `reset-zoom-button` part or `resetZoom()`. The controllable `xRange` property holds the window in original category indexes, and the cancelable `lr-zoom` event reports `{ zoomed, range? }` like `lr-chart`'s category zoom. Marks, axes, bands and the generated data table follow the window, the new `zoom-range` part states it, and zoom changes are announced. The selection band is themed by `--lr-lite-chart-zoom-selection-fill` and `--lr-lite-chart-zoom-selection-border-color`.
