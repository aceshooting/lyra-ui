---
'@aceshooting/lyra-ui': minor
---

`lr-data-grid` graduates from experimental to stable: its documented API, keyboard model, selection, virtualization and compatibility contract are now covered by semver as a stable component. The graduation also fixes:

- A real Shift+F10 press on a cell emits one `lr-cell-contextmenu`; the platform's own follow-up `contextmenu` is no longer reported a second time.
- A Shift+click (or Shift+Enter) on a column already in a multi-column sort reverses or removes it in place, keeping its priority, instead of demoting it to the last sort key.
- Only the primary sort column reports `aria-sort`; secondary sort columns read `none` and keep their `sort-number` badge.
- A `group-by` grid, which is a `treegrid`, now gives its grouped data rows `aria-level`, and ArrowLeft on a grouped row or a collapsed nested group moves focus to its parent group.
