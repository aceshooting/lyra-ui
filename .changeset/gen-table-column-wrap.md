---
'@aceshooting/lyra-gen': minor
---

The `table` role's columns accept a bounded `wrap` of `wrap` or `nowrap` (the `lr-table` column
`wrap`), fixing fr_opNow1IZ-n0fN7GdFlrGrA. A column without its own `wrap` now keeps each value on one line
(`nowrap`) when it has a `format` or its rows hold only numbers (and null), so generated figures such as
`1 234` no longer break mid-value in a narrow panel; text and mixed columns keep the table's own
wrapping and an explicit `wrap` always wins. Stored boards stay valid; only the default presentation
of numeric and formatted columns changes. A host `prepareProperties` override that forces `nowrap`
on every column can be removed. The `data-grid` role is unchanged: `lr-data-grid` has no column
`wrap`. Static Lit export keeps the authored `wrap` but does not apply the numeric default.

`buildCatalogPrompt()` text changes for the `table` role only: its column signature gains
`wrap?:wrap|nowrap`.
