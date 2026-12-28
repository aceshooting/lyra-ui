---
"@aceshooting/lyra-ui": major
---

- `lr-agent-workspace`, `lr-condition-builder`, `lr-graph-query-builder`, `lr-rubric-form` and `lr-style-panel`: relayed `focus` and `blur` events of the elements inside stay inside; use `focusin` and `focusout`. `lr-retrieval-results` does the same with `focus`, `blur` and `lr-invalid` of its row checkboxes, and `lr-model-settings-panel` with `lr-filter`, `lr-clear` and `lr-invalid` of its model picker.
- `lr-pagination`: `focus` and `blur` fire only when the focus enters or leaves the pager, no longer when it moves between two of its controls.
- `lr-attachment-trigger`: the menu, with `::part(menu)`, is rendered at its first opening.
- `lr-graph-query-builder`: the fields are inside the new `::part(form-control)`, so a `gap` or a layout on `::part(base)` no longer reaches them. A type filter without options and without selected types is not rendered.
