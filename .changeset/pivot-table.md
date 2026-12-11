---
'@aceshooting/lyra-ui': minor
---

Add `lr-pivot-table`, a read-only cross-tab that aggregates records into row and column dimensions and measures (`sum`, `count`, `avg`, `min`, `max`, `distinct`) with subtotals, grand totals, collapsible row groups, sorting by a measure, render caps, and CSV/TSV export and clipboard copy. Every data cell names its headers. An optional field builder (`with-builder`) rearranges fields by keyboard or pointer. Layout, sort and collapse changes go through cancelable requests (`lr-pivot-config-request`, `lr-pivot-sort-request`, `lr-pivot-toggle-request`), so the host keeps its config.
