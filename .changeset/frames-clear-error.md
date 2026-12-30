---
'@aceshooting/lyra-ui': patch
---

The development build now warns when `lr-tree`, `lr-select`, `lr-combobox` or `lr-dashboard-grid` was moved into a frame or window without Lyra and creates child components there: "<lr-tree-item> elements are not registered in the requested owner document". The guide explains how to use Lyra in frames.
