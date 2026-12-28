---
"@aceshooting/lyra-ui": major
---

Charts and tree items behave as documented in more cases.

- The type `LyraBoxPlotPointDetail` is gone together with `lr-point-activate`. Type an `lr-datum-activate` listener of `lr-box-plot` with `LyraBoxPlotEventMap['lr-datum-activate']`.
- `lr-scatter-chart` no longer fails when you remove `color-label`. The localized name comes back.
- `lr-lite-chart` keeps what an `lr-zoom-request` listener changes. If the listener replaces `xRange`, the type or the data, or removes the chart, the proposed window is dropped and `lr-zoom` does not fire.
- The overview strip of `lr-lite-chart` follows `reverse-categories`: the sparkline, the window, dragging and the arrow keys match the plot.
- `snapshotPng()` of `lr-lite-chart` keeps canvas marks on their axes when you ask for another aspect ratio.
- A scatter `lr-lite-chart` no longer handles Escape or `resetZoom()` as a zoom reset.
- `lr-chart` with `zoomable` or `data-labels` stays correct while `appendData()` streams with `maxPoints`: a zoom completes, and new points get their labels.
- `lr-chart-3d` with `engine="webgl"` fits the scene to the real size of the chart when it opens.
- `ChartHit` and `RuntimeChart` can be imported from the class module of `lr-chart`.
- A server-rendered `lr-tree-item` inside another component, such as a card in the label of an outer item, stays visible.
