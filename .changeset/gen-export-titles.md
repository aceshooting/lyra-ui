---
'@aceshooting/lyra-gen': minor
---

Export titles and role filters (fr_SwZX2IZP9WnNv8YNSqC0zw).

- A table with no label, caption or summary is now titled by the nearest labelled ancestor's `label` or `heading` (for example its panel) before falling back to its node id, in `exportViewData()` and the `exportableNodes()` label and file name.
- `DataExportOptions.roles` and `excludeRoles` choose which roles export (for example `excludeRoles: ['stat', 'gauge']` drops single-value tables); excluded nodes' children are still visited.
- `DataExportOptions.untitled: 'empty'` leaves such a title empty, so a host can show its own localized name; the default keeps the node id.
