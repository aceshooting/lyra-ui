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
- No `pattern` in a schema can freeze the page or the server: chains of open or optional parts, such as `a+a+a+` or `(?:a|aa)?(?:a|aa)?`, are checked in linear time. Nested repetition is still refused.
