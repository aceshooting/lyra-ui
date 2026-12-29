---
"@aceshooting/lyra-ui": major
---

Tables, timelines and lists behave as documented in more cases.

- Many component properties that were accessors in the type declarations are fields. A subclass that overrides one with `get` and `set` no longer compiles; react to the change in `updated()` instead.
- Code that builds `lr-table` events itself must pass the new detail fields: `columnId` and `finished` for `lr-column-resize`, `columnId` for `lr-column-resize-request`, `rowKey` and `columnId` for `lr-cell-edit`.
- The filter of `lr-table` reads a nested value with `toJSON()` as JSON does, whatever the order of the row's fields.
- When you reassign the same set of `selectedRowKeys` after changing `maxRows` or `maxSelected`, `lr-table` applies the new limits even if the smaller one stayed the same.
- When keys of other pages already fill `maxRows`, `lr-table` keeps the row the user just selected or expanded.
- A table inside a cell of another `lr-table` no longer takes over the background of the outer row, cell or header.
- A horizontal `lr-timeline` with `scale="time"` and more than 128 items is as high as its tallest item.
- An `lr-timeline-item` that moves to another time-scaled timeline and back gets its position again.
- `--lr-timeline-gap`, `--lr-timeline-connector-gap` and the marker size and color properties of `lr-timeline-item` also work on the parts that use them, for example `::part(marker)`.
- `lr-todo-list` shows its limit notice when all of the retained items are blank.
