---
'@aceshooting/lyra-gen': minor
---

fr_A0M6E-k95rRGfl9Lj0iOSA: one number-format vocabulary reaches every numeric role. `series-chart`,
`chart`, `donut-chart`, `radial-chart`, `radar-chart`, `horizontal-bar`, `sankey`, `chord`,
`funnel`, `tile-map`, `heatmap`, `radial-bar`, `category-bar`, `budget-meter`, `number-ticker`,
`time-range` and `gauge` gain the `format` object that `slider`, `bar-list` and `treemap` already
took, now with `currencyDisplay` (`symbol`, `narrowSymbol`, `code`, `name`); a trusted adapter maps it
to the element's host-owned value formatter in the view's locale (`valueFormatter`, `formatter` for
`chart`, `valueText` for `gauge` unless the node sets its own), so axes, tooltips, legends, data
tables and spoken values follow it. A contradictory format fails the node like the existing
formats do. `lr-bubble-chart` keeps no format because its x, y and radius axes are different
quantities. Static Lit export still exports these roles without a `format` (previously every role with an
adapter was rejected) and rejects a node that sets one. `numberFormatter()` in the catalog internals is
the one builder used by every role and by computations.

Prompt and schema changes (they invalidate cached prompts): the number-format schema gains
`currencyDisplay`, `hourCycle` and the styles `time` and `duration` (see the time-of-day entry);
`buildCatalogPrompt()` now spells the number format once under a top-level `shared.numberFormat`
member (a `numberFormat=` line in the signature profile) and each role property that takes it reads
`{"$ref":"numberFormat"}`; its value rules end "Never replace source numbers with locale-formatted
strings: give a role its format property (numberFormat, as {$ref} or in the shared listing) to show
currency, percent, unit, time or duration." instead of "Never replace source numbers with
locale-formatted strings."; the roles above gain a `format` property in their schemas and JSON schema.
