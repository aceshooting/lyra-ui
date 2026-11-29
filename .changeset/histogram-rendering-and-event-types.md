---
"@aceshooting/lyra-ui": minor
---

`lr-histogram` can render without loading Chart.js when `renderer="builtin"` is set. Use `zones` to color bins by threshold or `samples` to stack counts by category. Activating a bin reports its numeric interval so an application can filter the underlying records.

Lyra elements infer event types for listener objects as well as callback functions. Native event names on components with an open event map use their DOM types, and both listener methods accept `null`.

The built-in histogram and expanded lite chart grow the affected UI bundles and Lyra Gen’s lazy chart chunks. Their exceeded JavaScript budgets use measured sizes rounded up to the next 64 bytes.

The UI package and IDE archive budgets also account for the new chart code, event declarations, and editor documentation.

Seven Chromium samples per version compared these workloads with 33.6.0. For a 1,000-point chart, the median two-frame paint wait rose from 18.2 to 30.2 ms and median total time from 47.3 to 63.8 ms. Four samples reached the later frame, up from two. Total p95 moved from 64.1 to 64.2 ms, with the same point and formatter counts.

Filtering 10,000 documents increased median paint wait from 4.8 to 10.5 ms and p95 from 11.9 to 14.3 ms. Median total time moved from 80.1 to 80.6 ms. Sorting 10,000 table rows increased update p95 from 5.2 to 6.8 ms. Median total time moved from 30.9 to 31.0 ms. Both lists still rendered 100 rows.
