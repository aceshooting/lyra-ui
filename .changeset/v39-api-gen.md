---
'@aceshooting/lyra-gen': major
---

Clearer names, and an event of its own for warnings.

- **Breaking:** `lr-gen-error` reports failures only, with `{ diagnostics }`. Warnings about a view that renders are the new `lr-gen-warning`, with `{ diagnostics, isolated }`. `event.detail.rejected` is gone, so `event.detail.rejected ? fail() : note()` now treats every failure as a note. Before: `view.addEventListener('lr-gen-error', e => e.detail.rejected ? fail(e.detail.diagnostics) : note(e.detail.isolated))`. After: `view.addEventListener('lr-gen-error', e => fail(e.detail.diagnostics))` and `view.addEventListener('lr-gen-warning', e => note(e.detail.isolated))`.
- **Breaking:** with `recovery="isolate"`, a root that fails while it renders is an error with `status` `error`, because nothing of the view is left; it was reported as contained.
- **Breaking:** `observeGenView()` counts warnings in `lyra.gen.warning` instead of recording a failed `lyra.gen.error` span. Before: alert on `lyra.gen.error` with `errorCount > 0`. After: alert on `lyra.gen.error`.
- **Breaking:** `exportSnapshot()` of `<lr-gen-view>` and `ExportableViewElement` is `exportDisplayedView()`, because its result is what the reader sees and cannot be restored. Before: `view.exportSnapshot()`. After: `view.exportDisplayedView()`; to restore later, use `if (view.acceptedView) save(createSnapshot(view.acceptedView, view.surfaceState))`, because `acceptedView` is `undefined` while no view is accepted.
- **Breaking:** `assertComponentContentPolicy()`, `validateContentProperties()`, `isContentUrlProperty()`, `snapshotFieldPolicy()`, `validateFieldPurpose()` and `copyDashboardJson()` are no longer exported; each did only one part of a check. Before: `copyDashboardJson(input)`. After: `validateDashboardDefinition(input, catalog)`, and `createCatalog()` or `validateView()` for the others.
- `restoreGenSnapshotElement()` no longer gives up on a view that only has warnings.
