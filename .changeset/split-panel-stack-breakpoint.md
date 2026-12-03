---
'@aceshooting/lyra-ui': minor
---

`lr-split-panel` gains an opt-in stacked mode: below `stack-breakpoint` (measured on the component's own inline size, or the viewport with `stack-breakpoint-basis="viewport"`) the panes stack at their natural block size and the divider leaves layout, the tab order and the accessibility tree. The read-only `stacked` property, the `stacked` attribute and `:state(stacked)` report the layout, and `lr-split-panel-stack-change` announces each crossing. A new `--lr-split-panel-panel-overflow` token sets the panes' overflow.
