---
'@aceshooting/lyra-ui': patch
---

Fix edge cases in `lr-source-picker`, `lr-input`, `lr-number-input`, `lr-graph`, `lr-pagination`, `lr-knowledge-graph-explorer` and `lr-json-viewer`:

- `lr-source-picker` keeps its select-all label at full contrast while `readonly` is set, dimming only the box as the source rows do. A `lr-selection-change-request` listener that writes back the array the picker already holds, such as the one received from `lr-selection-change`, now resolves the request instead of being overridden by the proposed selection.
- `lr-input`, `lr-number-input`, `lr-graph` and `lr-pagination`, and the built-in icons they share with other components, no longer show blank lines and indentation when an ancestor sets a preserving `white-space` such as `pre-wrap`.
- `lr-knowledge-graph-explorer` keeps its graph and search results visible when the toolbar, open search and pinned nodes exceed its height; its content then scrolls inside the host.
- `lr-json-viewer` renders large expanded documents about a quarter to a third faster by not building a hidden chevron for every leaf row.
