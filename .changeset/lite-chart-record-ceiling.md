---
"@aceshooting/lyra-ui": minor
---

`lr-lite-chart` accepts a `maxRecords` (`max-records`) budget above 1,000, up to a hard maximum of 5,000, so a prepared comparison of a few hundred thin series with null gaps fits one chart. The default stays 1,000, and blank or invalid values still use it. Values above 1,000 previously clamped to 1,000 and now take effect; values above 5,000 clamp to 5,000. `lr-chart` and `lr-histogram`, including the built-in histogram plot, keep their 1,000-record ceiling. The charts guide now covers when to raise the budget, when to aggregate instead, and moving very large comparisons to `lr-chart` with `sampling="none"`, including which options carry over.
