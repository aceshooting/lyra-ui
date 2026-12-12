---
'@aceshooting/lyra-ui': minor
---

Chart SVG exports can be saved as standalone files. `lr-lite-chart`'s `exportData('svg', { standalone: true })` returns an SVG document with the chart's live colors, strokes, opacity and fonts written into it, so it renders the same in an image viewer, another page or a design tool. Previously the exported markup referenced theme tokens such as `var(--lr-chart-color-1)` that only resolve inside the component, so outside it bars painted black and grid lines disappeared. `lr-data-view` accepts the same option, and its built-in SVG download now saves the standalone form. Without the option, `exportData('svg')` still returns the raw rendered markup unchanged.
