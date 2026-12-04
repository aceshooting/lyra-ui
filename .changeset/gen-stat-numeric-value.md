---
'@aceshooting/lyra-gen': minor
---

fr_VMj-PFBBcMTeZrWZydTw1A: `stat`, `kpi-row` items and `metric-row` stats accept `value` as a number
plus the shared `format` object, formatted in the view's locale (digit grouping, numerals, currency,
percent, compact, time, duration). A numeric value without a format shows as a localized decimal
(up to three fraction digits, so 0.1 + 0.2 reads 0.3 instead of 0.30000000000000004). When rounding
or compact notation hides digits, the full-precision localized value (to 12 places) fills the stat's
`exactValue` reveal. String values are still accepted and render as written, so stored boards keep
validating and rendering. `kpi-row` forwards the number and `format` to its `stat` nodes instead of
`String(value)`. A numeric kpi value now shows localized (`1,204,000.5`) where it showed the raw
number string before. Static Lit export keeps string-valued stats and rejects numeric ones, which need
the host locale.

Prompt changes (they invalidate cached prompts): `stat`'s `useWhen` is now "Highlight one named
metric with a value, unit and optional trend delta. Give value as a number (with an optional
format) and the reader's locale formats it; text only for values that are not numbers." (was
"Highlight one named metric with a readable value, unit and optional trend delta."), and its
example is `{"label":"Open tasks","value":12,...}` (was the string `"12"`); `kpi-row`'s `useWhen`
appends "Give each value as a number with an optional format, never pre-formatted text." and its
items gain `format`; its example now uses `1200000` with a compact format and `0.021` as a percent
instead of `"1.2M"` and `"2.1%"`; the `metric-row` example uses `1204` and `0.012` with a percent format
instead of `"1,204"` and `"12"`; `stat` gains a `format` property and `value` is `string | number`.
