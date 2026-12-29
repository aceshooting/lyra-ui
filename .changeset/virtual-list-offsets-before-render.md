---
'@aceshooting/lyra-ui': patch
---

`offsetForIndex()` and `indexAtOffset()` of `lr-virtual-list` answer for the data you have just assigned, also before it renders. A jump that waits for new data gives way to a scroll made right before it starts, and `lr-heatmap` ignores `toggleRowSelection()` and `toggleColumnSelection()` when `multiple` is off at the call.
