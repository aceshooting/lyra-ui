---
'@aceshooting/lyra-gen': minor
---

A `computes` entry takes an optional `format` (the new `LyraGenNumberFormat`: `style` `decimal`,
`currency`, `percent` or `unit`, with `currency`, `unit`, `unitDisplay`, `notation` and fraction
digits, the same bounded shape as the `format` of slider, bar-list and treemap) that shows a finite
numeric result as localized text in the view's locale, following locale changes; a contradictory
format fails validation with `compute.format` and a repair hint, and is isolatable. The default
function registry adds `divide` (`[dividend, divisor]`; a zero divisor fails the call) and `round`
(`[value]` or `[value, digits]`, 0 to 12 places, half up). For example
`{ "fn": "multiply", "arg": [{ "source": "state", "pointer": "/units" }, { "value": 12.5 }], "format": { "style": "currency", "currency": "EUR", "notation": "compact", "maximumFractionDigits": 1 } }`
shows `€1.4M` for 112,000 units.

Prompt and schema changes (they invalidate cached prompts): `buildCatalogPrompt()` now ends its content
rules with "computes {fn, arg, format?} calls a host function by name on references and {value}
literals; format (a number format with style) displays a numeric result." instead of "computes calls
a host function by name on referenced values."; `exportCatalogJsonSchema()` adds the `format` member
to every `computes` entry.
