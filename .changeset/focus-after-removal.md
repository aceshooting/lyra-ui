---
"@aceshooting/lyra-ui": patch
---

Keyboard focus stays in place when the focused row, button or view disappears, is disabled or changes position. It goes to the next remaining row, else to the one before, or to the component when nothing is left, and never away from a field you use elsewhere. This covers the log, JSON and XML viewers, the image editor, charts, test results and lists. In `lr-waterfall-chart`, focus went back to the first item before; the tab stop a component starts with is unchanged.
