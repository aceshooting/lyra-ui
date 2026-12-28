---
"@aceshooting/lyra-gen": patch
---

Generated views, live data and exports stay correct when something changes at the wrong moment.

- `<lr-gen-view>`: `whenSettled()` no longer stays pending when `editable` changes while a component is still updating.
- `<lr-gen-view>` leaves hidden parts out of the announcements of a live group.
- Table exports keep the column with the effective currency when the exported currency column has a missing or invalid code.
- `editDashboardLayout()` places a new pinned panel after the existing ones instead of moving them.
- `SharedDashboardState`: when a listener updates the state, the others get the newest state once. They could end with an older one.
- `LiveDataController`: a refresh that an abort listener starts is kept, and `setContext()` never runs it with the old context.
- `DashboardDataQueue` releases items as soon as they are dropped or taken.
- `buildDashboardAgentPrompt()` suggests follow-up buttons only when the `ask` action accepts `{ question }`.
- The event log of `<lr-gen-devtools>` keeps at most 100,000 events.
- `evaluateModel()` counts characters split over two chunks correctly, and `evaluateLineup()` charges the full reservation for a call that broke off.
- `exportLyraTemplate()` refuses element names that HTML reserves, such as `font-face`.
- The prose part before an island ends where the fence starts, and `retry()` of a chat stream keeps that prose. A replayed island whose attributes come in another order is still the same island.
- `encodeLines()` fails with `lines.encode.limit` for a view that no Lines reader accepts.
- With `recovery: 'isolate'`, `maxIsolated` and `requireIntactSection` also count components that an earlier validation replaced, and the reason of a refusal fits within `maxDiagnostics`.
- `validateView()` admits `props: null` as no props, so every later step can read the view.
- Mock data has property names within their length limits and list keys that fit the properties showing them.
