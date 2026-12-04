---
'@aceshooting/lyra-gen': minor
---

A chart role that plots several datasets always keeps its legend (fr_roEnixc_C0LtndnT6vaYrQ). A role
declares the rule with the new `LyraGenComponent.seriesKey` (`{ property, keep, collection }`, validated
by `createCatalog()`), and the `series-chart`, `chart`, `donut-chart`, `radar-chart`, `horizontal-bar`
and `bubble-chart` roles do: with more than one dataset, `withoutLegend: true` (or a missing or false
`withLegend` on `chart`) is ignored at render time, so stored boards and every host show the key.
`validateView()` now accepts such a view with a `props.series-key` warning at the property's path, and
`validateView(view, catalog, { normalize: true })` repairs the value and reports the same warning. A
single dataset may still hide its legend, and `scatter-chart` has no legend switch, so it always
shows its key. A host that rewrites `withoutLegend` before validation can drop that rewrite.

`buildCatalogPrompt()` text changes for `series-chart` only: its `useWhen` gains "Several datasets
always keep their legend."
