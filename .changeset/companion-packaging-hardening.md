---
'@aceshooting/lyra-cdn': patch
'@aceshooting/lyra-flags': patch
'@aceshooting/lyra-ide': patch
'@aceshooting/lyra-translations': patch
'@aceshooting/lyra-ui': patch
---

Hardens the companion packages and how they are assembled.

`@aceshooting/lyra-cdn`: the loader reads its attributes from the marked or configuring script tag, whatever the case of `type="module"`, and never from an unrelated module script. `data-lyra-optional-peers` now also governs the companion elements and flag artwork, ignores the case of `all` and `none`, and treats a value that names no peer as the default. Companions load for a `start()` or `discover()` that runs before the document is ready. `stop()` also ends the language watch, a newer language ends an older catalog load, and a catalog request that fails is reported in the console. The bundle carries the compact locale catalogs that `@aceshooting/lyra-translations` publishes.

`@aceshooting/lyra-flags` and `@aceshooting/lyra-ui`: the `flag-peer-bulk-standard.js` registration imports `@aceshooting/lyra-flags/standard/bulk`, so a bundler no longer emits one loader chunk per country beside the shared table. Every shipped flag is checked to be a passive drawing.

`@aceshooting/lyra-ide`: references between companion modules in `custom-elements.json` now name the modules the manifest lists, and the editor data is validated and replaced as a whole.

`@aceshooting/lyra-translations`: a refused assembly keeps the previous catalogs, a locale missing from the build is reported, and the freshness check reads catalogs as data instead of running them.
