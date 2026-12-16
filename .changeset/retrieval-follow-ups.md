---
'@aceshooting/lyra-ui': patch
---

Follow-up fixes for the graph and retrieval components.

- **`lr-graph` keyboard, sizing and source search:** Arrow, Home and End keys move between graph items again when the graph sits inside another component's shadow root, such as `lr-knowledge-graph-explorer`. A `width` or `height` in `em`, `rem` or viewport units is resolved again after the graph moves to another container or document, and after a theme change. After a reconnect, `updateComplete` waits for the restarted `layered` layout load. The source search field regains its full hit area, padding and corner radius, and native `input` events from the source toolbar no longer reach listeners outside the graph.
- **`lr-graph` 3D:** `getNodeScreenPosition()` returns `undefined` while the 3D surface has no visible box. Clearing `camera` in the same update as new data fits the new data. `fit({ padding })` on `graphColumns` keeps its padding when called before the WebGL engine is ready. An engine that fails after losing its context is released, a glow request rejected by the context loss no longer discards the engine waiting to be restored, and a glow notice goes away with the engine that caused it. A custom-node batch superseded while its result is being inspected counts as aborted, not invalid.
- **`lr-rag-eval-dashboard`:** Focus stays inside the dashboard when the slice becomes unavailable, when an empty dashboard is filled again, and when the trend chart holding focus is removed. Switching from an unavailable to a valid slice keeps focus on the slice button.
- **`lr-retrieval-trace`:** `stages` entries that are not records are ignored instead of throwing.
- **`lr-retrieval-results`:** Provider groups are checked against the page the provider actually answered, so a corrected out-of-range page is accepted when the total grew in the meantime.
- **`lr-neighbor-list`:** A blank node `label` falls back to the node id, and a `types` entry without a nonblank `label` no longer hides a later valid entry with the same id.
- **`lr-chart` and `lr-embedding-explorer` spatial sources:** A non-string `selectedPointId` counts as no selection, and a reveal id that was refused no longer turns the next lookup into an error.
- **Limit notices:** The notices of `lr-rag-answer`, `lr-entity-card`, `lr-grounding-summary` warnings and `lr-rag-eval-dashboard` metrics use the shared notice style, and the warnings notice takes its own row.
