---
"@aceshooting/lyra-gen": major
"@aceshooting/lyra-3d": major
"@aceshooting/lyra-live": minor
"@aceshooting/lyra-docs": minor
---

Clearer names, a separate warning event and safe defaults in the companion packages.

`@aceshooting/lyra-gen`:

- **Breaking:** `lr-gen-error` reports failures only, with `{ diagnostics }`. Warnings about a view that renders are the new `lr-gen-warning`, with `{ diagnostics, isolated }`. `event.detail.rejected` is gone, so `event.detail.rejected ? fail() : note()` now treats every failure as a note. Before: `view.addEventListener('lr-gen-error', e => e.detail.rejected ? fail(e.detail.diagnostics) : note(e.detail.isolated))`. After: `view.addEventListener('lr-gen-error', e => fail(e.detail.diagnostics))` and `view.addEventListener('lr-gen-warning', e => note(e.detail.isolated))`.
- **Breaking:** with `recovery="isolate"`, a root that fails while it renders is an error with `status` `error`, because nothing of the view is left; it was reported as contained.
- **Breaking:** `observeGenView()` counts warnings in `lyra.gen.warning` instead of recording a failed `lyra.gen.error` span. Before: alert on `lyra.gen.error` with `errorCount > 0`. After: alert on `lyra.gen.error`.
- **Breaking:** `exportSnapshot()` of `<lr-gen-view>` and `ExportableViewElement` is `exportDisplayedView()`, because its result is what the reader sees and cannot be restored. Before: `view.exportSnapshot()`. After: `view.exportDisplayedView()`; to restore later, use `if (view.acceptedView) save(createSnapshot(view.acceptedView, view.surfaceState))`, because `acceptedView` is `undefined` while no view is accepted.
- **Breaking:** `assertComponentContentPolicy()`, `validateContentProperties()`, `isContentUrlProperty()`, `snapshotFieldPolicy()`, `validateFieldPurpose()` and `copyDashboardJson()` are no longer exported; each did only one part of a check. Before: `copyDashboardJson(input)`. After: `validateDashboardDefinition(input, catalog)`, and `createCatalog()` or `validateView()` for the others.
- `restoreGenSnapshotElement()` no longer gives up on a view that only has warnings.

`@aceshooting/lyra-live`:

- **Breaking:** `createLiveChatHandler()` with `store` or `transcripts` now requires `identify` or `sharedHistory: true` at startup. Keep your existing `providers`, `catalog` and `authorize` in `options`. Replace `createLiveChatHandler({ ...options, store })` with `createLiveChatHandler({ ...options, store, identify })` for separate histories or `createLiveChatHandler({ ...options, store, sharedHistory: true })` for one shared history.
- **Breaking:** `historyAppend` defaults to `'authorized'`. The old `createLiveChatHandler({ ...options, store, rateLimit })` let callers append without `authorize`. To keep that behavior, use `createLiveChatHandler({ ...options, store, identify, rateLimit, historyAppend: 'public' })`.
- **Breaking (Rust server):** `LiveServerBuilder::build()` refuses stored conversations unless the host's `identifies_callers()` is true or `shared_history(true)` is set, and the binary refuses `LYRA_LIVE_HISTORY` and `LYRA_LIVE_STATEFUL` without `LYRA_LIVE_SHARED_HISTORY=1`. Before: `LYRA_LIVE_HISTORY=memory`. After: `LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1`.
- **Breaking:** `<lr-live-chat>` names its display options like the other elements. Before: `hide-history`/`hideHistory`, `hide-usage`/`hideUsage`, `show-metrics`/`showMetrics`. After: `without-history`/`withoutHistory`, `without-usage`/`withoutUsage`, `with-metrics`/`withMetrics`.
- **Breaking:** `lr-live-save` and the downloaded file now carry the complete view, including bindings, actions and components the canvas isolated. Previously `store(event.detail.view)` saved the displayed view when available and the complete view otherwise. Use `element.liveView?.exportDisplayedView()` for the displayed view. A file with an isolated component opens with `recovery="isolate"` and is refused by `validateDashboardDefinition()`.

`@aceshooting/lyra-docs`:

- `<lr-docx-editor>` takes `readonly`, as an attribute and a property, like `<lr-xlsx-editor>` and every other field. Before: `read-only`/`readOnly`. After: `readonly`. The old names still work and warn in development, but setting the `readOnly` property now sets the `readonly` attribute, not `read-only`: change a selector such as `lr-docx-editor[read-only]` to `lr-docx-editor[readonly]`.

`@aceshooting/lyra-3d`:

- **Breaking:** `@aceshooting/lyra-3d/graph-gl2` exports only `createEngine()`, `createGraphGl2Engine()` and the `GraphGl2*` types. The shader, buffer, camera and label helpers behind them were never meant to be called directly. Before: importing such a helper. After: `createGraphGl2Engine()`.
