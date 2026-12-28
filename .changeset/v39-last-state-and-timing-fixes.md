---
"@aceshooting/lyra-ui": patch
---

- `lr-chart`: `revealSourcePoint()` finds a point of prepared data that was assigned in the same task. Repainting charts whose series use color tokens does less style work.
- `lr-copy-button`: a `--lr-icon-button-color` set on `::part(base-control)` stays on hover and press.
- `lr-app-rail` and other scrolling surfaces: the glass layer has its right size when `applyLyraStyleScope()`, or `data-lr-surface` on an element around them, switches them from solid to glass.
- `lr-element-picker`: picking ends at once when `active` is set to `false`, so an Escape right after it reaches the page.
- `lr-org-chart`: `collapseAll()` right after a new `query` keeps the branches closed.
- `lr-page`: in forced colors, the skip link shows that the pointer is on it.
- `lr-chip-group`: with `selection="multiple"`, a chip with an empty `value` is not part of the selection. Before, `value` held an empty string that was lost when it was assigned again.
- `lr-action-bar`: `clear()` returns `false` and fires no `lr-clear` when an `lr-close` listener moved the bar to another document.
- `lr-dialog` and `lr-drawer`: a click event that is dispatched a second time, on another opener, opens the overlay of that opener.
