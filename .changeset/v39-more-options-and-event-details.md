---
'@aceshooting/lyra-ui': minor
---

More options, and event details that match between components.

New options:

- `without-legend` hides the built-in legend of `lr-category-bar`, `lr-chord`, `lr-choropleth`, `lr-embedding-explorer`, `lr-knowledge-graph-explorer`, `lr-sankey`, `lr-tile-map`, `lr-treemap` and `lr-waterfall-chart`.
- `lr-tile-map`: `data-table-toggle` lets readers show and hide the data table.
- `lr-date-time-input`: `size`, `appearance`, `pill` and `with-clear` (also accepted as `clearable`) apply to both of its fields.
- `label-display`: `lr-color-picker`, `lr-date-time-input`, `lr-editable`, `lr-emoji-picker`, `lr-file-input`, `lr-graph-query-builder`, `lr-known-date` and `lr-rubric-form`.
- `label-placement`: `lr-date-time-input`, `lr-editable`, `lr-graph-query-builder`, `lr-known-date`, `lr-markdown-editor`, `lr-rich-text-editor` and `lr-rubric-form`.
- `lr-copy-button`: `positioning-strategy="fixed"` lets the tooltip leave a clipped container, as `hoist` does.
- `lr-transfer-list` and `lr-tree-select`: `accessibleLabel` is the property for `aria-label`.
- `lr-streaming-text-core`: `mathFilter`, as on `lr-markdown-core`.

New methods:

- `resetValidity()` clears a custom error on `lr-checkbox-group`, `lr-graph-query-builder`, `lr-locale-picker`, `lr-rubric-form`, `lr-signature-pad` and `lr-tool-param-form`.
- `blur()` of `lr-action-bar` and `lr-style-panel` removes focus from the control inside.

Events:

- `lr-data-grid`: `lr-sort-request` and `lr-sort-change` also carry `phase`, `sortKey` and `sortDir`, as on `lr-table`. Each change in `lr-cell-edit-request` and `lr-cell-edit` also carries `columnKey`.
- `lr-table`: `lr-cell-edit` also carries `rowKey` and `columnId`, `lr-column-resize-request` carries `columnId`, and `lr-column-resize` carries `columnId` and `finished`, which is `false` during a drag.
- `lr-agent-workspace`: `lr-render-error` reports a message that could not be rendered.
- `lr-prompt-input`: `lr-preview-request` (cancelable) and `lr-preview-change` of the voice picker are documented and typed. They already reached listeners before.

TypeScript:

- These can be set to `null`: `name` of `lr-checkbox-group`, and `value` of `lr-graph-query-builder`, `lr-locale-picker`, `lr-rating`, `lr-rubric-form` and `lr-token-input`.
- `appearance` of `lr-callout` has the type of what it returns: `undefined` while it is unset.
