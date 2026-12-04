---
'@aceshooting/lyra-gen': minor
---

A `computes` argument array may mix value references with literal `{ value }` entries (at most 32
entries, each literal exactly one `value` member, like a single literal argument), so a generated
what-if control can compute "slider × 1250" without host code. The new `LyraGenLiteralArgument` type
names a literal entry, and the catalog JSON Schema admits the mixed array. The default function
registry adds bounded `multiply` (1 to 2000 factors), `percentOf` (`[part, whole]`, `part / whole × 100`)
and `clamp` (`[value, min, max]`). They take finite numbers only and fail with a structured
`function.failure` diagnostic on overflow, a zero whole or `min > max`, so the node keeps its own
`props` and no NaN or Infinity reaches a component.

`exportCatalogJsonSchema()` changes for every role with `computes`: an argument array's items are now
`{ anyOf: [reference, literal] }`. `buildCatalogPrompt()` text is unchanged by this entry.
