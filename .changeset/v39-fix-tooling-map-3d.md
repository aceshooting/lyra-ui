---
"@aceshooting/lyra-ui": patch
---

`npx --package @aceshooting/lyra-ui lyra-ui check-usage` reports the right line and column, and reads tags correctly, in files that have an emoji or another character outside the basic range in or after a comment.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` reports a tag that your code uses on its own when an imported component registers it only on first use, such as `<lr-spinner>` with only `lr-table` imported. `registrations.json` lists these tags in `lazyRegisters`.

`lyra-ui-migrate` finds more old uses. For every `--origin=lyra-v*`, a JSX or Svelte binding with a lowercase name, such as `<lr-table rows={records} />`, is matched against the properties too. `--origin=lyra-v38` also reports removed slots, reports or renames deprecated types imported from a registration entry or a family entry, and `<lr-agent-workspace>` without `without-images`. Names imported from `all.js` or `ssr/all.js` are checked like names from the package root. Text in the CSS comments of `css` templates stays as it is.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage` accepts `onlr-change` and the other event attributes in JSX and Svelte, and `ref` and `key` in Vue templates; it reported them as unknown attributes.

`lyra-ui-migrate --origin=lyra-v38` reports each `dataSource`, `graphSource` and `ingestionSource` whose `query()` now receives `pageNumber`, counted from 1.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` knows what a family import such as `components/forms` registers. `all.js` no longer hides a missing import of another package, such as `<lr-live-chat>`, and `autoloader.js` counts only when the file uses its `start()`, `startLoader()` or `discover()`, or re-exports one of them. A dynamic import alone does not start it. `components/layout` also counts for the controls that it registers for `lr-filter-bar`, such as `<lr-select>`, and a script tag for `lyra.js` no longer counts, because that file registers nothing.

`registrations.json` no longer says that `lr-menu-item.js` registers `<lr-menu>`; the new optional field `unregistered` names such tags. `integrations` now lists every published module that registers elements without being a component's own entry, such as `lr-agent-workspace-core.js`, not only three of them.

`lyra-ui-migrate` reports a removed `::part()` name at its own column when the selector names several parts.

`lyra-ui-migrate --origin=lyra-v38` reports every place where a request of `lr-data-grid` now counts pages from 1: `dataSource`, the listeners for `lr-request`, `request` (also Angular `(request)`, React `onrequest`, and a listener on an element around the grid) and `lr-data-error`, also with a named handler or a grid known only by its imported type `LyraDataGrid`, and imports of the types `DataGridRequest`, `DataGridPageDetail` and `DataGridDataErrorDetail`. It also reports selectors and `hasAttribute()` checks for `clearable` and other old names that an element no longer writes itself, and a listener on `lr-dialog` that also hears a changed component inside it, such as `lr-show` of a nested `lr-tour`. When `error` and `error-text` slots are both filled, it asks you to merge them instead of writing two `error` slots.

`lyra-ui-migrate` recognizes a name in every fixed form: in parentheses, with `as const` or `satisfies`, in a template without parts and in a conditional. Before, renaming one slot could silently merge it with another whose name was written like that. If the other name is computed or can come from a spread, the slot stays as it is and is reported. Vue bindings with a modifier, such as `:slot.prop`, count too. The same holds for attributes and properties that a Svelte `{name}`, a Vue `v-model:name` or an Angular `[(name)]` also sets, for `exportparts`, and for one handler on an old and a new event name.

`lyra-ui-migrate` reports an attribute or property instead of renaming it when a script in the same file also writes the new name, such as `setAttribute('search', …)` next to `removeAttribute('query')`. Renamed, the two would be one attribute, and its value could be lost.

`lyra-ui-migrate --origin=lyra-v38` names the right new text key when a date-time field and a phone field in one file both set `valueInvalid`, and no longer reports an Angular `[clearable]` binding on `lr-input` as a selector.

`lr-map` shows an error when the coordinate menu fails to load. Turning off `coordinate-menu` clears the error.

`lyra-ui-migrate --origin=lyra-v38` reports far fewer places that need no work. Row reuse in `lr-table`, unmounted rows in `lr-tree` and `lr-file-tree`, the row height of `lr-data-grid` and the separator of `lr-time-strip` are reported where code depends on them, not at every binding of the data, and each gets one `note` line for the whole project, in the JSON report under `notes`, because an observer or a test helper cannot be recognized. A note does not fail `--check`. The renamed default `variant` of `lr-alert`, `lr-menu-item` and `lr-dropdown-item` is reported only where it is read, also by a two-way binding, `const { variant } = alert`, `alert['variant']` or a selector such as `.note[variant="primary"]`. `streaming-render="plain"` is added to Markdown and streaming text only where `streaming` is set; if a script in any scanned file sets it on an element that the source does not name, all of them get it, and a class that extends such a component is reported. A listener on a variable that holds a known element is judged by that element and by the components inside it, and an event name in a sentence is not reported.

`lyra-ui-migrate --origin=lyra-v38` finds a changed `valueInvalid` text in a file of its own when another scanned file uses `lr-phone-input` or `lr-date-time-input`. It also reports `exportData()` of `lr-lite-chart` and `lr-data-view`, and the changes that few programs notice in `lr-file-input`, `lr-transcript-feed`, `lr-lightbox` and the tool dialogs. It renames or reports the old names of `<lr-live-chat>` and `<lr-docx-editor>`, and reports those of `<lr-gen-view>`, exports that were removed from the companion packages, and `createLocaleLoader()` with both `no` and `nb`. For other changes of behavior, such as `focus` and `blur` that stay inside `lr-filter-bar`, it prints one note when the project uses them.
