---
"@aceshooting/lyra-ui": patch
---

A line `lr-chart` whose `preparedData` is replaced several times within one frame draws the first
replacement at once and only the latest of the others, in the next frame. `prepareLyraSeriesData()`
creates objects only for the points it may keep, so preparing a long series takes less time.
