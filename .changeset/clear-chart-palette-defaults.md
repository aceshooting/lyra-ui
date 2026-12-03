---
'@aceshooting/lyra-ui': major
---

The default light categorical chart palette now alternates lighter and darker colors so adjacent series are easier to distinguish. Applications that associate a series with its previous color can set the series color explicitly or restore the eight light-mode `--lr-theme-color-chart-1` through `--lr-theme-color-chart-8` values in order: `#0e006e`, `#4d011a`, `#862002`, `#503983`, `#315fdd`, `#935e7c`, `#de6906`, and `#8f81d3`.

Canvas chart hover outlines now inherit `--lr-theme-scroll-region-hover-outline-color` and `--lr-theme-scroll-region-hover-outline-width` when configured. To keep the earlier outline independently of scroll-region styling, set `--lr-chart-canvas-hover-outline-color: var(--lr-chart-grid-color, var(--lr-color-border))` and `--lr-chart-canvas-hover-outline-width: var(--lr-border-width-thin)` on the chart.
