---
"@aceshooting/lyra-ui": patch
---

- These components show a notice in the part `limit` when a collection they were given is larger than their input limit, instead of leaving out the rest silently: `lr-context-inspector`, `lr-change-review`, `lr-tool-select-dialog`, `lr-policy-summary`, `lr-commit-card`, `lr-agent-eval-dashboard`, `lr-eval-result`, `lr-prompt-studio`, `lr-provenance-panel`, `lr-entity-dossier`, `lr-community-card`, `lr-chunk-inspector`, `lr-knowledge-base`, `lr-notification-list` and `lr-message-parts`.
- `lr-transfer-list`, `lr-tree-select`, `lr-sequence-strip`, `lr-condition-builder` (`fields` and their options) and `lr-graph-query-builder` (type options and saved queries) do the same for their own limits.
