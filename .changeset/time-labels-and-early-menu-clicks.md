---
'@aceshooting/lyra-ui': patch
---

`<lr-lite-chart>` with `time-axis`: the time labels no longer overlap. A label moves inward only when it would leave the chart, and a chart whose labels are too wide for their places shows fewer of them.

`<lr-menu-item>`: `click()` on a row of a submenu that is still being rendered sends `lr-select` as well as `lr-menu-item-change-request`.
