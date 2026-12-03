---
"@aceshooting/lyra-ui": minor
---

New `lr-histogram-core` (`@aceshooting/lyra-ui/components/lr-histogram-core.js`) is a builtin-only histogram for pages that never need the Chart.js canvas. It bins `values`, `samples`, `binEdges` and prepared `distribution` inputs exactly like `lr-histogram renderer="builtin"` (same labels, `binLabelFormatter`, `zones`, `categoryColors`, limit summary, data table, legend, `lr-datum-activate` intervals, `--fill-color-N` hooks, localization and RTL), and always renders through `lr-lite-chart`. Its module graph omits the Chart.js chart wrapper that `lr-histogram` carries even in builtin mode, so a page importing only this entry ships substantially less JavaScript. `lr-histogram` is unchanged.
