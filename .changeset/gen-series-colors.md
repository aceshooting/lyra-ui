---
'@aceshooting/lyra-gen': minor
---

One colour vocabulary across roles (fr_MBz56_wy8WbTSkixeEgfbQ). `tracker` categories take `variant`
(`neutral`, `brand`, `success`, `warning` or `danger`), which the host maps to the matching theme
colour token; the raw `color` token strings stay accepted as a deprecated alias (`variant` wins when both
are set, and a category with neither is neutral), so `color` is no longer required. Datasets of
`series-chart`, `chart`, `radar-chart`, `horizontal-bar` and `bubble-chart` take the same bounded
`variant`, which becomes the series colour, so one entity keeps one colour across a board; slice
charts (`pie`, `doughnut`, `polarArea`) colour per category and ignore it, and a dataset without one keeps the
automatic palette. Stored boards stay valid. Static Lit export keeps nodes that use neither a variant
nor a missing tracker colour and refuses the others.

`buildCatalogPrompt()` text changes: a `tracker` category's signature gains `variant?` (the `variant`
enum) and `color` becomes optional; the `tracker` `useWhen` now ends "each category picks a variant
(neutral, brand, success, warning or danger)" instead of "each category picks a theme colour token", and its example
uses `variant`; dataset objects of the roles above gain `variant?`; the `series-chart` `useWhen` gains
"A dataset variant colours a line, bar or radar series with a theme colour so one entity keeps one colour
across charts".
