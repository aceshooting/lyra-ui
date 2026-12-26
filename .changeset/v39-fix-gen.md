---
"@aceshooting/lyra-gen": major
---

`<lr-gen-view>` no longer assumes a catalog or leaks the events of the elements it renders, and A2UI exports leave out what the host owns.

- **Breaking:** `<lr-gen-view>` has no default catalog and reports `view.catalog` without one. Migration: set `view.catalog = initialCatalog`, imported from `@aceshooting/lyra-gen/catalog.js`, or your own catalog.
- **Breaking:** events of the rendered elements, such as `input`, `change`, `lr-change` and `lr-select`, no longer leave `<lr-gen-view>`. Migration: listen to its own `lr-gen-*` events, or declare an action or a binding in the catalog.
- **Breaking:** A2UI catalogs and prompts no longer offer properties that the host owns or that hold state, and refuse them in a message. Migration: set such properties in the host after the view is admitted, and regenerate stored A2UI catalogs.
- **Breaking:** `createCatalog()` refuses a role that maps a property it does not declare. Migration: a role of your own that copies `bar-list` or `chat-composer` and removes a property also removes it from `elementProperties`.
- `dashboardCatalog()` adds eleven roles: `waterfall-chart`, `flame-graph`, `log-viewer`, `diagram-viewer`, `barcode`, `masonry`, `comment-thread`, `tree-select`, `search-query-input`, `key-value-input` and `transfer-list`.
- **Breaking:** exporting a sorted `data-grid` needs `sort` in its mapping. Migration: add `sort` to the mapped properties.
- **Breaking:** the A2UI v1.0 `toView()` fails while a binding in an action context has no value. Migration: send the data before you show the view.
- Exports keep properties that count tokens, such as `maxTokens`. Names that hold a token, such as `githubToken`, are still left out.
- **Breaking:** the dashboard store refuses a storage page of more than 10,000 records. Migration: return smaller pages with a `cursor`.
