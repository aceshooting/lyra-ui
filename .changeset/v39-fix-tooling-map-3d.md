---
"@aceshooting/lyra-ui": patch
---

`npx lyra-ui check-usage` reports the right line and column, and reads tags correctly, in files that have an emoji or another character outside the basic range in or after a comment.

`npx lyra-ui check-usage --check-imports` reports a tag that your code uses on its own when an imported component registers it only on first use, such as `<lr-spinner>` with only `lr-table` imported. `registrations.json` lists these tags in `lazyRegisters`.

`lyra-ui-migrate` finds more old uses. For every `--origin=lyra-v*`, a JSX or Svelte binding with a lowercase name, such as `<lr-table rows={records} />`, is matched against the properties too. `--origin=lyra-v38` also reports removed slots, deprecated types imported from a registration entry or a family entry, and `<lr-agent-workspace>` without `without-images`. Names imported from `all.js` or `ssr/all.js` are checked like names from the package root. Text in the CSS comments of `css` templates stays as it is.

`npx lyra-ui check-usage --check-imports` knows what a family import such as `components/forms` registers. `all.js` no longer hides a missing import of another package, such as `<lr-live-chat>`, and `autoloader.js` counts only when `start()` or `discover()` is imported from it.

`registrations.json` no longer says that `lr-menu-item.js` registers `<lr-menu>`; the new optional field `unregistered` names such tags. `integrations` now lists every published module that registers elements without being a component's own entry, not only three of them.

`lyra-ui-migrate` reports a removed `::part()` name at its own column when the selector names several parts.

`lyra-ui-migrate --origin=lyra-v38` reports every place where a request of `lr-data-grid` now counts pages from 1: `dataSource`, `lr-request` and `request` listeners, also with a named handler.

`lr-map`: a coordinate menu that could not be loaded no longer leaves an error on the map after `coordinate-menu` is turned off.
