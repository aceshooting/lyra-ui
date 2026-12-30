---
"@aceshooting/lyra-ui": patch
---

Lists, tables and trees after a change of their data or styles:

- `lr-bar-list`: when the focused row is removed right after it got the focus, or in a list rendered on the server, the focus goes to the next row.
- `lr-table`: Tab reaches a row and a header also after a style sheet has hidden the one that was in the tab order.
- `lr-data-grid`: a key press is no longer lost when the page changes `rowDetail` or `rowClass` during it. Grouped rows are sorted once instead of twice.
- `lr-virtual-list`: with an indexed `source` that has `keyAt` but no `indexOfKey`, rows that moved keep their measured height, and `lr-load-more` also fires for other rows of the same number with the same last key.
- `lr-virtual-list`: a smooth jump in a list with hundreds of thousands of rows ends at its row when many rows are added on the way.
- `lr-task-list`: each of several tasks with the same `id` keeps its own height in a list of more than 1,000 tasks.
- `lr-trace-tree`, `lr-span-waterfall`: the smooth scroll to a distant active span ends with the span in view, also when the rows on the way have different heights.
- `lr-trace-tree`, `lr-span-waterfall`, and `lr-task-list` in Safari: the rows in view stay in place while the reader scrolls up into rows that were never shown.
- `lr-tree`: the scrollbar of a large tree has its final length when `::part(toggle)` sets the size of the controls, also after a later change of that size.
- `lr-org-chart`: a card stays in place when a `lr-toggle` listener loads the people below it. A key press does less work in a chart with many people.
- `lr-csv-viewer`, `lr-dataset-viewer`, `lr-spreadsheet-viewer`: data that was refused because of a limit is shown once the limit is raised. The order of setting data and limits does not matter anymore.
