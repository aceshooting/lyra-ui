---
'@aceshooting/lyra-ui': patch
---

Harden `lr-table` against hostile input and fix several editing, focus, layout and styling defects.

- Closed-set properties (`sortDir`, `defaultSortDir`, `sortMode`, `selectionMode`, `expansionMode`, `scrollMode`, `paginationMode`, `loadingAppearance`) and a column's `defaultSortDir` now normalize a removed or unsupported value to their default instead of keeping it.
- `selectedRowKeys`, `expandedRowKeys` and `pageSizeOptions` read a bounded number of entries even when they are all duplicates or invalid, and an assignment made while the previous one is still being read wins. `rowsTruncated` reports only a truncation admission actually observed, without reading past `maxRows`.
- `cellStyle` callbacks that throw or return a non-object no longer break rendering, and camelCase vendor names keep their leading dash. Dates from another realm sort by time, and consecutive `NaN` group keys stay one group.
- Column resizing ignores non-primary presses, cancels a drag whose column disappears, does not announce a commit after a request listener detaches the table or replaces its columns, parses pixel bounds strictly, and keeps the separator's value inside its range. The documentation no longer claims an Enter or double-click auto-fit.
- Priority columns re-measure when `columns` is replaced and are never hidden while the table is stacked; the base and header-less body cells are observed correctly.
- Inline editors: the localized numeric editor commits once per Enter, keeps a persistent draft across unrelated `rows` updates, keeps its own events inside the table and no longer draws a doubled frame; non-finite numbers are refused; a listener that opens another editor during `lr-cell-edit` keeps it; the filter field and select editors re-assert their controlled values; the native invalid message and border use the danger tone; the select chevron no longer breaks a sticky column and is centred on the select in a stacked card.
- Focus: a focused editable cell keeps focus when its row moves, a closing editor whose row was removed hands focus to the nearest row, refresh loading skips hidden headers, and a single roving tab stop is kept after the patched row or header leaves.
- Events from a nested table or grid inside a cell are no longer treated as the outer table's row clicks, double-clicks or keys. A row-expansion request listener that detaches the table, switches `expansionMode` or replaces `expandedContent` cancels that activation.
- Styling: skeleton rows take no hover, press or pointer cursor; pressed header and row fills derive from their hover tokens; an editable heat-tinted cell shows its hover; engaged resize handles are opaque under forced colors; the load-more and reveal buttons draw an inset focus ring; header sort icons stay on the label line; template whitespace no longer renders under a preserving `white-space`.
