---
'@aceshooting/lyra-ui': minor
---

Chart SVG exports can be saved as standalone files. `lr-lite-chart`'s new `exportStandaloneSvg()` returns an SVG document with the chart's live colors, strokes, opacity and fonts written into it, so it renders the same in an image viewer, another page or a design tool. The markup from `exportData('svg')` references theme tokens such as `var(--lr-chart-color-1)` that only resolve inside the component, so outside it bars painted black and grid lines disappeared; `exportData('svg')` still returns that raw rendered markup unchanged. `lr-data-view`'s `exportData('svg', { standalone: true })` returns the standalone form, and its built-in SVG download now saves it.
