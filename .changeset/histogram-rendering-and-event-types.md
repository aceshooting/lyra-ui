---
"@aceshooting/lyra-ui": minor
---

`lr-histogram` can render without loading Chart.js when `renderer="builtin"` is set. Use `zones` to color bins by threshold or `samples` to stack counts by category. Activating a bin reports its numeric interval so an application can filter the underlying records.

Lyra elements infer event types for listener objects as well as callback functions. Native event names on components with an open event map use their DOM types, and both listener methods accept `null`.

The built-in histogram and expanded lite chart grow the affected UI bundles and Lyra Gen’s lazy chart chunks. Their exceeded JavaScript budgets use measured sizes rounded up to the next 64 bytes.

The UI package and IDE archive budgets also account for the new chart code, event declarations, and editor documentation.
