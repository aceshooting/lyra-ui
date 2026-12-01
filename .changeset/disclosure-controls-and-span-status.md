---
'@aceshooting/lyra-ui': patch
---

Forward host `focus()`, `blur()` and `click()` to the summary of `lr-details` and the disclosure buttons in `lr-activity-feed`, `lr-task-list`, `lr-thinking-panel`, `lr-tool-call-block`, `lr-source-list` and collapsible `lr-app-rail-group`. The same methods target the primary button in `lr-citation-badge` and `lr-entity-chip`.

Preserve running-span stripes and status-specific bar styles in `lr-span-waterfall` and `lr-trace-tree` when forced colors are active.
