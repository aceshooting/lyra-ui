---
"@aceshooting/lyra-ui": patch
---

- `lr-pagination` keeps the supplied offset in control when the page size changes, also when server markup arrives after the element is defined. An explicitly written `page` still wins.
- `lr-scheduler`: changing `firstDayOfWeek`, `dayStartHour` or `dayEndHour` cancels an open press, drag or keyboard pick-up. Before, clicks and drags could stop working after a picked-up event left the visible hours or days.
- `lr-file-tree`: `expandAll()` and `revealPath()` work right after `nodes` is assigned and before the first render.
- `lr-data-view` (`rows`, `columns`) and `lr-time-strip` show a notice in the new part `limit` when they leave out data beyond an input limit.
- `lr-gantt` (`resources`, `columns`), `lr-org-chart` (`dottedLinks`), `lr-funnel` (`comparison`), `lr-category-bar` (`variants`), `lr-histogram` and `lr-histogram-core` (`zones`, `categoryColors`) show their `limit` notice for these inputs too, while the current view uses them.
