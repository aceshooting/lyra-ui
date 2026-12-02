---
'@aceshooting/lyra-ui': patch
---

`lr-widget` keeps a header without slotted actions or view toggles on one row: a long `label` truncates with an ellipsis, shows its full text as a tooltip, and the collapse and fullscreen buttons stay at the inline end without shrinking. Headers with slotted actions or view toggles still wrap as before. The collapse and fullscreen glyphs are now exactly centred in their buttons.

A fullscreen `lr-widget` now gives the visual in its body the full height as well as the width: `lr-chart`, `lr-lite-chart` and the chart family, `lr-table` (whose rows scroll inside it), `lr-heatmap`, `lr-treemap`, `lr-sankey`, `lr-funnel` and `lr-gauge` grow to fill the panel, and return to their previous size when it is restored.
