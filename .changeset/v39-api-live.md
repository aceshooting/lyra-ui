---
'@aceshooting/lyra-live': minor
---

Safe defaults for stored conversations, and clearer names.

- **Breaking:** `createLiveChatHandler()` with `store` or `transcripts` now requires `identify` or `sharedHistory: true` at startup. Keep your existing `providers`, `catalog` and `authorize` in `options`. Replace `createLiveChatHandler({ ...options, store })` with `createLiveChatHandler({ ...options, store, identify })` for separate histories or `createLiveChatHandler({ ...options, store, sharedHistory: true })` for one shared history.
- **Breaking:** `historyAppend` defaults to `'authorized'`. The old `createLiveChatHandler({ ...options, store, rateLimit })` let callers append without `authorize`. To keep that behavior, use `createLiveChatHandler({ ...options, store, identify, rateLimit, historyAppend: 'public' })`.
- **Breaking (Rust server):** `LiveServerBuilder::build()` refuses stored conversations unless the host's `identifies_callers()` is true or `shared_history(true)` is set, and the binary refuses `LYRA_LIVE_HISTORY` and `LYRA_LIVE_STATEFUL` without `LYRA_LIVE_SHARED_HISTORY=1`. Before: `LYRA_LIVE_HISTORY=memory`. After: `LYRA_LIVE_HISTORY=memory LYRA_LIVE_SHARED_HISTORY=1`.
- **Breaking:** `<lr-live-chat>` names its display options like the other elements. Before: `hide-history`/`hideHistory`, `hide-usage`/`hideUsage`, `show-metrics`/`showMetrics`. After: `without-history`/`withoutHistory`, `without-usage`/`withoutUsage`, `with-metrics`/`withMetrics`.
- **Breaking:** `lr-live-save` and the downloaded file now carry the complete view, including bindings, actions and components the canvas isolated. Previously `store(event.detail.view)` saved the displayed view when available and the complete view otherwise. Use `element.liveView?.exportDisplayedView()` for the displayed view. A file with an isolated component opens with `recovery="isolate"` and is refused by `validateDashboardDefinition()`.
