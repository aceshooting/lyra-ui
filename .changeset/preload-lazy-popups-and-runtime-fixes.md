---
"@aceshooting/lyra-ui": patch
---

- `<lr-style-panel>` preloads each launcher popover's lazy child controls before revealing the popover, keeping trigger focus and `aria-expanded` accurate while loading, cancelling cleanly on a second click, Escape, or disconnect, opening and retrying on import failure, and allowing trigger clicks to bubble normally. `<lr-date-input>`, `<lr-period-picker>`, `<lr-document-viewer>`, `<lr-knowledge-graph-explorer>`, `<lr-map>` coordinate menus, and `<lr-transfer-manager>` likewise wait for their lazy popup or panel children before revealing them.
- `<lr-table>` keeps select-editor width sizers hidden from first paint and waits for both lazy layout stylesheets (`controls` and `editing`) before measuring priority columns, re-measuring when a late sheet arrives.
- Document token fallback loading is scoped to the document and shadow roots that actually need the fallback layer, so components in documents or shadow roots backed by a static stylesheet no longer wait for an unrelated root's fallback fetch.
- `<lr-combobox>` preserves user-typed input and filter queries when an ancestor capture-phase `input` listener triggers a synchronous update before the target `input` handler runs.
