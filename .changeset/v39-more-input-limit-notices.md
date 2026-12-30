---
"@aceshooting/lyra-ui": patch
---

- Show which inputs reached their limit in `lr-activity-feed`, `lr-agent-eval-dashboard`, `lr-rag-eval-dashboard`, `lr-context-inspector`, `lr-eval-result`, `lr-tool-select-dialog`, `lr-chunk-inspector`, `lr-community-card`, `lr-entity-dossier`, `lr-neighbor-list`, `lr-provenance-panel`, `lr-message-parts` and `lr-agent-workspace`. Inputs unused by the current view no longer trigger notices.
- `lr-prompt-studio` shows when it has shortened messages, variables or versions and disables Add message at 10,000 messages.
- `lr-sequence-strip` reports the scan limit when no usable item or category survives. `lr-graph-query-builder` reports both choices and selected types when their retained counts differ.
- `lr-chart` and `lr-lite-chart` skip notices for inputs the current chart type does not use.
- When several inputs share the same translated notice, `lr-prompt-studio`, `lr-message-parts`, `lr-agent-workspace`, `lr-context-inspector`, `lr-eval-result`, `lr-tool-select-dialog`, `lr-chunk-inspector`, `lr-entity-dossier` and `lr-data-view` show it once. `lr-agent-workspace` announces only newly visible notices.
- `lr-box-plot` avoids a second warning when a dataset has already reached its chart limit.
