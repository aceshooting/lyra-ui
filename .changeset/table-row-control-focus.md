---
"@aceshooting/lyra-ui": minor
---

`lr-table` keeps keyboard focus when the row of a focused button, link or other control is removed, also by a reload with `loading`: it goes to the same control of the next row, else of the row before, else to a row, the empty state or the table. It also returns to a row or control that a reload or a new order moved. A control that is disabled, that leaves its row or whose expanded content closes hands the focus to its row. `<div part="cell-actions">` in `cell()` now docks action buttons in one row at the inline end; the second part name `cell-actions-confirm` keeps an inline confirmation within a bounded width.
