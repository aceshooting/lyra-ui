---
'@aceshooting/lyra-ui': major
'@aceshooting/lyra-gen': patch
'@aceshooting/lyra-docs': patch
---

Several events and properties have one name and one meaning in 39.0.0.

- **Provider pages count from 1, under a new name.** `sourcePage` (`source-page`, first page `0`) is now `sourcePageNumber` (`source-page-number`, first page `1`) on `lr-document-library`, `lr-eval-dataset`, `lr-eval-result`, `lr-flow-canvas`, `lr-graph`, `lr-ingestion-queue`, `lr-knowledge-base`, `lr-knowledge-graph-explorer`, `lr-neighbor-list`, `lr-retrieval-results`, `lr-test-results` and `lr-thread-list`. The provider is the `dataSource`, or the `graphSource` of `lr-flow-canvas`, `lr-graph`, `lr-knowledge-graph-explorer` and `lr-neighbor-list`; `lr-knowledge-base-admin` has `dataSource` and `ingestionSource`. The provider request field `page` (type `LyraPageRequest`) is `pageNumber`, and so is the detail of `lr-source-page-change-request` and `lr-source-page-change`. Before: `query: ({ page, pageSize }) => load(page * pageSize, pageSize)`. After: `query: ({ pageNumber, pageSize }) => load((pageNumber - 1) * pageSize, pageSize)`. Add 1 to a number that you stored. Reading `page` from the request or the event detail throws, so old code cannot skip or repeat a page unnoticed. Reason: every other page number in the library starts at 1.
- **`lr-point-activate` is removed from the charts.** On `lr-chart`, `lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-histogram-core`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart`, `lr-lite-chart` and `lr-box-plot`, listen for `lr-datum-activate`: it has the same detail and adds `kind`. Reason: each activation fired two events.
- **`lr-lite-chart` asks with `lr-zoom-request` and reports with `lr-zoom`.** Before: `preventDefault()` on `lr-zoom` kept the window. After: call it on `lr-zoom-request`. `lr-zoom` follows once `xRange` holds the new window and is not cancelable. Reason: requests and notifications have separate names everywhere else.
- **`lr-log-viewer` uses the shared copy and export events.** `lr-log-copy` is `lr-copy` (`{ ok: true, text, entry }`) after a success and `lr-copy-error` (`{ ok: false, text, reason, error, entry }`) after a failure; `LyraLogCopyDetail` now types only the first and `LyraLogCopyErrorDetail` the second. `lr-log-export` is `lr-export-request`, with the same cancelable detail.
- **`lr-chip` fires `lr-change` instead of `lr-chip-change`,** with the same detail. An `lr-chip-group` that manages the selection stops the event of its chips, so a listener on the group gets only the event of the group.
- **`lr-tour` asks once before it ends.** `lr-tour-end-request` is removed; call `preventDefault()` on `lr-close-request`, which carries the same `{ reason }`.
- **`lr-poll-due` of `lr-poll-status` always has a detail.** An automatic poll carries `{ manual: false }` instead of `null`. Before: `event.detail?.manual === true`. After: `event.detail.manual`. A check for `detail === null` no longer matches.

Development builds log a warning for a listener on a removed event, for a write to `sourcePage`, and for a provider that returns the same rows for two different pages. Code that supports both majors can test for the new name, `'sourcePageNumber' in element`.
