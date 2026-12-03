---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` arrow keys follow the painted order under RTL. Category plots are not mirrored,
so ArrowRight now moves to the mark on the right in both directions; prepared ordered series,
which do mirror, and pie or doughnut slices keep ArrowLeft as the next mark.
