---
'@aceshooting/lyra-ui': patch
---

Long and live charts use less processor time:

- `lr-lite-chart` no longer copies every retained point and label when `appendData()` adds one to a chart that is `zoomable` or shows an overview strip.
- `lr-lite-chart` lays its plot out once per update instead of twice when the first or last category label changes.
