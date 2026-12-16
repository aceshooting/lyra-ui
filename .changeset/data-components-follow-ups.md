---
"@aceshooting/lyra-ui": patch
---

Fix filter, focus, gesture and event edge cases in data components:

- `lr-data-grid` applies a `filters` range whose open bound changes, such as `[, 100]` to `[50, 100]`.
- `lr-data-grid` keeps focus in the grid when `toggleColumn()` hides the focused last column, and on the same column when it hides an earlier one.
- `lr-data-grid` starts a new cell range from the active cell when either end of the old range is hidden or filtered out.
- `lr-data-grid` select editors no longer commit an option with an empty label for "No value", Delete or Backspace.
- `lr-data-grid` leaves focus where a listener or the caller moved it while `stopEditing()` closed the editor, and reports a failed load of the editing module only when it is the current one and editing is not loaded yet.
- The native `input` events of the `lr-data-grid` selection, column-visibility and page-size controls, and of the `lr-pagination` page-size selector, stay inside the component.
- Escape cancels a pointer connection in `lr-flow-canvas` wherever focus is, without clearing the selection or closing an enclosing overlay, and a pan or node drag without pointer capture ends when the window loses focus.
- `lr-flow-canvas` ends keyboard connect mode as soon as focus leaves the source node's control, and keeps the drop highlight over a card after it moves to another document.
- A grabbed `lr-kanban` card keeps its grabbed fill under the pointer.
- The Enter key pressed in the `lr-pagination` page field reaches the host again. With `total="-1"` and `has-next` false, the field has a `max`, the error names the last page, and a typed draft is checked again when `has-next` changes.
- `lr-graph-query-builder` cuts text typed into an already full save-name field.
- `lr-pivot-table` moves and re-aggregates a measure whose object can no longer be read, and reports a change as not applied when the host answers with unreadable measures.
- `lr-file-tree` keeps a listing assigned while `setChildren()` reads its argument.
- `lr-document-library` loads its `cursorSource` as soon as you assign a valid `selectedDocumentIds` after an invalid one was set before the source. Before, it kept showing the error until the source was restarted.
