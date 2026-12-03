---
"@aceshooting/lyra-ui": minor
---

`lr-histogram` adds `without-limit-summary` to visually hide the `limit` notice without a `::part()` rule. The Chart.js renderer removes the notice because its accessible description keeps the summary; the builtin renderer keeps it for assistive technology only. `binLabelFormatter` now also receives the zero-based bin index as a fourth argument.
