---
"@aceshooting/lyra-ui": patch
---

- `lr-graph-query-builder`: when the last type that fits is added, the focus moves to its chip instead of getting lost.
- `lr-data-grid`: a focused row checkbox keeps the focus when its row is far out of view and the columns, the row class or the selection mode change. Before, in a long grid, Space could then select a different row than the one whose checkbox had the focus.
- `lr-knowledge-base`: a set `--lr-icon-button-color` now also applies to the row actions on hover and press.
- `lyra-ui check-tokens` names a similar token only when it is close to the unknown one.
