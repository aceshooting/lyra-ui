---
"@aceshooting/lyra-ui": patch
---

`lr-lite-chart` reserves rows above the plot for labelled category (`axis: 'x'`) annotations, so a
reference label no longer paints over the tallest bar, and labels that would collide move to
another row or share their row's width. Close value-axis annotation labels sit side by side
instead of overlapping. On bar charts a category range now covers whole categories, so a
one-category range is visible, and in a sampled `layout="scroll"` chart a category annotation
between sampled rows sits between its neighbours instead of at the plot edge.
