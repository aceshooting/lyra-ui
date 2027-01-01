---
"@aceshooting/lyra-live": patch
---

`<lr-live-chat>` no longer collapses to zero height or triggers a `ResizeObserver` loop in narrow viewports when given an automatic or `100%` height inside an auto-sized container, and now stretches to its host `min-block-size` across both `switch` and `stacked` narrow layouts.
