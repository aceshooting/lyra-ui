---
"@aceshooting/lyra-ui": major
---

- `lr-kanban` has at most 10,000 cells (columns times lanes). With more, it shows the leading lanes that fit, with a notice, and moves no card. Before, a board with many columns and lanes could exhaust the browser. Cards no longer appear twice or disappear when ids contain a NUL character, and a label of only Unicode white space falls back to the id.
- `lr-knowledge-graph-explorer` no longer blocks the page when `path` or the selection changes while the element is outside the document. **Pin** is disabled once 10,000 nodes are pinned, and a node that the pointer left no longer stays highlighted after a change of `highlight`.
- `lr-heatmap`: an empty `matrixSource` clears the picture of the previous one, a moved or hidden legend no longer leaves a blank canvas, a failed cell read keeps its error when the overview arrives later, and `toggleRowSelection()` and `toggleColumnSelection()` do nothing with a `matrixSource`.
- `lr-gantt`: `scrollToTask()` reaches bars in later lanes of a resource, a following `scrollToDate()` wins, and a press ends when `editable` or `view` changes.
- `lr-pagination`: `page` wins over `offset` in the same update also when its value does not change. A page-size request is dropped when a listener changes `total` so that the proposed page no longer fits.
- `lr-graph-query-builder` disables a type picker once the query holds 500 types. Before, it reported a change without adding the type.
- `lr-embedding-explorer` with `engine="webgl"` says when it shows only a sample of `points`, and is busy while it takes the sample.
- `lr-chunk-inspector` and `lr-graph-legend`: a toggle works when `expandedChunkIds` or `hiddenTypes` already holds 10,000 ids. The oldest id that is not in the current list makes room.
- `lr-knowledge-base-admin` keeps a valid `activeTab` that follows an invalid one in the same update.
