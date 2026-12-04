---
'@aceshooting/lyra-ui': minor
---

`lr-lite-chart` holds long histories while `zoomable` or `with-overview`: `labels` and each series admit up to 200,000 entries (1,000,000 values across series) instead of 10,000, and `appendData()` uses the same bound. Wherever a bound still applies, `follow-latest` or `time-axis` keeps the newest entries, and the `limit` notice says which end was dropped (new keys `liteChartInputLimitFirst`, `liteChartInputLimitLast`). A sampled window of a chart that can zoom shows the quiet, unannounced hint `liteChartZoomSampled` instead of the sampling warning. The `reset-zoom-button` moves to a row reserved above the plot so it never covers marks, and a narrow overview window keeps its two handles and its body separately grabbable.
