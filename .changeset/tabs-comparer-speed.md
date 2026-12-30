---
'@aceshooting/lyra-ui': patch
---

`lr-image-comparer` and `lr-tab-group` do less work while they move: dragging the divider recalculates fewer styles, and tab groups that switch together measure their strips once instead of one by one. The undocumented `--lr-comparer-position` is now set on the parts that move and no longer on the `base` part, so slotted content in `after` does not inherit it.
