---
"@aceshooting/lyra-gen": major
---

`<lr-gen-view>` no longer assumes a catalog or leaks the events of the elements it renders, and A2UI exports leave out what the host owns.

- **Breaking:** `<lr-gen-view>` has no default catalog and reports `view.catalog` without one. Migration: set `view.catalog = initialCatalog`, imported from `@aceshooting/lyra-gen/catalog.js`, or your own catalog.
- **Breaking:** common events of the rendered elements, such as `input`, `change`, `lr-change` and `lr-select`, no longer leave `<lr-gen-view>`. Migration: listen to its own `lr-gen-*` events, or declare an action or a binding in the catalog.
- **Breaking:** A2UI catalogs and prompts no longer offer properties that the host owns or that hold state, and refuse them in a message. Migration: set such properties in the host after the view is admitted, and regenerate stored A2UI catalogs.
- **Breaking:** `createCatalog()` refuses a role that maps a property it does not declare. Migration: a role of your own that copies `bar-list` or `chat-composer` and removes a property also removes it from `elementProperties`.
- `dashboardCatalog()` adds eleven roles: `waterfall-chart`, `flame-graph`, `log-viewer`, `diagram-viewer`, `barcode`, `masonry`, `comment-thread`, `tree-select`, `search-query-input`, `key-value-input` and `transfer-list`.
- **Breaking:** exporting a sorted `data-grid` needs `sort` in its mapping. Migration: add `sort` to the mapped properties.
- **Breaking:** the A2UI v1.0 `toView()` fails while a binding in an action context has no value. Migration: send the data before you show the view.
- Exports keep properties that count tokens, such as `maxTokens`. Names that hold a token, such as `githubToken`, are still left out.
- **Breaking:** the dashboard store refuses a storage page of more than 10,000 records. Migration: return smaller pages with a `cursor`.
- The `gauge` and `sparkline` roles set the current names of the element properties, so they no longer cause deprecation warnings. Views keep `showThresholds` and `appearance`.
- `exportLyraTemplate()` refuses a URL with a backslash, a tab or a line break, which could lead to another host.
- `createModelContext()` fails for a context over the snapshot limits instead of returning no value.
- `<lr-gen-devtools>`: focus stays on its node when nodes are added or removed above it.
- `moveChatSurface()` and `restoreGenSnapshotElement()` no longer freeze the page near a form that has a control named `parentNode`.
- No `pattern` in a schema can freeze the page or the server: chains of open or optional parts, such as `a+a+a+` or `(?:a|aa)?(?:a|aa)?`, are checked in linear time, also together with lookarounds, modifier groups and large counts. Nested repetition is still refused, and so is a counted group with thousands of copies.
- An isolated view that was prepared once can be validated, patched and rendered again: the isolation markers no longer count against the allowed children of a container, and validating it again reports no extra warning for them.
- `diffDashboardDefinitions()` compares a value under a key such as `toString` or `valueOf` correctly when only one of the two definitions has it.
- `whenSettled()` of `<lr-gen-view>` resolves with `superseded` when its document is replaced or removed before the first frame. It stayed pending when the replacement belonged to another surface.
- `exportDisplayedView()` keeps `slot` and `a11y`, leaves out empty `props`, and gives repeated nodes ids that `validateView()` accepts (`row:a` instead of `row@a`).
- `exportLyraTemplate()` accepts a view whose component takes its accessible name from an ancestor, such as a heatmap in a panel.
- A2UI: deleting an array item no longer leaves an empty component, and a surface id that no view can have is refused with `a2ui-surface-id`. AG-UI: a patch that removes the whole state container clears the state.
- A `tree-select` that becomes `multiple` in an update keeps every selected value.
- `DashboardStore` saves a draft as it was at the call, also when the host changes the object while the save runs.
- A line of exactly `maxLineLength` is accepted when its CRLF ending arrives in two pieces.
- A2UI: a component that takes its accessible name from an ancestor is accepted while that name is a data binding without a value yet.
- `<lr-gen-view>`: `whenSettled()` always agrees with `lr-gen-settled`. A replacement that never got its first update resolves `interrupted` when the element is removed, a skipped revision resolves `superseded` at once instead of waiting for the next one to load, a document that a newer `partial` covers before the first frame resolves `superseded` instead of staying pending, removing the element after an equal copy of a ready document was assigned keeps `ready`, a call during a repeated admission waits for its outcome, and after new content under a ready revision was refused it reports `error`, which now also fires the event.
- `<lr-gen-view>`: a document or other input that an `lr-gen-error` or `lr-gen-settled` listener assigns is shown. It was lost when the event came during an update.
- `exportDisplayedView()` leaves out a component that failed to load, since the reader sees its notice and not its content.
- With `recovery: 'isolate'`, a replaced component counts for its own role only: removing the last valid child of a required role is refused again.
- A2UI v0.9.1: `toView()` refuses a surface whose inputs write the same data path with `identity.binding`. It returned a view that no `<lr-gen-view>` accepts.
