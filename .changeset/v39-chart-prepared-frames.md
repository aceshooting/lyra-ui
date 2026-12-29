---
"@aceshooting/lyra-ui": patch
---

When a line chart can update in place, `lr-chart` batches repeated assignments to `preparedData`. It draws the first
replacement immediately and the latest of the others on the next frame. `prepareLyraSeriesData()`
creates objects only for the points it may keep, so preparing a long series takes less time.
