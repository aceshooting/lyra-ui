---
"@aceshooting/lyra-ui": major
---

- In forced colors, hovering and pressing a button shows an outline in the shared agent actions (for example in `lr-agent-run` and `lr-commit-card`), `lr-json-schema-viewer`, `lr-docx-viewer`, `lr-highlight-layer`, `lr-openapi-viewer`, `lr-page-rail`, `lr-pdf-viewer`, `lr-xml-viewer`, `lr-trace-tree` and the rows of every component with a `treeSource`.
- In forced colors, disabled buttons and fields of `lr-pdf-viewer`, `lr-openapi-viewer`, `lr-tool-param-form`, `lr-entity-chip` and `lr-embedding-explorer` use the gray of the system without extra dimming. A disabled current row of a `treeSource` in `lr-trace-tree` and `lr-span-waterfall` no longer looks enabled, and the focus ring of the current row stays visible.
- `lr-notebook-viewer`: in forced colors the active highlight has a thicker outline than the others.
- `lr-pdf-viewer`: the chosen annotation tool changes its fill under the pointer.
- `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: the button of a highlighted cell no longer reaches past its column.
- `lr-ingestion-queue`: `--lr-ingestion-queue-max-height` no longer cuts a virtualized list, as documented. Set `--lr-virtual-list-height` on `::part(list)` for that one.
- `lr-xml-viewer`: `lr-render-error` also fires when the code for `treeSource` cannot be loaded.
- `lr-progress-bar` and `lr-progress-ring`: an invalid `size` becomes `m`, and a `<form>` in an unrelated slot (even with fields named like DOM properties) no longer contributes to the bar's accessible name.
