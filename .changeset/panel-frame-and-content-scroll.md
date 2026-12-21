---
'@aceshooting/lyra-ui': minor
---

`lr-dock-panel` adds `--lr-dock-panel-bg`, `--lr-dock-panel-border` and `--lr-dock-panel-content-overflow`, and `lr-responsive-panel` adds `--lr-responsive-panel-docked-block-size` and `--lr-responsive-panel-body-overflow`. Defaults keep today's rendering. Set the overflow to `hidden` (and the docked block size to `100%` on the responsive panel) so a slotted child with `block-size: 100%` owns scrolling without `::part()` overrides.
