---
"@aceshooting/lyra-ui": patch
---

`npx --package @aceshooting/lyra-ui lyra-ui check-usage` reports the right line and column, and reads tags correctly, in files that have an emoji or another character outside the basic range in or after a comment.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` reports a tag that your code uses on its own when an imported component registers it only on first use, such as `<lr-spinner>` with only `lr-table` imported. `registrations.json` lists these tags in `lazyRegisters`.

`lyra-ui-migrate` matches lowercase JSX and Svelte bindings (such as `<lr-table rows={records} />`) against properties for every `--origin=lyra-v*`, checks names imported from `all.js` or `ssr/all.js` like names from the package root, and leaves text inside CSS comments of `css` templates unchanged.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage` accepts `onlr-change` and the other event attributes in JSX and Svelte, and `ref` and `key` in Vue templates; it reported them as unknown attributes.

`npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` knows what a family import such as `components/forms` registers. `all.js` no longer hides a missing import of another package, such as `<lr-live-chat>`, and `autoloader.js` counts only when the file uses its `start()`, `startLoader()` or `discover()`, or re-exports one of them. A dynamic import alone does not start it. `components/layout` also counts for the controls that it registers for `lr-filter-bar`, such as `<lr-select>`, and a script tag for `lyra.js` no longer counts, because that file registers nothing.

`registrations.json` no longer says that `lr-menu-item.js` registers `<lr-menu>`; the new optional field `unregistered` names such tags. `integrations` now lists every published module that registers elements without being a component's own entry, such as `lr-agent-workspace-core.js`, not only three of them.

`lyra-ui-migrate` reports a removed `::part()` name at its own column when the selector names several parts.

`lyra-ui-migrate` recognizes a name in every fixed form: in parentheses, with `as const` or `satisfies`, in a template without parts and in a conditional. Before, renaming one slot could silently merge it with another whose name was written like that. If the other name is computed or can come from a spread, the slot stays as it is and is reported. Vue bindings with a modifier, such as `:slot.prop`, count too. The same holds for attributes and properties that a Svelte `{name}`, a Vue `v-model:name` or an Angular `[(name)]` also sets, for `exportparts`, and for one handler on an old and a new event name.

`lyra-ui-migrate` reports an attribute or property instead of renaming it when a script in the same file also writes the new name, such as `setAttribute('search', …)` next to `removeAttribute('query')`. Renamed, the two would be one attribute, and its value could be lost.

`lr-map` shows an error when the coordinate menu fails to load. Turning off `coordinate-menu` clears the error.

`lyra-ui-migrate` adds `--origin=lyra-v38` to rewrite or report 38.4.0 to 39.0.0 upgrades (including companion names for `<lr-live-chat>`, `<lr-docx-editor>`, and `<lr-gen-view>`, removed slots, deprecated types, 1-based paging sites, reflected-attribute selectors, and project-wide informational `notes` that do not fail `--check`).
