---
"@aceshooting/lyra-ui": patch
"@aceshooting/lyra-ide": patch
---

The React, Vue and Svelte types accept every value that a property setter accepts. Examples are a `Set` for `selectedRowKeys` and `expandedRowKeys` of `lr-table`, a boolean `schema` in `lr-json-schema-viewer`, `autocorrect={null}`, and `null` for `name` and `value` of form controls. The manifest gives `lr-rubric-form`, `lr-token-input` and `lr-transfer-list` a reset default of their own value type instead of an empty string.
