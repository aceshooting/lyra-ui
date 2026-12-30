---
'@aceshooting/lyra-ui': patch
---

`lr-chart` and the charts built on it draw once when `annotations` change and keep the zoom. Before, they drew twice and built the whole chart again. The chart's entrance animation therefore no longer plays again on such a change. In `lr-histogram` the tooltip under a resting pointer now stays open on such a change and shows the current values.
