---
'@aceshooting/lyra-ui': minor
---

- `lr-radio` keeps its height and its place in the line when it is checked. An inherited line height no longer makes it taller than its own control, so two options side by side stay level.
- `lr-checkbox` no longer moves in its line when it is checked.
- The `--lr-layer-*` stacking scale is part of the stable token subset: application headers and overlays can read it.
- The `lr-dialog` and `lr-drawer` pages say that `data-lr-surface="solid"` on a wrapper or on `<html>` needs `theme.css` or `theme-core.css`.
