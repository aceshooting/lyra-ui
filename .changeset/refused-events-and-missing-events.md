---
'@aceshooting/lyra-ui': patch
'@aceshooting/lyra-docs': patch
'@aceshooting/lyra-live': patch
---

A refused request changes nothing any more, and more changes by the user send their event:

- `lr-lightbox` returns to the item before when `lr-show` is refused after a click on a slotted item. An accepted click that opens the viewer at another item sends `lr-index-change` and `lr-item-change`.
- `lr-data-grid` keeps a column width that the application set while it refused the end of a resize drag.
- `lr-export-button` keeps the focus in the menu when `lr-hide` is refused after a choice, and a refused opening no longer decides which entry the next opening focuses.
- `lr-gantt` sends `lr-task-toggle` for each row that `*` expands.
- `lr-xlsx-editor`: after a refused cut the cells paste as copied ones, so their formulas follow, and a refused paste no longer enlarges the grid. Showing another sheet always sends `lr-selection-change`.
- `lr-live-chat` sends `lr-live-dashboard` also for a dashboard from `toolResultView`, a scripted step or an opened conversation.
