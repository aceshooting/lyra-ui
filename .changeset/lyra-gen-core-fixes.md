---
'@aceshooting/lyra-gen': patch
---

Faster rejection of bad views, steadier live views, and honest reports about live values.

- Validating a view with very many unknown names takes milliseconds instead of many seconds: the "did you mean" hints are worked out only for the diagnostics that are returned, so a hostile model answer can no longer block a server.
- `<lr-gen-view>` keeps what a reader changed on a control that the view does not bind (a closed alert, a folded section, a tab, a page size, a typed value) when live data, a query or another control updates the view. A new revision that authors another value still wins.
- Adding, removing or replacing a node, a loading component that becomes ready, or a live list that drops its first row no longer takes the untouched siblings out of the document, so a frame does not reload and an open list stays open.
- Live values and query results are held to the hard limits (10,000 items per array, 100,000 JSON values, 4 MiB) instead of the stricter defaults for generated content, in `<lr-gen-view>`, in `HostQueryRegistry` and in `dryRunDashboard()`. A query result still follows a limit you set in `limits`. A live value that its property cannot take is reported once by `lr-gen-error` as a `live.refused` warning with `rejected: false`; the node keeps showing its own `props`.
- Actions, form submission and reset keep working while a live update of the displayed revision is being prepared.
- An accepted view starts loading the code of all its components at once instead of level by level.
- `LyraGenRepairSession` measures its time budget on the monotonic clock, and `repairView()` continues each attempt from the previous answer, so a part that was already fixed need not be sent again.
