---
"@aceshooting/lyra-ui": patch
---

- A set `--lr-icon-button-color` now also applies on hover and press in the conversation components, `lr-code-block`, `lr-markdown`, `lr-dialog`, `lr-drawer`, `lr-popover`, `lr-toast-item`, `lr-tool-result-dialog`, `lr-tool-select-dialog`, `lr-json-viewer`, `lr-poll-status`, `lr-flow-controls`, `lr-org-chart` and `lr-reorder-item`. The hover colour tokens still come first.
- Searches find Greek words when the typed text ends in a capital sigma: viewers, `lr-diff-view`, `lr-terminal`, `lr-mention-popover`, `lr-emoji-picker`, `lr-node-palette`, `lr-eval-dataset` and `lr-org-chart`.
- A `label` of white space only counts as no label in `lr-locale-picker`, `lr-emoji-picker`, `lr-search-query-input`, `lr-known-date`, `lr-widget` and `lr-dialog`, so the built-in name or the `heading` is used.
- `lr-alert` and `lr-action-bar` finish opening and closing when a paused animation decorates one of their parts.
- `lr-color-picker`: the focus ring of the slider handles is no longer cut off at the edge of the popup.
- `lr-radial-bar`: the notice about omitted input has the CSS part `limit`.
