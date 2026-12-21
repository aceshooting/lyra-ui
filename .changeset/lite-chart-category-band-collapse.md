---
'@aceshooting/lyra-ui': patch
---

`lr-lite-chart` releases the category-axis band below the plot when nothing paints in it: when `axes` hides the x axis (`'y'` or `'none'`), or when `axisLabelText` returns `null` (or empty text) for every rendered tick and there is no `xLabel`. Bars then reach the bottom edge, so `axes="none"` with `without-value-axis` gives a compact bar strip. Accessible names, the data table and category activation keep the effective labels.
