---
'@aceshooting/lyra-gen': minor
---

The `series-chart` role takes the same optional `valueAxisGutter` and `maxLabels` (a number or `auto`)
as the `chart` role (fr_Htb6RznNtVuZ5lSl__VlZQ), so a prompt that asks for them no longer fails
validation. `lr-chart` has no such properties, so the host maps them to a host-only `config` axis
setting (`hostProperties: ['config']`): a number `valueAxisGutter` is the least width of the value axis
and a number `maxLabels` caps the category labels with even thinning; `auto`, radial and slice chart
types and the value axis of a horizontal chart keep the chart's own sizing. Static Lit export keeps
series charts that do not use them and refuses the ones that do.

`buildCatalogPrompt()` text changes: the `series-chart` signature gains
`valueAxisGutter?:int(0..1024)|auto` and `maxLabels?:int(1..200)|auto`, and its `useWhen` gains "valueAxisGutter
(value-axis width in pixels) and maxLabels (category labels shown) take a number or auto."
